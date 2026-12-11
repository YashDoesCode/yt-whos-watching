import { PickerOverlay, type PickerCallbacks } from "../picker/overlay.js";
import type {
  AccountProfile,
  ManualProfileInput,
  PickerMode,
  ProfilesSnapshot,
  ShouldPromptResponse
} from "../shared/types.js";
import { buildSwitchUrl, isAllowedYouTubeOrigin } from "../shared/url.js";

const CONTENT_SOURCE = "yt-whos-watching-content";
const PAGE_SOURCE = "yt-whos-watching-page";

let shouldPromptTab = false;
let pickerActive = false;
let overlay: PickerOverlay | null = null;
let mediaObserver: MutationObserver | null = null;
const suppressedMedia = new WeakMap<HTMLMediaElement, boolean>();
let currentSnapshot: ProfilesSnapshot = {
  mode: "auto",
  autoAccounts: [],
  manualAccounts: [],
  autoExpired: false
};

function suppressMediaElement(el: HTMLMediaElement): void {
  if (!pickerActive) return;
  if (!suppressedMedia.has(el)) {
    suppressedMedia.set(el, el.muted);
  }
  el.muted = true;
  if (!el.paused) {
    el.pause();
  }
}

function startMediaGuard(): void {
  if (mediaObserver) return;
  const scan = (root: ParentNode): void => {
    root.querySelectorAll<HTMLMediaElement>("video, audio").forEach(suppressMediaElement);
  };
  scan(document);

  mediaObserver = new MutationObserver((mutations) => {
    if (!pickerActive) return;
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
  mediaObserver.observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener(
    "play",
    (e) => {
      if (pickerActive && e.target instanceof HTMLMediaElement) {
        suppressMediaElement(e.target);
      }
    },
    true
  );
}

function releaseMediaGuard(): void {
  pickerActive = false;
  mediaObserver?.disconnect();
  mediaObserver = null;
  document.querySelectorAll<HTMLMediaElement>("video, audio").forEach((el) => {
    const prevMuted = suppressedMedia.get(el);
    if (prevMuted !== undefined) {
      el.muted = prevMuted;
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

function createCallbacks(): PickerCallbacks {
  return {
    onDismiss: () => {
      releaseMediaGuard();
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
        overlay?.updateState(snap.mode, snap.autoAccounts, snap.manualAccounts);
      }
    },
    onDeleteManualProfile: async (id: string) => {
      const snap = (await chrome.runtime.sendMessage({
        type: "DELETE_MANUAL_PROFILE",
        id
      })) as ProfilesSnapshot | undefined;
      if (snap) {
        currentSnapshot = snap;
        overlay?.updateState(snap.mode, snap.autoAccounts, snap.manualAccounts);
      }
    },
    onSelect: (account) => {
      void (async () => {
        await chrome.runtime.sendMessage({ type: "PREPARE_SWITCH" });
        const target = buildSwitchUrl(window.location.href, account);
        window.location.assign(target);
      })();
    }
  };
}

function showOverlay(snap: ProfilesSnapshot): void {
  pickerActive = true;
  startMediaGuard();
  if (!overlay) {
    overlay = new PickerOverlay(createCallbacks());
  }
  overlay.mount(snap.autoAccounts, snap.mode, snap.manualAccounts);
}

function hideOverlayAndRestore(): void {
  if (overlay) {
    overlay.unmount();
    overlay = null;
  }
  releaseMediaGuard();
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
  } | null;
  if (data?.source !== PAGE_SOURCE) return;

  if (data.type === "YT_WW_PAGE_READY") {
    if (shouldPromptTab) {
      requestLiveAccounts();
    }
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
      loggedIn
    })) as ProfilesSnapshot | undefined;

    if (!snap) return;
    currentSnapshot = snap;

    if (!loggedIn && snap.manualAccounts.length === 0) {
      hideOverlayAndRestore();
      return;
    }

    if (shouldPromptTab) {
      if (pickerActive && overlay) {
        overlay.updateState(snap.mode, snap.autoAccounts, snap.manualAccounts);
      } else if (!overlay && (snap.autoAccounts.length > 0 || snap.manualAccounts.length > 0)) {
        showOverlay(snap);
      }
    }
  })();
});

async function init(): Promise<void> {
  if (window.top !== window.self || !isAllowedYouTubeOrigin(window.location.origin)) return;

  const response = (await chrome.runtime.sendMessage({
    type: "CHECK_SHOULD_PROMPT",
    url: window.location.href,
    frameId: 0
  })) as ShouldPromptResponse | undefined;

  if (!response?.show) return;
  shouldPromptTab = true;

  const snap = (await chrome.runtime.sendMessage({ type: "GET_PROFILES" })) as
    | ProfilesSnapshot
    | undefined;
  if (snap) {
    currentSnapshot = snap;
    if (snap.autoAccounts.length > 0 || snap.manualAccounts.length > 0 || snap.mode === "manual") {
      showOverlay(snap);
    }
  }
  requestLiveAccounts();
}

void init();
