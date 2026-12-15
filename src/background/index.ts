import {
  diffCachedWithLiveAccounts,
  mergeAccountLists,
  parseAccountSwitcherText,
  parseChannelSwitcherHtml,
  parseGoogleListAccounts,
  sanitizeAvatarUrl,
  sortAccounts
} from "../shared/accounts.js";
import { exportConfig, parseAndValidateConfig } from "../shared/config.js";
import { evaluateNavigationPrompt } from "../shared/navigation.js";
import {
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  type AccountProfile,
  type DiagnosticsInfo,
  type DisplayCacheRecord,
  type EncryptedVaultRecord,
  type ExtensionSettings,
  type ManualProfileInput,
  type PickerMode,
  type ProfilesSnapshot,
  type RuntimeMessage,
  type SortMode,
  type SourceDiagnostic,
  type VaultPayload
} from "../shared/types.js";
import { buildSwitchUrl, isValidSwitchUrl } from "../shared/url.js";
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

const DEFAULT_DIAGNOSTICS: DiagnosticsInfo = {
  lastSyncAt: 0,
  googleCount: 0,
  youtubeCount: 0,
  mergedCount: 0,
  lastError: null
};

const memoryBypassTabs = new Map<number, number>();

function isValidSortMode(val: unknown): val is SortMode {
  return val === "name-asc" || val === "name-desc" || val === "last-used" || val === "manual";
}

async function loadSettings(): Promise<ExtensionSettings> {
  const raw = await chrome.storage.local.get(STORAGE_KEYS.settings);
  const stored = raw[STORAGE_KEYS.settings] as Partial<ExtensionSettings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...(stored ?? {}),
    hiddenAccountIds: Array.isArray(stored?.hiddenAccountIds) ? stored.hiddenAccountIds : [],
    sortMode: isValidSortMode(stored?.sortMode) ? stored.sortMode : DEFAULT_SETTINGS.sortMode,
    manualOrder: Array.isArray(stored?.manualOrder) ? stored.manualOrder : [],
    lastUsedAt:
      stored?.lastUsedAt && typeof stored.lastUsedAt === "object" && !Array.isArray(stored.lastUsedAt)
        ? stored.lastUsedAt
        : {}
  };
}

async function saveSettings(patch: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const current = await loadSettings();
  const next: ExtensionSettings = {
    ...current,
    ...patch,
    overlayTitle:
      typeof patch.overlayTitle === "string" && patch.overlayTitle.trim().length > 0
        ? patch.overlayTitle.trim()
        : current.overlayTitle || DEFAULT_SETTINGS.overlayTitle,
    hiddenAccountIds: Array.isArray(patch.hiddenAccountIds)
      ? patch.hiddenAccountIds
      : current.hiddenAccountIds,
    sortMode: isValidSortMode(patch.sortMode) ? patch.sortMode : current.sortMode,
    manualOrder: Array.isArray(patch.manualOrder) ? patch.manualOrder : current.manualOrder,
    lastUsedAt:
      patch.lastUsedAt && typeof patch.lastUsedAt === "object" && !Array.isArray(patch.lastUsedAt)
        ? patch.lastUsedAt
        : current.lastUsedAt
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.settings]: next });
  return next;
}

function applySortToSnapshot(snap: ProfilesSnapshot): ProfilesSnapshot {
  const s = snap.settings ?? DEFAULT_SETTINGS;
  return {
    ...snap,
    autoAccounts: sortAccounts(snap.autoAccounts, s.sortMode, s.manualOrder, s.lastUsedAt),
    manualAccounts: sortAccounts(snap.manualAccounts, s.sortMode, s.manualOrder, s.lastUsedAt)
  };
}

async function loadDiagnostics(): Promise<DiagnosticsInfo> {
  const raw = await chrome.storage.local.get(STORAGE_KEYS.diagnostics);
  const stored = raw[STORAGE_KEYS.diagnostics] as Partial<DiagnosticsInfo> | undefined;
  return { ...DEFAULT_DIAGNOSTICS, ...(stored ?? {}) };
}

async function saveDiagnostics(info: DiagnosticsInfo): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.diagnostics]: info });
}

