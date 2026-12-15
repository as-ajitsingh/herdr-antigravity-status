import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, theme, exec, appHome, home, terminals, focused, hc, readTextFile } from "herdr";

const GEMINI_POOL_ALIASES = ["hydrogen", "flash", "gemini"];
const GENERIC_MODEL_TOKENS = new Set([
  "gemini",
  "claude",
  "openai",
  "anthropic",
  "google",
  "thinking",
  "medium",
  "high",
  "low",
  "fast",
]);

/**
 * Tokenize a model name into meaningful, normalized comparison tokens.
 * @param {string} name
 */
function tokenizeModelName(name) {
  if (!name) return [];
  const tokens = name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok && !GENERIC_MODEL_TOKENS.has(tok));
  const nonNumeric = tokens.filter((tok) => !/^\d+$/.test(tok));
  return nonNumeric.length > 0 ? nonNumeric : tokens;
}

/**
 * Check whether a model quota object carries a numeric remainingPercentage.
 * @param {object} m
 */
function hasNumericQuota(m) {
  return Boolean(m && typeof m.remainingPercentage === "number" && Number.isFinite(m.remainingPercentage));
}

/**
 * Resolve status color from quota percentage and theme.
 * @param {number} pct
 * @param {object} t
 */
function getStatusColor(pct, t) {
  if (pct >= 40) return t.accent || "#22c55e";
  if (pct >= 15) return "#eab308";
  return "#ef4444";
}

/**
 * Format model quota information into a presentation-friendly representation.
 * Returns pct: null when quota data is unavailable (not exhausted and no numeric fraction).
 * @param {object} m - Raw model quota item
 */
function formatModelQuota(m) {
  const label = m.label
    ?.replace(/^Gemini(\s+[\d.]+)?\s+/i, "")
    ?.replace(/\s*\(Thinking\)$/i, "") || m.modelId || "AI";

  if (!hasNumericQuota(m) && !m?.isExhausted) {
    return { pct: null, label };
  }

  const raw = hasNumericQuota(m) ? m.remainingPercentage : 0;
  const pct = Math.max(0, Math.min(100, Math.round(raw * 100)));

  return { pct, label };
}

/**
 * Parse `agy usage --json` output into the normalized quota snapshot format.
 * Uses the tightest bucket (e.g. min of 5-hour and weekly remaining_fraction) per group.
 * @param {object} data
 */
function parseAgyUsage(data) {
  if (!data || (data.status && data.status !== "SUCCESS")) {
    return null;
  }

  const groups = data.command?.data?.groups;
  if (!Array.isArray(groups) || groups.length === 0) {
    return null;
  }

  const models = [];
  for (const group of groups) {
    const buckets = Array.isArray(group?.buckets) ? group.buckets : [];
    const fractions = buckets
      .map((b) => b?.remaining_fraction)
      .filter((f) => typeof f === "number" && Number.isFinite(f));

    if (fractions.length === 0) continue;

    const remainingPercentage = Math.min(...fractions);
    const isExhausted = remainingPercentage <= 0;

    const desc = typeof group.description === "string" ? group.description : "";
    const colonIdx = desc.indexOf(":");
    const listedNames = colonIdx !== -1
      ? desc
          .slice(colonIdx + 1)
          .split(",")
          .map((s) => s.replace(/\.+$/, "").trim())
          .filter(Boolean)
      : [];

    const names = listedNames.length > 0 ? listedNames : (group.name ? [group.name] : []);
    for (const label of names) {
      models.push({
        label,
        modelId: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        remainingPercentage,
        isExhausted,
        groupName: group.name,
      });
    }
  }

  if (models.length === 0) {
    return null;
  }

  return {
    timestamp: new Date().toISOString(),
    method: "agy",
    models,
  };
}

/**
 * Merge quota snapshots, prioritizing models with live numeric/exhausted quota.
 * @param {object|null} primary
 * @param {object|null} secondary
 */
