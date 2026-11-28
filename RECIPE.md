# Recipe: herdr-antigravity-status

A status-bar mod for [Herdr](https://herdr.dev) that displays your Google Antigravity quota in real time with dynamic color shifts and automatic per-pane model tracking.

![Preview](preview.png)

## What it does

- Adds a live meter (`Flash █████ 95%` or `Hydrogen █□□□□ 26%`) to Herdr's bottom status bar.
- Automatically tracks the active AI model per terminal pane.
- Shifts colors dynamically:
  - **Green** (> 40% quota)
  - **Yellow** (15% – 40% quota)
  - **Red** (< 15% quota)
- Auto-hides when switching away from an Antigravity pane to keep regular terminal panes distraction-free.
- Clickable status pill to trigger an instant refresh.

## Files

- `main.js`: Main mod component and view logic.
- `mod.json`: Mod metadata (`{"place": "none", "title": "Antigravity Status"}`).
- `antigravity.svg`: Icon rendered in the status pill.
- `bin/install.js`: Automated installer helper.

## Requirements

- Node.js 18 or newer
- [Herdr](https://herdr.dev)
- Active Google Antigravity session (via Google Cloud Code, VS Code extension, or `npx antigravity-usage login`)

## Installation

### For Agents / Automated Setup

```bash
# Clone directly into Herdr's mods directory
git clone https://github.com/as-ajitsingh/herdr-antigravity-status.git ~/.config/herdr-app/mods/herdr-antigravity-status
cd ~/.config/herdr-app/mods/herdr-antigravity-status
npm install --omit=dev
```

Or install via npm:

```bash
npx herdr-antigravity-status
```

## Layout Configuration

To display the status pill alongside `workspace-status` in Herdr:

1. Clone the default layout (if not already customized):
   ```bash
   herdr-app do layout.clone '{"name":"main","as":"main-custom"}'
   ```

2. In `~/.config/herdr-app/layouts/main-custom.json`, update the `"status"` block at the bottom to a `"row"` containing `herdr-antigravity-status`:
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
           "px": 210
         },
         "content": {
           "mod": "herdr-antigravity-status"
         }
       }
     ]
   }
   ```

3. Save the layout file. Herdr reloads layouts automatically.

## Verification

Verify the mod passes Herdr's integrity check:

```bash
herdr-app check ~/.config/herdr-app/mods/herdr-antigravity-status
```
