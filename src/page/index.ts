import {
  computeSapisidHash,
  extractSapisidFromCookie,
  parseAccountMenuPayload
} from "../shared/accounts.js";
import type { AccountProfile } from "../shared/types.js";
import { isAllowedYouTubeOrigin } from "../shared/url.js";

interface YtCfgLike {
  get?: (key: string) => unknown;
}

declare global {
  interface Window {
    ytcfg?: YtCfgLike;
  }
}

const MESSAGE_SOURCE = "yt-whos-watching-page";
const CONTENT_SOURCE = "yt-whos-watching-content";
const YTCFG_WAIT_TIMEOUT_MS = 5000;
const YTCFG_POLL_MS = 50;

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

let inFlightFetch: Promise<void> | null = null;

async function fetchLiveAccounts(): Promise<void> {
  if (!isAllowedYouTubeOrigin(window.location.origin)) return;
  if (inFlightFetch) return inFlightFetch;
  inFlightFetch = (async () => {
    try {
      const cfg = await waitForYtCfg();
      if (!cfg) return;

      const sapisid = extractSapisidFromCookie(document.cookie);
      const loggedInFlag = cfg.get?.("LOGGED_IN");

      if (!sapisid && loggedInFlag === false) {
        postAccounts(false, [], true);
        return;
      }

      if (loggedInFlag === false) {
        postAccounts(false, [], true);
        return;
      }

      const context = cfg.get?.("INNERTUBE_CONTEXT");
      if (!context || typeof context !== "object") return;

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

      const res = await fetch("/youtubei/v1/account/account_menu?prettyPrint=false", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ context })
      });

      if (!res.ok) return;

      const json = (await res.json()) as unknown;
      const parsed = parseAccountMenuPayload(json);
      if (!parsed.loggedIn) {
        postAccounts(false, [], true);
        return;
      }
      postAccounts(true, parsed.accounts, true);
    } catch {
      // Silent fail: do not clear valid vault or invent signed-out state on network error.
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
  const data = event.data as { source?: string; type?: string } | null;
  if (data?.source === CONTENT_SOURCE && data.type === "YT_WW_REQUEST_ACCOUNTS") {
    void fetchLiveAccounts();
  }
});

if (isAllowedYouTubeOrigin(window.location.origin)) {
  window.postMessage(
    { source: MESSAGE_SOURCE, type: "YT_WW_PAGE_READY" },
    window.location.origin
  );
  void fetchLiveAccounts();
}
