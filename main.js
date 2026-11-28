import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, agents, theme, run, window, keys, exec, appHome, home, terminals, focused } from "herdr";

/**
 * Format model quota information into a presentation-friendly representation.
 * @param {object} m - Raw model quota item
 */
function formatModelQuota(m) {
  const pct = Math.max(0, Math.min(100, Math.round((m.remainingPercentage ?? 0) * 100)));
  const label = m.label
    ?.replace(/^Gemini 3\.8\s+/i, "")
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

export default class AntigravityStatus extends View {
  quota = null;
  fetching = false;
  showDetails = false;
  lastFetchTime = 0;
  cachedNodeBin = null;
  cachedScriptPath = null;
  modDirName = "antigravity-status";

  init(props, cx) {
    this.cx = cx;

    // Trigger initial fetch when Antigravity is active
    if (this.isAntigravityActive()) {
      cx.spawn(async (cx) => {
        await this.refresh();
        cx.notify();
      });
    }

    // Check periodically only when Antigravity is active
    cx.timer.every(30000, (cx) => {
      if (this.isAntigravityActive()) {
        cx.spawn(async (cx) => {
          await this.refresh();
          cx.notify();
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
      "antigravity-status",
      "herdr-antigravity-status",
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
      // Diagnostic tracking without crashing UI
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

  renderDetailsPopup(t) {
    if (!this.showDetails || !this.quota || !this.quota.models) return div();

    const popupBg = t.raised || t.chrome || "#1e1e2e";
    const borderColor = t.border || "#3b4252";
    const fgColor = t.foreground || "#eceff4";
    const dimColor = t.dim || "#8892b0";
    const mutedColor = t.muted || "#d8dee9";

    return div()
      .absolute()
      .bottom(32)
      .right(14)
      .w(320)
      .p(12)
      .rounded(8)
      .bg(popupBg)
      .border(1)
      .border_color(borderColor)
      .shadow_lg()
      .child(
        v_flex()
          .gap(8)
          .child(
            h_flex()
              .justify_between()
              .items_center()
              .child(
                div()
                  .text_size(11.5)
                  .font_semibold()
                  .text_color(fgColor)
                  .child("Antigravity Model Quotas")
              )
              .child(
                div()
                  .text_size(10.5)
                  .text_color(dimColor)
                  .child(this.quota.email || "Google Account")
              )
          )
          .child(div().h(1).bg(borderColor).w_full())
          .children(
            this.quota.models.map((m) => {
              const { pct, label, resetStr, getStatusColor } = formatModelQuota(m);
              const color = getStatusColor(t);

              return h_flex()
                .justify_between()
                .items_center()
                .text_size(11)
                .child(div().text_color(mutedColor).child(label))
                .child(
                  h_flex()
                    .gap(8)
                    .items_center()
                    .when(Boolean(resetStr && pct < 100), (el) =>
                      el.child(div().text_size(9.5).text_color(dimColor).child(`resets ${resetStr}`))
                    )
                    .child(
                      div()
                        .w(32)
                        .text_right()
                        .font_semibold()
                        .text_color(color)
                        .child(`${pct}%`)
                    )
                );
            })
          )
          .child(div().h(1).bg(borderColor).w_full())
          .child(
            h_flex()
              .justify_between()
              .items_center()
              .text_size(10)
              .text_color(dimColor)
              .child(div().child("Click pill to close · auto-refreshes"))
              .child(
                div()
                  .id("refresh-btn")
                  .cursor_pointer()
                  .on_click((_e, cx) => {
                    this.refresh();
                    cx.notify();
                  })
                  .child(this.fetching ? "Refreshing..." : "↻ Refresh now")
              )
          )
      );
  }

  renderAsciiBar(pct, total = 5, t) {
    const filled = Math.max(0, Math.min(total, Math.round((pct / 100) * total)));
    const empty = total - filled;
    const green = t.accent || "#22c55e";
    const greyTile = t.border || "#525866";

    return h_flex()
      .gap(0)
      .items_center()
      .when(filled > 0, (el) => el.child(div().text_color(green).child("█".repeat(filled))))
      .when(empty > 0, (el) => el.child(div().text_color(greyTile).child("█".repeat(empty))));
  }

  renderProgressText(t) {
    if (!this.quota || !this.quota.models || this.quota.models.length === 0) {
      return div();
    }

    const flash = this.quota.models.find((m) => m.label?.includes("Flash (Medium)")) || this.quota.models[0];
    const { pct, label } = formatModelQuota(flash);
    const shortLabel = label.includes("Flash") ? "Flash" : label.split(" ")[0] || "AI";

    const borderColor = t.border || (t.dim ? `${t.dim}88` : "#525866");
    const dimColor = t.dim || "#8892b0";
    const sep = () => div().w(1).h(12).bg(borderColor);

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
          .cursor_pointer()
          .on_click((_e, cx) => {
            this.showDetails = !this.showDetails;
            cx.notify();
          })
          .child(svg(iconPath).size(13))
          .child(div().text_color(dimColor).child(shortLabel))
          .child(this.renderAsciiBar(pct, 5, t))
          .child(div().text_color(dimColor).child(`${pct}%`))
      )
      .child(sep());
  }

  render() {
    const t = theme();
    const space = spaces().find((s) => s.active);
    const list = agents();
    const needs = list.filter((a) => a.status === "blocked").length;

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
          // AI usage progress text (only shown when Antigravity agent is active)
          .when(isAgActive, (el) => el.child(this.renderProgressText(t)))
          // Palette trigger
          .child(
            div()
              .id("palette")
              .text_color(t.dim)
              .on_click(() => run("app.palette"))
              .child(this.hint(t))
          )
      )
      .when(this.showDetails && isAgActive, (el) => el.child(this.renderDetailsPopup(t)));
  }
}
