import { PickerOverlay, type PickerCallbacks } from "../picker/overlay.js";
import {
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  type AccountProfile,
  type DisplayCacheRecord,
  type ExtensionSettings,
  type ManualProfileInput,
  type NavigationType,
  type PickerMode,
  type ProfilesSnapshot,
  type ShouldPromptResponse,
  type SortMode,
  type SourceDiagnostic
} from "../shared/types.js";
import { buildSwitchUrl, isAllowedYouTubeOrigin, isAuthIntermediateUrl } from "../shared/url.js";

const CONTENT_SOURCE = "yt-whos-watching-content";
const PAGE_SOURCE = "yt-whos-watching-page";
const PREPAINT_SHIELD_ID = "yt-ww-prepaint-shield";
const SHIELD_STYLE_ID = "yt-ww-bg-lock-style";

let promptDecisionMade = false;
let shouldPromptTab = false;
let pickerActive = false;
let overlay: PickerOverlay | null = null;
let mediaObserver: MutationObserver | null = null;
const suppressedMedia = new WeakMap<HTMLMediaElement, { muted: boolean; volume: number }>();
const inertNodes = new Set<HTMLElement>();

let currentSettings: ExtensionSettings = { ...DEFAULT_SETTINGS };
let currentSnapshot: ProfilesSnapshot = {
  mode: "auto",
  autoAccounts: [],
  manualAccounts: [],
  autoExpired: false,
  settings: currentSettings
};

function getNavigationType(): NavigationType {
  try {
    const entries = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    const navType = entries[0]?.type;
    if (navType === "reload" || navType === "back_forward") {
      return navType;
    }
  } catch {
    // Fallback to navigate
  }
  return "navigate";
}

function setPageMediaBlocked(blocked: boolean): void {
  if (!isAllowedYouTubeOrigin(window.location.origin)) return;
  window.postMessage(
    { source: CONTENT_SOURCE, type: "YT_WW_SET_MEDIA_BLOCK", blocked },
    window.location.origin
  );
}

function suppressMediaElement(el: HTMLMediaElement): void {
  if (!pickerActive || !currentSettings.blockMediaPlayback) return;
  if (!suppressedMedia.has(el)) {
    suppressedMedia.set(el, { muted: el.muted, volume: el.volume });
  }
  el.autoplay = false;
  el.muted = true;
  el.volume = 0;
  if (!el.paused) {
    el.pause();
  }
}

function markBackgroundInert(): void {
  if (!pickerActive || !document.body) return;
  for (const child of Array.from(document.body.children)) {
    if (child instanceof HTMLElement && child.id !== "yt-whos-watching-host") {
      if (!child.inert) {
        child.inert = true;
        inertNodes.add(child);
      }
    }
  }
}

function releaseBackgroundInert(): void {
  for (const node of inertNodes) {
    node.inert = false;
  }
  inertNodes.clear();
}

function injectPrepaintShield(): void {
  if (document.getElementById(PREPAINT_SHIELD_ID)) return;
  const style = document.createElement("style");
  style.id = PREPAINT_SHIELD_ID;
  style.textContent = `
    html {
      background: #08080a !important;
      overflow: hidden !important;
    }
    body, ytd-app, #movie_player, video, audio {
      visibility: hidden !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }
    #yt-whos-watching-host {
      visibility: visible !important;
      opacity: 1 !important;
      pointer-events: auto !important;
      z-index: 2147483647 !important;
    }
  `;
  (document.head || document.documentElement)?.appendChild(style);
}

function removePrepaintShield(): void {
  document.getElementById(PREPAINT_SHIELD_ID)?.remove();
}

// Never reparent #yt-whos-watching-host after mount — moving a connected
// Shadow DOM host restarts all CSS animations and causes black blinks.

