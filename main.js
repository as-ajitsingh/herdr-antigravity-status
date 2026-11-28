import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, agents, theme, run, window, keys, exec, appHome, home, terminals, focused, hc, readTextFile } from "herdr";

/**
 * Format model quota information into a presentation-friendly representation.
 * @param {object} m - Raw model quota item
 */
function formatModelQuota(m) {
  const pct = Math.max(0, Math.min(100, Math.round((m.remainingPercentage ?? 0) * 100)));
  const label = m.label
    ?.replace(/^Gemini(\s+[\d.]+)?\s+/i, "")
    ?.replace(/\s*\(Thinking\)$/i, "") || m.modelId || "AI";

  let resetStr = "";
  if (m.timeUntilResetMs && m.timeUntilResetMs > 0) {
    const mins = Math.round(m.timeUntilResetMs / 60000);
    resetStr = mins > 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
  }

  const getStatusColor = (t) => {
    if (pct >= 40) return t.accent || "#22c55e";
    if (pct >= 15) return "#eab308";
    return "#ef4444";
  };

  return { pct, label, resetStr, getStatusColor };
}

/**
 * Produce a clean, concise short label for the status pill.
 * @param {string} label
 */
function getShortModelLabel(label) {
  if (!label) return "AI";
  if (/sonnet/i.test(label)) return "Sonnet";
  if (/opus/i.test(label)) return "Opus";
  if (/pro/i.test(label)) return "Pro";
  if (/hydrogen/i.test(label)) return "Hydrogen";
  if (/flash/i.test(label)) return "Flash";
  if (/gpt/i.test(label)) return "GPT";
  return label.replace(/^Gemini(\s+[\d.]+)?\s+/i, "").split(" ")[0] || "AI";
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
  if (!extracted) {
    const flash = models.find((m) => (m.label || "").includes("Flash (Medium)"));
    return flash || models[0];
  }
  const norm = extracted.toLowerCase().trim();

  // 1. Exact match on label or modelId
  let found = models.find((m) => m.label?.toLowerCase() === norm || m.modelId?.toLowerCase() === norm);
  if (found) return found;

  // 2. Keyword-based matching
  if (norm.includes("sonnet")) {
    found = models.find((m) => (m.label || m.modelId || "").toLowerCase().includes("sonnet"));
    if (found) return found;
  }
  if (norm.includes("opus")) {
    found = models.find((m) => (m.label || m.modelId || "").toLowerCase().includes("opus"));
    if (found) return found;
  }
  if (norm.includes("pro")) {
    found = models.find((m) => (m.label || m.modelId || "").toLowerCase().includes("pro"));
    if (found) return found;
  }
  if (norm.includes("gpt")) {
    found = models.find((m) => (m.label || m.modelId || "").toLowerCase().includes("gpt"));
    if (found) return found;
  }
  if (norm.includes("hydrogen")) {
    found = models.find((m) => (m.label || m.modelId || "").toLowerCase().includes("hydrogen"));
    if (found) return found;
    // Hydrogen is Gemini-tier, maps to Gemini Flash/Pro pool
    const gemini = models.find((m) => (m.label || "").includes("Flash (Medium)")) || models[0];
    if (gemini) return gemini;
  }
  if (norm.includes("flash") || norm.includes("gemini")) {
    const gemini =
      models.find((m) => (m.label || "").includes("Flash (Medium)")) ||
      models.find((m) => (m.label || "").toLowerCase().includes("flash")) ||
      models[0];
    if (gemini) return gemini;
  }

  // 3. Substring match
  found = models.find((m) => m.label?.toLowerCase().includes(norm) || norm.includes(m.label?.toLowerCase()));
  if (found) return found;

  return models.find((m) => (m.label || "").includes("Flash (Medium)")) || models[0];
}

export default class AntigravityStatus extends View {
  quota = null;
  fetching = false;
  lastFetchTime = 0;
  cachedNodeBin = null;
  cachedScriptPath = null;
  modDirName = "herdr-antigravity-status";

