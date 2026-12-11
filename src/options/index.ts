import { DEFAULT_SETTINGS, STORAGE_KEYS, type PickerSettings } from "../shared/types.js";

const enabledToggle = document.getElementById("enabled-toggle") as HTMLInputElement;
const videoOnlyToggle = document.getElementById("video-only-toggle") as HTMLInputElement;
const clearCacheBtn = document.getElementById("clear-cache-btn") as HTMLButtonElement;
const statusEl = document.getElementById("status") as HTMLElement;

function showStatus(text: string): void {
  statusEl.textContent = text;
  setTimeout(() => {
    if (statusEl.textContent === text) statusEl.textContent = "";
  }, 1800);
}

async function load(): Promise<void> {
  const raw = await chrome.storage.local.get(STORAGE_KEYS.settings);
  const stored = raw[STORAGE_KEYS.settings] as Partial<PickerSettings> | undefined;
  enabledToggle.checked = stored?.enabled ?? DEFAULT_SETTINGS.enabled;
  videoOnlyToggle.checked = stored?.videoLinksOnly ?? DEFAULT_SETTINGS.videoLinksOnly;
}

async function save(): Promise<void> {
  const settings: PickerSettings = {
    enabled: enabledToggle.checked,
    videoLinksOnly: videoOnlyToggle.checked
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.settings]: settings });
  showStatus("Saved");
}

enabledToggle.addEventListener("change", () => void save());
videoOnlyToggle.addEventListener("change", () => void save());
clearCacheBtn.addEventListener("click", () => {
  void chrome.storage.local.remove(STORAGE_KEYS.accounts).then(() => {
    showStatus("Cached accounts cleared");
  });
});

void load();
