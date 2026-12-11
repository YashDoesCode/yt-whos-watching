export type PickerMode = "auto" | "manual";

/** Minimal display-only account/channel metadata (no tokens/cookies/emails). */
export interface AccountProfile {
  id: string;
  name: string;
  handle: string;
  avatarUrl: string;
  authuser: number;
  pageId: string | null;
  isActive: boolean;
  isAddAccount?: boolean;
  source?: PickerMode;
}

export interface ManualProfileInput {
  name: string;
  handle: string;
  authuser: number;
  pageId: string | null;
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

export interface ProfilesSnapshot {
  mode: PickerMode;
  autoAccounts: AccountProfile[];
  manualAccounts: AccountProfile[];
  autoExpired: boolean;
}

export const STORAGE_KEYS = {
  vault: "yt_ww_encrypted_vault",
  bypassTabs: "yt_ww_bypass_tabs"
} as const;

export type RuntimeMessage =
  | { type: "CHECK_SHOULD_PROMPT"; url: string; frameId?: number }
  | { type: "PREPARE_SWITCH" }
  | { type: "GET_PROFILES" }
  | { type: "SAVE_AUTO_ACCOUNTS"; accounts: AccountProfile[]; loggedIn: boolean }
  | { type: "SAVE_MANUAL_PROFILE"; profile: ManualProfileInput }
  | { type: "DELETE_MANUAL_PROFILE"; id: string }
  | { type: "SET_MODE"; mode: PickerMode };

export interface ShouldPromptResponse {
  show: boolean;
}
