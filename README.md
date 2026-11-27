# Universal Video Shortcut

A Chrome extension that adds **customizable keyboard shortcuts** to any `<video>` on any website — YouTube, Netflix, Vimeo, online courses, and everything else.

## Features

- **Fully customizable**: add, remove and rebind shortcuts, including modifier combos (Ctrl / Alt / Shift / ⌘).
- **Six shortcut types**, each with a user-defined value:

  | Type | Value | Description |
  | --- | --- | --- |
  | Seek forward | seconds | Jump forward by N seconds |
  | Seek backward | seconds | Jump backward by N seconds |
  | Speed up | step | Increase playback speed by a step (e.g. +0.25x) |
  | Slow down | step | Decrease playback speed by a step (e.g. −0.25x) |
  | Set speed | speed | Jump straight to a fixed speed (e.g. 1x, 1.5x) |
  | Hold to change speed | speed | Play at that speed only while the key is held (like YouTube's hold-Space for 2x). A short press can optionally toggle play/pause. |

- **On-screen feedback** (`+20s`, `1.5x`, …) on top of the video, toggleable.
- **Popup** to quickly enable/disable the extension and review the active shortcuts.
- Works in fullscreen, inside iframes and open shadow DOM.
- Never interferes with typing: shortcuts are ignored in text fields, and keys are passed through to the page when there is no video.
- Settings are synced across your Chrome profile (`chrome.storage.sync`).
- English / 한국어 UI.

## Default shortcuts

| Key | Action |
| --- | --- |
| `,` / `.` | Back / forward 20 seconds |
| `;` / `'` | Back / forward 40 seconds |
| `[` / `]` | Back / forward 80 seconds |
| `-` / `=` | Speed −0.25x / +0.25x |
| `\` | Reset to 1x |
| `Space` (hold) | 2x while held, back to the previous speed on release. A short tap toggles play/pause. |

All of these can be changed or removed from the settings page (click the extension icon → **Edit shortcuts**).

## Which video is controlled?

Shortcuts apply to every video that is currently playing. If nothing is playing, they apply to the largest visible video on the page.

## Installation

**[Install from Chrome Web Store](https://chromewebstore.google.com/detail/universal-video-shortcut/ihfdlbgmmodefmalflhochihemeckdge)**

### Load from source

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder.

## Project structure

```
manifest.json                  Manifest V3
_locales/{en,ko}/messages.json Translations
icons/                         Extension icons
src/shared/settings.js         Settings model, defaults, storage, key helpers
src/shared/ui.js               i18n + key-chip helpers for extension pages
src/shared/theme.css           Shared design tokens (light/dark)
src/content/content-script.js  Keyboard handling and video control
src/background/service-worker.js  Seeds defaults and opens settings on install
src/options/                   Shortcut editor
src/popup/                     Toolbar popup
```
