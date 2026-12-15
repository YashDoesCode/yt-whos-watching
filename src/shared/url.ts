import type { AccountProfile } from "./types.js";

const YOUTUBE_HOSTS = new Set(["www.youtube.com", "m.youtube.com"]);
const ALLOWED_YOUTUBE_ORIGINS = new Set(["https://www.youtube.com", "https://m.youtube.com"]);
const AUTH_PATH_PREFIXES = ["/signin", "/logout", "/account", "/channel_switcher"];

/** Returns true only for trusted HTTPS YouTube origins. */
export function isAllowedYouTubeOrigin(origin: string): boolean {
  return ALLOWED_YOUTUBE_ORIGINS.has(origin);
}

/** Returns true if the URL is a top-level desktop/mobile YouTube page. */
export function isYouTubeMainUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      YOUTUBE_HOSTS.has(parsed.hostname)
    );
  } catch {
    return false;
  }
}

/** Returns true for auth/channel-switcher intermediate routes where we must never prompt. */
export function isAuthIntermediateUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return AUTH_PATH_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix));
  } catch {
    return false;
  }
}

/** Returns true if the URL points to a YouTube video (/watch or /shorts). */
export function isVideoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (!YOUTUBE_HOSTS.has(parsed.hostname)) return false;
    return (
      (parsed.pathname === "/watch" && parsed.searchParams.has("v")) ||
      parsed.pathname.startsWith("/shorts/") ||
      parsed.pathname.startsWith("/live/")
    );
  } catch {
    return false;
  }
}

/** Validates that rawSwitchUrl is strictly a YouTube /signin or Google AccountChooser/AddSession URL. */
export function isValidSwitchUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.hostname === "www.youtube.com" && parsed.pathname === "/signin") {
      return true;
    }
    if (parsed.hostname === "accounts.google.com") {
      const next = parsed.searchParams.get("continue") ?? parsed.searchParams.get("next") ?? "";
      return !next || next.startsWith("/") || isYouTubeMainUrl(next);
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Builds Google's AddSession URL for signed-out accounts so the user can sign back in
 * and return directly to targetUrl (preserving v=, t=, list=).
 */
export function buildAddSessionUrl(targetUrl: string): string {
  const safeTarget =
    isYouTubeMainUrl(targetUrl) && !isAuthIntermediateUrl(targetUrl)
      ? targetUrl
      : "https://www.youtube.com/";
  const addUrl = new URL("https://accounts.google.com/AddSession");
  addUrl.searchParams.set("service", "youtube");
  addUrl.searchParams.set("continue", safeTarget);
  return addUrl.toString();
}

/**
 * Builds the YouTube /signin or Google AccountChooser URL that switches to the selected
 * account/brand channel and redirects back to targetUrl preserving v=, t=, list=, etc.
 */
export function buildSwitchUrl(targetUrl: string, account: AccountProfile): string {
  const safeTarget =
    isYouTubeMainUrl(targetUrl) && !isAuthIntermediateUrl(targetUrl)
      ? targetUrl
      : "https://www.youtube.com/";

  if (account.signedOut && !account.isAddAccount) {
    return buildAddSessionUrl(safeTarget);
  }

  if (account.isAddAccount) {
    const continueUrl = new URL("https://www.youtube.com/signin");
    continueUrl.searchParams.set("action_handle_signin", "true");
    continueUrl.searchParams.set("app", "desktop");
    continueUrl.searchParams.set("next", safeTarget);

    const chooserUrl = new URL("https://accounts.google.com/AccountChooser");
    chooserUrl.searchParams.set("service", "youtube");
    chooserUrl.searchParams.set("uilel", "3");
    chooserUrl.searchParams.set("continue", continueUrl.toString());
    return chooserUrl.toString();
  }

  if (account.rawSwitchUrl && isValidSwitchUrl(account.rawSwitchUrl)) {
    const raw = new URL(account.rawSwitchUrl);
    if (raw.hostname === "www.youtube.com") {
      raw.searchParams.set("next", safeTarget);
      if (!raw.searchParams.has("app")) {
        raw.searchParams.set("app", "desktop");
      }
      return raw.toString();
    }
    if (raw.hostname === "accounts.google.com" && raw.searchParams.has("continue")) {
      const innerRaw = raw.searchParams.get("continue") ?? "";
      try {
        const inner = new URL(innerRaw);
        if (inner.hostname === "www.youtube.com" && inner.pathname === "/signin") {
          inner.searchParams.set("next", safeTarget);
          raw.searchParams.set("continue", inner.toString());
          return raw.toString();
        }
      } catch {
        // Fall through if continue is not a full URL
      }
      raw.searchParams.set("continue", safeTarget);
      return raw.toString();
    }
  }

  const origin = new URL(safeTarget).origin;
  const switchUrl = new URL("/signin", origin);
  switchUrl.searchParams.set("action_handle_signin", "true");
  switchUrl.searchParams.set("app", "desktop");
  switchUrl.searchParams.set("authuser", String(account.authuser));
  switchUrl.searchParams.set("pageid", account.pageId ? account.pageId : "none");
  switchUrl.searchParams.set("next", safeTarget);
  switchUrl.searchParams.set("feature", "masthead_switcher");
  switchUrl.searchParams.set("skip_identity_prompt", "true");
  return switchUrl.toString();
}
