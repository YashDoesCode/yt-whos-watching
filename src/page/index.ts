import {
  computeYouTubeAuthHeader,
  mergeAccountLists,
  parseAccountMenuPayload,
  parseAccountSwitcherText,
  parseChannelSwitcherHtml,
  sanitizeAvatarUrl
} from "../shared/accounts.js";
import type { AccountProfile, ManualProfileInput, SourceDiagnostic } from "../shared/types.js";
import { isAllowedYouTubeOrigin, isAuthIntermediateUrl } from "../shared/url.js";

interface YtCfgLike {
  get?: (key: string) => unknown;
}

interface YtPlayerLike extends HTMLElement {
  pauseVideo?: () => void;
  mute?: () => void;
  stopVideo?: () => void;
}

interface YtdAppLike extends HTMLElement {
  resolveCommand?: (cmd: unknown) => unknown;
  handleCommand?: (cmd: unknown) => unknown;
  fire?: (eventName: string, detail?: unknown) => void;
}

interface PolymerElementLike extends HTMLElement {
  data?: Record<string, unknown>;
  __data?: { data?: Record<string, unknown> };
  opened?: boolean;
  close?: () => void;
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

interface LiveEndpointEntry {
  profile: AccountProfile;
  endpoint: Record<string, unknown>;
}
let liveEndpoints: LiveEndpointEntry[] = [];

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
    if (el.currentTime > 0 && el.currentTime < 3) {
      el.currentTime = 0;
    }
  } catch {
    // Ignore media pause/seek errors on detached or unready elements.
  }
}

