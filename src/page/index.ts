import {
  computeYouTubeAuthHeader,
  mergeAccountLists,
  parseAccountMenuPayload,
  parseAccountSwitcherText,
  parseChannelSwitcherHtml
} from "../shared/accounts.js";
import type { AccountProfile } from "../shared/types.js";
import { isAllowedYouTubeOrigin, isAuthIntermediateUrl } from "../shared/url.js";

interface YtCfgLike {
  get?: (key: string) => unknown;
}

interface YtPlayerLike extends HTMLElement {
  pauseVideo?: () => void;
  mute?: () => void;
  stopVideo?: () => void;
}

declare global {
  interface Window {
    ytcfg?: YtCfgLike;
    __ytWwPatched?: boolean;
  }
}

const MESSAGE_SOURCE = "yt-whos-watching-page";
const CONTENT_SOURCE = "yt-whos-watching-content";
const YTCFG_WAIT_TIMEOUT_MS = 4000;
const YTCFG_POLL_MS = 50;

// --- MAIN-WORLD MEDIA PLAYBACK BLOCKER ---
// Runs synchronously at document_start so YouTube's player cannot start playing
// audio or video frames while the "Who's watching?" overlay is active.
let mediaBlocked =
  window.top === window.self &&
  isAllowedYouTubeOrigin(window.location.origin) &&
  !isAuthIntermediateUrl(window.location.href);

const originalMediaState = new WeakMap<HTMLMediaElement, { muted: boolean; volume: number }>();
let playerGuardInterval: number | null = null;

function freezeMediaElement(el: HTMLMediaElement): void {
  if (!originalMediaState.has(el)) {
    originalMediaState.set(el, { muted: el.muted, volume: el.volume });
  }
  el.autoplay = false;
  el.muted = true;
  el.volume = 0;
  try {
    if (!el.paused) {
      el.pause();
    }
  } catch {
    // Ignore media pause errors on detached elements.
  }
}

function freezeYouTubePlayer(): void {
  if (!mediaBlocked) return;
  document.querySelectorAll<HTMLMediaElement>("video, audio").forEach(freezeMediaElement);
  const player = document.getElementById("movie_player") as YtPlayerLike | null;
  if (player && typeof player.pauseVideo === "function") {
    try {
      player.pauseVideo();
    } catch {
      // Ignore if player API not initialized yet.
    }
  }
}

function setMediaBlocked(blocked: boolean): void {
  mediaBlocked = blocked;
  if (blocked) {
    freezeYouTubePlayer();
    if (playerGuardInterval === null) {
      playerGuardInterval = window.setInterval(freezeYouTubePlayer, 150);
    }
  } else {
    if (playerGuardInterval !== null) {
      window.clearInterval(playerGuardInterval);
      playerGuardInterval = null;
    }
    document.querySelectorAll<HTMLMediaElement>("video, audio").forEach((el) => {
      const prev = originalMediaState.get(el);
      if (prev !== undefined) {
        el.muted = prev.muted;
        el.volume = prev.volume;
        originalMediaState.delete(el);
      }
    });
  }
}

if (!window.__ytWwPatched && isAllowedYouTubeOrigin(window.location.origin)) {
  window.__ytWwPatched = true;
  const nativePlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function patchedPlay(this: HTMLMediaElement): Promise<void> {
    if (mediaBlocked) {
      freezeMediaElement(this);
      return Promise.resolve();
    }
    return nativePlay.call(this);
  };

  if (mediaBlocked) {
    playerGuardInterval = window.setInterval(freezeYouTubePlayer, 150);
    // Safety release ONLY if content script never mounted the overlay within 10s
    window.setTimeout(() => {
      if (mediaBlocked && !document.getElementById("yt-whos-watching-host")) {
        setMediaBlocked(false);
      }
    }, 10_000);
  }
}

// --- ACCOUNT DETECTION ---
function postAccounts(loggedIn: boolean, accounts: AccountProfile[], definitive = true): void {
  if (!isAllowedYouTubeOrigin(window.location.origin)) return;
  window.postMessage(
    {
      source: MESSAGE_SOURCE,
      type: "YT_WW_ACCOUNTS",
      loggedIn,
      definitive,
      accounts
    },
    window.location.origin
  );
}

