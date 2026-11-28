# herdr-antigravity-status

A native [Herdr](https://herdr.app) mod that displays live **Google Antigravity** AI model quotas and available usage percentages directly in Herdr's bottom status panel.

![Status Bar Pill](https://img.shields.io/badge/Herdr-Mod-6366f1)
![Antigravity](https://img.shields.io/badge/Google-Antigravity-4285F4)
![License](https://img.shields.io/badge/License-MIT-green)

---

## Features

- **⚡ Real-time Quota Progress Pill**: Displays a styled progress bar, percentage remaining, and model name (e.g. `[████████░ 95%] Flash`) on the bottom panel right beside commands palette.
- **Smart Color Cues**:
  - Green / Accent: Healthy (>40% remaining)
  - Yellow / Amber: Moderate (15%–40% remaining)
  - Red / Danger: Critical (<15% remaining)
- **Interactive Quotas Card**: Click the pill to toggle a popover showing quota breakdown for all available models along with exact reset countdowns.
- **Auto-Hide**: Automatically stays hidden when Antigravity is not active in the focused terminal.
- **Zero-Config & Self-Contained**: Auto-detects active Antigravity sessions via local loopback.

---

## Prerequisites

- [Herdr](https://herdr.app)
- Node.js (v18+) available in your PATH
- Active Google Antigravity session / CLI login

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

In your Herdr layout configuration (e.g. `~/.config/herdr-app/layouts/main-custom.json`), set the `"status"` block to reference the mod:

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

> **Note:** If installed via npm, you can use `"mod": "herdr-antigravity-status"` or `"mod": "antigravity-status"`. Both directory names are supported.

---

## License

MIT