async function loadVault(): Promise<ProfilesSnapshot> {
  const settings = await loadSettings();
  const raw = await chrome.storage.local.get([
    STORAGE_KEYS.vault,
    STORAGE_KEYS.fallbackVault,
    STORAGE_KEYS.displayCache
  ]);
  const record = raw[STORAGE_KEYS.vault] as EncryptedVaultRecord | undefined;
  const displayCache = raw[STORAGE_KEYS.displayCache] as DisplayCacheRecord | undefined;

  if (record && record.v === 1) {
    try {
      const key = await getOrCreateVaultKey();
      const decrypted = await decryptVault(record, key);
      const cachedAuto =
        decrypted.autoExpired && Array.isArray(displayCache?.autoAccounts)
          ? displayCache.autoAccounts
          : decrypted.autoAccounts;
      return {
        mode: decrypted.mode,
        autoAccounts: cachedAuto,
        manualAccounts: decrypted.manualAccounts,
        autoExpired: decrypted.autoExpired,
        settings
      };
    } catch {
      await chrome.storage.local.remove(STORAGE_KEYS.vault);
    }
  }

  // Fallback for environments where IndexedDB key storage is unavailable (e.g. restricted incognito)
  const plain = raw[STORAGE_KEYS.fallbackVault] as VaultPayload | undefined;
  if (plain && typeof plain === "object") {
    return {
      mode: plain.mode === "manual" ? "manual" : "auto",
      autoAccounts: Array.isArray(plain.autoAccounts) ? plain.autoAccounts : [],
      manualAccounts: Array.isArray(plain.manualAccounts) ? plain.manualAccounts : [],
      autoExpired: false,
      settings
    };
  }

  if (displayCache && typeof displayCache === "object") {
    return {
      mode: displayCache.mode === "manual" ? "manual" : "auto",
      autoAccounts: Array.isArray(displayCache.autoAccounts) ? displayCache.autoAccounts : [],
      manualAccounts: Array.isArray(displayCache.manualAccounts) ? displayCache.manualAccounts : [],
      autoExpired: false,
      settings
    };
  }

  return { mode: "auto", autoAccounts: [], manualAccounts: [], autoExpired: false, settings };
}

async function saveVault(payload: VaultPayload): Promise<void> {
  const displayCache: DisplayCacheRecord = {
    mode: payload.mode,
    autoAccounts: payload.autoAccounts,
    manualAccounts: payload.manualAccounts,
    updatedAt: Date.now()
  };
  try {
    const key = await getOrCreateVaultKey();
    const encrypted = await encryptVault(payload, key);
    await chrome.storage.local.set({
      [STORAGE_KEYS.vault]: encrypted,
      [STORAGE_KEYS.displayCache]: displayCache
    });
    await chrome.storage.local.remove(STORAGE_KEYS.fallbackVault);
  } catch {
    await chrome.storage.local.set({
      [STORAGE_KEYS.fallbackVault]: payload,
      [STORAGE_KEYS.displayCache]: displayCache
    });
  }
}

function sanitizeDisplayAccounts(accounts: AccountProfile[], source: PickerMode): AccountProfile[] {
  return accounts
    .filter((a) => a && typeof a.name === "string" && a.name.trim().length > 0 && typeof a.authuser === "number")
    .map((a) => ({
      id: String(a.id),
      name: a.name.trim(),
      email: typeof a.email === "string" && a.email.trim().length > 0 ? a.email.trim() : undefined,
      handle: typeof a.handle === "string" ? a.handle.trim() : "",
      avatarUrl: typeof a.avatarUrl === "string" ? sanitizeAvatarUrl(a.avatarUrl) : "",
      authuser: a.authuser,
      pageId: typeof a.pageId === "string" && a.pageId.length > 0 ? a.pageId : null,
      channelId: typeof a.channelId === "string" && a.channelId.trim().length > 0 ? a.channelId.trim() : undefined,
      isActive: Boolean(a.isActive),
      signedOut: a.signedOut ? true : undefined,
      isFallback: a.isFallback ? true : undefined,
      rawSwitchUrl:
        typeof a.rawSwitchUrl === "string" && isValidSwitchUrl(a.rawSwitchUrl)
          ? a.rawSwitchUrl
          : undefined,
      source
    }));
}

async function fetchGoogleListAccounts(): Promise<{ accounts: AccountProfile[]; error: string | null; status: SourceDiagnostic }> {
  const urls = [
    "https://accounts.google.com/ListAccounts?gpsia=1&source=ogb&json=standard",
    "https://accounts.google.com/ListAccounts?gpsia=1&source=ChromiumBrowser&json=standard"
  ];
  let lastError: string | null = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: "GET",
        credentials: "include"
      });
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        continue;
      }
      const text = await res.text();
      const accounts = parseGoogleListAccounts(text);
      if (accounts.length > 0 || url === urls[urls.length - 1]) {
        return {
          accounts,
          error: null,
          status: { ok: true, count: accounts.length, detail: `HTTP ${res.status}` }
        };
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : "ListAccounts failed";
    }
  }
  return {
    accounts: [],
    error: lastError ?? "ListAccounts failed",
    status: { ok: false, count: 0, detail: lastError ?? "Failed" }
  };
}

