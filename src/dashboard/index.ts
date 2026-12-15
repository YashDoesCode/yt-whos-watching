import { sanitizeAvatarUrl } from "../shared/accounts.js";
import { parseAndValidateConfig } from "../shared/config.js";
import {
  DEFAULT_SETTINGS,
  type AccountProfile,
  type ConfigBackup,
  type ControlSize,
  type DiagnosticsInfo,
  type ExtensionSettings,
  type OverlayTheme,
  type PickerMode,
  type ProfilesSnapshot,
  type SearchBarPosition,
  type SortMode,
  type TitlePosition
} from "../shared/types.js";
import { buildSwitchUrl } from "../shared/url.js";

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

const optEnabled = byId<HTMLInputElement>("opt-enabled");
const optNewTab = byId<HTMLInputElement>("opt-newtab");
const optReload = byId<HTMLInputElement>("opt-reload");
const optVideoOnly = byId<HTMLInputElement>("opt-video-only");
const optBlockMedia = byId<HTMLInputElement>("opt-block-media");
const optEsc = byId<HTMLInputElement>("opt-esc");
const optManualMode = byId<HTMLInputElement>("opt-manual-mode");
const optAnimateGradient = byId<HTMLInputElement>("opt-animate-gradient");
const optShowTitle = byId<HTMLInputElement>("opt-show-title");
const optTitle = byId<HTMLInputElement>("opt-title");
const optTitleSize = byId<HTMLSelectElement>("opt-title-size");
const optTitlePos = byId<HTMLSelectElement>("opt-title-pos");
const optShowSearch = byId<HTMLInputElement>("opt-show-search");
const optSearchSize = byId<HTMLSelectElement>("opt-search-size");
const optSearchPos = byId<HTMLSelectElement>("opt-search-pos");
const optTheme = byId<HTMLSelectElement>("opt-theme");
const optSortMode = byId<HTMLSelectElement>("opt-sort-mode");
const optMode = byId<HTMLSelectElement>("opt-mode");
const modeFieldEl = byId<HTMLElement>("mode-field");
const manualCardEl = byId<HTMLElement>("manual-profiles-card");
const backupStatusEl = byId<HTMLElement>("backup-status");
const importConfigFileInput = byId<HTMLInputElement>("import-config-file");

const autoListEl = byId<HTMLElement>("auto-accounts-list");
const manualListEl = byId<HTMLElement>("manual-accounts-list");
const syncStatusEl = byId<HTMLElement>("sync-status");
const statGoogle = byId<HTMLElement>("stat-google");
const statYouTube = byId<HTMLElement>("stat-youtube");
const statMerged = byId<HTMLElement>("stat-merged");
const statSync = byId<HTMLElement>("stat-sync");
const diagError = byId<HTMLElement>("diag-error");
const toastEl = byId<HTMLElement>("toast");

let currentSettings: ExtensionSettings = { ...DEFAULT_SETTINGS };
let currentSnapshot: ProfilesSnapshot = {
  mode: "auto",
  autoAccounts: [],
  manualAccounts: [],
  autoExpired: false,
  settings: currentSettings
};

let toastTimer: number | null = null;
function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("show"), 2400);
}

function renderSettings(settings: ExtensionSettings, mode: PickerMode): void {
  currentSettings = settings;
  optEnabled.checked = settings.enabled;
  optNewTab.checked = settings.promptOnNewTab;
  optReload.checked = settings.promptOnReload;
  optVideoOnly.checked = settings.promptOnVideoOnly;
  optBlockMedia.checked = settings.blockMediaPlayback;
  optEsc.checked = settings.allowEscDismiss;
  optManualMode.checked = Boolean(settings.enableManualMode);
  optAnimateGradient.checked = settings.animateAmbientGradient !== false;
  optShowTitle.checked = settings.showTitle !== false;
  optTitle.value = settings.overlayTitle;
  optTitleSize.value = settings.titleSize ?? "md";
  optTitlePos.value = settings.titlePosition ?? "top";
  optShowSearch.checked = settings.showSearchBar !== false;
  optSearchSize.value = settings.searchBarSize ?? "md";
  optSearchPos.value = settings.searchBarPosition ?? "below-title";
  optTheme.value = settings.theme;
  optSortMode.value = settings.sortMode ?? DEFAULT_SETTINGS.sortMode;
  optMode.value = settings.enableManualMode ? mode : "auto";
  modeFieldEl.hidden = !settings.enableManualMode;
  manualCardEl.hidden = !settings.enableManualMode;
}

