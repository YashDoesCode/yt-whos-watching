import {
  computeSapisidHash,
  extractSapisidFromCookie,
  parseAccountMenuPayload,
  parseAccountSwitcherText
} from "../shared/accounts.js";
import type { AccountProfile } from "../shared/types.js";
import { isAllowedYouTubeOrigin, isAuthIntermediateUrl } from "../shared/url.js";

interface YtCfgLike {
  get?: (key: string) => unknown;
}

interface YtPlayerLike extends HTMLElement {
  pauseVideo?: () => void;
  mute?: () => void;
}

declare global {
  interface Window {
    ytcfg?: YtCfgLike;
    __ytWwPatched?: boolean;
  }
}

const MESSAGE_SOURCE = "yt-whos-watching-page";
const CONTENT_SOURCE = "yt-whos-watching-content";
const YTCFG_WAIT_TIMEOUT_MS = 3500;
const YTCFG_POLL_MS = 50;

// --- MAIN-WORLD MEDIA PLAYBACK BLOCKER ---
// Runs synchronously at document_start so YouTube's player cannot start playing
// audio or video frames while the "Who's watching?" overlay is active.
let mediaBlocked =
  window.top === window.self &&
  isAllowedYouTubeOrigin(window.location.origin) &&
  !isAuthIntermediateUrl(window.location.href);

const originalMutedState = new WeakMap<HTMLMediaElement, boolean>();
let playerGuardInterval: number | null = null;

function freezeMediaElement(el: HTMLMediaElement): void {
  if (!originalMutedState.has(el)) {
    originalMutedState.set(el, el.muted);
  }
  el.autoplay = false;
  el.muted = true;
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
      playerGuardInterval = window.setInterval(freezeYouTubePlayer, 250);
    }
  } else {
    if (playerGuardInterval !== null) {
      window.clearInterval(playerGuardInterval);
      playerGuardInterval = null;
    }
    document.querySelectorAll<HTMLMediaElement>("video, audio").forEach((el) => {
      const prevMuted = originalMutedState.get(el);
      if (prevMuted !== undefined) {
        el.muted = prevMuted;
        originalMutedState.delete(el);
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
    playerGuardInterval = window.setInterval(freezeYouTubePlayer, 250);
    // Safety release: if content script never confirms overlay within 8s, release block
    window.setTimeout(() => {
      if (mediaBlocked && !document.getElementById("yt-whos-watching-host")) {
        setMediaBlocked(false);
      }
    }, 8000);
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

async function fetchViaSwitcherEndpoint(): Promise<{ loggedIn: boolean; accounts: AccountProfile[] } | null> {
  try {
    const res = await fetch("/getAccountSwitcherEndpoint", {
      method: "GET",
      credentials: "include"
    });
    if (!res.ok) return null;
    const text = await res.text();
    return parseAccountSwitcherText(text);
  } catch {
    return null;
  }
}

async function fetchViaInnertube(): Promise<{ loggedIn: boolean; accounts: AccountProfile[] } | null> {
  const cfg = await waitForYtCfg();
  if (!cfg) return null;

  const sapisid = extractSapisidFromCookie(document.cookie);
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

  if (sapisid) {
    headers.Authorization = await computeSapisidHash(sapisid, origin);
  }

  // Primary InnerTube switcher list endpoint (returns all accounts + brand channels)
  for (const endpoint of [
    "/youtubei/v1/account/accounts_list?prettyPrint=false",
    "/youtubei/v1/account/account_menu?prettyPrint=false"
  ]) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          context,
          accountReadMask: {
            returnOwner: true,
            returnBrandAccounts: true,
            returnPersonaAccounts: true
          }
        })
      });
      if (!res.ok) continue;
      const json = (await res.json()) as unknown;
      const parsed = parseAccountMenuPayload(json);
      if (parsed.accounts.length > 0 || !parsed.loggedIn) {
        return parsed;
      }
    } catch {
      // Try next fallback endpoint
    }
  }

  return null;
}

let inFlightFetch: Promise<void> | null = null;

async function fetchLiveAccounts(): Promise<void> {
  if (!isAllowedYouTubeOrigin(window.location.origin)) return;
  if (inFlightFetch) return inFlightFetch;
  inFlightFetch = (async () => {
    try {
      // 1. Fast path: /getAccountSwitcherEndpoint (works immediately at document_start, no ytcfg needed!)
      const switcherResult = await fetchViaSwitcherEndpoint();
      if (switcherResult && switcherResult.accounts.length > 0) {
        postAccounts(true, switcherResult.accounts, true);
        return;
      }

      // 2. Fallback: InnerTube accounts_list / account_menu
      const innertubeResult = await fetchViaInnertube();
      if (innertubeResult) {
        postAccounts(innertubeResult.loggedIn, innertubeResult.accounts, true);
        return;
      }

      if (switcherResult) {
        postAccounts(false, [], true);
      }
    } catch {
      // Silent fail: do not wipe valid cached accounts on transient network errors.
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
