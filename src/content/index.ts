import { PickerOverlay, type PickerCallbacks } from "../picker/overlay.js";
import { STORAGE_KEYS, type AccountProfile, type ShouldPromptResponse } from "../shared/types.js";
import { buildSwitchUrl } from "../shared/url.js";

const CONTENT_SOURCE = "yt-whos-watching-content";
const PAGE_SOURCE = "yt-whos-watching-page";

let shouldPromptTab = false;
let pickerActive = false;
let overlay: PickerOverlay | null = null;
let mediaObserver: MutationObserver | null = null;
const suppressedMedia = new WeakMap<HTMLMediaElement, boolean>();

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

async function loadCachedAccounts(): Promise<AccountProfile[]> {
  const raw = await chrome.storage.local.get(STORAGE_KEYS.accounts);
  const list = raw[STORAGE_KEYS.accounts];
  return Array.isArray(list) ? (list as AccountProfile[]) : [];
}

async function saveCachedAccounts(accounts: AccountProfile[]): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.accounts]: accounts });
}

async function clearCachedAccounts(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.accounts);
}

function requestLiveAccounts(): void {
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
    onOpenSettings: () => {
      void chrome.runtime.sendMessage({ type: "OPEN_SETTINGS" });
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

function showOverlay(accounts: AccountProfile[]): void {
  if (accounts.length === 0) return;
  pickerActive = true;
  startMediaGuard();
  if (!overlay) {
    overlay = new PickerOverlay(createCallbacks());
  }
  overlay.mount(accounts);
}

function hideOverlayAndRestore(): void {
  if (overlay) {
    overlay.unmount();
    overlay = null;
  }
  releaseMediaGuard();
}

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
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

  if (data.loggedIn === false || (data.definitive !== false && sanitized.length === 0)) {
    void clearCachedAccounts();
    hideOverlayAndRestore();
    return;
  }

  if (sanitized.length === 0) return;

  if (data.definitive !== false) {
    void saveCachedAccounts(sanitized);
  }
  if (shouldPromptTab) {
    if (pickerActive && overlay) {
      if (data.definitive !== false) {
        overlay.updateAccounts(sanitized);
      }
    } else if (!overlay) {
      showOverlay(sanitized);
    }
  }
});

async function init(): Promise<void> {
  if (window.top !== window.self) return;

  const response = (await chrome.runtime.sendMessage({
    type: "CHECK_SHOULD_PROMPT",
    url: window.location.href,
    frameId: 0
  })) as ShouldPromptResponse | undefined;

  if (!response?.show) return;
  shouldPromptTab = true;

  const cached = await loadCachedAccounts();
  if (cached.length > 0) {
    showOverlay(cached);
  }
  requestLiveAccounts();
}

void init();