function mergeQuotaSnapshots(primary, secondary) {
  const pModels = Array.isArray(primary?.models) ? primary.models : [];
  const sModels = Array.isArray(secondary?.models) ? secondary.models : [];

  const usablePrimary = pModels.filter((m) => hasNumericQuota(m) || m?.isExhausted);
  const usableSecondary = sModels.filter((m) => hasNumericQuota(m) || m?.isExhausted);

  if (usablePrimary.length > 0 || usableSecondary.length > 0) {
    const merged = [...usablePrimary];
    const seen = new Set(
      merged.map((m) => `${(m.label || "").toLowerCase()}::${(m.modelId || "").toLowerCase()}`)
    );
    for (const m of usableSecondary) {
      const key = `${(m.label || "").toLowerCase()}::${(m.modelId || "").toLowerCase()}`;
      if (!seen.has(key)) {
        merged.push(m);
        seen.add(key);
      }
    }
    return {
      ...(primary || secondary),
      models: merged,
    };
  }

  return primary || secondary || null;
}

/**
 * Produce a clean, concise short label for the status pill.
 * Dynamically strips provider/version prefixes and mode suffixes so new models work without updates.
 * @param {string} label
 */
function getShortModelLabel(label) {
  if (!label) return "AI";
  const cleaned = label
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/^(?:gemini|claude|openai|anthropic|google)(?:\s+v?[\d.]+)?\s+/i, "")
    .replace(/^v?[\d.]+\s+/i, "")
    .trim();

  if (!cleaned) return "AI";
  return cleaned.split(/\s+/)[0] || "AI";
}

/**
 * Extract active model name from terminal screen buffer.
 * @param {string} text
 */
function extractModelFromScreen(text) {
  if (!text) return null;
  const lines = text.split("\n");

  // Check from bottom up for the most recent model indicator
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line) continue;

    // Pattern 1: TUI prompt status line: "(auto|plan|chat|code) · <Model> [· mode / (Thinking)]"
    const autoMatch = line.match(/(?:auto|plan|chat|code)\s*·\s*([^·\n]+?)(?:\s*·|\s*$)/i);
    if (autoMatch) {
      return autoMatch[1].trim();
    }

    // Pattern 2: "Model set to <Model>"
    const setMatch = line.match(/Model set to\s+(.+)$/i);
    if (setMatch) {
      return setMatch[1].trim();
    }
  }

  // Pattern 3: Startup banner: line after email (e.g. "Gemini 3.8 Flash (Medium)")
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].includes("@") && lines[i + 1]) {
      const bannerMatch = lines[i + 1].match(/(Gemini|Claude|GPT)[^\n]+/i);
      if (bannerMatch) {
        return bannerMatch[0].trim();
      }
    }
  }

  return null;
}

/**
 * Match a detected model name against available models in quota snapshot.
 * @param {string} extracted
 * @param {Array} models
 */
function findMatchingModel(extracted, models) {
  if (!models || models.length === 0) return null;
  const usable = models.filter((m) => hasNumericQuota(m) || m?.isExhausted);
  const pool = usable.length > 0 ? usable : models;

  if (!extracted) {
    const flash = pool.find((m) => (m.label || "").includes("Flash (Medium)"));
    return flash || pool[0];
  }
  const norm = extracted.toLowerCase().trim();

  // 1. Exact match on label or modelId
  let found = pool.find((m) => m.label?.toLowerCase() === norm || m.modelId?.toLowerCase() === norm);
  if (found) return found;

  // 2. Token-overlap scoring (handles version/order differences for any new model)
  const extractedTokens = new Set(tokenizeModelName(extracted));
  if (extractedTokens.size > 0) {
    let bestModel = null;
    let bestScore = 0;
    for (const m of pool) {
      const candidateTokens = new Set([
        ...tokenizeModelName(m.label || ""),
        ...tokenizeModelName(m.modelId || ""),
      ]);
      let score = 0;
      for (const tok of extractedTokens) {
        if (candidateTokens.has(tok)) score++;
      }
      if (score > bestScore) {
        bestScore = score;
        bestModel = m;
      }
    }
    if (bestModel) return bestModel;
  }

  // 3. Substring match
  found = pool.find((m) => {
    const lowerLabel = m.label?.toLowerCase();
    const lowerId = m.modelId?.toLowerCase();
    return Boolean(
      (lowerLabel && (lowerLabel.includes(norm) || norm.includes(lowerLabel))) ||
      (lowerId && (lowerId.includes(norm) || norm.includes(lowerId)))
    );
  });
  if (found) return found;

  // 4. Gemini-tier pool fallback for codenames (e.g. Hydrogen) or generic Gemini references
  const findGeminiPool = () =>
    pool.find((m) => (m.label || "").includes("Flash (Medium)")) ||
    pool.find((m) => (m.label || "").toLowerCase().includes("flash")) ||
    pool[0];

  if (GEMINI_POOL_ALIASES.some((alias) => norm.includes(alias))) {
    const gemini = findGeminiPool();
    if (gemini) return gemini;
  }

  return findGeminiPool();
}

