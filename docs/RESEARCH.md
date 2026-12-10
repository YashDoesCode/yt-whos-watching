# Research & Architecture Proposal: `yt-whos-watching`

> **Status:** Complete & Verified in Live Browser (2026-12-11). Official documentation audit (11/11 `200 OK`), TV UI research, live YouTube account/channel switching spike, and architecture proposal are all documented below.

---

## 1. Official Documentation Audit & Rule Citations

All 11 reference URLs were verified live (`HTTP 200` via `curl`) on 2026-12-11:

| Topic | Official URL | Status | Rule / Principle Applied |
|---|---|---|---|
| Chrome Extensions Overview | https://developer.chrome.com/docs/extensions/develop | `200 OK` | Manifest V3 architecture: ephemeral service worker + isolated/main content scripts. |
| Manifest Reference | https://developer.chrome.com/docs/extensions/reference/manifest | `200 OK` | Declare `"manifest_version": 3` and minimal `host_permissions` (`*://www.youtube.com/*`). |
| Content Scripts | https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts | `200 OK` | Use `"run_at": "document_start"` for instant overlay; isolate DOM/storage in `"ISOLATED"` world and read page globals only from `"MAIN"` world via `window.postMessage`. |
| Storage API | https://developer.chrome.com/docs/extensions/reference/api/storage | `200 OK` | Default `chrome.storage.local` quota is 10 MB (no `unlimitedStorage` needed for display-only metadata); use `chrome.storage.session` for ephemeral per-tab state and one-time bypass tokens. |
| webNavigation API | https://developer.chrome.com/docs/extensions/reference/api/webNavigation | `200 OK` | Use `chrome.webNavigation.onCommitted` (`transitionType`, `transitionQualifiers`, `frameId === 0`) to distinguish top-level new-tab loads from subframes (`auto_subframe`) and reloads (`reload`). |
| Chrome Web Store Policies | https://developer.chrome.com/docs/webstore/program-policies | `200 OK` | **Single Purpose** & **Limited Use**: request only narrowest permissions; never collect/transmit browsing history, cookies, or credentials. |
| YouTube Branding Guidelines | https://developers.google.com/youtube/terms/branding-guidelines | `200 OK` | **Do not use official YouTube logo or play-button wordmark artwork**; use plain text or an original mark. |
| Android TV Design | https://developer.android.com/design/ui/tv | `200 OK` | 10-foot UI single-focus rule, `1.05x–1.10x` focus scale, high-contrast focus ring + elevation. |
| Apple tvOS HIG | https://developer.apple.com/design/human-interface-guidelines/designing-for-tvos | `200 OK` | Separate focus from selection; predictable directional navigation; adequate padding so scaled items never clip. |
| Material Motion (M3) | https://m3.material.io/styles/motion/overview | `200 OK` (GET) | Emphasized Decelerate `cubic-bezier(0.05, 0.7, 0.1, 1)` for entrances; Emphasized Accelerate `cubic-bezier(0.3, 0, 0.8, 0.15)` for exits. |
| GitHub Pull Requests | https://docs.github.com/en/pull-requests | `200 OK` | Open PRs as Draft, follow branch protection, never force-push shared branches or bypass checks. |

---

## 2. Inspiration Research (YouTube TV Account Picker)

### Sources Credited
1. **User-supplied Google TV YouTube Account Picker screenshot** (`media_1796940281059_01599e32.jpg`): dark obsidian backdrop with subtle bottom-right magenta/violet ambient glow, centered top brand lockup, horizontal row of large circular avatars (`144px`–`168px` equivalent), account display name + `@handle` below, circular `+` ("Add account") action, and a pill-shaped secondary button ("Watch as guest") + settings gear below.
2. **Android TV Design Guidelines** (`developer.android.com/design/ui/tv`): 10-foot UI principles — single active focus target at all times, `1.05x–1.10x` focus scaling, high-contrast border/focus ring, and subtle elevation lift.
3. **Apple tvOS Human Interface Guidelines** (`developer.apple.com/design/human-interface-guidelines/designing-for-tvos`): Focus vs. selection separation, predictable spatial D-pad traversal, and safe-margin spacing to prevent scaled avatars from clipping.
4. **Material Design 3 Motion** (`m3.material.io/styles/motion/overview`): Emphasized easing curves and 50 ms duration ladder (`150–250ms` for focus shifts, `250–400ms` for surface entrances/exits).

