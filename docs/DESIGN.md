# Design & Motion Specification: `yt-whos-watching`

> **Source Alignment:** Grounded in [Android TV Design](https://developer.android.com/design/ui/tv), [Apple tvOS HIG](https://developer.apple.com/design/human-interface-guidelines/designing-for-tvos), [Material Motion M3](https://m3.material.io/styles/motion/overview), and [YouTube Branding Guidelines](https://developers.google.com/youtube/terms/branding-guidelines).

---

## 1. Visual Identity & Brand Compliance

- **No Official YouTube Artwork:** Per [YouTube Branding Guidelines](https://developers.google.com/youtube/terms/branding-guidelines), the picker **must not** include the official YouTube play-button icon or YouTube wordmark SVG. Instead, it uses clean typographic copy (`"Who's watching?"` + subtle `"YouTube"` text label or an original geometric badge).
- **Aesthetic Direction:** A calm, 10-foot dark theater canvas where circular profile avatars are the sole focal point—avoiding generic SaaS cards, borders around every tile, or cluttered chrome.

---

## 2. Design Tokens

### Color Palette
| Token | Hex / Value | Role |
|---|---|---|
| `--bg-canvas` | `#0A0A0C` | Primary full-screen backdrop |
| `--bg-glow` | `radial-gradient(circle at 78% 82%, rgba(186, 44, 125, 0.16), transparent 55%)` | Subtle TV-inspired ambient warmth |
| `--surface-tile` | `#18181D` | Secondary action / `+` avatar fill |
| `--text-primary` | `#F5F5F7` | Title & focused profile name |
| `--text-secondary` | `#9AA0A6` | `@handle` & keyboard hint copy |
| `--focus-ring` | `#FFFFFF` | High-contrast 3px focus ring |
| `--focus-glow` | `0 0 36px rgba(255, 255, 255, 0.22)` | Soft elevation glow on focused avatar |

### Typography
- **Font Family:** `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif`
- **Title (`"Who's watching?"`):** `28px`, weight `600`, letter-spacing `-0.02em`, line-height `1.2`
- **Profile Name:** `16px`, weight `500`, line-height `1.3` (max 1 line with ellipsis)
- **Profile Handle (`@handle`):** `13px`, weight `400`, color `var(--text-secondary)`
- **Secondary Action / Hint:** `13px`, weight `500`, color `var(--text-secondary)`

---

## 3. Layout & Spacing

```text
+-------------------------------------------------------------------+
|                                                      [Settings]   |
|                                                                   |
|                         Who's watching?                           |
|                    Choose a channel for YouTube                   |
|                                                                   |
|    (  A  )    (  B  )    (( C ))    (  D  )    (  E  )    ( + )   |
|     Name       Name       Name       Name       Name       Add    |
|    @handle    @handle    @handle    @handle    @handle   account  |
|                                                                   |
|                  [ Continue as <Current> (Esc) ]                  |
|                                                                   |
|         ← → Navigate   ·   Enter Select   ·   Esc Dismiss         |
+-------------------------------------------------------------------+
```

- **Avatar Diameter:** `136px` (desktop), `96px` on narrow viewports (`< 720px`).
- **Row Gap:** `36px` horizontal, `28px` vertical when wrapping.
- **Safe Padding:** `24px` vertical/horizontal padding around the row container so `scale(1.12)` never clips against edges or adjacent items (per Apple tvOS HIG).
- **Active Account Indicator:** Subtle `"Active"` pill or dot below the currently signed-in channel so the user knows which choice skips a reload.

---

## 4. Motion Choreography (60 fps Compositor-Only)

> **Rule:** Animate **only** `transform` and `opacity` (plus `backdrop-filter` on static overlay mount if profiling shows 0 dropped frames). Never animate `width`, `height`, `top`, `left`, or `margin`.

| Sequence | Target | Properties | Duration | Easing (M3 / TV) | Notes |
|---|---|---|---|---|---|
| **Entrance: Backdrop** | Overlay root | `opacity: 0 → 1` | `220ms` | `cubic-bezier(0.05, 0.7, 0.1, 1)` (M3 Emphasized Decelerate) | Immediate mount at `document_start` |
| **Entrance: Header** | Title + subtitle | `opacity: 0 → 1`, `transform: translateY(10px) → translateY(0)` | `240ms` | `cubic-bezier(0.05, 0.7, 0.1, 1)` | `40ms` delay |
| **Entrance: Avatars** | Each profile item | `opacity: 0 → 1`, `transform: scale(0.92) translateY(12px) → scale(1) translateY(0)` | `280ms` | `cubic-bezier(0.05, 0.7, 0.1, 1)` | Staggered `35ms` per item (`index * 35ms`, capped at `245ms`) |
| **Focus Move** | Focused avatar | `transform: scale(1) → scale(1.12)` | `180ms` | `cubic-bezier(0.2, 0, 0, 1)` (M3 Emphasized) | Ring & glow layer fades `opacity: 0 → 1` over `180ms` |
| **Select: Pulse** | Chosen avatar | `transform: scale(1.12) → scale(1.04) → scale(1.16)` | `180ms` | `cubic-bezier(0.2, 0, 0, 1)` | Siblings fade `opacity: 1 → 0.2` over `160ms` |
| **Exit: Dissolve** | Overlay root | `opacity: 1 → 0`, `transform: scale(1) → scale(1.02)` | `240ms` | `cubic-bezier(0.3, 0, 0.8, 0.15)` (M3 Emphasized Accelerate) | Reveals underlying YouTube page |

### `prefers-reduced-motion: reduce`
- Disable all `scale`, `translateY`, and stagger delays.
- Entrance and exit use a simple `120ms` `opacity` crossfade (`linear` / `ease`).
- Focus state uses an instant crisp `3px` white focus ring without scale animation.

---

## 5. Behaviour & Keyboard Map

### Trigger Rules
1. **Show** only on the **first** top-level `youtube.com` navigation in a new tab.
2. **Never re-prompt** after a channel/account switch reload (guarded by a one-time session token).
3. **Never prompt** on in-tab SPA navigations (clicking a video on the home feed, next video, search) or embedded YouTube `<iframe>`s on third-party sites.
4. **Already-active account:** Selecting the currently active channel dismisses the overlay immediately with **no page reload**.
5. **Settings toggle:** Users can disable the picker globally or restrict it to video links only.

### Keyboard Map
| Key | Action |
|---|---|
| `ArrowRight` / `ArrowLeft` | Move focus to next / previous profile (wraps at ends) |
| `ArrowDown` / `ArrowUp` | Move focus between profile row and secondary actions (`Continue as current` / `Settings`) |
| `Tab` / `Shift+Tab` | Standard sequential focus traversal across all interactive controls |
| `Home` / `End` | Jump focus to first / last profile |
| `Enter` / `Space` | Select focused profile or activate focused button |
| `Escape` | Dismiss immediately ("Continue as current") with zero reload |