function injectLockStyle(): void {
  if (document.getElementById(SHIELD_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = SHIELD_STYLE_ID;
  style.textContent = `
    html, body {
      overflow: hidden !important;
      overscroll-behavior: none !important;
      pointer-events: none !important;
      user-select: none !important;
      background: #08080a !important;
    }
    body > *:not(#yt-whos-watching-host),
    ytd-app,
    #movie_player,
    video,
    audio {
      visibility: hidden !important;
      pointer-events: none !important;
    }
    #yt-whos-watching-host {
      visibility: visible !important;
      opacity: 1 !important;
      pointer-events: auto !important;
      user-select: auto !important;
      position: fixed !important;
      inset: 0 !important;
      z-index: 2147483647 !important;
      isolation: isolate !important;
    }
  `;
  (document.head || document.documentElement)?.appendChild(style);
  removePrepaintShield();
}

function removeLockStyle(): void {
  removePrepaintShield();
  document.getElementById(SHIELD_STYLE_ID)?.remove();
}

function onMediaEvent(e: Event): void {
  if (pickerActive && currentSettings.blockMediaPlayback && e.target instanceof HTMLMediaElement) {
    suppressMediaElement(e.target);
  }
}

function startMediaGuard(): void {
  injectLockStyle();
  markBackgroundInert();
  setPageMediaBlocked(currentSettings.blockMediaPlayback);

  if (mediaObserver) return;
  const scan = (root: ParentNode): void => {
    if (currentSettings.blockMediaPlayback) {
      root.querySelectorAll<HTMLMediaElement>("video, audio").forEach(suppressMediaElement);
    }
  };
  scan(document);

  const target = document.documentElement;
  if (target) {
    mediaObserver = new MutationObserver((mutations) => {
      if (!pickerActive) return;
      markBackgroundInert();
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node instanceof HTMLMediaElement) {
            suppressMediaElement(node);
          } else if (node instanceof Element) {
            scan(node);
          }
        }
      }
    });
    mediaObserver.observe(target, { childList: true, subtree: true });
  }

  document.addEventListener("play", onMediaEvent, true);
  document.addEventListener("playing", onMediaEvent, true);
  document.addEventListener("loadeddata", onMediaEvent, true);
  document.addEventListener("canplay", onMediaEvent, true);
}

function releaseMediaGuard(): void {
  pickerActive = false;
  setPageMediaBlocked(false);
  removeLockStyle();
  releaseBackgroundInert();
  mediaObserver?.disconnect();
  mediaObserver = null;
  document.removeEventListener("play", onMediaEvent, true);
  document.removeEventListener("playing", onMediaEvent, true);
  document.removeEventListener("loadeddata", onMediaEvent, true);
  document.removeEventListener("canplay", onMediaEvent, true);

  document.querySelectorAll<HTMLMediaElement>("video, audio").forEach((el) => {
    const prev = suppressedMedia.get(el);
    if (prev !== undefined) {
      el.muted = prev.muted;
      el.volume = prev.volume;
      suppressedMedia.delete(el);
    }
  });
}

function requestLiveAccounts(): void {
  if (!isAllowedYouTubeOrigin(window.location.origin)) return;
  window.postMessage(
    { source: CONTENT_SOURCE, type: "YT_WW_REQUEST_ACCOUNTS" },
    window.location.origin
  );
}

function filterVisibleAccounts(accounts: AccountProfile[]): AccountProfile[] {
  const hidden = new Set(currentSettings.hiddenAccountIds ?? []);
  if (hidden.size === 0) return accounts;
  return accounts.filter((a) => !hidden.has(a.id));
}

function createCallbacks(): PickerCallbacks {
  return {
    onDismiss: () => {
      overlay = null;
      releaseMediaGuard();
    },
    onOpenDashboard: () => {
      void chrome.runtime.sendMessage({ type: "OPEN_DASHBOARD" });
    },
    onRefresh: () => {
      overlay?.setLoading(true);
      void refreshFromBackground();
      requestLiveAccounts();
    },
    onCaptureCurrentChannel: () => {
      overlay?.setStatus("Capturing current YouTube channel…");
      window.postMessage(
        { source: CONTENT_SOURCE, type: "YT_WW_CAPTURE_CURRENT" },
        window.location.origin
      );
    },
    onModeChange: (mode: PickerMode) => {
      void (async () => {
        const snap = (await chrome.runtime.sendMessage({
          type: "SET_MODE",
          mode
        })) as ProfilesSnapshot | undefined;
        if (snap) {
          currentSnapshot = snap;
        }
      })();
    },
    onSaveManualProfile: async (profile: ManualProfileInput) => {
      const snap = (await chrome.runtime.sendMessage({
        type: "SAVE_MANUAL_PROFILE",
        profile
      })) as ProfilesSnapshot | undefined;
      if (snap) {
        currentSnapshot = snap;
        overlay?.updateState(
          snap.mode,
          snap.autoAccounts,
          snap.manualAccounts
        );
      }
    },
    onDeleteManualProfile: async (id: string) => {
      const snap = (await chrome.runtime.sendMessage({
        type: "DELETE_MANUAL_PROFILE",
        id
      })) as ProfilesSnapshot | undefined;
      if (snap) {
        currentSnapshot = snap;
        overlay?.updateState(
          snap.mode,
          snap.autoAccounts,
          snap.manualAccounts
        );
      }
    },
    onToggleHideAccount: async (accountId: string, hidden: boolean) => {
      const snap = (await chrome.runtime.sendMessage({
        type: "TOGGLE_HIDE_ACCOUNT",
        accountId,
        hidden
      })) as ProfilesSnapshot | undefined;
      if (snap) {
        currentSnapshot = snap;
        if (snap.settings) {
          currentSettings = { ...DEFAULT_SETTINGS, ...snap.settings };
          overlay?.applySettings(currentSettings);
        }
        overlay?.updateState(snap.mode, snap.autoAccounts, snap.manualAccounts);
      }
    },
    onSortModeChange: async (sortMode: SortMode) => {
      const snap = (await chrome.runtime.sendMessage({
        type: "SET_SORT_MODE",
        sortMode
      })) as ProfilesSnapshot | undefined;
      if (snap) {
        currentSnapshot = snap;
        if (snap.settings) {
          currentSettings = { ...DEFAULT_SETTINGS, ...snap.settings };
          overlay?.applySettings(currentSettings);
        }
        overlay?.updateState(snap.mode, snap.autoAccounts, snap.manualAccounts);
      }
    },
    onSaveManualOrder: async (manualOrder: string[]) => {
      const snap = (await chrome.runtime.sendMessage({
        type: "SAVE_MANUAL_ORDER",
        manualOrder,
        sortMode: "manual"
      })) as ProfilesSnapshot | undefined;
      if (snap) {
        currentSnapshot = snap;
        if (snap.settings) {
          currentSettings = { ...DEFAULT_SETTINGS, ...snap.settings };
          overlay?.applySettings(currentSettings);
        }
        overlay?.updateState(snap.mode, snap.autoAccounts, snap.manualAccounts);
      }
    },
    onSelect: (account) => {
      void (async () => {
        await Promise.all([
          chrome.runtime.sendMessage({ type: "PREPARE_SWITCH" }),
          !account.isAddAccount
            ? chrome.runtime.sendMessage({ type: "RECORD_ACCOUNT_USAGE", accountId: account.id })
            : Promise.resolve()
        ]);
        const fallbackUrl = buildSwitchUrl(window.location.href, account);
        if (!account.signedOut && isAllowedYouTubeOrigin(window.location.origin)) {
          window.postMessage(
            {
              source: CONTENT_SOURCE,
              type: "YT_WW_SWITCH_ACCOUNT",
              account,
              fallbackUrl
            },
            window.location.origin
          );
        } else {
          window.location.assign(fallbackUrl);
        }
      })();
    }
  };
}

