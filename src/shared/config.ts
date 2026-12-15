import { sanitizeAvatarUrl } from "./accounts.ts";
import {
  DEFAULT_SETTINGS,
  type AccountProfile,
  type ConfigBackup,
  type ConfigBackupSettings,
  type ControlSize,
  type ExtensionSettings,
  type OverlayTheme,
  type ProfilesSnapshot,
  type SearchBarPosition,
  type SortMode,
  type TitlePosition
} from "./types.ts";
import { isValidSwitchUrl } from "./url.ts";

const VALID_SORT_MODES = new Set<SortMode>(["name-asc", "name-desc", "last-used", "manual"]);
const VALID_THEMES = new Set<OverlayTheme>(["midnight", "oled", "slate"]);
const VALID_SIZES = new Set<ControlSize>(["sm", "md", "lg"]);
const VALID_TITLE_POS = new Set<TitlePosition>(["top", "center-above-profiles"]);
const VALID_SEARCH_POS = new Set<SearchBarPosition>(["below-title", "above-profiles", "below-profiles"]);
const MAX_ARRAY_ITEMS = 500;
const MAX_TITLE_LENGTH = 120;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateStringList(raw: unknown, fieldName: string): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Invalid config: "${fieldName}" must be an array.`);
  }
  if (raw.length > MAX_ARRAY_ITEMS) {
    throw new Error(`Invalid config: "${fieldName}" exceeds ${MAX_ARRAY_ITEMS} entries.`);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || item.trim().length === 0 || item.length > 256) {
      throw new Error(`Invalid config: "${fieldName}" contains an invalid account ID.`);
    }
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function validateLastUsedMap(raw: unknown): Record<string, number> {
  if (raw === undefined) return {};
  if (!isPlainObject(raw)) {
    throw new Error('Invalid config: "lastUsedAt" must be an object.');
  }
  const entries = Object.entries(raw);
  if (entries.length > MAX_ARRAY_ITEMS) {
    throw new Error(`Invalid config: "lastUsedAt" exceeds ${MAX_ARRAY_ITEMS} entries.`);
  }
  const out: Record<string, number> = {};
  for (const [key, val] of entries) {
    if (typeof key !== "string" || key.trim().length === 0 || key.length > 256) {
      throw new Error('Invalid config: "lastUsedAt" contains an invalid key.');
    }
    if (typeof val !== "number" || !Number.isFinite(val) || val < 0) {
      throw new Error(`Invalid config: "lastUsedAt.${key}" must be a non-negative timestamp.`);
    }
    out[key] = Math.floor(val);
  }
  return out;
}

function validateManualProfiles(raw: unknown): AccountProfile[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new Error('Invalid config: "manualProfiles" must be an array.');
  }
  if (raw.length > MAX_ARRAY_ITEMS) {
    throw new Error(`Invalid config: "manualProfiles" exceeds ${MAX_ARRAY_ITEMS} entries.`);
  }
  return raw.map((item, idx) => {
    if (!isPlainObject(item)) {
      throw new Error(`Invalid config: manualProfiles[${idx}] must be an object.`);
    }
    if (typeof item.id !== "string" || item.id.trim().length === 0 || item.id.length > 256) {
      throw new Error(`Invalid config: manualProfiles[${idx}].id must be a non-empty string.`);
    }
    if (typeof item.name !== "string" || item.name.trim().length === 0 || item.name.length > 160) {
      throw new Error(`Invalid config: manualProfiles[${idx}].name must be a non-empty string.`);
    }
    if (typeof item.authuser !== "number" || !Number.isInteger(item.authuser) || item.authuser < 0 || item.authuser > 100) {
      throw new Error(`Invalid config: manualProfiles[${idx}].authuser must be a non-negative integer.`);
    }
    if (item.pageId !== null && item.pageId !== undefined && (typeof item.pageId !== "string" || item.pageId.length > 128)) {
      throw new Error(`Invalid config: manualProfiles[${idx}].pageId must be a string or null.`);
    }
    const rawAvatar = typeof item.avatarUrl === "string" ? item.avatarUrl.trim() : "";
    if (item.avatarUrl !== undefined && typeof item.avatarUrl !== "string") {
      throw new Error(`Invalid config: manualProfiles[${idx}].avatarUrl must be a string.`);
    }
    const safeAvatar = rawAvatar ? sanitizeAvatarUrl(rawAvatar) : "";
    if (rawAvatar && !safeAvatar) {
      throw new Error(`Invalid config: manualProfiles[${idx}].avatarUrl must be a safe HTTPS URL.`);
    }
    const rawSwitch =
      typeof item.rawSwitchUrl === "string" && isValidSwitchUrl(item.rawSwitchUrl)
        ? item.rawSwitchUrl
        : undefined;

    return {
      id: item.id.trim(),
      name: item.name.trim(),
      email: typeof item.email === "string" && item.email.trim().length > 0 ? item.email.trim().slice(0, 160) : undefined,
      handle: typeof item.handle === "string" ? item.handle.trim().slice(0, 160) : "",
      avatarUrl: safeAvatar,
      authuser: item.authuser,
      pageId: typeof item.pageId === "string" && item.pageId.trim().length > 0 ? item.pageId.trim() : null,
      channelId:
        typeof item.channelId === "string" && item.channelId.trim().length > 0
          ? item.channelId.trim().slice(0, 64)
          : undefined,
      isActive: Boolean(item.isActive),
      signedOut: item.signedOut ? true : undefined,
      rawSwitchUrl: rawSwitch,
      source: "manual"
    };
  });
}

function readBool(obj: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const val = obj[key];
  if (val === undefined) return fallback;
  if (typeof val !== "boolean") {
    throw new Error(`Invalid config: settings.${key} must be a boolean.`);
  }
  return val;
}

function readEnum<T extends string>(
  obj: Record<string, unknown>,
  key: string,
  allowed: Set<T>,
  fallback: T
): T {
  const val = obj[key];
  if (val === undefined) return fallback;
  if (typeof val !== "string" || !allowed.has(val as T)) {
    throw new Error(`Invalid config: settings.${key} has an unsupported value.`);
  }
  return val as T;
}

/**
 * Builds a portable, strictly display-only JSON backup (schemaVersion: 1).
 * Never exports cookies, SAPISID, credentials, or tokens.
 */
export function exportConfig(
  snapshot: ProfilesSnapshot,
  exportedAt = new Date().toISOString()
): ConfigBackup {
  const s: ExtensionSettings = { ...DEFAULT_SETTINGS, ...(snapshot.settings ?? {}) };
  const settings: ConfigBackupSettings = {
    enabled: Boolean(s.enabled),
    promptOnNewTab: Boolean(s.promptOnNewTab),
    promptOnReload: Boolean(s.promptOnReload),
    promptOnVideoOnly: Boolean(s.promptOnVideoOnly),
    blockMediaPlayback: Boolean(s.blockMediaPlayback),
    allowEscDismiss: Boolean(s.allowEscDismiss),
    enableManualMode: Boolean(s.enableManualMode),
    showTitle: Boolean(s.showTitle),
    titleSize: VALID_SIZES.has(s.titleSize) ? s.titleSize : DEFAULT_SETTINGS.titleSize,
    titlePosition: VALID_TITLE_POS.has(s.titlePosition) ? s.titlePosition : DEFAULT_SETTINGS.titlePosition,
    showSearchBar: Boolean(s.showSearchBar),
    searchBarSize: VALID_SIZES.has(s.searchBarSize) ? s.searchBarSize : DEFAULT_SETTINGS.searchBarSize,
    searchBarPosition: VALID_SEARCH_POS.has(s.searchBarPosition) ? s.searchBarPosition : DEFAULT_SETTINGS.searchBarPosition,
    animateAmbientGradient: Boolean(s.animateAmbientGradient),
    overlayTitle: (s.overlayTitle || DEFAULT_SETTINGS.overlayTitle).trim().slice(0, MAX_TITLE_LENGTH),
    theme: VALID_THEMES.has(s.theme) ? s.theme : DEFAULT_SETTINGS.theme,
    sortMode: VALID_SORT_MODES.has(s.sortMode) ? s.sortMode : DEFAULT_SETTINGS.sortMode
  };

  const hiddenAccountIds = Array.from(new Set((s.hiddenAccountIds ?? []).filter((id) => typeof id === "string" && id.length > 0)));
  const manualOrder = Array.from(new Set((s.manualOrder ?? []).filter((id) => typeof id === "string" && id.length > 0)));
  const lastUsedAt: Record<string, number> = {};
  for (const [id, ts] of Object.entries(s.lastUsedAt ?? {})) {
    if (typeof id === "string" && id.length > 0 && typeof ts === "number" && Number.isFinite(ts) && ts >= 0) {
      lastUsedAt[id] = Math.floor(ts);
    }
  }

  const manualProfiles = (snapshot.manualAccounts ?? []).map((acc) => ({
    id: String(acc.id),
    name: String(acc.name),
    email: acc.email,
    handle: String(acc.handle ?? ""),
    avatarUrl: acc.avatarUrl ? sanitizeAvatarUrl(acc.avatarUrl) : "",
    authuser: acc.authuser,
    pageId: acc.pageId ?? null,
    channelId: acc.channelId,
    isActive: false,
    rawSwitchUrl: acc.rawSwitchUrl && isValidSwitchUrl(acc.rawSwitchUrl) ? acc.rawSwitchUrl : undefined,
    source: "manual" as const
  }));

  return {
    schemaVersion: 1,
    exportedAt,
    settings,
    hiddenAccountIds,
    manualOrder,
    lastUsedAt,
    manualProfiles
  };
}

/**
 * Validates and sanitizes an imported JSON configuration string.
 * Rejects unsupported schema versions, malformed types, out-of-bounds payloads, and unsafe avatar URLs.
 */
export function parseAndValidateConfig(jsonText: string): ConfigBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Invalid JSON file: could not parse configuration.");
  }

  if (!isPlainObject(parsed)) {
    throw new Error("Invalid config: top-level JSON value must be an object.");
  }

  if (parsed.schemaVersion !== 1) {
    throw new Error("Unsupported config schemaVersion (expected 1).");
  }

  if (parsed.exportedAt !== undefined && typeof parsed.exportedAt !== "string") {
    throw new Error('Invalid config: "exportedAt" must be an ISO timestamp string.');
  }

  if (parsed.settings !== undefined && !isPlainObject(parsed.settings)) {
    throw new Error('Invalid config: "settings" must be an object.');
  }
  const rawSettings = isPlainObject(parsed.settings) ? parsed.settings : {};

  let overlayTitle = DEFAULT_SETTINGS.overlayTitle;
  if (rawSettings.overlayTitle !== undefined) {
    if (typeof rawSettings.overlayTitle !== "string" || rawSettings.overlayTitle.trim().length === 0) {
      throw new Error("Invalid config: settings.overlayTitle must be a non-empty string.");
    }
    overlayTitle = rawSettings.overlayTitle.trim().slice(0, MAX_TITLE_LENGTH);
  }

  const settings: ConfigBackupSettings = {
    enabled: readBool(rawSettings, "enabled", DEFAULT_SETTINGS.enabled),
    promptOnNewTab: readBool(rawSettings, "promptOnNewTab", DEFAULT_SETTINGS.promptOnNewTab),
    promptOnReload: readBool(rawSettings, "promptOnReload", DEFAULT_SETTINGS.promptOnReload),
    promptOnVideoOnly: readBool(rawSettings, "promptOnVideoOnly", DEFAULT_SETTINGS.promptOnVideoOnly),
    blockMediaPlayback: readBool(rawSettings, "blockMediaPlayback", DEFAULT_SETTINGS.blockMediaPlayback),
    allowEscDismiss: readBool(rawSettings, "allowEscDismiss", DEFAULT_SETTINGS.allowEscDismiss),
    enableManualMode: readBool(rawSettings, "enableManualMode", DEFAULT_SETTINGS.enableManualMode),
    showTitle: readBool(rawSettings, "showTitle", DEFAULT_SETTINGS.showTitle),
    titleSize: readEnum(rawSettings, "titleSize", VALID_SIZES, DEFAULT_SETTINGS.titleSize),
    titlePosition: readEnum(rawSettings, "titlePosition", VALID_TITLE_POS, DEFAULT_SETTINGS.titlePosition),
    showSearchBar: readBool(rawSettings, "showSearchBar", DEFAULT_SETTINGS.showSearchBar),
    searchBarSize: readEnum(rawSettings, "searchBarSize", VALID_SIZES, DEFAULT_SETTINGS.searchBarSize),
    searchBarPosition: readEnum(rawSettings, "searchBarPosition", VALID_SEARCH_POS, DEFAULT_SETTINGS.searchBarPosition),
    animateAmbientGradient: readBool(
      rawSettings,
      "animateAmbientGradient",
      DEFAULT_SETTINGS.animateAmbientGradient
    ),
    overlayTitle,
    theme: readEnum(rawSettings, "theme", VALID_THEMES, DEFAULT_SETTINGS.theme),
    sortMode: readEnum(rawSettings, "sortMode", VALID_SORT_MODES, DEFAULT_SETTINGS.sortMode)
  };

  const hiddenAccountIds = validateStringList(parsed.hiddenAccountIds, "hiddenAccountIds");
  const manualOrder = validateStringList(parsed.manualOrder, "manualOrder");
  const lastUsedAt = validateLastUsedMap(parsed.lastUsedAt);
  const manualProfiles = validateManualProfiles(parsed.manualProfiles);

  return {
    schemaVersion: 1,
    exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : new Date().toISOString(),
    settings,
    hiddenAccountIds,
    manualOrder,
    lastUsedAt,
    manualProfiles
  };
}