async function waitForYtCfg(): Promise<YtCfgLike | null> {
  const deadline = Date.now() + YTCFG_WAIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const cfg = window.ytcfg;
    if (cfg && typeof cfg.get === "function") {
      const hasContext = Boolean(cfg.get("INNERTUBE_CONTEXT"));
      const hasLoggedIn = typeof cfg.get("LOGGED_IN") === "boolean";
      if (hasContext || hasLoggedIn) {
        return cfg;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, YTCFG_POLL_MS));
  }
  return window.ytcfg && typeof window.ytcfg.get === "function" ? window.ytcfg : null;
}

async function fetchViaChannelSwitcher(): Promise<{ loggedIn: boolean; accounts: AccountProfile[] } | null> {
  try {
    const res = await fetch("/channel_switcher", {
      method: "GET",
      credentials: "include"
    });
    if (!res.ok) return null;
    const html = await res.text();
    const parsed = parseChannelSwitcherHtml(html);
    return parsed.accounts.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

async function fetchViaSwitcherEndpoint(cfg?: YtCfgLike | null): Promise<{ loggedIn: boolean; accounts: AccountProfile[] } | null> {
  try {
    const headers: Record<string, string> = {
      "X-Youtube-Client-Name": String(cfg?.get?.("INNERTUBE_CONTEXT_CLIENT_NAME") ?? "1")
    };
    const clientVersion = cfg?.get?.("INNERTUBE_CLIENT_VERSION");
    if (typeof clientVersion === "string" && clientVersion.length > 0) {
      headers["X-Youtube-Client-Version"] = clientVersion;
    }
    const res = await fetch("/getAccountSwitcherEndpoint", {
      method: "GET",
      credentials: "include",
      headers
    });
    if (!res.ok) return null;
    const text = await res.text();
    const parsed = parseAccountSwitcherText(text);
    return parsed.accounts.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function findMenuSwitcherActionUrl(data: unknown): string | null {
  let found: string | null = null;
  function visit(node: unknown): void {
    if (found || !node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const webMeta = obj.webCommandMetadata as { apiUrl?: string; url?: string } | undefined;
    if (typeof webMeta?.apiUrl === "string" && webMeta.apiUrl.includes("account")) {
      found = webMeta.apiUrl;
      return;
    }
    if (typeof webMeta?.url === "string" && webMeta.url.includes("getAccountSwitcherEndpoint")) {
      found = webMeta.url;
      return;
    }
    for (const val of Object.values(obj)) {
      if (val && typeof val === "object") visit(val);
    }
  }
  visit(data);
  return found;
}

async function fetchViaInnertube(cfgArg?: YtCfgLike | null): Promise<{ loggedIn: boolean; accounts: AccountProfile[] } | null> {
  const cfg = cfgArg ?? (await waitForYtCfg());
  if (!cfg) return null;

  const loggedInFlag = cfg.get?.("LOGGED_IN");
  if (loggedInFlag === false) {
    return { loggedIn: false, accounts: [] };
  }

  const context = cfg.get?.("INNERTUBE_CONTEXT");
  if (!context || typeof context !== "object") return null;

  const origin = window.location.origin;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Origin": origin,
    "X-Goog-AuthUser": String(cfg.get?.("SESSION_INDEX") ?? "0"),
    "X-Youtube-Client-Name": String(cfg.get?.("INNERTUBE_CONTEXT_CLIENT_NAME") ?? "1")
  };

  const clientVersion = cfg.get?.("INNERTUBE_CLIENT_VERSION");
  if (typeof clientVersion === "string" && clientVersion.length > 0) {
    headers["X-Youtube-Client-Version"] = clientVersion;
  }

  const visitorData = cfg.get?.("VISITOR_DATA");
  if (typeof visitorData === "string" && visitorData.length > 0) {
    headers["X-Goog-Visitor-Id"] = visitorData;
  }

  // NEVER attach X-Goog-PageId to accounts_list/account_menu so YouTube returns all channels
  const authHeader = await computeYouTubeAuthHeader(document.cookie, origin);
  if (authHeader) {
    headers.Authorization = authHeader;
  }

  let fallbackCandidate: { loggedIn: boolean; accounts: AccountProfile[] } | null = null;

  try {
    const res = await fetch("/youtubei/v1/account/accounts_list?prettyPrint=false", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({ context, callCircumstance: "SWITCHING_USERS" })
    });
    if (res.ok) {
      const json = (await res.json()) as unknown;
      const parsed = parseAccountMenuPayload(json);
      if (parsed.accounts.some((a) => !a.isFallback)) {
        return parsed;
      }
      if (parsed.accounts.length > 0) fallbackCandidate = parsed;
    }
  } catch {
    // Continue to account_menu fallback
  }

  try {
    const res = await fetch("/youtubei/v1/account/account_menu?prettyPrint=false", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({ context })
    });
    if (res.ok) {
      const json = (await res.json()) as unknown;
      const parsed = parseAccountMenuPayload(json);
      if (parsed.accounts.some((a) => !a.isFallback)) {
        return parsed;
      }
      if (!fallbackCandidate && parsed.accounts.length > 0) {
        fallbackCandidate = parsed;
      }
      const actionUrl = findMenuSwitcherActionUrl(json);
      if (actionUrl && actionUrl.startsWith("/")) {
        const subRes = await fetch(actionUrl, {
          method: actionUrl.includes("youtubei") ? "POST" : "GET",
          credentials: "include",
          headers,
          body: actionUrl.includes("youtubei") ? JSON.stringify({ context, callCircumstance: "SWITCHING_USERS" }) : undefined
        });
        if (subRes.ok) {
          const subText = await subRes.text();
          const subParsed = parseAccountSwitcherText(subText);
          if (subParsed.accounts.some((a) => !a.isFallback)) {
            return subParsed;
          }
        }
      }
    }
  } catch {
    // Fall through to fallbackCandidate if present
  }

  return fallbackCandidate;
}

let inFlightFetch: Promise<void> | null = null;

async function fetchLiveAccounts(): Promise<void> {
  if (!isAllowedYouTubeOrigin(window.location.origin)) return;
  if (inFlightFetch) return inFlightFetch;
  inFlightFetch = (async () => {
    try {
      const cfg = window.ytcfg && typeof window.ytcfg.get === "function" ? window.ytcfg : null;
      const [switcherHtmlRes, switcherEndpointRes] = await Promise.all([
        fetchViaChannelSwitcher(),
        fetchViaSwitcherEndpoint(cfg)
      ]);

      let merged = mergeAccountLists(
        switcherHtmlRes?.accounts ?? [],
        switcherEndpointRes?.accounts ?? []
      );

      // Run InnerTube if we still have 0 real (non-fallback) accounts or need ytcfg confirmation
      const hasReal = merged.some((a) => !a.isFallback);
      const innertubeRes = !hasReal ? await fetchViaInnertube(cfg) : null;
      if (innertubeRes && innertubeRes.accounts.length > 0) {
        merged = mergeAccountLists(merged, innertubeRes.accounts);
      }

      if (merged.length > 0) {
        postAccounts(true, merged, true);
        return;
      }

      if (innertubeRes && innertubeRes.loggedIn === false) {
        postAccounts(false, [], true);
      }
    } catch {
      // Silent fail: never wipe valid accounts or dismiss overlay on transient errors.
    } finally {
      inFlightFetch = null;
    }
  })();
  return inFlightFetch;
}

window.addEventListener("message", (event) => {
  if (
    event.source !== window ||
    !isAllowedYouTubeOrigin(event.origin) ||
    event.origin !== window.location.origin
  ) {
    return;
  }
  const data = event.data as { source?: string; type?: string; blocked?: boolean } | null;
  if (data?.source !== CONTENT_SOURCE) return;

  if (data.type === "YT_WW_REQUEST_ACCOUNTS") {
    void fetchLiveAccounts();
  } else if (data.type === "YT_WW_SET_MEDIA_BLOCK" && typeof data.blocked === "boolean") {
    setMediaBlocked(data.blocked);
  }
});

if (isAllowedYouTubeOrigin(window.location.origin)) {
  window.postMessage(
    { source: MESSAGE_SOURCE, type: "YT_WW_PAGE_READY" },
    window.location.origin
  );
  void fetchLiveAccounts();
}