function showOverlay(snap: ProfilesSnapshot, loading = false): void {
  if (snap.settings) {
    currentSettings = { ...DEFAULT_SETTINGS, ...snap.settings };
  }
  pickerActive = true;
  startMediaGuard();
  if (!overlay) {
    overlay = new PickerOverlay(createCallbacks());
  }
  overlay.applySettings(currentSettings);
  overlay.mount(
    snap.autoAccounts,
    snap.mode,
    snap.manualAccounts,
    loading
  );
}

async function refreshFromBackground(): Promise<void> {
  try {
    const snap = (await chrome.runtime.sendMessage({ type: "REFRESH_ACCOUNTS" })) as
      | ProfilesSnapshot
      | undefined;
    if (!snap) return;
    currentSnapshot = snap;
    if (snap.settings) {
      currentSettings = { ...DEFAULT_SETTINGS, ...snap.settings };
    }
    if (pickerActive && overlay) {
      overlay.applySettings(currentSettings);
      overlay.setLoading(false);
      overlay.updateState(
        snap.mode,
        snap.autoAccounts,
        snap.manualAccounts
      );
    }
  } catch {
    if (pickerActive && overlay) {
      overlay.setLoading(false);
      overlay.updateState(
        currentSnapshot.mode,
        currentSnapshot.autoAccounts,
        currentSnapshot.manualAccounts
      );
    }
  }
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
    loggedIn?: boolean;
    definitive?: boolean;
    accounts?: AccountProfile[];
    sourceStatus?: Record<string, SourceDiagnostic>;
    profile?: ManualProfileInput;
  } | null;
  if (data?.source !== PAGE_SOURCE) return;

  if (data.type === "YT_WW_PAGE_READY") {
    if (promptDecisionMade) {
      setPageMediaBlocked(pickerActive && currentSettings.blockMediaPlayback);
    }
    if (shouldPromptTab) {
      requestLiveAccounts();
    }
    return;
  }

  if (data.type === "YT_WW_CAPTURED_CHANNEL" && data.profile) {
    const captured = data.profile;
    void (async () => {
      const snap = (await chrome.runtime.sendMessage({
        type: "SAVE_MANUAL_PROFILE",
        profile: captured
      })) as ProfilesSnapshot | undefined;
      if (snap) {
        currentSnapshot = snap;
        overlay?.updateState(
          snap.mode,
          snap.autoAccounts,
          snap.manualAccounts
        );
        overlay?.setStatus(`Saved "${captured.name}" to Manual profiles.`);
      }
    })();
    return;
  }

  if (data.type !== "YT_WW_ACCOUNTS" || !Array.isArray(data.accounts)) {
    return;
  }

  const sanitized = data.accounts.filter(
    (a) => a && typeof a.name === "string" && a.name.trim().length > 0 && typeof a.authuser === "number"
  );
  const loggedIn = data.loggedIn !== false && sanitized.length > 0;

  void (async () => {
    const snap = (await chrome.runtime.sendMessage({
      type: "SAVE_AUTO_ACCOUNTS",
      accounts: sanitized,
      loggedIn,
      sourceStatus: data.sourceStatus
    })) as ProfilesSnapshot | undefined;

    if (!snap) return;
    currentSnapshot = snap;
    if (snap.settings) {
      currentSettings = { ...DEFAULT_SETTINGS, ...snap.settings };
    }

    if (shouldPromptTab && pickerActive && overlay) {
      overlay.applySettings(currentSettings);
      overlay.setLoading(false);
      overlay.updateState(snap.mode, snap.autoAccounts, snap.manualAccounts);
      overlay.setStatus("");
    }
  })();
});