### Extracted Visual & Motion Characteristics
- **Layout:** Full-viewport centered stack (`100vw × 100vh`) with generous breathing room; horizontal row of circular avatars (`144px` desktop diameter, `36px–40px` gap) wrapping gracefully or scrolling horizontally when >6 accounts are present.
- **Focus Scaling:** Unfocused avatars sit at `scale(1)` with muted label opacity (`0.72`); focused avatar scales to `scale(1.12)` with a crisp `3px` high-contrast ring, soft ambient glow, and full-opacity label (`1.0`).
- **Background Treatment:** Deep obsidian `#0A0A0C` with a subtle radial vignette/ambient glow (`rgba(168, 36, 128, 0.14)`) so avatars remain the visual hero.
- **Typography:** Clean geometric sans-serif (`system-ui` / `Roboto` / `Inter` stack); `28px` title (`"Who's watching?"`), `16px` Medium account name, `13px` muted `@handle`.
- **Animation Timing (60 fps compositor-only):**
  - **Entrance:** Backdrop fade (`220ms`, `cubic-bezier(0.05, 0.7, 0.1, 1)`), header fade-up (`240ms`), avatars staggered at `35ms` intervals (`280ms`, `cubic-bezier(0.05, 0.7, 0.1, 1)`).
  - **Focus Move:** `180ms`, `cubic-bezier(0.2, 0, 0, 1)` (`transform` + `opacity` only).
  - **Select & Exit:** Selected avatar pulse (`140ms`), non-selected fade (`160ms`), full-overlay dissolve (`260ms`, `cubic-bezier(0.3, 0, 0.8, 0.15)`).

---

## 3. Feasibility Spike: YouTube Account & Brand Channel Switching

> **Verification Status:** **PROVEN IN LIVE SIGNED-IN BROWSER** on `https://www.youtube.com` (2026-12-11). All endpoints and query parameters below are **`UNOFFICIAL`** internal YouTube/Google web interfaces. No cookies, `SAPISID`, OAuth tokens, or personal emails were read, stored, or logged.

### a) Listing Accounts & Brand Channels (`UNOFFICIAL`)
Two internal InnerTube `POST` endpoints were observed in `https://www.youtube.com`:

1. **Account Menu Preload (`POST https://www.youtube.com/youtubei/v1/account/account_menu?prettyPrint=false`):**
   - Triggered when opening the top-right account menu (HTTP `200`, `application/json`).
   - Preloads the Accounts submenu (`multiPageMenuRenderer`, `activeAccountHeaderRenderer`, `multiPageMenuSectionRenderer`, `compactLinkRenderer`, etc.) so clicking **"Switch account"** fires **0 additional requests**.
   - `responseContext.mainAppWebResponseContext` exposes `datasyncId` (`<page_id>||<gaia_id>`) and `loggedOut: false`.
   - `activeAccountHeaderRenderer` exposes `accountName.simpleText` and `accountPhoto.thumbnails[{url, width, height}]`.
2. **Channel Switcher List (`POST https://www.youtube.com/youtubei/v1/account/accounts_list?prettyPrint=false`):**
   - Triggered on `https://www.youtube.com/account` / `/channel_switcher` (HTTP `200`, `application/json`).
   - Returns `actions[0].updateChannelSwitcherPageAction.page.channelSwitcherPageRenderer.contents[]` containing `accountItemRenderer` entries (`accountName.simpleText`, `accountPhoto.thumbnails[{url, ...}]`, plus channel handle/selection metadata).
3. **DOM Representation (`ytd-account-section-list-renderer`):**
   - Contains `ytd-google-account-header-renderer` and `ytd-account-item-section-renderer` with one `ytd-account-item-renderer` per channel (`<tp-yt-paper-icon-item role="option">`), exposing avatar `<img>`, `#channel-title`, `@handle`, and a visible checkmark `<yt-icon>` on the currently active channel.
   - Footer links (`ytd-compact-link-renderer`): `"View all channels"` (`href="/channel_switcher"`), `"Add account"` (`href="https://accounts.google.com/AddSession?..."`), `"Sign out"` (`href="/logout"`).

### b) Switching Brand Channels Under One Google Account (`UNOFFICIAL`)
Clicking a channel in the Accounts submenu (`feature=masthead_switcher`) triggers a top-level **`GET`** navigation to `/signin`, which commits the switch and redirects to `next`:

- **Brand Account channel:**
  ```text
  GET https://www.youtube.com/signin?action_handle_signin=true&authuser=<AUTHUSER_INDEX>&pageid=<PAGE_ID>&next=<URL-encoded target>&feature=masthead_switcher&skip_identity_prompt=true
  ```
- **Primary Google account channel (`pageid` omitted):**
  ```text
  GET https://www.youtube.com/signin?action_handle_signin=true&authuser=<AUTHUSER_INDEX>&next=<URL-encoded target>&feature=masthead_switcher&skip_identity_prompt=true
  ```
- **Verified:** Switching across multiple channels under the signed-in Google account updated the active avatar, `ytd-active-account-header-renderer`, visible checkmark `<yt-icon>`, and `myaccount.google.com` `/u/<AUTHUSER_INDEX>/b/<PAGE_ID>/` links.