export default class AntigravityStatus extends View {
  quota = null;
  fetching = false;
  cachedAgyBin = null;
  cachedNodeBin = null;
  cachedScriptPath = null;
  modDirName = "herdr-antigravity-status";
  lastRefreshAttemptAt = 0;

  detectedModels = new Map();
  detectingModel = false;
  lastFocusedTerm = null;

  async refreshAndDetect(cx) {
    await Promise.all([this.refresh(), this.detectModelForFocused(cx)]);
    cx.notify();
  }

  init(_props, cx) {
    // Trigger initial fetch and active model detection when Antigravity is active
    if (this.isAntigravityActive()) {
      cx.spawn((cx) => this.refreshAndDetect(cx));
    }

    // Periodic quota refresh (every 30 seconds)
    cx.timer.every(30000, (cx) => {
      if (this.isAntigravityActive()) {
        cx.spawn((cx) => this.refreshAndDetect(cx));
      }
    });

    // Fast check (every 2 seconds) to track model switches (/model or window focus)
    // and fetch initial quota immediately if Antigravity became active after init()
    cx.timer.every(2000, (cx) => {
      if (this.isAntigravityActive()) {
        cx.spawn(async (cx) => {
          const retryCooldownElapsed = Date.now() - this.lastRefreshAttemptAt >= 10000;
          if (!this.quota && !this.fetching && retryCooldownElapsed) {
            await this.refreshAndDetect(cx);
          } else {
            await this.detectModelForFocused(cx);
          }
        });
      }
    });
  }

  isAntigravityActive() {
    const f = focused();
    if (!f || !f.terminal) return false;

    // 1. Check focused terminal from core terminals
    const term = terminals().find((t) => t.address === f.terminal);
    if (term) {
      const agentName = term.agent?.toLowerCase() ?? "";
      if (agentName.includes("antigravity")) {
        return true;
      }
      if (agentName) {
        return false;
      }
      const progName = term.program?.name?.toLowerCase() ?? "";
      const progCmd = term.program?.cmd?.toLowerCase() ?? "";
      if (progName.includes("antigravity") || progCmd.includes("antigravity") || progCmd.includes("agy")) {
        return true;
      }
    }

    // 2. Check if agents() contains an entry matching this terminal address
    const ag = agents().find((a) => a.address === f.terminal);
    if (ag) {
      const app = ag.app?.toLowerCase() ?? "";
      const title = ag.title?.toLowerCase() ?? "";
      const prog = ag.program?.name?.toLowerCase() ?? "";
      if (app.includes("antigravity") || title.includes("antigravity") || prog.includes("antigravity")) {
        return true;
      }
    }

    return false;
  }

  pruneDetectedModels() {
    if (this.detectedModels.size === 0) return;
    const activeAddresses = new Set(terminals().map((t) => t.address));
    for (const addr of this.detectedModels.keys()) {
      if (!activeAddresses.has(addr)) {
        this.detectedModels.delete(addr);
      }
    }
  }