function freezeYouTubePlayer(): void {
  if (!mediaBlocked) return;
  document.querySelectorAll<HTMLMediaElement>("video, audio").forEach(freezeMediaElement);
  const player = document.getElementById("movie_player") as YtPlayerLike | null;
  if (player) {
    try {
      if (typeof player.pauseVideo === "function") player.pauseVideo();
      if (typeof player.mute === "function") player.mute();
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

// --- HELPERS ---
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normKey(s: string | undefined | null): string {
  return (s ?? "").trim().toLowerCase().replace(/^@/, "");
}

function getElementData(el: Element | null): Record<string, unknown> | undefined {
  if (!el) return undefined;
  const p = el as PolymerElementLike;
  return p.data ?? p.__data?.data;
}

async function waitForSelector<T extends Element>(
  selector: string,
  timeoutMs: number,
  root: ParentNode = document
): Promise<T | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = root.querySelector<T>(selector);
    if (found) return found;
    await sleep(80);
  }
  return root.querySelector<T>(selector);
}

// --- LIVE ENDPOINT INDEXING ---
function collectLiveEndpoints(data: unknown, defaultAuthuser = 0): void {
  if (!data || typeof data !== "object") return;
  const parsed = parseAccountMenuPayload(data, defaultAuthuser);
  if (parsed.accounts.length === 0) return;

  const byName = new Map<string, AccountProfile>();
  for (const acc of parsed.accounts) {
    if (!acc.isFallback) {
      byName.set(normKey(acc.name), acc);
    }
  }

  function visit(node: unknown): void {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const renderer = (
      obj.accountItemRenderer ??
      obj.channelSwitcherItemRenderer ??
      obj.channelListItemRenderer
    ) as Record<string, unknown> | undefined;
    if (renderer && typeof renderer === "object") {
      const endpoint = (renderer.serviceEndpoint ?? renderer.navigationEndpoint) as
        | Record<string, unknown>
        | undefined;
      if (endpoint && typeof endpoint === "object") {
        const nameField = (renderer.accountName ?? renderer.title) as
          | { simpleText?: string; runs?: Array<{ text?: string }> }
          | undefined;
        const name = normKey(
          nameField?.simpleText ??
            (Array.isArray(nameField?.runs) ? nameField.runs.map((r) => r.text ?? "").join("") : "")
        );
        const matched = byName.get(name);
        if (matched) {
          const existingIdx = liveEndpoints.findIndex((e) => e.profile.id === matched.id);
          if (existingIdx >= 0) {
            liveEndpoints[existingIdx] = { profile: matched, endpoint };
          } else {
            liveEndpoints.push({ profile: matched, endpoint });
          }
        }
      }
    }
    for (const val of Object.values(obj)) {
      if (val && typeof val === "object") visit(val);
    }
  }
  visit(data);
}

function findMatchingLiveEndpoint(target: AccountProfile): Record<string, unknown> | null {
  if (liveEndpoints.length === 0) return null;
  for (const entry of liveEndpoints) {
    if (entry.profile.id === target.id) return entry.endpoint;
    if (target.pageId && entry.profile.pageId === target.pageId) return entry.endpoint;
    if (target.channelId && entry.profile.channelId === target.channelId) return entry.endpoint;
  }
  const targetName = normKey(target.name);
  const targetHandle = normKey(target.handle);
  for (const entry of liveEndpoints) {
    if (targetHandle && normKey(entry.profile.handle) === targetHandle) return entry.endpoint;
    if (targetName && normKey(entry.profile.name) === targetName) return entry.endpoint;
  }
  return null;
}

// --- NATIVE YOUTUBE SWITCHER DOM BRIDGE (100% GENERALIZED FOR ALL BRAND & GOOGLE ACCOUNTS) ---
let domAutomationRunning = false;

function temporarilyUnlockBackgroundForAutomation(): () => void {
  const restored: Array<{ el: HTMLElement; prevInert: boolean }> = [];
  if (document.body) {
    for (const child of Array.from(document.body.children)) {
      if (child instanceof HTMLElement && child.id !== "yt-whos-watching-host" && child.inert) {
        restored.push({ el: child, prevInert: child.inert });
        child.inert = false;
      }
    }
  }
  const popup = document.querySelector<HTMLElement>("ytd-popup-container");
  const prevVis = popup?.style.visibility ?? "";
  const prevOp = popup?.style.opacity ?? "";
  if (popup) {
    popup.style.visibility = "hidden";
    popup.style.opacity = "0";
  }

  return () => {
    if (popup) {
      popup.style.visibility = prevVis;
      popup.style.opacity = prevOp;
    }
    for (const item of restored) {
      item.el.inert = item.prevInert;
    }
  };
}

function closeYouTubePopupMenu(): void {
  const dropdowns = document.querySelectorAll<PolymerElementLike>(
    "ytd-popup-container tp-yt-iron-dropdown"
  );
  dropdowns.forEach((dd) => {
    try {
      if (typeof dd.close === "function") {
        dd.close();
      } else if (dd.opened) {
        dd.opened = false;
      }
    } catch {
      // Ignore close errors
    }
  });
}

function findSwitchAccountMenuItem(popup: Element): HTMLElement | null {
  const items = Array.from(
    popup.querySelectorAll<HTMLElement>(
      "ytd-compact-link-renderer, ytd-menu-service-item-renderer, tp-yt-paper-item"
    )
  );
  // 1. Language-independent match via Polymer data (SWITCH_ACCOUNTS icon or accounts_list endpoint)
  for (const item of items) {
    const data = getElementData(item);
    if (data) {
      const json = JSON.stringify(data);
      if (
        json.includes('"SWITCH_ACCOUNTS"') ||
        json.includes("accounts_list") ||
        json.includes("getAccountSwitcherEndpoint") ||
        json.includes("SWITCHING_USERS")
      ) {
        return item.querySelector<HTMLElement>("a#endpoint, tp-yt-paper-item") ?? item;
      }
    }
  }
  // 2. Fallback text match
  for (const item of items) {
    const text = (item.textContent ?? "").trim().toLowerCase();
    if (text.includes("switch account") || text.includes("switch channel")) {
      return item.querySelector<HTMLElement>("a#endpoint, tp-yt-paper-item") ?? item;
    }
  }
  return null;
}

function extractAccountsFromRenderedSwitcherDom(popup: Element): Array<{
  profile: AccountProfile;
  element: HTMLElement;
}> {
  const extracted: Array<{ profile: AccountProfile; element: HTMLElement }> = [];
  const seen = new Set<string>();

  const itemEls = Array.from(popup.querySelectorAll<HTMLElement>("ytd-account-item-renderer"));
  for (const el of itemEls) {
    const sectionEl = el.closest("ytd-account-item-section-renderer");
    const sectionData = getElementData(sectionEl);
    const headerEmailFromDom =
      sectionEl?.querySelector<HTMLElement>("#email, ytd-google-account-header-renderer #email")
        ?.textContent?.trim() ?? "";

    const data = getElementData(el);
    let profile: AccountProfile | null = null;

    if (data) {
      const syntheticSection = sectionData
        ? { accountItemSectionRenderer: { header: sectionData.header, contents: [{ accountItemRenderer: data }] } }
        : { accountItemRenderer: data };
      const parsed = parseAccountMenuPayload(syntheticSection);
      profile = parsed.accounts[0] ?? null;
      if (profile && data.serviceEndpoint && typeof data.serviceEndpoint === "object") {
        const existingIdx = liveEndpoints.findIndex((e) => e.profile.id === profile!.id);
        const ep = data.serviceEndpoint as Record<string, unknown>;
        if (existingIdx >= 0) {
          liveEndpoints[existingIdx] = { profile, endpoint: ep };
        } else {
          liveEndpoints.push({ profile, endpoint: ep });
        }
      }
    }

    // Enrich or build directly from visible DOM nodes if Polymer .data was incomplete
    const domName =
      el.querySelector<HTMLElement>("#account-name, yt-formatted-string#account-name")?.textContent?.trim() ??
      "";
    const domHandle =
      el.querySelector<HTMLElement>("#channel-title, yt-formatted-string#channel-title")?.textContent?.trim() ??
      "";
    const domByline =
      el.querySelector<HTMLElement>("#secondary-text, yt-formatted-string#secondary-text")?.textContent?.trim() ??
      "";
    const domImg = el.querySelector<HTMLImageElement>("img#img, img")?.src ?? "";
    const domSelected =
      el.hasAttribute("selected") || Boolean(el.querySelector("yt-icon#check-icon, #check-icon[icon]"));

    if (!profile && domName) {
      profile = {
        id: `dom:${extracted.length}:${domName}`,
        name: domName,
        email: headerEmailFromDom || undefined,
        handle: domHandle || domByline || headerEmailFromDom,
        avatarUrl: sanitizeAvatarUrl(domImg),
        authuser: 0,
        pageId: null,
        isActive: domSelected,
        source: "auto"
      };
    } else if (profile) {
      profile = {
        ...profile,
        email: profile.email || headerEmailFromDom || undefined,
        handle: profile.handle || domHandle || domByline || headerEmailFromDom,
        avatarUrl: profile.avatarUrl || sanitizeAvatarUrl(domImg),
        isActive: profile.isActive || domSelected
      };
    }

    if (profile && !seen.has(profile.id)) {
      seen.add(profile.id);
      extracted.push({ profile, element: el });
    }
  }

  return extracted;
}

async function openYouTubeNativeSwitcherAndRead(): Promise<{
  items: Array<{ profile: AccountProfile; element: HTMLElement }>;
  diag: SourceDiagnostic;
  cleanup: () => void;
}> {
  const restoreLock = temporarilyUnlockBackgroundForAutomation();
  const cleanup = (): void => {
    closeYouTubePopupMenu();
    restoreLock();
  };

  try {
    const avatarBtn = await waitForSelector<HTMLElement>(
      "button#avatar-btn, ytd-topbar-menu-button-renderer #avatar-btn",
      6000
    );
    if (!avatarBtn) {
      return {
        items: [],
        diag: { ok: false, count: 0, detail: "avatar-btn not found" },
        cleanup
      };
    }

    const popup = await waitForSelector<HTMLElement>("ytd-popup-container", 3000);
    if (!popup) {
      return {
        items: [],
        diag: { ok: false, count: 0, detail: "popup-container not found" },
        cleanup
      };
    }

    // If switcher items are already rendered inside popup, reuse immediately
    let existingItems = extractAccountsFromRenderedSwitcherDom(popup);
    if (existingItems.length > 0) {
      return {
        items: existingItems,
        diag: { ok: true, count: existingItems.length, detail: "dom-cached" },
        cleanup
      };
    }

    // Step 1: Open top-right Account menu
    avatarBtn.click();

    // Step 2: Wait for "Switch account" menu item and click it
    const switchDeadline = Date.now() + 4000;
    let switchItem: HTMLElement | null = null;
    while (Date.now() < switchDeadline) {
      switchItem = findSwitchAccountMenuItem(popup);
      if (switchItem) break;
      await sleep(100);
    }

    if (!switchItem) {
      return {
        items: [],
        diag: { ok: false, count: 0, detail: "switch-account item not found" },
        cleanup
      };
    }

    switchItem.click();

    // Step 3: Wait for ytd-account-item-renderer elements to populate
    const listDeadline = Date.now() + 4500;
    while (Date.now() < listDeadline) {
      if (popup.querySelector("ytd-account-item-renderer")) {
        await sleep(300); // Allow all Google sections & Brand Accounts to finish rendering
        break;
      }
      await sleep(100);
    }

    existingItems = extractAccountsFromRenderedSwitcherDom(popup);
    return {
      items: existingItems,
      diag: {
        ok: existingItems.length > 0,
        count: existingItems.length,
        detail: existingItems.length > 0 ? "native-dom" : "0 items rendered"
      },
      cleanup
    };
  } catch (err) {
    return {
      items: [],
      diag: { ok: false, count: 0, detail: err instanceof Error ? err.message : "dom error" },
      cleanup
    };
  }
}

function findMatchingDomItem(
  items: Array<{ profile: AccountProfile; element: HTMLElement }>,
  target: AccountProfile
): { profile: AccountProfile; element: HTMLElement } | null {
  // 1. Exact ID or pageId or channelId
  for (const item of items) {
    if (item.profile.id === target.id) return item;
    if (target.pageId && item.profile.pageId === target.pageId) return item;
    if (target.channelId && item.profile.channelId === target.channelId) return item;
  }
  // 2. Exact normalized handle or display name (works for both Auto AND Manual profiles!)
  const tHandle = normKey(target.handle);
  const tName = normKey(target.name);
  const tEmail = normKey(target.email);
  for (const item of items) {
    if (tHandle && normKey(item.profile.handle) === tHandle) return item;
  }
  for (const item of items) {
    if (tName && normKey(item.profile.name) === tName) return item;
  }
  // 3. Fallback email + authuser
  if (tEmail) {
    for (const item of items) {
      if (normKey(item.profile.email) === tEmail && item.profile.authuser === target.authuser) {
        return item;
      }
    }
  }
  return null;
}

async function executeNativeYouTubeSwitch(
  account: AccountProfile,
  fallbackUrl: string
): Promise<void> {
  if (account.isAddAccount) {
    window.location.assign(fallbackUrl);
    return;
  }

  // Tier 1: Try live serviceEndpoint directly if ytd-app is ready
  const endpoint = findMatchingLiveEndpoint(account);
  const ytdApp = document.querySelector("ytd-app") as YtdAppLike | null;
  if (endpoint && ytdApp) {
    try {
      sessionStorage.clear();
    } catch {
      // ignore
    }
    try {
      if (typeof ytdApp.resolveCommand === "function") {
        ytdApp.resolveCommand(endpoint);
        // Wait briefly; if YouTube starts navigating, we're done; otherwise continue to Tier 2 DOM click
        await sleep(900);
      } else if (typeof ytdApp.handleCommand === "function") {
        ytdApp.handleCommand(endpoint);
        await sleep(900);
      }
    } catch {
      // Fall through to Tier 2
    }
  }

  // Tier 2 (100% Guaranteed): Open YouTube's own hidden switcher menu and click the REAL account row
  const { items, cleanup } = await openYouTubeNativeSwitcherAndRead();
  const matched = findMatchingDomItem(items, account);
  if (matched) {
    const clickable =
      matched.element.querySelector<HTMLElement>(
        "tp-yt-paper-icon-item, a#endpoint, #contentIcon"
      ) ?? matched.element;
    clickable.click();
    // Keep popup hidden while YouTube triggers its native reload/redirect
    await sleep(3000);
    cleanup();
    return;
  }

  cleanup();

  // Tier 3: Fallback URL navigation
  try {
    sessionStorage.clear();
  } catch {
    // ignore
  }
  window.location.assign(fallbackUrl);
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
    await sleep(YTCFG_POLL_MS);
  }
  return window.ytcfg && typeof window.ytcfg.get === "function" ? window.ytcfg : null;
}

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
): Promise<{ accounts: AccountProfile[]; diag: SourceDiagnostic }> {
  const url =
    typeof authuser === "number" ? `/channel_switcher?authuser=${authuser}` : "/channel_switcher";
  try {
    const res = await fetch(url, { method: "GET", credentials: "include" });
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
    return {
      accounts: [],
      diag: { ok: false, count: 0, detail: err instanceof Error ? err.message : "failed" }
    };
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
    try {
      const cleaned = text.trimStart().replace(/^\)\]\}'\n?/, "");
      if (cleaned) collectLiveEndpoints(JSON.parse(cleaned));
    } catch {
      // ignore
    }
    return {
      accounts: parsed.accounts,
      diag: { ok: true, count: parsed.accounts.length, detail: `HTTP ${res.status}` }
    };
  } catch (err) {
    return {
      accounts: [],
      diag: { ok: false, count: 0, detail: err instanceof Error ? err.message : "failed" }
    };
  }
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

  if (cfg.get?.("LOGGED_IN") === false) {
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
    "X-Youtube-Client-Name": String(cfg.get?.("INNERTUBE_CONTEXT_CLIENT_NAME") ?? "1"),
    "X-Youtube-Bootstrap-Logged-In": "true"
  };

  const clientVersion = cfg.get?.("INNERTUBE_CLIENT_VERSION");
  if (typeof clientVersion === "string" && clientVersion.length > 0) {
    headers["X-Youtube-Client-Version"] = clientVersion;
  }

  const visitorData = cfg.get?.("VISITOR_DATA");
  if (typeof visitorData === "string" && visitorData.length > 0) {
    headers["X-Goog-Visitor-Id"] = visitorData;
  }

  const authHeader = await computeYouTubeAuthHeader(document.cookie, origin);
  if (authHeader) {
    headers.Authorization = authHeader;
  }

  const apiKey = cfg.get?.("INNERTUBE_API_KEY");
  const keyParam =
    typeof apiKey === "string" && apiKey.length > 0 ? `key=${encodeURIComponent(apiKey)}&` : "";
  const accountsListUrl = `/youtubei/v1/account/accounts_list?${keyParam}prettyPrint=false`;

  let accountsListResults: AccountProfile[] = [];
  let fallbackCandidate: AccountProfile[] = [];

  const bodies = [
    JSON.stringify({ context }),
    JSON.stringify({ context, callCircumstance: "SWITCHING_USERS" })
  ];

  for (const body of bodies) {
    try {
      const res = await fetch(accountsListUrl, {
        method: "POST",
        credentials: "include",
        headers,
        body
      });
      if (res.ok) {
        const json = (await res.json()) as unknown;
        collectLiveEndpoints(json);
        const parsed = parseAccountMenuPayload(json);
        const real = parsed.accounts.filter((a) => !a.isFallback);
        sourceStatus.page_accounts_list = {
          ok: true,
          count: real.length,
          detail: `HTTP ${res.status} auth=${Boolean(authHeader)}`
        };
        if (real.length > 0) {
          accountsListResults = real;
          break;
        }
        if (parsed.accounts.length > 0) fallbackCandidate = parsed.accounts;
      } else {
        sourceStatus.page_accounts_list = {
          ok: false,
          count: 0,
          detail: `HTTP ${res.status} auth=${Boolean(authHeader)}`
        };
      }
    } catch (err) {
      sourceStatus.page_accounts_list = {
        ok: false,
        count: 0,
        detail: err instanceof Error ? err.message : "failed"
      };
    }
  }

  const finalAccounts = accountsListResults.length > 0 ? accountsListResults : fallbackCandidate;
  return { loggedIn: finalAccounts.length > 0, accounts: finalAccounts, sourceStatus, cfg };
}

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

