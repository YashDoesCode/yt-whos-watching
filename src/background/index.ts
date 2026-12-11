import { evaluateNavigationPrompt } from "../shared/navigation.js";
import { STORAGE_KEYS, type RuntimeMessage } from "../shared/types.js";

async function loadBypassTabs(): Promise<Map<number, number>> {
  const raw = await chrome.storage.session.get(STORAGE_KEYS.bypassTabs);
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
  return bypassTabs;
}

async function saveBypassTabs(bypassTabs: Map<number, number>): Promise<void> {
  const bypassObj: Record<string, number> = {};
  for (const [id, ts] of bypassTabs.entries()) {
    bypassObj[String(id)] = ts;
  }
  await chrome.storage.session.set({
    [STORAGE_KEYS.bypassTabs]: bypassObj
  });
}

// Clear per-tab bypass state when tabs close so tabId reuse never suppresses future prompts.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const bypassTabs = await loadBypassTabs();
  if (bypassTabs.delete(tabId)) {
    await saveBypassTabs(bypassTabs);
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
      const bypassTabs = await loadBypassTabs();
      const result = evaluateNavigationPrompt({
        tabId,
        frameId,
        url: message.url,
        bypassTabs
      });
      if (result.consumedBypass) {
        await saveBypassTabs(bypassTabs);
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
      const bypassTabs = await loadBypassTabs();
      bypassTabs.set(tabId, Date.now());
      await saveBypassTabs(bypassTabs);
      sendResponse({ ok: true });
    })();
    return true;
  }

  return false;
});
