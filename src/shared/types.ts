/** Minimal display-only account/channel metadata cached locally (no tokens/cookies/emails). */
export interface AccountProfile {
  id: string;
  name: string;
  handle: string;
  avatarUrl: string;
  authuser: number;
  pageId: string | null;
  isActive: boolean;
  isAddAccount?: boolean;
}

export interface PickerSettings {
  enabled: boolean;
  videoLinksOnly: boolean;
}

export const DEFAULT_SETTINGS: PickerSettings = {
  enabled: true,
  videoLinksOnly: false
};

export const STORAGE_KEYS = {
  accounts: "yt_ww_cached_accounts",
  settings: "yt_ww_settings",
  seenTabs: "yt_ww_seen_tabs",
  bypassTabs: "yt_ww_bypass_tabs"
} as const;

export type RuntimeMessage =
  | { type: "CHECK_SHOULD_PROMPT"; url: string; frameId?: number }
  | { type: "PREPARE_SWITCH" }
  | { type: "OPEN_SETTINGS" };

export interface ShouldPromptResponse {
  show: boolean;
}
