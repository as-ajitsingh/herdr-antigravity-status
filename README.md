# herdr-antigravity-status

A Herdr status bar widget that shows your Google Antigravity quota in real time.

It adds a small meter (like `Flash █████ 95%`) to your bottom bar. When you switch away from an Antigravity session, the widget hides itself so it stays out of the way during regular terminal work.

![Herdr Mod](https://img.shields.io/badge/Herdr-Mod-6366f1)
![Google Antigravity](https://img.shields.io/badge/Google-Antigravity-4285F4)
![License](https://img.shields.io/badge/License-MIT-green)

## What it does

- Renders the Herdr bottom status bar (machine name, git branch, agent counts, and command palette shortcut; uses icons from `workspace-chrome` when installed)
- Shows your active model name, a five-segment bar, and percentage left
- Tracks the active model per terminal pane and updates automatically when you switch models
- Color shifts as quota drops: green above 40%, yellow between 15% and 40%, red below 15%
- Polls every 30 seconds while an Antigravity session runs
- Click the pill to trigger an instant refresh
- Stays hidden when the active terminal pane runs standard shell tools instead of `antigravity` or `agy`

No extra API keys or tokens to manage. It pulls your session straight from `antigravity-usage`.

## Requirements

- [Herdr](https://herdr.app)
- Node.js 18 or newer
- An active Antigravity session (via Google Cloud Code, the VS Code extension, or `npx antigravity-usage login`)

## Installation

### Automatic (Recommended)

Run from any terminal:

```bash
npx herdr-antigravity-status
```

Or install via npm:

```bash
npm install -g herdr-antigravity-status
```

The installer detects your Herdr installation, places the mod in `~/.config/herdr-app/mods/herdr-antigravity-status`, and configures dependencies automatically.

### From Herdr Mods Directory

```bash
cd ~/.config/herdr-app/mods
npm install herdr-antigravity-status
```

### From git

```bash
git clone https://github.com/as-ajitsingh/herdr-antigravity-status.git ~/.config/herdr-app/mods/herdr-antigravity-status
cd ~/.config/herdr-app/mods/herdr-antigravity-status
npm install --omit=dev
```

## Configuration

Herdr's default `main.json` layout is read-only and reset on every start, so create a custom layout by cloning it first (this also switches Herdr to the new layout):

```bash
herdr-app do layout.clone '{"name":"main","as":"main-custom"}'
```

Open `~/.config/herdr-app/layouts/main-custom.json` and find the `"status"` block at the bottom.

#### Option A: Composable (Recommended)

Keep Herdr's native `workspace-status` and any other status-bar mods side by side by turning `"status"` into a `"row"` with `"pillOnly": true`:

```json
{
  "id": "status",
  "type": "row",
  "size": {
    "px": 28
  },
  "children": [
    {
      "id": "workspace-status",
      "type": "block",
      "content": {
        "mod": "workspace-status"
      }
    },
    {
      "id": "antigravity-status",
      "type": "block",
      "size": {
        "px": 150
      },
      "content": {
        "mod": "herdr-antigravity-status",
        "props": {
          "pillOnly": true
        }
      }
    }
  ]
}
```

#### Option B: Standalone

Replace `"workspace-status"` with `"herdr-antigravity-status"` directly:

```json
{
  "id": "status",
  "type": "block",
  "size": {
    "px": 28
  },
  "content": {
    "mod": "herdr-antigravity-status"
  }
}
```

If you installed through npm or git, both `"herdr-antigravity-status"` and `"antigravity-status"` work.

Save the file (Herdr reloads layouts automatically, or restart Herdr). Launch Antigravity in any terminal pane, and the quota meter appears on the status bar.

## License

MIT
