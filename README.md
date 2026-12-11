# yt-whos-watching

A lightweight Chromium Manifest V3 extension that brings the TV-style **"Who's watching?"** account & brand-channel picker to YouTube desktop when opening a new YouTube tab.

## Features
- **Instant overlay at `document_start`:** Covers the page and pauses/mutes media before autoplay starts, rendering immediately from `chrome.storage.local` cache.
- **Live channel & account discovery:** Reads your active Google account's brand channels (and `authuser` index) directly from YouTube's own page context—never reading cookies, `SAPISID`, OAuth tokens, or passwords.
- **URL preservation:** Switches via YouTube's `/signin` flow and lands back on your exact target URL (`v=`, `t=`, `list=`, etc.), with a one-time session bypass token so reloads never re-prompt.
- **TV-style 60 fps motion & keyboard navigation:** Compositor-only `transform` and `opacity` animations, `prefers-reduced-motion` support, and full D-pad/keyboard control.

## Keyboard Shortcuts
| Key | Action |
|---|---|
| `←` / `→` | Move focus between accounts |
| `↑` / `↓` or `Tab` | Move between account row and **Continue** / **Settings** |
| `Home` / `End` | Jump to first / last account |
| `Enter` / `Space` | Select focused account (no reload if already active) |
| `Esc` | Dismiss immediately ("Continue as current") |

## Load Unpacked (Chrome / Edge / Dia)
1. Install dev dependencies and build:
   ```bash
   pnpm install
   pnpm build
   ```
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder.
4. Open a new tab to `https://www.youtube.com` (or any `youtube.com/watch?v=...&t=...` link).

## Permissions Justification
| Permission | Why it is required |
|---|---|
| `storage` | Caches display-only account metadata (`name`, `handle`, `avatarUrl`, `authuser`, `pageId`) in `chrome.storage.local`, stores user settings, and tracks per-tab prompt/bypass state in `chrome.storage.session`. |
| `webNavigation` | Listens to top-level (`frameId === 0`) navigations to distinguish a new tab's first YouTube visit from embedded iframes or non-YouTube tabs. |
| `*://www.youtube.com/*`, `*://m.youtube.com/*` | Injects the `document_start` picker overlay and `MAIN`-world account-list helper exclusively on YouTube origins. |

## Docs
- [Research & Architecture](docs/RESEARCH.md)
- [Design & Motion Spec](docs/DESIGN.md)
- [Interactive Static Mock](docs/mock/index.html)