  async detectModelForFocused(cx) {
    const f = focused();
    if (!f || !f.terminal) return;
    const termAddress = f.terminal;

    let focusChanged = false;
    if (termAddress !== this.lastFocusedTerm) {
      this.lastFocusedTerm = termAddress;
      focusChanged = true;
    }

    if (this.detectingModel) return;
    this.detectingModel = true;

    try {
      this.pruneDetectedModels();
      let detectedName = null;

      // 1. Try reading terminal screen using hc
      try {
        let hcRes = null;
        if (typeof hc === "function") {
          hcRes = await hc(["read", termAddress]).catch(() => null);
        }
        if (!hcRes || hcRes.code !== 0) {
          hcRes = await exec("hc", ["read", termAddress]).catch(() => null);
        }
        if (hcRes && hcRes.code === 0 && hcRes.stdout) {
          detectedName = extractModelFromScreen(hcRes.stdout);
        }
      } catch (err) {
        if (typeof console !== "undefined" && console.warn) {
          console.warn("[herdr-antigravity-status] Error reading terminal screen:", err);
        }
      }

      // 2. Fallback: Check ~/.gemini/antigravity-cli/settings.json
      if (!detectedName) {
        try {
          const settingsPath = `${home()}/.gemini/antigravity-cli/settings.json`;
          let content = null;
          if (typeof readTextFile === "function") {
            content = await readTextFile(settingsPath).catch(() => null);
          }
          if (!content) {
            const res = await exec("cat", [settingsPath]).catch(() => null);
            if (res && res.code === 0 && res.stdout) {
              content = res.stdout;
            }
          }
          if (content) {
            const parsed = JSON.parse(content);
            if (parsed && parsed.model) {
              detectedName = parsed.model;
            }
          }
        } catch (err) {
          if (typeof console !== "undefined" && console.warn) {
            console.warn("[herdr-antigravity-status] Error reading settings.json:", err);
          }
        }
      }

      const modelChanged = Boolean(detectedName && detectedName !== this.detectedModels.get(termAddress));
      if (modelChanged) {
        this.detectedModels.set(termAddress, detectedName);
      }
      if ((modelChanged || focusChanged) && cx && cx.notify) {
        cx.notify();
      }
    } finally {
      this.detectingModel = false;
    }
  }

  getCurrentModel() {
    if (!this.quota || !this.quota.models || this.quota.models.length === 0) {
      return null;
    }

    // Check detected model for current focused terminal
    const f = focused();
    const termAddress = f?.terminal;
    const detectedName = termAddress ? this.detectedModels.get(termAddress) : null;

    const matched = findMatchingModel(detectedName, this.quota.models);
    return {
      model: matched || this.quota.models[0],
      labelName: detectedName || matched?.label || this.quota.models[0].label
    };
  }

  async findExecutable(name, candidates) {
    const whichRes = await exec("which", [name]).catch(() => null);
    if (whichRes && whichRes.code === 0 && whichRes.stdout?.trim()) {
      return whichRes.stdout.trim().split("\n")[0];
    }

    for (const bin of candidates) {
      const res = await exec("test", ["-x", bin]).catch(() => null);
      if (res && res.code === 0) {
        return bin;
      }
    }

    return null;
  }

  async findNodePath() {
    if (this.cachedNodeBin) return this.cachedNodeBin;

    const userHome = home();
    this.cachedNodeBin = await this.findExecutable("node", [
      `${userHome}/.nvm/current/bin/node`,
      "/opt/homebrew/bin/node",
      "/usr/local/bin/node",
      "/usr/bin/node",
      "/bin/node",
    ]);
    return this.cachedNodeBin;
  }

  async findScriptPath() {
    if (this.cachedScriptPath) return this.cachedScriptPath;

    const base = appHome();
    const candidateFolders = [
      "herdr-antigravity-status",
      "antigravity-status",
    ];

    for (const folder of candidateFolders) {
      const p = `${base}/mods/${folder}/node_modules/antigravity-usage/dist/index.js`;
      const test = await exec("test", ["-f", p]).catch(() => null);
      if (test && test.code === 0) {
        this.modDirName = folder;
        this.cachedScriptPath = p;
        return p;
      }
    }

    const fallbackPaths = [
      `${base}/mods/node_modules/herdr-antigravity-status/node_modules/antigravity-usage/dist/index.js`,
      `${base}/mods/node_modules/antigravity-usage/dist/index.js`,
    ];
    for (const p of fallbackPaths) {
      const test = await exec("test", ["-f", p]).catch(() => null);
      if (test && test.code === 0) {
        this.cachedScriptPath = p;
        return p;
      }
    }

    return null;
  }

  async findAgyPath() {
    if (this.cachedAgyBin) return this.cachedAgyBin;

    const userHome = home();
    this.cachedAgyBin = await this.findExecutable("agy", [
      `${userHome}/.gemini/bin/agy`,
      "/opt/homebrew/bin/agy",
      "/usr/local/bin/agy",
      `${userHome}/.local/bin/agy`,
      "/usr/bin/agy",
    ]);
    return this.cachedAgyBin;
  }

