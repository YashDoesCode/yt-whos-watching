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

export const STORAGE_KEYS = {
  accounts: "yt_ww_cached_accounts",
  bypassTabs: "yt_ww_bypass_tabs"
} as const;

export type RuntimeMessage =
  | { type: "CHECK_SHOULD_PROMPT"; url: string; frameId?: number }
  | { type: "PREPARE_SWITCH" };

export interface ShouldPromptResponse {
  show: boolean;
}