function createAvatarNode(acc: AccountProfile): HTMLElement {
  const safeAvatar = acc.avatarUrl ? sanitizeAvatarUrl(acc.avatarUrl) : "";
  if (safeAvatar) {
    const img = document.createElement("img");
    img.className = "avatar";
    img.src = safeAvatar;
    img.alt = acc.name;
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => {
      const fallback = document.createElement("div");
      fallback.className = "avatar";
      fallback.textContent = acc.name.charAt(0).toUpperCase() || "?";
      img.replaceWith(fallback);
    });
    return img;
  }
  const fallback = document.createElement("div");
  fallback.className = "avatar";
  fallback.textContent = acc.name.charAt(0).toUpperCase() || "?";
  return fallback;
}

function renderAutoAccounts(accounts: AccountProfile[]): void {
  autoListEl.replaceChildren();
  const hiddenSet = new Set(currentSettings.hiddenAccountIds);

  if (accounts.length === 0) {
    const empty = document.createElement("div");
    empty.className = "account-sub";
    empty.textContent =
      "No signed-in Google or YouTube accounts detected yet. Sign into google.com or youtube.com, then click Refresh Accounts.";
    autoListEl.append(empty);
    return;
  }

  for (const acc of accounts) {
    const isHidden = hiddenSet.has(acc.id);
    const row = document.createElement("div");
    row.className = `account-row${isHidden ? " is-hidden" : ""}`;

    const main = document.createElement("div");
    main.className = "account-main";
    main.append(createAvatarNode(acc));

    const meta = document.createElement("div");
    meta.className = "account-meta";

    const nameRow = document.createElement("div");
    nameRow.className = "account-name";
    nameRow.textContent = acc.name;

    if (acc.isActive) {
      const badge = document.createElement("span");
      badge.className = "pill pill-active";
      badge.textContent = "Active";
      nameRow.append(badge);
    }

    const authBadge = document.createElement("span");
    authBadge.className = "pill";
    authBadge.textContent = acc.pageId ? `authuser=${acc.authuser} · brand` : `authuser=${acc.authuser}`;
    nameRow.append(authBadge);

    const sub = document.createElement("div");
    sub.className = "account-sub";
    sub.textContent = acc.email || acc.handle || buildSwitchUrl("https://www.youtube.com/", acc);

    meta.append(nameRow, sub);
    main.append(meta);

    const actions = document.createElement("div");
    actions.className = "account-actions";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "btn";
    openBtn.textContent = "Open YouTube";
    openBtn.addEventListener("click", () => {
      void chrome.runtime.sendMessage({ type: "OPEN_ACCOUNT_TAB", account: acc });
    });

    const toggleHideBtn = document.createElement("button");
    toggleHideBtn.type = "button";
    toggleHideBtn.className = "btn";
    toggleHideBtn.textContent = isHidden ? "Show in Picker" : "Hide";
    toggleHideBtn.addEventListener("click", async () => {
      const nextHidden = new Set(currentSettings.hiddenAccountIds);
      if (isHidden) {
        nextHidden.delete(acc.id);
      } else {
        nextHidden.add(acc.id);
      }
      const updated = (await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { hiddenAccountIds: Array.from(nextHidden) }
      })) as ExtensionSettings;
      currentSettings = updated;
      renderAutoAccounts(currentSnapshot.autoAccounts);
      showToast(isHidden ? `Showing ${acc.name} in picker` : `Hidden ${acc.name} from picker`);
    });

    actions.append(openBtn, toggleHideBtn);
    row.append(main, actions);
    autoListEl.append(row);
  }
}

function renderManualAccounts(accounts: AccountProfile[]): void {
  manualListEl.replaceChildren();
  if (accounts.length === 0) {
    const empty = document.createElement("div");
    empty.className = "account-sub";
    empty.textContent = "No manual profiles added yet.";
    manualListEl.append(empty);
    return;
  }

  for (const acc of accounts) {
    const row = document.createElement("div");
    row.className = "account-row";

    const main = document.createElement("div");
    main.className = "account-main";
    main.append(createAvatarNode(acc));

    const meta = document.createElement("div");
    meta.className = "account-meta";

    const nameRow = document.createElement("div");
    nameRow.className = "account-name";
    nameRow.textContent = acc.name;

    const badge = document.createElement("span");
    badge.className = "pill";
    badge.textContent = acc.pageId ? `authuser=${acc.authuser} · ${acc.pageId}` : `authuser=${acc.authuser}`;
    nameRow.append(badge);

    const sub = document.createElement("div");
    sub.className = "account-sub";
    sub.textContent = acc.email || acc.handle || "Manual profile";

    meta.append(nameRow, sub);
    main.append(meta);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", async () => {
      const snap = (await chrome.runtime.sendMessage({
        type: "DELETE_MANUAL_PROFILE",
        id: acc.id
      })) as ProfilesSnapshot;
      currentSnapshot = snap;
      renderManualAccounts(snap.manualAccounts);
      showToast(`Removed ${acc.name}`);
    });

    row.append(main, delBtn);
    manualListEl.append(row);
  }
}

