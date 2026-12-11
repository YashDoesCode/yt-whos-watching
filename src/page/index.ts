import {
  computeYouTubeAuthHeader,
  mergeAccountLists,
  parseAccountMenuPayload,
  parseAccountSwitcherText,
  parseChannelSwitcherHtml
} from "../shared/accounts.js";
import type { AccountProfile, SourceDiagnostic } from "../shared/types.js";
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
    window.setTimeout(() => {
      if (mediaBlocked && !document.getElementById("yt-whos-watching-host")) {
        setMediaBlocked(false);
      }
    }, 10_000);
  }
}

// --- ACCOUNT DETECTION ---
function postAccounts(
  loggedIn: boolean,
  accounts: AccountProfile[],
  sourceStatus: Record<string, SourceDiagnostic>,
  definitive = true
): void {
  if (!isAllowedYouTubeOrigin(window.location.origin)) return;
  window.postMessage(
    {
      source: MESSAGE_SOURCE,
      type: "YT_WW_ACCOUNTS",
      loggedIn,
      definitive,
      accounts,
      sourceStatus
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

/** Clones INNERTUBE_CONTEXT and strips Brand Account delegation fields so accounts_list returns ALL accounts. */
function buildUnscopedContext(rawContext: unknown): Record<string, unknown> {
  try {
    const cloned = JSON.parse(JSON.stringify(rawContext)) as Record<string, unknown>;
    if (cloned.user && typeof cloned.user === "object") {
      const userObj = cloned.user as Record<string, unknown>;
      delete userObj.onBehalfOfUser;
      delete userObj.delegationContext;
    }
    return cloned;
  } catch {
    return rawContext as Record<string, unknown>;
  }
}

async function fetchViaChannelSwitcher(
  authuser?: number
): Promise<{ accounts: AccountProfile[]; diag: SourceDiagnostic; redirectedToSignIn?: boolean }> {
  const url =
    typeof authuser === "number" ? `/channel_switcher?authuser=${authuser}` : "/channel_switcher";
  try {
    const res = await fetch(url, {
      method: "GET",
      credentials: "include"
    });
    if (res.redirected && res.url.includes("accounts.google.com")) {
      return {
        accounts: [],
        diag: { ok: false, count: 0, detail: "redirected to sign-in" },
        redirectedToSignIn: true
      };
    }
    if (!res.ok) {
      return { accounts: [], diag: { ok: false, count: 0, detail: `HTTP ${res.status}` } };
    }
    const html = await res.text();
    const parsed = parseChannelSwitcherHtml(html, authuser ?? 0);
    return {
      accounts: parsed.accounts,
      diag: { ok: true, count: parsed.accounts.length, detail: `HTTP ${res.status}` }
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : "failed";
    return { accounts: [], diag: { ok: false, count: 0, detail } };
  }
}

async function fetchViaSwitcherEndpoint(
  cfg?: YtCfgLike | null
): Promise<{ accounts: AccountProfile[]; diag: SourceDiagnostic }> {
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
    if (!res.ok) {
      return { accounts: [], diag: { ok: false, count: 0, detail: `HTTP ${res.status}` } };
    }
    const text = await res.text();
    const parsed = parseAccountSwitcherText(text);
    return {
      accounts: parsed.accounts,
      diag: { ok: true, count: parsed.accounts.length, detail: `HTTP ${res.status}` }
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : "failed";
    return { accounts: [], diag: { ok: false, count: 0, detail } };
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
    if (
      typeof webMeta?.apiUrl === "string" &&
      (webMeta.apiUrl.includes("accounts_list") || webMeta.apiUrl.includes("getAccountSwitcher"))
    ) {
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

async function fetchViaInnertube(
  cfgArg?: YtCfgLike | null
): Promise<{
  loggedIn: boolean;
  accounts: AccountProfile[];
  sourceStatus: Record<string, SourceDiagnostic>;
  cfg: YtCfgLike | null;
}> {
  const sourceStatus: Record<string, SourceDiagnostic> = {};
  const cfg = cfgArg ?? (await waitForYtCfg());
  if (!cfg) {
    sourceStatus.page_innertube = { ok: false, count: 0, detail: "ytcfg unavailable" };
    return { loggedIn: false, accounts: [], sourceStatus, cfg: null };
  }

  const loggedInFlag = cfg.get?.("LOGGED_IN");
  if (loggedInFlag === false) {
    sourceStatus.page_innertube = { ok: true, count: 0, detail: "LOGGED_IN=false" };
    return { loggedIn: false, accounts: [], sourceStatus, cfg };
  }

  const rawContext = cfg.get?.("INNERTUBE_CONTEXT");
  if (!rawContext || typeof rawContext !== "object") {
    sourceStatus.page_innertube = { ok: false, count: 0, detail: "no INNERTUBE_CONTEXT" };
    return { loggedIn: false, accounts: [], sourceStatus, cfg };
  }

  const context = buildUnscopedContext(rawContext);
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

  // NEVER attach X-Goog-PageId so YouTube returns ALL Google accounts & Brand Channels
  const authHeader = await computeYouTubeAuthHeader(document.cookie, origin);
  if (authHeader) {
    headers.Authorization = authHeader;
  }

  let accountsListResults: AccountProfile[] = [];
  let fallbackCandidate: AccountProfile[] = [];

  try {
    let res = await fetch("/youtubei/v1/account/accounts_list?prettyPrint=false", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({
        context,
        accountReadMask: {
          returnOwner: true,
          returnBrandAccounts: true,
          returnPersonaAccounts: true
        },
        callCircumstance: "SWITCHING_USERS"
      })
    });
    if (res.status === 400) {
      res = await fetch("/youtubei/v1/account/accounts_list?prettyPrint=false", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          context,
          callCircumstance: "SWITCHING_USERS"
        })
      });
    }
    if (res.ok) {
      const json = (await res.json()) as unknown;
      const parsed = parseAccountMenuPayload(json);
      const real = parsed.accounts.filter((a) => !a.isFallback);
      sourceStatus.page_accounts_list = {
        ok: true,
        count: real.length,
        detail: `HTTP ${res.status}`
      };
      if (real.length > 0) {
        accountsListResults = real;
      } else if (parsed.accounts.length > 0) {
        fallbackCandidate = parsed.accounts;
      }
    } else {
      sourceStatus.page_accounts_list = { ok: false, count: 0, detail: `HTTP ${res.status}` };
    }
  } catch (err) {
    sourceStatus.page_accounts_list = {
      ok: false,
      count: 0,
      detail: err instanceof Error ? err.message : "failed"
    };
  }

  if (accountsListResults.length === 0) {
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
        const real = parsed.accounts.filter((a) => !a.isFallback);
        sourceStatus.page_account_menu = {
          ok: true,
          count: parsed.accounts.length,
          detail: `HTTP ${res.status}`
        };
        if (real.length > 0) {
          accountsListResults = real;
        } else if (fallbackCandidate.length === 0 && parsed.accounts.length > 0) {
          fallbackCandidate = parsed.accounts;
        }
        const actionUrl = findMenuSwitcherActionUrl(json);
        if (accountsListResults.length === 0 && actionUrl && actionUrl.startsWith("/")) {
          const subRes = await fetch(actionUrl, {
            method: actionUrl.includes("youtubei") ? "POST" : "GET",
            credentials: "include",
            headers,
            body: actionUrl.includes("youtubei")
              ? JSON.stringify({
                  context,
                  accountReadMask: {
                    returnOwner: true,
                    returnBrandAccounts: true,
                    returnPersonaAccounts: true
                  },
                  callCircumstance: "SWITCHING_USERS"
                })
              : undefined
          });
          if (subRes.ok) {
            const subText = await subRes.text();
            const subParsed = parseAccountSwitcherText(subText);
            const subReal = subParsed.accounts.filter((a) => !a.isFallback);
            if (subReal.length > 0) {
              accountsListResults = subReal;
            }
          }
        }
      } else {
        sourceStatus.page_account_menu = { ok: false, count: 0, detail: `HTTP ${res.status}` };
      }
    } catch (err) {
      sourceStatus.page_account_menu = {
        ok: false,
        count: 0,
        detail: err instanceof Error ? err.message : "failed"
      };
    }
  }

  const finalAccounts = accountsListResults.length > 0 ? accountsListResults : fallbackCandidate;
  return { loggedIn: finalAccounts.length > 0, accounts: finalAccounts, sourceStatus, cfg };
}

/** Syncs isActive flags strictly against the current tab's live ytcfg session. */
function applyLiveActiveState(accounts: AccountProfile[], cfg: YtCfgLike | null): AccountProfile[] {
  if (!cfg || typeof cfg.get !== "function") return accounts;
  const rawIndex = cfg.get("SESSION_INDEX");
  const liveAuthuser =
    typeof rawIndex === "number"
      ? rawIndex
      : typeof rawIndex === "string" && /^\d+$/.test(rawIndex)
        ? Number(rawIndex)
        : null;
  const rawDelegated = cfg.get("DELEGATED_SESSION_ID");
  const livePageId =
    typeof rawDelegated === "string" && rawDelegated.trim().length > 0 ? rawDelegated.trim() : null;

  if (liveAuthuser === null) return accounts;

  const hasExactMatch = accounts.some(
    (a) => !a.isFallback && a.authuser === liveAuthuser && (a.pageId ?? null) === livePageId
  );
  if (!hasExactMatch) return accounts;

  return accounts.map((a) => ({
    ...a,
    isActive: !a.isFallback && a.authuser === liveAuthuser && (a.pageId ?? null) === livePageId
  }));
}

let inFlightFetch: Promise<void> | null = null;

async function fetchLiveAccounts(): Promise<void> {
  if (!isAllowedYouTubeOrigin(window.location.origin)) return;
  if (inFlightFetch) return inFlightFetch;
  inFlightFetch = (async () => {
    try {
      const initialCfg =
        window.ytcfg && typeof window.ytcfg.get === "function" ? window.ytcfg : null;
      const [switcherHtmlRes, switcherEndpointRes, innertubeRes] = await Promise.all([
        fetchViaChannelSwitcher(),
        fetchViaSwitcherEndpoint(initialCfg),
        fetchViaInnertube(initialCfg)
      ]);

      const sourceStatus: Record<string, SourceDiagnostic> = {
        page_channel_switcher: switcherHtmlRes.diag,
        page_switcher_endpoint: switcherEndpointRes.diag,
        ...innertubeRes.sourceStatus
      };

      let merged = mergeAccountLists(
        mergeAccountLists(innertubeRes.accounts, switcherHtmlRes.accounts),
        switcherEndpointRes.accounts
      );

      // Probe /channel_switcher?authuser=N for any additional authusers we know about
      const knownAuthusers = new Set<number>();
      for (const acc of merged) {
        if (!acc.isFallback) knownAuthusers.add(acc.authuser);
      }
      const liveIdx = innertubeRes.cfg?.get?.("SESSION_INDEX");
      if (typeof liveIdx === "string" && /^\d+$/.test(liveIdx)) {
        knownAuthusers.add(Number(liveIdx));
      } else if (typeof liveIdx === "number") {
        knownAuthusers.add(liveIdx);
      }
      knownAuthusers.delete(0);

      if (knownAuthusers.size > 0) {
        const extraResults = await Promise.all(
          Array.from(knownAuthusers).slice(0, 5).map((idx) => fetchViaChannelSwitcher(idx))
        );
        for (const extra of extraResults) {
          if (extra.accounts.length > 0) {
            merged = mergeAccountLists(merged, extra.accounts);
          }
        }
      } else if (merged.some((a) => !a.isFallback)) {
        // Capped sequential probe for additional signed-in Google sessions (authuser=1..3)
        const existingKeys = new Set(
          merged.map((a) => `${(a.email ?? "").toLowerCase()}|${a.name.toLowerCase()}|${a.pageId ?? "primary"}`)
        );
        for (let idx = 1; idx <= 3; idx++) {
          const probe = await fetchViaChannelSwitcher(idx);
          if (probe.redirectedToSignIn || probe.accounts.length === 0) {
            break;
          }
          const isDuplicateSet = probe.accounts.every((a) =>
            existingKeys.has(`${(a.email ?? "").toLowerCase()}|${a.name.toLowerCase()}|${a.pageId ?? "primary"}`)
          );
          if (isDuplicateSet) {
            break;
          }
          for (const a of probe.accounts) {
            existingKeys.add(`${(a.email ?? "").toLowerCase()}|${a.name.toLowerCase()}|${a.pageId ?? "primary"}`);
          }
          merged = mergeAccountLists(merged, probe.accounts);
        }
      }

      merged = applyLiveActiveState(merged, innertubeRes.cfg ?? initialCfg);

      if (merged.length > 0) {
        postAccounts(true, merged, sourceStatus, true);
        return;
      }

      if (innertubeRes.loggedIn === false) {
        postAccounts(false, [], sourceStatus, true);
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
