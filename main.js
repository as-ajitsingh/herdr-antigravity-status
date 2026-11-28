import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, agents, theme, run, window, keys, exec, appHome, terminals, focused } from "herdr";

export default class AntigravityStatus extends View {
  quota = null;
  fetching = false;
  showDetails = false;
  lastFetchTime = 0;

  init(props, cx) {
    this.cx = cx;

    // Check periodically only if Antigravity is active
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

    // 1. Check exact focused terminal from core terminals
    const term = terminals().find((t) => t.address === f.terminal);
    if (term) {
      const agentName = term.agent?.toLowerCase() ?? "";
      if (agentName === "antigravity" || agentName.includes("antigravity")) {
        return true;
      }
      // If it's another agent (e.g. codex, claude) or plain shell, strictly false
      if (agentName) {
        return false;
      }
      const progName = term.program?.name?.toLowerCase() ?? "";
      const progCmd = term.program?.cmd?.toLowerCase() ?? "";
      if (progName.includes("antigravity") || progCmd.includes("antigravity") || progCmd.includes("agy")) {
        return true;
      }
    }

    // 2. Check if agents() has an entry strictly matching this terminal address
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
    // Check common paths for node
    const candidates = [
      "node",
      "/Users/ajitsingh/.nvm/versions/node/v22.15.1/bin/node",
      "/opt/homebrew/bin/node",
      "/usr/local/bin/node",
      "/usr/bin/node",
    ];
    for (const bin of candidates) {
      const res = await exec(bin, ["-v"]).catch(() => null);
      if (res && res.code === 0) return bin;
    }
    return "node";
  }

  async refresh() {
    if (this.fetching) return;
    if (!this.isAntigravityActive()) return;
    this.fetching = true;
    try {
      const modDir = `${appHome()}/mods/antigravity-status`;
      const scriptPath = `${modDir}/node_modules/antigravity-usage/dist/index.js`;

      const nodeBin = await this.findNodePath();
      let res = await exec(nodeBin, [scriptPath, "--json"], { timeout: 8000 }).catch(() => null);

      // If local node_modules is missing for any reason, try auto-installing
      if (!res || res.code !== 0) {
        await exec("npm", ["install", "--production"], { cwd: modDir, timeout: 20000 }).catch(() => null);
        res = await exec(nodeBin, [scriptPath, "--json"], { timeout: 8000 }).catch(() => null);
      }

      if (res && res.code === 0 && res.stdout) {
        const data = JSON.parse(res.stdout);
        if (data && data.models) {
          this.quota = data;
          this.lastFetchTime = Date.now();
        }
      }
    } catch (_e) {
      // Keep previous quota if available
    } finally {
      this.fetching = false;
    }
  }

  hint(t) {
    const mac = window()?.platform === "macos";
    const mod = { cmd: mac ? "⌘" : "Ctrl+", ctrl: mac ? "⌃" : "Ctrl+", shift: mac ? "⇧" : "Shift+", alt: mac ? "⌥" : "Alt+", option: mac ? "⌥" : "Alt+" };
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys.split("-");
    const key = parts && parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("");
    return key ? `${key}  commands` : "commands";
  }

  renderDetailsPopup(t) {
    if (!this.showDetails || !this.quota || !this.quota.models) return div();

    return div()
      .absolute()
      .bottom(32)
      .right(14)
      .w(320)
      .p(12)
      .rounded(8)
      .bg(t.raised || t.chrome || "#1e1e2e")
      .border(1)
      .border_color(t.border)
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
                  .text_color(t.foreground)
                  .child("Antigravity Model Quotas")
              )
              .child(
                div()
                  .text_size(10.5)
                  .text_color(t.dim)
                  .child(this.quota.email || "Google Account")
              )
          )
          .child(div().h(1).bg(t.border).w_full())
          .children(
            this.quota.models.map((m) => {
              const pct = Math.round((m.remainingPercentage ?? 0) * 100);
              const color = pct >= 40 ? t.accent || "#22c55e" : pct >= 15 ? "#eab308" : "#ef4444";
              const label = m.label?.replace("Gemini 3.8 ", "").replace(" (Thinking)", "") || m.modelId;
              const mins = m.timeUntilResetMs ? Math.round(m.timeUntilResetMs / 60000) : null;
              const resetStr = mins ? (mins > 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`) : "";

              return h_flex()
                .justify_between()
                .items_center()
                .text_size(11)
                .child(div().text_color(t.muted).child(label))
                .child(
                  h_flex()
                    .gap(8)
                    .items_center()
                    .when(Boolean(resetStr && pct < 100), (el) =>
                      el.child(div().text_size(9.5).text_color(t.dim).child(`resets ${resetStr}`))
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
          .child(div().h(1).bg(t.border).w_full())
          .child(
            h_flex()
              .justify_between()
              .items_center()
              .text_size(10)
              .text_color(t.dim)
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
    const green = "#22c55e";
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
    const pct = Math.max(0, Math.min(100, Math.round((flash.remainingPercentage ?? 1) * 100)));
    const shortLabel = flash.label?.includes("Flash") ? "Flash" : flash.label?.split(" ")[0] || "AI";

    const sep = () => div().w(1).h(12).bg(t.border || (t.dim ? `${t.dim}88` : "#525866"));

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
          .child(svg("mods/antigravity-status/antigravity.svg").size(13))
          .child(div().text_color(t.dim).child(shortLabel))
          .child(this.renderAsciiBar(pct, 5, t))
          .child(div().text_color(t.dim).child(`${pct}%`))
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
    if (isAgActive && !this.quota && !this.fetching && this.cx) {
      this.cx.spawn(async (cx) => {
        await this.refresh();
        cx.notify();
      });
    }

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
