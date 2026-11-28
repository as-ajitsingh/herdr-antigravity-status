# herdr-antigravity-status

A native [Herdr](https://herdr.app) mod that displays live **Google Antigravity** AI model quota and usage percentage directly in Herdr's bottom status panel.

![Herdr Mod](https://img.shields.io/badge/Herdr-Mod-6366f1)
![Google Antigravity](https://img.shields.io/badge/Google-Antigravity-4285F4)
![License](https://img.shields.io/badge/License-MIT-green)

---

## Features

- **⚡ Real-time Quota Progress Pill**: Displays an icon, model name, 5-segment meter, and remaining percentage (e.g. `Flash █████ 95%`) on the bottom status bar right beside the command palette trigger.
- **🎨 Smart Color Cues**:
  - **Green / Accent**: Healthy (>40% remaining)
  - **Amber / Yellow**: Moderate (15%–40% remaining)
  - **Red**: Critical (<15% remaining)
- **↻ On-Demand & Periodic Refresh**: Automatically checks quota every 30 seconds when an Antigravity session is active, or click the pill anytime to trigger an immediate refresh.
- **👁️ Context-Aware Auto-Hide**: Automatically displays only when Antigravity (`antigravity` or `agy`) is active in the focused Herdr terminal, remaining cleanly hidden during regular shell work.
- **Zero-Config**: Uses `antigravity-usage` to read existing session credentials without extra configuration.

---

## Prerequisites

- [Herdr](https://herdr.app)
- Node.js (v18+) available in your `$PATH`
- Active Google Antigravity session (via Google Cloud Code, VS Code Antigravity extension, or `npx antigravity-usage login`)

---

## Installation

### Option 1: Install via npm

In your Herdr mods directory (`~/.config/herdr-app/mods`):

```bash
cd ~/.config/herdr-app/mods
npm install herdr-antigravity-status
```

### Option 2: Clone from Git

```bash
git clone https://github.com/as-ajitsingh/herdr-antigravity-status.git ~/.config/herdr-app/mods/antigravity-status
cd ~/.config/herdr-app/mods/antigravity-status
npm install --production
```

---

## Configuration

In your Herdr layout configuration (e.g. `~/.config/herdr-app/layouts/main-custom.json`), set the `"status"` block content to use the mod:

```json
{
  "id": "status",
  "type": "block",
  "size": {
    "px": 28
  },
  "content": {
    "mod": "antigravity-status"
  }
}
```

> **Note:** If installed via npm, both `"mod": "herdr-antigravity-status"` and `"mod": "antigravity-status"` are supported.

---

## License

MIT