  detectedModels = new Map();
  detectingModel = false;
  lastFocusedTerm = null;
  selectedModelIndex = null;

  init(props, cx) {
    this.cx = cx;

    // Trigger initial fetch and active model detection when Antigravity is active
    if (this.isAntigravityActive()) {
      cx.spawn(async (cx) => {
        await Promise.all([this.refresh(), this.detectModelForFocused(cx)]);
        cx.notify();
      });
    }

    // Periodic quota refresh (every 30 seconds)
    cx.timer.every(30000, (cx) => {
      if (this.isAntigravityActive()) {
        cx.spawn(async (cx) => {
          await Promise.all([this.refresh(), this.detectModelForFocused(cx)]);
          cx.notify();
        });
      }
    });

    // Fast check (every 2 seconds) to track model switches (/model or window focus)
    cx.timer.every(2000, (cx) => {
      if (this.isAntigravityActive()) {
        cx.spawn(async (cx) => {
          await this.detectModelForFocused(cx);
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

  async detectModelForFocused(cx) {
    const f = focused();
    if (!f || !f.terminal) return;
    const termAddress = f.terminal;

    if (this.detectingModel) return;
    this.detectingModel = true;

    try {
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
      } catch (_) {}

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
        } catch (_) {}
      }

      if (detectedName && detectedName !== this.detectedModels.get(termAddress)) {
        this.detectedModels.set(termAddress, detectedName);
        if (cx && cx.notify) {
          cx.notify();
        }
      }
    } finally {
      this.detectingModel = false;
    }
  }

  getCurrentModel() {
    if (!this.quota || !this.quota.models || this.quota.models.length === 0) {
      return null;
    }

    // 1. Manual user cycle override
    if (this.selectedModelIndex !== null && this.quota.models[this.selectedModelIndex]) {
      const m = this.quota.models[this.selectedModelIndex];
      return { model: m, labelName: m.label };
    }

    // 2. Check detected model for current focused terminal
    const f = focused();
    const termAddress = f?.terminal;
    const detectedName = termAddress ? this.detectedModels.get(termAddress) : null;

    const matched = findMatchingModel(detectedName, this.quota.models);
    return {
      model: matched || this.quota.models[0],
      labelName: detectedName || matched?.label || this.quota.models[0].label
    };
  }

  async findNodePath() {
    if (this.cachedNodeBin) return this.cachedNodeBin;

    // Check if 'node' is available directly in the user's environment PATH
    const whichRes = await exec("which", ["node"]).catch(() => null);
    if (whichRes && whichRes.code === 0 && whichRes.stdout?.trim()) {
      this.cachedNodeBin = whichRes.stdout.trim().split("\n")[0];
      return this.cachedNodeBin;
    }

    // Platform-standard candidate paths
    const userHome = home();
    const candidates = [
      "node",
      `${userHome}/.nvm/current/bin/node`,
      "/opt/homebrew/bin/node",
      "/usr/local/bin/node",
      "/usr/bin/node",
      "/bin/node",
    ];

    for (const bin of candidates) {
      const res = await exec(bin, ["-v"]).catch(() => null);
      if (res && res.code === 0) {
        this.cachedNodeBin = bin;
        return bin;
      }
    }

    return "node";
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

    // Fallback default
    this.cachedScriptPath = `${base}/mods/${this.modDirName}/node_modules/antigravity-usage/dist/index.js`;
    return this.cachedScriptPath;
  }

  async refresh() {
    if (this.fetching) return;
    if (!this.isAntigravityActive()) return;
    this.fetching = true;

    try {
      const nodeBin = await this.findNodePath();
      const scriptPath = await this.findScriptPath();

      const res = await exec(nodeBin, [scriptPath, "--json"], { timeout: 8000 }).catch(() => null);

      if (res && res.code === 0 && res.stdout) {
        const data = JSON.parse(res.stdout);
        if (data && data.models) {
          this.quota = data;
          this.lastFetchTime = Date.now();
        }
      }
    } catch (e) {
      if (typeof console !== "undefined" && console.warn) {
        console.warn("[herdr-antigravity-status] Error fetching quota:", e);
      }
    } finally {
      this.fetching = false;
    }
  }

  hint(t) {
    const mac = window()?.platform === "macos";
    const mod = {
      cmd: mac ? "⌘" : "Ctrl+",
      ctrl: mac ? "⌃" : "Ctrl+",
      shift: mac ? "⇧" : "Shift+",
      alt: mac ? "⌥" : "Alt+",
      option: mac ? "⌥" : "Alt+",
    };
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys.split("-");
    const key = parts && parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("");
    return key ? `${key}  commands` : "commands";
  }

  renderAsciiBar(pct, total = 5, t) {
    const filled = Math.max(0, Math.min(total, Math.round((pct / 100) * total)));
    const empty = total - filled;
    // Smart color cues: Green/Accent (>40%), Amber (15-40%), Red (<15%)
    const barColor = pct >= 40 ? (t.accent || "#22c55e") : pct >= 15 ? "#eab308" : "#ef4444";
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

    const { pct, getStatusColor } = formatModelQuota(current.model);
    const shortLabel = getShortModelLabel(current.labelName);

    const borderColor = t.border || (t.dim ? `${t.dim}88` : "#525866");
    const dimColor = t.dim || "#8892b0";
    const sep = () => div().w(1).h(12).bg(borderColor);
    const pctColor = getStatusColor(t);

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
            // Cycle through available models if user clicks, and trigger refresh
            if (this.quota && this.quota.models && this.quota.models.length > 1) {
              const current = this.getCurrentModel();
              const currentIndex = current?.model ? this.quota.models.indexOf(current.model) : -1;
              this.selectedModelIndex = (currentIndex + 1) % this.quota.models.length;
            }
            this.refresh();
            cx.notify();
          })
          .child(svg(iconPath).size(13))
          .child(div().text_color(dimColor).child(shortLabel))
          .child(this.renderAsciiBar(pct, 5, t))
          .child(div().text_color(pctColor).font_semibold().child(`${pct}%`))
      )
      .child(sep());
  }

