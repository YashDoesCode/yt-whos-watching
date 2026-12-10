import { PickerOverlay } from "../picker/overlay.js";
import { STORAGE_KEYS, type AccountProfile, type ShouldPromptResponse } from "../shared/types.js";
import { buildSwitchUrl } from "../shared/url.js";

const CONTENT_SOURCE = "yt-whos-watching-content";
const PAGE_SOURCE = "yt-whos-watching-page";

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

function requestLiveAccounts(): void {
  window.postMessage(
    { source: CONTENT_SOURCE, type: "YT_WW_REQUEST_ACCOUNTS" },
    window.location.origin
  );
}

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data as { source?: string; type?: string; accounts?: AccountProfile[] } | null;
  if (data?.source !== PAGE_SOURCE || data.type !== "YT_WW_ACCOUNTS" || !Array.isArray(data.accounts)) {
    return;
  }
  const sanitized = data.accounts.filter(
    (a) => a && typeof a.name === "string" && typeof a.authuser === "number"
  );
  if (sanitized.length === 0) return;
  void saveCachedAccounts(sanitized);
  if (pickerActive && overlay) {
    overlay.updateAccounts(sanitized);
  }
});

async function init(): Promise<void> {
  // Mount an immediate dark cover only if this top-level frame might prompt,
  // then verify with background service worker.
  if (window.top !== window.self) return;

  const response = (await chrome.runtime.sendMessage({
    type: "CHECK_SHOULD_PROMPT",
    url: window.location.href,
    frameId: 0
  })) as ShouldPromptResponse | undefined;

  if (!response?.show) return;

  pickerActive = true;
  startMediaGuard();

  const cached = await loadCachedAccounts();
  overlay = new PickerOverlay({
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
  });

  overlay.mount(cached);
  requestLiveAccounts();
}

void init();
