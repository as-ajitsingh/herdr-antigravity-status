# Antigravity Status

A bottom status-bar pill for Herdr that shows your active Google Antigravity model and remaining AI quota in real time (`Flash █████ 95%`), shifting color as quota drops and hiding itself when the focused terminal pane is not running Antigravity.

![Antigravity Status](preview.png)

**What you see:**

- Sits on the right side of the bottom `status` row (typically `210` px wide inside a `28` px-tall row alongside `workspace-status`), using `theme().chrome` background, a 1 px `theme().border` top edge, `14` px right padding, and `11.8` px text.
- When the focused terminal pane is an Antigravity session, a 1 px × 12 px `theme().border` vertical divider separates the pill (`12` px gap). Inside the pill (`8` px gap): the 13×13 `antigravity.svg` icon, the short model label (such as `Flash` or `Hydrogen`) in `theme().dim`, a 5-segment progress bar (`█████`), and the remaining percentage in semibold.
- Quota color shifts by percentage: `>= 40%` uses `theme().accent` (fallback `#22c55e`), `15%–39%` uses `#eab308`, and `< 15%` uses `#ef4444`; empty segments use `theme().border` (fallback `#525866`).
- When the focused pane is a regular shell or another tool, or before quota data loads, the block renders empty.

**How it behaves:**

- Detects whether Antigravity is active on `focused().terminal` by checking `terminals()` (`agent`, `program.name`, `program.cmd` matching `antigravity` or `agy`) and `agents()` (`app`, `title`, `program.name` matching `antigravity`).
- On `init()`, immediately fetches quota and detects the active model if Antigravity is active; polls every `30000` ms (`30` s) while active, and checks every `2000` ms (`2` s) to fetch initial data once an Antigravity pane activates and to track per-pane model switches.
- Detects the active model per terminal address via `hc(["read", termAddress])` (falling back to `exec("hc", ["read", termAddress])`), scanning bottom-up for `(auto|plan|chat|code) · <Model>`, `Model set to <Model>`, or the startup banner line after an `@` email line, with a fallback to `~/.gemini/antigravity-cli/settings.json`'s `model` field.
- Matches the detected model against `quota.models` by exact match, normalized token overlap, substring match, or Gemini-tier pool aliases (`hydrogen`, `flash`, `gemini`), and prunes closed terminal addresses.
- Clicking the pill runs `refreshAndDetect()` for an immediate quota and model refresh.

**Built from:**

- One mod folder, `mods/herdr-antigravity-status/`, containing `main.js`, `mod.json` (`{"place": "none", "title": "Antigravity Status"}`), and `antigravity.svg`.
- `main.js` imports `View`, `div`, `svg` (`gpui-kit`), `h_flex` (`gpui-base`), and `agents`, `theme`, `exec`, `appHome`, `home`, `terminals`, `focused`, `hc`, `readTextFile` (`herdr`), using `cx.timer.every`, `cx.spawn`, and `cx.notify`.
- Queries quota by running `node <scriptPath> --json` (timeout `8000` ms) against `antigravity-usage/dist/index.js` under `mods/herdr-antigravity-status/node_modules/` (or `mods/node_modules/`).
- No `layouts/` folder; add `{ "id": "antigravity-status", "type": "block", "size": { "px": 210 }, "content": { "mod": "herdr-antigravity-status" } }` to the bottom `"status"` `"row"` of a cloned layout (e.g. `herdr-app do layout.clone '{"name":"main","as":"main-custom"}'`).

**Watch out:**

- Runs external programs (`exec` for `node`, `which`, `test`, `hc`, `cat`) and reads `~/.gemini/antigravity-cli/settings.json` outside its own folder; requires Node.js `>= 18` and an active Google Antigravity session (`antigravity-usage`).
- Because `mods/herdr-antigravity-status/` depends on the `antigravity-usage` npm package, install it in `~/.config/herdr-app/mods/herdr-antigravity-status` (`npm install --no-save antigravity-usage`) after copying the mod folder (or install via `npx herdr-antigravity-status`).
- `main.js` loads the icon from `mods/${this.modDirName}/antigravity.svg` (checking `herdr-antigravity-status` and `antigravity-status`); renaming the mod folder requires updating `modDirName` and `candidateFolders`.
- Herdr's shipped `main.json` layout is read-only and reset on every start, so always add the status block to a cloned layout.

**Done when:**

- `herdr-app check ~/.config/herdr-app/mods/herdr-antigravity-status` passes.
- `~/.config/herdr-app/mods/herdr-antigravity-status/node_modules/antigravity-usage/dist/index.js` exists and outputs valid JSON containing `models` when run with `--json`.
- Focusing an Antigravity (`antigravity` / `agy`) pane shows the icon, short model label, 5-segment bar, and percentage in the bottom status row; focusing a standard shell pane hides it; clicking the pill triggers a refresh.