chrome.runtime.onMessage?.addListener?.((msg: { type?: string }, _sender, sendResponse) => {
  if (msg?.type === "SHOW_OVERLAY_NOW") {
    promptDecisionMade = true;
    shouldPromptTab = true;
    void (async () => {
      const snap = (await chrome.runtime.sendMessage({ type: "GET_PROFILES" })) as
        | ProfilesSnapshot
        | undefined;
      showOverlay(snap ?? currentSnapshot, (snap?.autoAccounts.length ?? 0) === 0);
      void refreshFromBackground();
      requestLiveAccounts();
      sendResponse({ ok: true });
    })();
    return true;
  }
  return false;
});

async function readFastDisplayCache(): Promise<DisplayCacheRecord | null> {
  try {
    const raw = await chrome.storage.local.get(STORAGE_KEYS.displayCache);
    const cached = raw[STORAGE_KEYS.displayCache] as DisplayCacheRecord | undefined;
    if (
      cached &&
      typeof cached === "object" &&
      (Array.isArray(cached.autoAccounts) || Array.isArray(cached.manualAccounts))
    ) {
      return {
        mode: cached.mode === "manual" ? "manual" : "auto",
        autoAccounts: Array.isArray(cached.autoAccounts) ? cached.autoAccounts : [],
        manualAccounts: Array.isArray(cached.manualAccounts) ? cached.manualAccounts : [],
        updatedAt: typeof cached.updatedAt === "number" ? cached.updatedAt : 0
      };
    }
  } catch {
    // Ignore storage read errors in restricted contexts
  }
  return null;
}

async function init(): Promise<void> {
  if (window.top !== window.self || !isAllowedYouTubeOrigin(window.location.origin)) return;

  // Synchronously shield the viewport at document_start before any async IPC
  // so direct video URLs (/watch?v=...) can never flash or begin playing over the overlay.
  if (!isAuthIntermediateUrl(window.location.href)) {
    injectPrepaintShield();
    setPageMediaBlocked(true);
  }

  let response: ShouldPromptResponse | undefined;
  let fastCache: DisplayCacheRecord | null = null;
  try {
    [response, fastCache] = await Promise.all([
      chrome.runtime.sendMessage({
        type: "CHECK_SHOULD_PROMPT",
        url: window.location.href,
        frameId: 0,
        navigationType: getNavigationType()
      }) as Promise<ShouldPromptResponse | undefined>,
      readFastDisplayCache()
    ]);
  } catch {
    removePrepaintShield();
    setPageMediaBlocked(false);
    return;
  }

  promptDecisionMade = true;

  if (response?.settings) {
    currentSettings = { ...DEFAULT_SETTINGS, ...response.settings };
  }

  if (!response?.show) {
    removePrepaintShield();
    setPageMediaBlocked(false);
    return;
  }
  shouldPromptTab = true;

  if (fastCache && (fastCache.autoAccounts.length > 0 || fastCache.manualAccounts.length > 0)) {
    currentSnapshot = {
      mode: fastCache.mode,
      autoAccounts: fastCache.autoAccounts,
      manualAccounts: fastCache.manualAccounts,
      autoExpired: false,
      settings: currentSettings
    };
    showOverlay(currentSnapshot, false);
  } else {
    const snap = (await chrome.runtime.sendMessage({ type: "GET_PROFILES" })) as
      | ProfilesSnapshot
      | undefined;

    if (snap) {
      currentSnapshot = snap;
      if (snap.settings) {
        currentSettings = { ...DEFAULT_SETTINGS, ...snap.settings };
      }
    }

    const hasCachedAccounts =
      currentSnapshot.autoAccounts.length > 0 ||
      currentSnapshot.manualAccounts.length > 0 ||
      currentSnapshot.mode === "manual";

    showOverlay(currentSnapshot, !hasCachedAccounts);
  }

  void refreshFromBackground();
  requestLiveAccounts();
}

void init();