async function fetchYouTubeChannelSwitcher(): Promise<{ accounts: AccountProfile[]; error: string | null; status: SourceDiagnostic }> {
  try {
    const res = await fetch("https://www.youtube.com/channel_switcher", {
      method: "GET",
      credentials: "include"
    });
    if (!res.ok) {
      return {
        accounts: [],
        error: `channel_switcher HTTP ${res.status}`,
        status: { ok: false, count: 0, detail: `HTTP ${res.status}` }
      };
    }
    const html = await res.text();
    const parsed = parseChannelSwitcherHtml(html);
    return {
      accounts: parsed.accounts,
      error: null,
      status: { ok: true, count: parsed.accounts.length, detail: `HTTP ${res.status}` }
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "channel_switcher failed";
    return { accounts: [], error: msg, status: { ok: false, count: 0, detail: msg } };
  }
}

async function fetchYouTubeSwitcherAccounts(): Promise<{ accounts: AccountProfile[]; error: string | null; status: SourceDiagnostic }> {
  try {
    const res = await fetch("https://www.youtube.com/getAccountSwitcherEndpoint", {
      method: "GET",
      credentials: "include",
      headers: { "X-Youtube-Client-Name": "1" }
    });
    if (!res.ok) {
      return {
        accounts: [],
        error: `getAccountSwitcherEndpoint HTTP ${res.status}`,
        status: { ok: false, count: 0, detail: `HTTP ${res.status}` }
      };
    }
    const text = await res.text();
    const parsed = parseAccountSwitcherText(text);
    return {
      accounts: parsed.accounts,
      error: null,
      status: { ok: true, count: parsed.accounts.length, detail: `HTTP ${res.status}` }
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "YouTube switcher failed";
    return { accounts: [], error: msg, status: { ok: false, count: 0, detail: msg } };
  }
}

async function refreshAccountsFromBrowser(): Promise<ProfilesSnapshot> {
  const [snap, googleRes, switcherHtmlRes, switcherEpRes] = await Promise.all([
    loadVault(),
    fetchGoogleListAccounts(),
    fetchYouTubeChannelSwitcher(),
    fetchYouTubeSwitcherAccounts()
  ]);

  const ytMerged = mergeAccountLists(switcherHtmlRes.accounts, switcherEpRes.accounts);
  const liveMerged = sanitizeDisplayAccounts(
    mergeAccountLists(ytMerged, googleRes.accounts),
    "auto"
  );
  const definitiveLiveCheck =
    liveMerged.some((a) => !a.isFallback) ||
    (switcherHtmlRes.status.ok && switcherEpRes.status.ok && googleRes.status.ok && liveMerged.length === 0);
  const hiddenIds = new Set(snap.settings?.hiddenAccountIds ?? []);
  const finalAuto = diffCachedWithLiveAccounts(snap.autoAccounts, liveMerged, {
    definitiveLiveCheck,
    hiddenIds
  });

  const errors = [googleRes.error, switcherHtmlRes.error, switcherEpRes.error].filter(Boolean);
  await saveDiagnostics({
    lastSyncAt: Date.now(),
    googleCount: googleRes.accounts.length,
    youtubeCount: ytMerged.length,
    mergedCount: finalAuto.length,
    lastError: finalAuto.length === 0 && errors.length > 0 ? errors.join(" | ") : null,
    sourceStatus: {
      channel_switcher: switcherHtmlRes.status,
      getAccountSwitcherEndpoint: switcherEpRes.status,
      ListAccounts: googleRes.status
    }
  });

  const payload: VaultPayload = {
    mode: snap.mode ?? EMPTY_PAYLOAD.mode,
    autoAccounts: finalAuto,
    manualAccounts: snap.manualAccounts,
    autoUpdatedAt: finalAuto.length > 0 ? Date.now() : 0
  };
  await saveVault(payload);

  return applySortToSnapshot({
    mode: payload.mode,
    autoAccounts: payload.autoAccounts,
    manualAccounts: payload.manualAccounts,
    autoExpired: false,
    settings: snap.settings
  });
}

async function openOrFocusDashboard(): Promise<void> {
  const dashboardUrl = chrome.runtime.getURL("dashboard.html");
  const tabs = await chrome.tabs.query({ url: dashboardUrl });
  const existing = tabs[0];
  if (existing?.id !== undefined) {
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId !== undefined) {
      await chrome.windows.update(existing.windowId, { focused: true });
    }
    return;
  }
  await chrome.tabs.create({ url: dashboardUrl });
}

async function loadBypassTabs(): Promise<Map<number, number>> {
  try {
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
  } catch {
    return new Map(memoryBypassTabs);
  }
}

async function saveBypassTabs(bypassTabs: Map<number, number>): Promise<void> {
  memoryBypassTabs.clear();
  const bypassObj: Record<string, number> = {};
  for (const [id, ts] of bypassTabs.entries()) {
    bypassObj[String(id)] = ts;
    memoryBypassTabs.set(id, ts);
  }
  try {
    await chrome.storage.session.set({
      [STORAGE_KEYS.bypassTabs]: bypassObj
    });
  } catch {
    // Keep in-memory fallback
  }
}

async function ensureRefreshAlarm(): Promise<void> {
  const existing = await chrome.alarms.get(REFRESH_ALARM_NAME);
  if (!existing) {
    chrome.alarms.create(REFRESH_ALARM_NAME, { periodInMinutes: AUTO_REFRESH_MINUTES });
  }
}

chrome.action.onClicked.addListener(() => {
  void openOrFocusDashboard();
});

chrome.runtime.onInstalled.addListener(() => {
  void ensureRefreshAlarm();
  void refreshAccountsFromBrowser();
});

chrome.runtime.onStartup.addListener(() => {
  void ensureRefreshAlarm();
  void refreshAccountsFromBrowser();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REFRESH_ALARM_NAME) {
    void refreshAccountsFromBrowser();
  }
});