### c) Switching Between Separate Google Accounts (`authuser`) (`UNOFFICIAL`)
- **Coverage Gap (NOT TESTED):** Only **one** Google account (`authuser=0`) was signed into the test browser session, so **`authuser=1+` (switching to a second Google account) was NOT tested**. This **must be added to the Prompt 2 manual test checklist** and verified with a second signed-in Google account.
- **Observed multi-login signals:** Every `/signin` switch URL includes `authuser=<AUTHUSER_INDEX>` and `myaccount.google.com` links use `/u/<AUTHUSER_INDEX>/`. Changing `authuser=<index>` targets the corresponding signed-in Google session in multi-login browsers, while `"Add account"` navigates to:
  `https://accounts.google.com/AddSession?continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26app%3Ddesktop%26hl%3Den%26next%3D%252F&hl=en&passive=false&service=youtube&uilel=0`
  *(Note: YouTube's built-in "Add account" link hardcodes `next=%2F`; the extension can substitute the encoded current watch URL into `next` if desired.)*

### d) Returning to a Target Video URL (`v=` and `t=`) (`UNOFFICIAL`)
- **Verified live on `https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s`:**
  - Switching channels passed `next=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ%26t%3D42s` to `/signin`.
  - YouTube redirected back to **`https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s`** (`HTTP 200`), preserving both `v=dQw4w9WgXcQ` and `t=42s`, and playback resumed from `t=42s`.

### How This Could Break
- **InnerTube / `/signin` schema drift:** YouTube may rename `account_menu` / `accounts_list` JSON keys or change `/signin` query parameters (`action_handle_signin`, `pageid`, `skip_identity_prompt`) without notice.
- **`authuser` index shift:** Adding or signing out of Google accounts in the browser can shift `authuser` indices.
- **Cross-account redirect stripping:** `accounts.google.com/AddSession` or `AccountChooser` may normalize or drop parameters if `continue`/`next` is not double-encoded properly.
- **Autoplay race:** If YouTube's Polymer app initializes before the overlay mounts, audio/video may play briefly unless `<video>`/`<audio>` elements are paused/muted at `document_start`.

---

## 4. Architecture Proposal & Comparison

### Recommended Architecture: In-Page `document_start` Overlay + Service Worker Tab Tracker

1. **Background Service Worker (`chrome.webNavigation` + `chrome.storage.session`):**
   - Listens to `chrome.webNavigation.onCommitted` for `frameId === 0` on `*://www.youtube.com/*` (ignoring `auto_subframe`, `manual_subframe`, and non-YouTube origins).
   - Tracks seen YouTube tab IDs in `chrome.storage.session` (cleared on `chrome.tabs.onRemoved`).
   - Checks for a one-time switch-bypass token in `chrome.storage.session` so post-switch reloads never re-trigger the picker.
2. **Isolated Content Script (`run_at: "document_start"`, `world: "ISOLATED"`):**
   - Queries the service worker (or checks `chrome.storage.session` / fast message) and immediately mounts a Shadow DOM full-screen overlay (`z-index: 2147483647`) before first paint.
   - Attaches a `MutationObserver` to pause and mute any `<video>`/`<audio>` element created while the overlay is open.
   - Renders the picker instantly (<150 ms) from `chrome.storage.local` cached display metadata (`name`, `handle`, `avatarUrl`, `isSelected`).
3. **Page-Context Script (`world: "MAIN"`):**
   - Reads the live account/channel list using YouTube's own page context and sends sanitized display metadata to the isolated content script via `window.postMessage` (origin-checked).
   - Updates `chrome.storage.local` cache and live DOM if the account list changed.
4. **Switch-Then-Redirect Flow:**
   - **Already active account:** Dismiss overlay immediately with zero reload; unmute/resume page.
   - **Different channel/account:** Store one-time bypass token in `chrome.storage.session`, trigger YouTube's switch flow, and land on the original URL (`v=`, `t=`, `list=` preserved).

### Alternative Considered: Redirect to Extension Page (`chrome-extension://<id>/picker.html`)
- **Pros:** Full extension API access directly in the picker page; zero CSS/DOM interference from YouTube.
- **Cons:** Causes a visible URL bar flash (`youtube.com` → `chrome-extension://...` → `youtube.com`), adds extra browser history entries (breaking the Back button), prevents seamless dissolve-into-the-page exit animation, and cannot directly pause/mute an already-loading YouTube tab without re-navigating.
- **Recommendation:** **In-Page `document_start` Overlay** — faster perceived load (<150 ms), clean URL bar, intact Back history, and seamless TV-style dissolve into the target video.

### Top 3 Risks
1. **Unofficial YouTube switching APIs** could change or require live verification across both Brand Channels and multi-Google `authuser` sessions.
2. **Media autoplay race condition** at `document_start` if YouTube creates or resumes `<video>` elements before the overlay dismisses.
3. **Redirect/reload loop** if a post-switch navigation or Google auth redirect is misclassified as a fresh new-tab YouTube load.