  async fetchAgyQuota() {
    const agyBin = await this.findAgyPath();
    if (!agyBin) return null;

    const res = await exec(agyBin, ["usage", "--json"], { timeout: 15000 }).catch(() => null);
    if (!res || res.code !== 0 || !res.stdout) return null;

    const data = JSON.parse(res.stdout);
    return parseAgyUsage(data);
  }

  async fetchAntigravityUsageQuota() {
    const nodeBin = await this.findNodePath();
    const scriptPath = await this.findScriptPath();
    if (!nodeBin || !scriptPath) {
      return null;
    }

    const res = await exec(nodeBin, [scriptPath, "--json"], { timeout: 8000 }).catch(() => null);
    if (!res || res.code !== 0 || !res.stdout) return null;

    const data = JSON.parse(res.stdout);
    return data && Array.isArray(data.models) ? data : null;
  }

  async refresh() {
    if (this.fetching) return;
    if (!this.isAntigravityActive()) return;
    this.fetching = true;
    this.lastRefreshAttemptAt = Date.now();

    try {
      const [agyQuota, localQuota] = await Promise.all([
        this.fetchAgyQuota().catch((e) => {
          if (typeof console !== "undefined" && console.warn) {
            console.warn("[herdr-antigravity-status] Error fetching agy usage:", e);
          }
          return null;
        }),
        this.fetchAntigravityUsageQuota().catch((e) => {
          if (typeof console !== "undefined" && console.warn) {
            console.warn("[herdr-antigravity-status] Error fetching antigravity-usage:", e);
          }
          return null;
        }),
      ]);

      const merged = mergeQuotaSnapshots(agyQuota, localQuota);
      if (merged && Array.isArray(merged.models) && merged.models.length > 0) {
        this.quota = merged;
      }
    } catch (e) {
      if (typeof console !== "undefined" && console.warn) {
        console.warn("[herdr-antigravity-status] Error fetching quota:", e);
      }
    } finally {
      this.fetching = false;
    }
  }

  renderAsciiBar(pct, total = 5, t) {
    const filled = Math.max(0, Math.min(total, Math.round((pct / 100) * total)));
    const empty = total - filled;
    const barColor = getStatusColor(pct, t);
    const emptyColor = t.border || "#525866";

    return h_flex()
      .gap(0)
      .items_center()
      .when(filled > 0, (el) => el.child(div().text_color(barColor).child("█".repeat(filled))))
      .when(empty > 0, (el) => el.child(div().text_color(emptyColor).child("█".repeat(empty))));
  }

  renderProgressText(t) {
    if (!this.quota || !this.quota.models || this.quota.models.length === 0) {
      return div();
    }

    const current = this.getCurrentModel();
    if (!current || !current.model) return div();

    const { pct } = formatModelQuota(current.model);
    const shortLabel = getShortModelLabel(current.labelName);

    const borderColor = t.border || (t.dim ? `${t.dim}88` : "#525866");
    const dimColor = t.dim || "#8892b0";
    const sep = () => div().w(1).h(12).bg(borderColor);
    const pctColor = pct === null ? dimColor : getStatusColor(pct, t);
    const pctText = pct === null ? "N/A" : `${pct}%`;

    const iconPath = `mods/${this.modDirName}/antigravity.svg`;

    return h_flex()
      .id("antigravity-quota-wrapper")
      .gap(12)
      .items_center()
      .child(sep())
      .child(
        h_flex()
          .id("antigravity-quota")
          .gap(8)
          .items_center()
          .on_click((_e, cx) => {
            cx.spawn(async (cx) => {
              await this.refreshAndDetect(cx);
            });
          })
          .child(svg(iconPath).size(13))
          .child(div().text_color(dimColor).child(shortLabel))
          .child(this.renderAsciiBar(pct ?? 0, 5, t))
          .child(div().text_color(pctColor).font_semibold().child(pctText))
      );
  }

  render() {
    const t = theme();
    const isAgActive = this.isAntigravityActive();

    return h_flex()
      .size_full()
      .pr(14)
      .items_center()
      .justify_end()
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(11.8)
      .text_color(t.muted)
      .when(isAgActive, (el) => el.child(this.renderProgressText(t)));
  }
}