// Clear per-tab bypass state when tabs close so tabId reuse never suppresses future prompts.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  try {
    const bypassTabs = await loadBypassTabs();
    if (bypassTabs.delete(tabId)) {
      await saveBypassTabs(bypassTabs);
    }
  } catch {
    // Ignore cleanup errors during service worker teardown
  }
});

function buildManualProfile(input: ManualProfileInput): AccountProfile {
  const authuser = Number.isInteger(input.authuser) && input.authuser >= 0 ? input.authuser : 0;
  const pageId = input.pageId && input.pageId.trim().length > 0 ? input.pageId.trim() : null;
  const rawChan = input.channelId?.trim() ?? "";
  const channelId = rawChan ? (rawChan.startsWith("UC") ? rawChan : `UC${rawChan}`) : undefined;
  const name = input.name.trim();
  const email = input.email?.trim() || undefined;
  const handle = input.handle.trim() || email || "";
  return {
    id: `manual:${authuser}:${pageId ?? "primary"}:${name}:${Date.now()}`,
    name,
    email,
    handle,
    avatarUrl: "",
    authuser,
    pageId,
    channelId,
    isActive: false,
    source: "manual"
  };
}

chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
  const tabId = sender.tab?.id;

  if (message.type === "OPEN_DASHBOARD") {
    void openOrFocusDashboard().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message.type === "OPEN_ACCOUNT_TAB") {
    (async () => {
      const url = buildSwitchUrl("https://www.youtube.com/", message.account);
      const tab = await chrome.tabs.create({ url });
      if (tab.id !== undefined) {
        const bypassTabs = await loadBypassTabs();
        bypassTabs.set(tab.id, Date.now());
        await saveBypassTabs(bypassTabs);
      }
      sendResponse({ ok: true, tabId: tab.id });
    })();
    return true;
  }

  if (message.type === "CHECK_SHOULD_PROMPT") {
    if (tabId === undefined) {
      sendResponse({ show: false });
      return false;
    }
    const frameId = sender.frameId ?? 0;
    (async () => {
      const [bypassTabs, settings] = await Promise.all([loadBypassTabs(), loadSettings()]);
      const result = evaluateNavigationPrompt({
        tabId,
        frameId,
        url: message.url,
        bypassTabs,
        navigationType: message.navigationType,
        settings
      });
      if (result.consumedBypass) {
        await saveBypassTabs(bypassTabs);
      }
      sendResponse({ show: result.show, settings });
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
      sendResponse(applySortToSnapshot(snap));
    })();
    return true;
  }

  if (message.type === "RECORD_ACCOUNT_USAGE") {
    (async () => {
      const settings = await loadSettings();
      const nextLastUsedAt = {
        ...settings.lastUsedAt,
        [message.accountId]: Date.now()
      };
      const updated = await saveSettings({ lastUsedAt: nextLastUsedAt });
      const snap = await loadVault();
      sendResponse(applySortToSnapshot({ ...snap, settings: updated }));
    })();
    return true;
  }

  if (message.type === "REFRESH_ACCOUNTS") {
    (async () => {
      const snap = await refreshAccountsFromBrowser();
      sendResponse(snap);
    })();
    return true;
  }

  if (message.type === "SAVE_AUTO_ACCOUNTS") {
    (async () => {
      const [snap, existingDiag, googleRes] = await Promise.all([
        loadVault(),
        loadDiagnostics(),
        fetchGoogleListAccounts()
      ]);
      const incoming = message.loggedIn ? sanitizeDisplayAccounts(message.accounts, "auto") : [];
      const liveMerged = sanitizeDisplayAccounts(
        mergeAccountLists(incoming, googleRes.accounts),
        "auto"
      );
      const sourceStatuses = Object.values(message.sourceStatus ?? {});
      const anyYtOk = sourceStatuses.some((s) => s.ok);
      const definitiveLiveCheck =
        liveMerged.some((a) => !a.isFallback) ||
        (!message.loggedIn &&
          googleRes.status.ok &&
          googleRes.accounts.length === 0 &&
          (anyYtOk || sourceStatuses.length === 0));

      const hiddenIds = new Set(snap.settings?.hiddenAccountIds ?? []);
      const finalAuto = diffCachedWithLiveAccounts(snap.autoAccounts, liveMerged, {
        definitiveLiveCheck,
        hiddenIds
      });

      await saveDiagnostics({
        lastSyncAt: Date.now(),
        googleCount: googleRes.accounts.length,
        youtubeCount: incoming.length,
        mergedCount: finalAuto.length,
        lastError: finalAuto.length === 0 ? googleRes.error : null,
        sourceStatus: {
          ...(existingDiag.sourceStatus ?? {}),
          ...(message.sourceStatus ?? {}),
          ListAccounts: googleRes.status
        }
      });

      const payload: VaultPayload = {
        mode: snap.mode ?? EMPTY_PAYLOAD.mode,
        autoAccounts: finalAuto,
        manualAccounts: snap.manualAccounts,
        autoUpdatedAt: finalAuto.length > 0 ? Date.now() : 0
      };
      await saveVault(payload);
      sendResponse(applySortToSnapshot({
        mode: payload.mode,
        autoAccounts: payload.autoAccounts,
        manualAccounts: payload.manualAccounts,
        autoExpired: false,
        settings: snap.settings
      }));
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
      sendResponse(applySortToSnapshot({
        mode: payload.mode,
        autoAccounts: payload.autoAccounts,
        manualAccounts: payload.manualAccounts,
        autoExpired: false,
        settings: snap.settings
      }));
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
      sendResponse(applySortToSnapshot({
        mode: payload.mode,
        autoAccounts: payload.autoAccounts,
        manualAccounts: payload.manualAccounts,
        autoExpired: false,
        settings: snap.settings
      }));
    })();
    return true;
  }

  if (message.type === "SET_MODE") {
    (async () => {
      const snap = await loadVault();
      const effectiveMode: PickerMode = snap.settings?.enableManualMode ? message.mode : "auto";
      const payload: VaultPayload = {
        mode: effectiveMode,
        autoAccounts: snap.autoAccounts,
        manualAccounts: snap.manualAccounts,
        autoUpdatedAt: snap.autoAccounts.length > 0 ? Date.now() : 0
      };
      await saveVault(payload);
      sendResponse(applySortToSnapshot({
        mode: payload.mode,
        autoAccounts: payload.autoAccounts,
        manualAccounts: payload.manualAccounts,
        autoExpired: false,
        settings: snap.settings
      }));
    })();
    return true;
  }

  if (message.type === "TOGGLE_HIDE_ACCOUNT") {
    (async () => {
      const settings = await loadSettings();
      const hidden = new Set(settings.hiddenAccountIds ?? []);
      const nextHidden =
        message.hidden !== undefined ? message.hidden : !hidden.has(message.accountId);
      if (nextHidden) {
        hidden.add(message.accountId);
      } else {
        hidden.delete(message.accountId);
      }
      const updatedSettings = await saveSettings({
        hiddenAccountIds: Array.from(hidden)
      });
      const snap = await loadVault();
      sendResponse(applySortToSnapshot({
        ...snap,
        settings: updatedSettings
      }));
    })();
    return true;
  }

  if (message.type === "SET_SORT_MODE") {
    (async () => {
      const sortMode = isValidSortMode(message.sortMode) ? message.sortMode : DEFAULT_SETTINGS.sortMode;
      const updatedSettings = await saveSettings({ sortMode });
      const snap = await loadVault();
      sendResponse(applySortToSnapshot({ ...snap, settings: updatedSettings }));
    })();
    return true;
  }

  if (message.type === "SAVE_MANUAL_ORDER") {
    (async () => {
      const cleanOrder = Array.from(new Set(message.manualOrder.filter((id) => typeof id === "string" && id.length > 0)));
      const sortMode = message.sortMode && isValidSortMode(message.sortMode) ? message.sortMode : "manual";
      const updatedSettings = await saveSettings({
        manualOrder: cleanOrder,
        sortMode
      });
      const snap = await loadVault();
      sendResponse(applySortToSnapshot({ ...snap, settings: updatedSettings }));
    })();
    return true;
  }

  if (message.type === "EXPORT_CONFIG") {
    (async () => {
      const snap = await loadVault();
      sendResponse(exportConfig(snap));
    })();
    return true;
  }

  if (message.type === "IMPORT_CONFIG") {
    (async () => {
      try {
        const validated = parseAndValidateConfig(JSON.stringify(message.config));
        const updatedSettings = await saveSettings({
          ...validated.settings,
          hiddenAccountIds: validated.hiddenAccountIds,
          manualOrder: validated.manualOrder,
          lastUsedAt: validated.lastUsedAt
        });
        const snap = await loadVault();
        const payload: VaultPayload = {
          mode: snap.mode,
          autoAccounts: snap.autoAccounts,
          manualAccounts: validated.manualProfiles,
          autoUpdatedAt: snap.autoAccounts.length > 0 ? Date.now() : 0
        };
        await saveVault(payload);
        sendResponse({
          ok: true,
          snapshot: applySortToSnapshot({
            mode: payload.mode,
            autoAccounts: payload.autoAccounts,
            manualAccounts: payload.manualAccounts,
            autoExpired: false,
            settings: updatedSettings
          })
        });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : "Failed to import configuration."
        });
      }
    })();
    return true;
  }

  if (message.type === "GET_SETTINGS") {
    (async () => {
      const settings = await loadSettings();
      sendResponse(settings);
    })();
    return true;
  }

  if (message.type === "UPDATE_SETTINGS") {
    (async () => {
      const settings = await saveSettings(message.patch);
      if (message.patch.enableManualMode === false) {
        const snap = await loadVault();
        if (snap.mode === "manual") {
          await saveVault({
            mode: "auto",
            autoAccounts: snap.autoAccounts,
            manualAccounts: snap.manualAccounts,
            autoUpdatedAt: snap.autoAccounts.length > 0 ? Date.now() : 0
          });
        }
      }
      sendResponse(settings);
    })();
    return true;
  }

  if (message.type === "RESET_SETTINGS") {
    (async () => {
      await chrome.storage.local.set({ [STORAGE_KEYS.settings]: DEFAULT_SETTINGS });
      sendResponse(DEFAULT_SETTINGS);
    })();
    return true;
  }

  if (message.type === "GET_DIAGNOSTICS") {
    (async () => {
      const diag = await loadDiagnostics();
      sendResponse(diag);
    })();
    return true;
  }

  if (message.type === "TRIGGER_OVERLAY_ON_ACTIVE_TAB") {
    (async () => {
      const ytTabs = await chrome.tabs.query({
        url: ["*://www.youtube.com/*", "*://m.youtube.com/*"]
      });
      const targetTab = ytTabs.find((t) => t.active) ?? ytTabs[0];
      if (targetTab?.id !== undefined) {
        await chrome.tabs.update(targetTab.id, { active: true });
        if (targetTab.windowId !== undefined) {
          await chrome.windows.update(targetTab.windowId, { focused: true });
        }
        try {
          await chrome.tabs.sendMessage(targetTab.id, { type: "SHOW_OVERLAY_NOW" });
          sendResponse({ ok: true, openedNew: false });
        } catch {
          await chrome.tabs.reload(targetTab.id);
          sendResponse({ ok: true, openedNew: false, reloaded: true });
        }
        return;
      }
      await chrome.tabs.create({ url: "https://www.youtube.com/" });
      sendResponse({ ok: true, openedNew: true });
    })();
    return true;
  }

  return false;
});
