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
- **Interactive Quotas Card**: Click the pill to toggle a popover showing quota breakdown for all available models (Gemini Flash, Claude Sonnet, Opus, etc.) along with exact reset countdowns.
- **Auto-Hide**: Automatically stays hidden when Antigravity is not active or running.
- **Zero-Config & Self-Contained**: Bundles `antigravity-usage` locally. Auto-detects active Antigravity sessions via local loopback.

---

## Installation

### Option 1: Drop into Herdr Mods
Clone or copy this folder directly into your Herdr mods directory:

```bash
git clone https://github.com/as-ajitsingh/herdr-antigravity-status.git ~/.config/herdr-app/mods/antigravity-status
cd ~/.config/herdr-app/mods/antigravity-status
npm install --production
```

### Option 2: Enable in Your Herdr Layout
In your layout configuration (e.g. `~/.config/herdr-app/layouts/main-custom.json`), set the `"status"` block to use `antigravity-status`:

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

Herdr will instantly live-reload with your updated status bar.

---

## License

MIT