function renderDiagnostics(diag: DiagnosticsInfo): void {
  statGoogle.textContent = String(diag.googleCount);
  statYouTube.textContent = String(diag.youtubeCount);
  statMerged.textContent = String(diag.mergedCount);
  statSync.textContent = diag.lastSyncAt
    ? new Date(diag.lastSyncAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : "Never";
  syncStatusEl.textContent =
    diag.mergedCount > 0 ? `${diag.mergedCount} account${diag.mergedCount === 1 ? "" : "s"} detected` : "No accounts found";
  const sourceSummary = diag.sourceStatus
    ? Object.entries(diag.sourceStatus)
        .map(([src, info]) => `${src}: ${info.ok ? "ok" : "err"}(${info.count}${info.detail ? `, ${info.detail}` : ""})`)
        .join(" · ")
    : "";
  diagError.textContent = [
    sourceSummary,
    diag.lastError ? `Last diagnostic note: ${diag.lastError}` : ""
  ]
    .filter(Boolean)
    .join(" | ");
}

async function patchSettings(patch: Partial<ExtensionSettings>, toastMsg = "Settings saved"): Promise<void> {
  const updated = (await chrome.runtime.sendMessage({
    type: "UPDATE_SETTINGS",
    patch
  })) as ExtensionSettings;
  currentSettings = updated;
  showToast(toastMsg);
}

async function loadAll(forceRefresh = false): Promise<void> {
  syncStatusEl.textContent = "Syncing…";
  const snap = (await chrome.runtime.sendMessage({
    type: forceRefresh ? "REFRESH_ACCOUNTS" : "GET_PROFILES"
  })) as ProfilesSnapshot;
  const diag = (await chrome.runtime.sendMessage({ type: "GET_DIAGNOSTICS" })) as DiagnosticsInfo;

  currentSnapshot = snap;
  renderSettings(snap.settings ?? DEFAULT_SETTINGS, snap.mode);
  renderAutoAccounts(snap.autoAccounts);
  renderManualAccounts(snap.manualAccounts);
  renderDiagnostics(diag);
}

// Wire toggles
optEnabled.addEventListener("change", () => void patchSettings({ enabled: optEnabled.checked }));
optNewTab.addEventListener("change", () => void patchSettings({ promptOnNewTab: optNewTab.checked }));
optReload.addEventListener("change", () => void patchSettings({ promptOnReload: optReload.checked }));
optVideoOnly.addEventListener("change", () => void patchSettings({ promptOnVideoOnly: optVideoOnly.checked }));
optBlockMedia.addEventListener("change", () => void patchSettings({ blockMediaPlayback: optBlockMedia.checked }));
optEsc.addEventListener("change", () => void patchSettings({ allowEscDismiss: optEsc.checked }));
optManualMode.addEventListener("change", async () => {
  const enabled = optManualMode.checked;
  await patchSettings(
    { enableManualMode: enabled },
    enabled ? "Manual mode enabled" : "Manual mode disabled (Auto only)"
  );
  renderSettings(currentSettings, enabled ? currentSnapshot.mode : "auto");
});
optAnimateGradient.addEventListener(
  "change",
  () => void patchSettings({ animateAmbientGradient: optAnimateGradient.checked })
);
optShowTitle.addEventListener(
  "change",
  () => void patchSettings({ showTitle: optShowTitle.checked })
);
optShowSearch.addEventListener(
  "change",
  () => void patchSettings({ showSearchBar: optShowSearch.checked })
);
optSortMode.addEventListener("change", async () => {
  const sortMode = optSortMode.value as SortMode;
  const snap = (await chrome.runtime.sendMessage({
    type: "SET_SORT_MODE",
    sortMode
  })) as ProfilesSnapshot | undefined;
  if (snap) {
    currentSnapshot = snap;
    renderSettings(snap.settings ?? currentSettings, snap.mode);
    renderAutoAccounts(snap.autoAccounts);
    renderManualAccounts(snap.manualAccounts);
  }
  showToast("Sort order updated");
});

byId("export-config-btn").addEventListener("click", async () => {
  const backup = (await chrome.runtime.sendMessage({ type: "EXPORT_CONFIG" })) as ConfigBackup | undefined;
  if (!backup) return;
  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "yt-whos-watching-config.json";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  backupStatusEl.style.color = "#86efac";
  backupStatusEl.textContent = `Exported configuration (schema v${backup.schemaVersion}) at ${new Date().toLocaleTimeString()}.`;
  showToast("Configuration exported");
});

byId("import-config-btn").addEventListener("click", () => {
  importConfigFileInput.click();
});

importConfigFileInput.addEventListener("change", async () => {
  const file = importConfigFileInput.files?.[0];
  importConfigFileInput.value = "";
  if (!file) return;

  try {
    const text = await file.text();
    const validated = parseAndValidateConfig(text);
    const res = (await chrome.runtime.sendMessage({
      type: "IMPORT_CONFIG",
      config: validated
    })) as { ok: boolean; snapshot?: ProfilesSnapshot; error?: string } | undefined;

    if (!res?.ok || !res.snapshot) {
      throw new Error(res?.error || "Failed to apply imported configuration.");
    }
    currentSnapshot = res.snapshot;
    renderSettings(res.snapshot.settings ?? currentSettings, res.snapshot.mode);
    renderAutoAccounts(res.snapshot.autoAccounts);
    renderManualAccounts(res.snapshot.manualAccounts);
    backupStatusEl.style.color = "#86efac";
    backupStatusEl.textContent = `Imported "${file.name}" (${validated.manualProfiles.length} manual profiles, sort: ${validated.settings.sortMode}).`;
    showToast("Configuration imported");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid configuration file.";
    backupStatusEl.style.color = "#fca5a5";
    backupStatusEl.textContent = msg;
    showToast(msg);
  }
});

byId("save-appearance-btn").addEventListener("click", async () => {
  await patchSettings(
    {
      overlayTitle: optTitle.value.trim() || DEFAULT_SETTINGS.overlayTitle,
      showTitle: optShowTitle.checked,
      titleSize: optTitleSize.value as ControlSize,
      titlePosition: optTitlePos.value as TitlePosition,
      showSearchBar: optShowSearch.checked,
      searchBarSize: optSearchSize.value as ControlSize,
      searchBarPosition: optSearchPos.value as SearchBarPosition,
      animateAmbientGradient: optAnimateGradient.checked,
      theme: optTheme.value as OverlayTheme
    },
    "Appearance & layout saved"
  );
  const mode: PickerMode = currentSettings.enableManualMode
    ? (optMode.value as PickerMode)
    : "auto";
  const snap = (await chrome.runtime.sendMessage({ type: "SET_MODE", mode })) as ProfilesSnapshot;
  currentSnapshot = snap;
});

byId("reset-btn").addEventListener("click", async () => {
  const reset = (await chrome.runtime.sendMessage({ type: "RESET_SETTINGS" })) as ExtensionSettings;
  renderSettings(reset, currentSnapshot.mode);
  renderAutoAccounts(currentSnapshot.autoAccounts);
  showToast("Reset to defaults");
});

byId("refresh-btn").addEventListener("click", async () => {
  await loadAll(true);
  showToast("Accounts refreshed");
});

byId("test-overlay-btn").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "TRIGGER_OVERLAY_ON_ACTIVE_TAB" });
});

byId<HTMLFormElement>("manual-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nameInput = byId<HTMLInputElement>("m-name");
  const handleInput = byId<HTMLInputElement>("m-handle");
  const authInput = byId<HTMLInputElement>("m-authuser");
  const pageInput = byId<HTMLInputElement>("m-pageid");

  const name = nameInput.value.trim();
  if (!name) return;
  const rawHandle = handleInput.value.trim();

  const snap = (await chrome.runtime.sendMessage({
    type: "SAVE_MANUAL_PROFILE",
    profile: {
      name,
      email: rawHandle.includes("@") && rawHandle.includes(".") ? rawHandle : undefined,
      handle: rawHandle,
      authuser: Math.max(0, Number.parseInt(authInput.value, 10) || 0),
      pageId: pageInput.value.trim() || null
    }
  })) as ProfilesSnapshot;

  currentSnapshot = snap;
  renderManualAccounts(snap.manualAccounts);
  nameInput.value = "";
  handleInput.value = "";
  authInput.value = "0";
  pageInput.value = "";
  showToast(`Added manual profile "${name}"`);
});

// Auto-refresh on dashboard open so detected accounts are immediately up to date
void loadAll(true);
