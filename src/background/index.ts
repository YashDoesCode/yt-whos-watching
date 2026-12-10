import { evaluateNavigationPrompt } from "../shared/navigation.js";
import {
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  type PickerSettings,
  type RuntimeMessage
} from "../shared/types.js";
import { isAuthIntermediateUrl, isYouTubeMainUrl } from "../shared/url.js";

async function loadSessionState(): Promise<{
  seenTabs: Set<number>;
  bypassTabs: Map<number, number>;
}> {
  const raw = await chrome.storage.session.get([STORAGE_KEYS.seenTabs, STORAGE_KEYS.bypassTabs]);
  const seenList = Array.isArray(raw[STORAGE_KEYS.seenTabs])
    ? (raw[STORAGE_KEYS.seenTabs] as number[])
    : [];
  const bypassObj =
    raw[STORAGE_KEYS.bypassTabs] && typeof raw[STORAGE_KEYS.bypassTabs] === "object"
      ? (raw[STORAGE_KEYS.bypassTabs] as Record<string, number>)
      : {};

  const bypassTabs = new Map<number, number>();
  for (const [k, v] of Object.entries(bypassObj)) {
    const id = Number(k);
    if (Number.isInteger(id) && typeof v === "number") {
      bypassTabs.set(id, v);
    }
  }
  return { seenTabs: new Set(seenList), bypassTabs };
}

async function saveSessionState(seenTabs: Set<number>, bypassTabs: Map<number, number>): Promise<void> {
  const bypassObj: Record<string, number> = {};
  for (const [id, ts] of bypassTabs.entries()) {
    bypassObj[String(id)] = ts;
  }
  await chrome.storage.session.set({
    [STORAGE_KEYS.seenTabs]: [...seenTabs],
    [STORAGE_KEYS.bypassTabs]: bypassObj
  });
}

async function getSettings(): Promise<PickerSettings> {
  const raw = await chrome.storage.local.get(STORAGE_KEYS.settings);
  const stored = raw[STORAGE_KEYS.settings] as Partial<PickerSettings> | undefined;
  return {
    enabled: stored?.enabled ?? DEFAULT_SETTINGS.enabled,
    videoLinksOnly: stored?.videoLinksOnly ?? DEFAULT_SETTINGS.videoLinksOnly
  };
}

chrome.runtime.onInstalled.addListener(async () => {
  const current = await chrome.storage.local.get(STORAGE_KEYS.settings);
  if (!current[STORAGE_KEYS.settings]) {
    await chrome.storage.local.set({ [STORAGE_KEYS.settings]: DEFAULT_SETTINGS });
  }
});

// Clear per-tab state when tabs close so tabId reuse never suppresses future prompts.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { seenTabs, bypassTabs } = await loadSessionState();
  if (seenTabs.delete(tabId) || bypassTabs.delete(tabId)) {
    await saveSessionState(seenTabs, bypassTabs);
  }
});

// Reset seen flag if a tab navigates completely away from YouTube, so returning later
// in the same tab counts as a fresh YouTube visit only if desired; in-tab YouTube
// navigations remain suppressed.
chrome.webNavigation.onCommitted.addListener(async (details) => {
  if (details.frameId !== 0) return;
  if (isYouTubeMainUrl(details.url) || isAuthIntermediateUrl(details.url)) return;

  const { seenTabs, bypassTabs } = await loadSessionState();
  if (seenTabs.delete(details.tabId)) {
    await saveSessionState(seenTabs, bypassTabs);
  }
});

chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
  const tabId = sender.tab?.id;

  if (message.type === "CHECK_SHOULD_PROMPT") {
    if (tabId === undefined) {
      sendResponse({ show: false });
      return false;
    }
    const frameId = sender.frameId ?? 0;
    (async () => {
      const [settings, state] = await Promise.all([getSettings(), loadSessionState()]);
      const result = evaluateNavigationPrompt({
        tabId,
        frameId,
        url: message.url,
        settings,
        seenTabs: state.seenTabs,
        bypassTabs: state.bypassTabs
      });
      if (result.consumedBypass || result.markedSeen) {
        await saveSessionState(state.seenTabs, state.bypassTabs);
      }
      sendResponse({ show: result.show });
    })();
    return true;
  }

  if (message.type === "PREPARE_SWITCH") {
    if (tabId === undefined) {
      sendResponse({ ok: false });
      return false;
    }
    (async () => {
      const { seenTabs, bypassTabs } = await loadSessionState();
      bypassTabs.set(tabId, Date.now());
      seenTabs.add(tabId);
      await saveSessionState(seenTabs, bypassTabs);
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message.type === "OPEN_SETTINGS") {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