  render() {
    const t = theme();
    const space = spaces().find((s) => s.active);
    const list = agents();
    const needs = list.filter((a) => a.status === "blocked").length;

    // Detect terminal focus changes to track per-terminal active models
    const f = focused();
    const currentTerm = f?.terminal;
    if (currentTerm && currentTerm !== this.lastFocusedTerm) {
      this.lastFocusedTerm = currentTerm;
      this.selectedModelIndex = null; // reset manual cycle when switching terminals
      if (this.isAntigravityActive() && this.cx) {
        this.cx.spawn(async (cx) => {
          await this.detectModelForFocused(cx);
          cx.notify();
        });
      }
    }

    const label = (icon, text) =>
      h_flex()
        .gap(6)
        .items_center()
        .child(svg(`mods/workspace-chrome/${icon}.svg`).size(13))
        .child(text);

    const isAgActive = this.isAntigravityActive();

    return div()
      .relative()
      .size_full()
      .child(
        h_flex()
          .size_full()
          .px(14)
          .gap(16)
          .items_center()
          .bg(t.chrome)
          .border_t(1)
          .border_color(t.border)
          .text_size(11.8)
          .text_color(t.muted)
          .child(label(space?.machine ? "server" : "monitor", space?.machine ?? "This computer"))
          .when(Boolean(space?.branch), (el) => el.child(label("branch", space.branch)))
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(div().size(6).rounded(3).bg(t.dim))
              .child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`)
              .when(needs > 0, (el) =>
                el.child(div().text_color(t.blocked).child(`· ${needs} ${needs === 1 ? "needs" : "need"} you`))
              )
          )
          .child(div().flex_1())
          // AI usage progress pill (displayed when Antigravity agent is active in focused terminal)
          .when(isAgActive, (el) => el.child(this.renderProgressText(t)))
          // Palette trigger
          .child(
            div()
              .id("palette")
              .text_color(t.dim)
              .on_click(() => run("app.palette"))
              .child(this.hint(t))
          )
      );
  }
}
