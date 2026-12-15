export type PickerMode = "auto" | "manual";
export type OverlayTheme = "midnight" | "oled" | "slate";
export type NavigationType = "navigate" | "reload" | "back_forward" | "prerender";

/** Minimal display-only account/channel metadata (no tokens/cookies/session IDs). */
export interface AccountProfile {
  id: string;
  name: string;
  email?: string;
  handle: string;
  avatarUrl: string;
  authuser: number;
  pageId: string | null;
  channelId?: string;
  isActive: boolean;
  signedOut?: boolean;
  isAddAccount?: boolean;
  isFallback?: boolean;
  rawSwitchUrl?: string;
  source?: PickerMode;
}

export interface ManualProfileInput {
  name: string;
  email?: string;
  handle: string;
  authuser: number;
  pageId: string | null;
  channelId?: string;
}

export type ControlSize = "sm" | "md" | "lg";
export type SearchBarPosition = "below-title" | "above-profiles" | "below-profiles";
export type TitlePosition = "top" | "center-above-profiles";

export interface ExtensionSettings {
  enabled: boolean;
  promptOnNewTab: boolean;
  promptOnReload: boolean;
  promptOnVideoOnly: boolean;
  blockMediaPlayback: boolean;
  allowEscDismiss: boolean;
  enableManualMode: boolean;
  showTitle: boolean;
  titleSize: ControlSize;
  titlePosition: TitlePosition;
  showSearchBar: boolean;
  searchBarSize: ControlSize;
  searchBarPosition: SearchBarPosition;
  animateAmbientGradient: boolean;
  overlayTitle: string;
  theme: OverlayTheme;
  hiddenAccountIds: string[];
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  promptOnNewTab: true,
  promptOnReload: true,
  promptOnVideoOnly: false,
  blockMediaPlayback: true,
  allowEscDismiss: true,
  enableManualMode: false,
  showTitle: true,
  titleSize: "md",
  titlePosition: "top",
  showSearchBar: true,
  searchBarSize: "md",
  searchBarPosition: "below-title",
  animateAmbientGradient: true,
  overlayTitle: "Who's watching?",
  theme: "midnight",
  hiddenAccountIds: []
};

export interface SourceDiagnostic {
  ok: boolean;
  count: number;
  detail?: string;
}

export interface DiagnosticsInfo {
  lastSyncAt: number;
  googleCount: number;
  youtubeCount: number;
  mergedCount: number;
  lastError: string | null;
  sourceStatus?: Record<string, SourceDiagnostic>;
}

export interface VaultPayload {
  mode: PickerMode;
  autoAccounts: AccountProfile[];
  manualAccounts: AccountProfile[];
  autoUpdatedAt: number;
}

export interface EncryptedVaultRecord {
  v: 1;
  iv: string;
  ciphertext: string;
  sha256: string;
  updatedAt: number;
  autoExpiresAt: number;
}

export interface DisplayCacheRecord {
  mode: PickerMode;
  autoAccounts: AccountProfile[];
  manualAccounts: AccountProfile[];
  updatedAt: number;
}

export interface ProfilesSnapshot {
  mode: PickerMode;
  autoAccounts: AccountProfile[];
  manualAccounts: AccountProfile[];
  autoExpired: boolean;
  settings?: ExtensionSettings;
}

export const STORAGE_KEYS = {
  vault: "yt_ww_encrypted_vault",
  fallbackVault: "yt_ww_plain_vault",
  displayCache: "yt_ww_display_cache",
  bypassTabs: "yt_ww_bypass_tabs",
  settings: "yt_ww_settings",
  diagnostics: "yt_ww_diagnostics"
} as const;

export type RuntimeMessage =
  | { type: "CHECK_SHOULD_PROMPT"; url: string; frameId?: number; navigationType?: NavigationType }
  | { type: "PREPARE_SWITCH" }
  | { type: "GET_PROFILES" }
  | { type: "REFRESH_ACCOUNTS" }
  | {
      type: "SAVE_AUTO_ACCOUNTS";
      accounts: AccountProfile[];
      loggedIn: boolean;
      sourceStatus?: Record<string, SourceDiagnostic>;
    }
  | { type: "SAVE_MANUAL_PROFILE"; profile: ManualProfileInput }
  | { type: "DELETE_MANUAL_PROFILE"; id: string }
  | { type: "SET_MODE"; mode: PickerMode }
  | { type: "TOGGLE_HIDE_ACCOUNT"; accountId: string; hidden?: boolean }
  | { type: "GET_SETTINGS" }
  | { type: "UPDATE_SETTINGS"; patch: Partial<ExtensionSettings> }
  | { type: "RESET_SETTINGS" }
  | { type: "GET_DIAGNOSTICS" }
  | { type: "OPEN_DASHBOARD" }
  | { type: "OPEN_ACCOUNT_TAB"; account: AccountProfile }
  | { type: "TRIGGER_OVERLAY_ON_ACTIVE_TAB" };

export interface ShouldPromptResponse {
  show: boolean;
  settings?: ExtensionSettings;
}
