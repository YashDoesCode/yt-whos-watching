import { parseAccountMenuPayload } from "../shared/accounts.js";
import type { AccountProfile } from "../shared/types.js";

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

function readFallbackDomAccount(cfg: YtCfgLike): AccountProfile[] {
  const sessionIndexRaw = cfg.get?.("SESSION_INDEX");
  const authuser = typeof sessionIndexRaw === "number" ? sessionIndexRaw : Number(sessionIndexRaw ?? 0) || 0;
  const delegatedId = cfg.get?.("DELEGATED_SESSION_ID");
  const pageId = typeof delegatedId === "string" && delegatedId.length > 0 ? delegatedId : null;

  const avatarImg = document.querySelector<HTMLImageElement>(
    "ytd-topbar-menu-button-renderer #avatar-btn img#img, button#avatar-btn img"
  );
  const avatarUrl = avatarImg?.src ?? "";
  if (!avatarUrl && !pageId) return [];

  return [
    {
      id: `${authuser}:${pageId ?? "primary"}:Current`,
      name: "Current channel",
      handle: "",
      avatarUrl,
      authuser,
      pageId,
      isActive: true
    }
  ];
}

let inFlightFetch: Promise<void> | null = null;

async function fetchLiveAccounts(): Promise<void> {
  if (inFlightFetch) return inFlightFetch;
  inFlightFetch = (async () => {
    try {
      const cfg = await waitForYtCfg();
      if (!cfg) return;

      const loggedInFlag = cfg.get?.("LOGGED_IN");
      if (loggedInFlag === false) {
        postAccounts(false, [], true);
        return;
      }

      const context = cfg.get?.("INNERTUBE_CONTEXT");
      if (!context || typeof context !== "object") return;

      const sessionIndex = cfg.get?.("SESSION_INDEX");
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Origin": window.location.origin
      };
      if (typeof sessionIndex === "string" || typeof sessionIndex === "number") {
        headers["X-Goog-AuthUser"] = String(sessionIndex);
      }

      const res = await fetch("/youtubei/v1/account/account_menu?prettyPrint=false", {
        method: "POST",
        credentials: "same-origin",
        headers,
        body: JSON.stringify({ context })
      });

      if (res.ok) {
        const json = (await res.json()) as unknown;
        const parsed = parseAccountMenuPayload(json);
        if (!parsed.loggedIn) {
          postAccounts(false, [], true);
          return;
        }
        postAccounts(true, parsed.accounts, true);
        return;
      }

      // account_menu can return 401/403 when called without SAPISIDHASH; if LOGGED_IN is true,
      // do not falsely report signed-out—provide DOM fallback if available without wiping cache.
      if (loggedInFlag === true) {
        const fallback = readFallbackDomAccount(cfg);
        if (fallback.length > 0) {
          postAccounts(true, fallback, false);
        }
      }
    } catch {
      // Silent fail: do not clear valid cache or invent signed-out state on network error.
    } finally {
      inFlightFetch = null;
    }
  })();
  return inFlightFetch;
}

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data as { source?: string; type?: string } | null;
  if (data?.source === CONTENT_SOURCE && data.type === "YT_WW_REQUEST_ACCOUNTS") {
    void fetchLiveAccounts();
  }
});

// Announce readiness for content scripts that ran at document_start, and fetch proactively.
window.postMessage(
  { source: MESSAGE_SOURCE, type: "YT_WW_PAGE_READY" },
  window.location.origin
);
void fetchLiveAccounts();
