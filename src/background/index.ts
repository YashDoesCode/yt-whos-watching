import { evaluateNavigationPrompt } from "../shared/navigation.js";
import {
  STORAGE_KEYS,
  type AccountProfile,
  type EncryptedVaultRecord,
  type ManualProfileInput,
  type PickerMode,
  type ProfilesSnapshot,
  type RuntimeMessage,
  type VaultPayload
} from "../shared/types.js";
import {
  AUTO_REFRESH_MINUTES,
  decryptVault,
  encryptVault,
  getOrCreateVaultKey
} from "../shared/vault.js";

const REFRESH_ALARM_NAME = "yt_ww_session_refresh";

const EMPTY_PAYLOAD: VaultPayload = {
  mode: "auto",
  autoAccounts: [],
  manualAccounts: [],
  autoUpdatedAt: 0
};

async function loadVault(): Promise<ProfilesSnapshot> {
  const raw = await chrome.storage.local.get(STORAGE_KEYS.vault);
  const record = raw[STORAGE_KEYS.vault] as EncryptedVaultRecord | undefined;
  if (!record || record.v !== 1) {
    return { mode: "auto", autoAccounts: [], manualAccounts: [], autoExpired: false };
  }
  try {
    const key = await getOrCreateVaultKey();
    const decrypted = await decryptVault(record, key);
    if (decrypted.autoExpired) {
      await saveVault({
        mode: decrypted.mode,
        autoAccounts: [],
        manualAccounts: decrypted.manualAccounts,
        autoUpdatedAt: 0
      });
    }
    return {
      mode: decrypted.mode,
      autoAccounts: decrypted.autoAccounts,
      manualAccounts: decrypted.manualAccounts,
      autoExpired: decrypted.autoExpired
    };
  } catch {
    // If vault was tampered or key rotated, reset corrupted record safely.
    await chrome.storage.local.remove(STORAGE_KEYS.vault);
    return { mode: "auto", autoAccounts: [], manualAccounts: [], autoExpired: true };
  }
}

async function saveVault(payload: VaultPayload): Promise<void> {
  const key = await getOrCreateVaultKey();
  const encrypted = await encryptVault(payload, key);
  await chrome.storage.local.set({ [STORAGE_KEYS.vault]: encrypted });
}

function sanitizeDisplayAccounts(accounts: AccountProfile[], source: PickerMode): AccountProfile[] {
  return accounts
    .filter((a) => a && typeof a.name === "string" && a.name.trim().length > 0 && typeof a.authuser === "number")
    .map((a) => ({
      id: String(a.id),
      name: a.name.trim(),
      handle: typeof a.handle === "string" ? a.handle.trim() : "",
      avatarUrl: typeof a.avatarUrl === "string" ? a.avatarUrl : "",
      authuser: a.authuser,
      pageId: typeof a.pageId === "string" && a.pageId.length > 0 ? a.pageId : null,
      isActive: Boolean(a.isActive),
      source
    }));
}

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

function ensureRefreshAlarm(): void {
  chrome.alarms.get(REFRESH_ALARM_NAME, (existing) => {
    if (!existing) {
      chrome.alarms.create(REFRESH_ALARM_NAME, { periodInMinutes: AUTO_REFRESH_MINUTES });
    }
  });
}

chrome.runtime.onInstalled.addListener(() => {
  ensureRefreshAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  ensureRefreshAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REFRESH_ALARM_NAME) {
    // loadVault() decrypts, checks autoExpiresAt TTL, and purges expired autoAccounts.
    void loadVault();
  }
});

// Clear per-tab bypass state when tabs close so tabId reuse never suppresses future prompts.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const bypassTabs = await loadBypassTabs();
  if (bypassTabs.delete(tabId)) {
    await saveBypassTabs(bypassTabs);
  }
});

function buildManualProfile(input: ManualProfileInput): AccountProfile {
  const authuser = Number.isInteger(input.authuser) && input.authuser >= 0 ? input.authuser : 0;
  const pageId = input.pageId && input.pageId.trim().length > 0 ? input.pageId.trim() : null;
  const name = input.name.trim();
  const handle = input.handle.trim();
  return {
    id: `manual:${authuser}:${pageId ?? "primary"}:${name}:${Date.now()}`,
    name,
    handle,
    avatarUrl: "",
    authuser,
    pageId,
    isActive: false,
    source: "manual"
  };
}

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

  if (message.type === "GET_PROFILES") {
    (async () => {
      const snap = await loadVault();
      sendResponse(snap);
    })();
    return true;
  }

  if (message.type === "SAVE_AUTO_ACCOUNTS") {
    (async () => {
      const snap = await loadVault();
      const autoAccounts = message.loggedIn ? sanitizeDisplayAccounts(message.accounts, "auto") : [];
      const payload: VaultPayload = {
        mode: snap.mode ?? EMPTY_PAYLOAD.mode,
        autoAccounts,
        manualAccounts: snap.manualAccounts,
        autoUpdatedAt: autoAccounts.length > 0 ? Date.now() : 0
      };
      await saveVault(payload);
      sendResponse({
        mode: payload.mode,
        autoAccounts: payload.autoAccounts,
        manualAccounts: payload.manualAccounts,
        autoExpired: false
      } satisfies ProfilesSnapshot);
    })();
    return true;
  }

  if (message.type === "SAVE_MANUAL_PROFILE") {
    (async () => {
      const snap = await loadVault();
      const created = buildManualProfile(message.profile);
      const manualAccounts = [...snap.manualAccounts, created];
      const payload: VaultPayload = {
        mode: "manual",
        autoAccounts: snap.autoAccounts,
        manualAccounts,
        autoUpdatedAt: snap.autoAccounts.length > 0 ? Date.now() : 0
      };
      await saveVault(payload);
      sendResponse({
        mode: payload.mode,
        autoAccounts: payload.autoAccounts,
        manualAccounts: payload.manualAccounts,
        autoExpired: false
      } satisfies ProfilesSnapshot);
    })();
    return true;
  }

  if (message.type === "DELETE_MANUAL_PROFILE") {
    (async () => {
      const snap = await loadVault();
      const manualAccounts = snap.manualAccounts.filter((a) => a.id !== message.id);
      const payload: VaultPayload = {
        mode: snap.mode,
        autoAccounts: snap.autoAccounts,
        manualAccounts,
        autoUpdatedAt: snap.autoAccounts.length > 0 ? Date.now() : 0
      };
      await saveVault(payload);
      sendResponse({
        mode: payload.mode,
        autoAccounts: payload.autoAccounts,
        manualAccounts: payload.manualAccounts,
        autoExpired: false
      } satisfies ProfilesSnapshot);
    })();
    return true;
  }

  if (message.type === "SET_MODE") {
    (async () => {
      const snap = await loadVault();
      const payload: VaultPayload = {
        mode: message.mode,
        autoAccounts: snap.autoAccounts,
        manualAccounts: snap.manualAccounts,
        autoUpdatedAt: snap.autoAccounts.length > 0 ? Date.now() : 0
      };
      await saveVault(payload);
      sendResponse({
        mode: payload.mode,
        autoAccounts: payload.autoAccounts,
        manualAccounts: payload.manualAccounts,
        autoExpired: false
      } satisfies ProfilesSnapshot);
    })();
    return true;
  }

  return false;
});