async function captureCurrentChannel(): Promise<void> {
  const cfg = await waitForYtCfg();
  const rawIndex = cfg?.get?.("SESSION_INDEX");
  const authuser =
    typeof rawIndex === "number"
      ? rawIndex
      : typeof rawIndex === "string" && /^\d+$/.test(rawIndex)
        ? Number(rawIndex)
        : 0;
  const rawDelegated = cfg?.get?.("DELEGATED_SESSION_ID");
  const pageId =
    typeof rawDelegated === "string" && rawDelegated.trim().length > 0 ? rawDelegated.trim() : null;

  const matchedLive = liveEndpoints.find(
    (e) => e.profile.authuser === authuser && (e.profile.pageId ?? null) === pageId
  )?.profile;

  let name = matchedLive?.name ?? "";
  let handle = matchedLive?.handle ?? "";
  let email = matchedLive?.email;
  const channelId = matchedLive?.channelId;

  if (!name) {
    const res = await fetchViaInnertube(cfg);
    const active = res.accounts.find((a) => a.isActive) ?? res.accounts[0];
    if (active) {
      name = active.name;
      handle = active.handle;
      email = active.email;
    }
  }

  if (!name) {
    name = pageId ? `Channel (${pageId.slice(0, 6)})` : `Account #${authuser}`;
  }

  const profile: ManualProfileInput = { name, email, handle, authuser, pageId, channelId };
  window.postMessage(
    { source: MESSAGE_SOURCE, type: "YT_WW_CAPTURED_CHANNEL", profile },
    window.location.origin
  );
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

      // If fast API endpoints found fewer than 2 real accounts (e.g. missing Brand Accounts),
      // automatically run YouTube's own hidden Switch Account menu DOM bridge to list EVERY account & Brand Account!
      const realCount = merged.filter((a) => !a.isFallback).length;
      if (realCount < 2 && !domAutomationRunning && innertubeRes.cfg?.get?.("LOGGED_IN") !== false) {
        domAutomationRunning = true;
        try {
          const domRes = await openYouTubeNativeSwitcherAndRead();
          sourceStatus.native_dom_switcher = domRes.diag;
          const domProfiles = domRes.items.map((i) => i.profile);
          domRes.cleanup();
          if (domProfiles.length > 0) {
            merged = mergeAccountLists(domProfiles, merged);
          }
        } finally {
          domAutomationRunning = false;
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
  const data = event.data as {
    source?: string;
    type?: string;
    blocked?: boolean;
    account?: AccountProfile;
    fallbackUrl?: string;
  } | null;
  if (data?.source !== CONTENT_SOURCE) return;

  if (data.type === "YT_WW_REQUEST_ACCOUNTS") {
    void fetchLiveAccounts();
  } else if (data.type === "YT_WW_SET_MEDIA_BLOCK" && typeof data.blocked === "boolean") {
    setMediaBlocked(data.blocked);
  } else if (data.type === "YT_WW_SWITCH_ACCOUNT" && data.account && typeof data.fallbackUrl === "string") {
    void executeNativeYouTubeSwitch(data.account, data.fallbackUrl);
  } else if (data.type === "YT_WW_CAPTURE_CURRENT") {
    void captureCurrentChannel();
  }
});

if (isAllowedYouTubeOrigin(window.location.origin)) {
  window.postMessage(
    { source: MESSAGE_SOURCE, type: "YT_WW_PAGE_READY" },
    window.location.origin
  );
  void fetchLiveAccounts();
}
