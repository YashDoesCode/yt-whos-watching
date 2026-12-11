import { sanitizeAvatarUrl } from "../shared/accounts.js";
import {
  DEFAULT_SETTINGS,
  type AccountProfile,
  type ExtensionSettings,
  type ManualProfileInput,
  type OverlayTheme,
  type PickerMode
} from "../shared/types.js";

const OVERLAY_STYLES = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  display: block;
  pointer-events: auto !important;
}

*, *::before, *::after {
  box-sizing: border-box;
}

.overlay {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: 36px 40px 32px;
  color: #f5f5f7;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
  -webkit-font-smoothing: antialiased;
  background:
    radial-gradient(ellipse 64% 44% at 50% 94%, rgba(255, 0, 0, 0.16) 0%, rgba(160, 0, 16, 0.08) 42%, transparent 72%),
    #0f0f12;
  will-change: opacity, transform;
}

.overlay[data-theme="oled"] {
  background: #000000;
}

.overlay[data-theme="slate"] {
  background:
    radial-gradient(ellipse 70% 50% at 50% 0%, rgba(99, 102, 241, 0.18) 0%, transparent 65%),
    #0b1120;
}

.overlay.is-entering {
  animation: overlay-enter 200ms cubic-bezier(0.05, 0.7, 0.1, 1) both;
}

.overlay.is-exiting {
  animation: overlay-exit 220ms cubic-bezier(0.3, 0, 0.8, 0.15) both;
  pointer-events: none;
}

@keyframes overlay-enter {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes overlay-exit {
  from { opacity: 1; transform: scale(1); }
  to { opacity: 0; transform: scale(1.02); }
}

.top-bar {
  width: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  position: relative;
}

.top-spacer {
  width: 120px;
}

.top-actions {
  width: 120px;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.icon-pill {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.07);
  color: rgba(245, 245, 247, 0.85);
  padding: 7px 12px;
  border-radius: 999px;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 140ms ease, color 140ms ease;
}

.icon-pill:hover,
.icon-pill:focus-visible {
  background: rgba(255, 255, 255, 0.16);
  color: #ffffff;
  outline: 2px solid #ffffff;
  outline-offset: 2px;
}

.header {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
  will-change: opacity, transform;
}

.overlay.is-entering .header {
  animation: header-enter 220ms cubic-bezier(0.05, 0.7, 0.1, 1) 30ms both;
}

@keyframes header-enter {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}

.brand-tag {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: rgba(245, 245, 247, 0.58);
}

.title {
  margin: 0;
  font-size: 28px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.mode-pill {
  display: inline-flex;
  padding: 3px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.12);
  gap: 2px;
}

.mode-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: #9aa0a6;
  padding: 5px 14px;
  border-radius: 999px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.mode-btn[aria-pressed="true"] {
  background: #f5f5f7;
  color: #0f0f12;
}

.mode-btn:focus-visible {
  outline: 2px solid #ffffff;
  outline-offset: 2px;
}

.search-wrap {
  margin-top: 4px;
  width: 100%;
  max-width: 340px;
}

.search-input {
  width: 100%;
  padding: 9px 14px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(255, 255, 255, 0.07);
  color: #f5f5f7;
  font: inherit;
  font-size: 13px;
  outline: none;
  transition: border-color 140ms ease, background-color 140ms ease;
}

.search-input::placeholder {
  color: rgba(245, 245, 247, 0.45);
}

.search-input:focus {
  border-color: rgba(255, 255, 255, 0.55);
  background: rgba(255, 255, 255, 0.11);
}

.center-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  max-width: 100%;
}

.profiles-row {
  display: flex;
  flex-wrap: nowrap;
  align-items: flex-start;
  justify-content: safe center;
  gap: 30px;
  padding: 28px 36px;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}

.profiles-row::-webkit-scrollbar {
  display: none;
}

.profile-slot {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 0 0 auto;
  width: 164px;
}

.profile-btn {
  appearance: none;
  background: none;
  border: none;
  padding: 0;
  color: inherit;
  font: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 164px;
  outline: none;
  will-change: transform, opacity;
  transition: opacity 160ms cubic-bezier(0.2, 0, 0, 1);
}

.overlay.is-entering .profile-slot {
  animation: avatar-enter 260ms cubic-bezier(0.05, 0.7, 0.1, 1) calc(var(--stagger, 0) * 35ms) both;
}

@keyframes avatar-enter {
  from { opacity: 0; transform: scale(0.92) translateY(12px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}

.avatar-wrap {
  position: relative;
  width: 132px;
  height: 132px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.09);
  will-change: transform;
  transition: transform 180ms cubic-bezier(0.2, 0, 0, 1);
}

.avatar-ring {
  position: absolute;
  inset: -6px;
  border-radius: 50%;
  border: 4px solid #ffffff;
  box-shadow: 0 0 36px rgba(255, 255, 255, 0.24);
  opacity: 0;
  pointer-events: none;
  transition: opacity 180ms cubic-bezier(0.2, 0, 0, 1);
}

.active-dot {
  position: absolute;
  bottom: 4px;
  right: 4px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #22c55e;
  border: 3px solid #0f0f12;
  pointer-events: none;
}

.avatar-img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
  display: block;
}

.avatar-fallback {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 46px;
  font-weight: 500;
  color: #ffffff;
  background: rgba(255, 255, 255, 0.08);
  user-select: none;
}

.profile-name {
  margin-top: 16px;
  font-size: 16px;
  font-weight: 500;
  line-height: 1.3;
  max-width: 160px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0.85;
  transition: opacity 180ms cubic-bezier(0.2, 0, 0, 1);
}

.profile-handle {
  margin-top: 3px;
  font-size: 12px;
  color: #9aa0a6;
  max-width: 160px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0.72;
  transition: opacity 180ms cubic-bezier(0.2, 0, 0, 1);
}

.profile-meta {
  margin-top: 3px;
  font-size: 11px;
  color: rgba(245, 245, 247, 0.45);
  max-width: 160px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.delete-btn {
  position: absolute;
  top: 2px;
  right: 12px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(15, 15, 18, 0.88);
  color: #f5f5f7;
  font-size: 14px;
  line-height: 1;
  display: grid;
  place-items: center;
  cursor: pointer;
  opacity: 0;
  transition: opacity 140ms ease, background-color 140ms ease;
}

.profile-slot:hover .delete-btn,
.profile-slot.is-focused .delete-btn,
.delete-btn:focus-visible {
  opacity: 1;
}

.delete-btn:hover {
  background: rgba(255, 59, 48, 0.85);
}

.profile-btn.is-focused .avatar-wrap,
.profile-btn:focus-visible .avatar-wrap {
  transform: scale(1.12);
}

.profile-btn.is-focused .avatar-ring,
.profile-btn:focus-visible .avatar-ring {
  opacity: 1;
}

.profile-btn.is-focused .profile-name,
.profile-btn:focus-visible .profile-name {
  font-weight: 700;
  opacity: 1;
}

.profile-btn.is-focused .profile-handle,
.profile-btn:focus-visible .profile-handle {
  opacity: 1;
  color: #d1d5db;
}

.overlay.is-selecting .profile-slot:not(.is-chosen) {
  opacity: 0.2;
}

.profile-slot.is-chosen .avatar-wrap {
  animation: select-pulse 180ms cubic-bezier(0.2, 0, 0, 1) forwards;
}

@keyframes select-pulse {
  0% { transform: scale(1.12); }
  45% { transform: scale(1.04); }
  100% { transform: scale(1.16); }
}

.loading-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 40px 24px;
}

.spinner {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.16);
  border-top-color: #ffffff;
  animation: spin 700ms linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.empty-hint {
  margin-top: 4px;
  font-size: 13px;
  color: #9aa0a6;
  text-align: center;
  max-width: 480px;
}

.footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.footer-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}

.continue-pill {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.09);
  color: #f5f5f7;
  padding: 11px 22px;
  border-radius: 999px;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, transform 140ms cubic-bezier(0.2, 0, 0, 1);
}

.continue-pill:hover,
.continue-pill:focus-visible {
  background: rgba(255, 255, 255, 0.18);
  outline: 2px solid #ffffff;
  outline-offset: 2px;
}

.status-note {
  font-size: 13px;
  color: #9aa0a6;
  min-height: 18px;
}

.kbd-hint {
  font-size: 12px;
  color: rgba(245, 245, 247, 0.45);
}

/* Inline Add Account modal */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.72);
  display: grid;
  place-items: center;
  padding: 24px;
  z-index: 20;
}

.modal-card {
  width: 100%;
  max-width: 380px;
  background: #17171c;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 16px;
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.modal-card h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

.modal-card label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  color: #9aa0a6;
}

.modal-card input {
  width: 100%;
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: #0f0f12;
  color: #f5f5f7;
  font: inherit;
  font-size: 13px;
}

.modal-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 4px;
}

.btn-primary {
  appearance: none;
  border: none;
  background: #f5f5f7;
  color: #0f0f12;
  padding: 9px 16px;
  border-radius: 999px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

@media (prefers-reduced-motion: reduce) {
  .overlay.is-entering { animation: overlay-enter 120ms linear both; }
  .overlay.is-exiting { animation: fade-out-only 120ms linear both; }
  .overlay.is-entering .header,
  .overlay.is-entering .profile-slot { animation: none; }
  .avatar-wrap, .avatar-ring, .profile-name, .profile-handle { transition: none; }
  .profile-btn.is-focused .avatar-wrap,
  .profile-btn:focus-visible .avatar-wrap { transform: none; }
  .profile-slot.is-chosen .avatar-wrap { animation: none; }
  .spinner { animation: none; }
}

@keyframes fade-out-only {
  from { opacity: 1; }
  to { opacity: 0; }
}
`;

export interface PickerCallbacks {
  onSelect: (account: AccountProfile) => void;
  onDismiss: () => void;
  onOpenDashboard?: () => void;
  onRefresh?: () => void;
  onCaptureCurrentChannel?: () => void;
  onModeChange?: (mode: PickerMode) => void;
  onSaveManualProfile?: (input: ManualProfileInput) => Promise<void> | void;
  onDeleteManualProfile?: (id: string) => Promise<void> | void;
  shadowMode?: "closed" | "open";
}

export class PickerOverlay {
  private readonly host: HTMLElement;
  private readonly shadow: ShadowRoot;
  private readonly overlay: HTMLElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly searchInput: HTMLInputElement;
  private readonly row: HTMLElement;
  private readonly emptyHint: HTMLElement;
  private readonly continueBtn: HTMLButtonElement;
  private readonly statusNote: HTMLElement;
  private readonly autoModeBtn: HTMLButtonElement;
  private readonly manualModeBtn: HTMLButtonElement;
  private readonly callbacks: PickerCallbacks;

  private mode: PickerMode = "auto";
  private autoAccounts: AccountProfile[] = [];
  private manualAccounts: AccountProfile[] = [];
  private visibleAccounts: AccountProfile[] = [];
  private searchQuery = "";
  private focusedIndex = 0;
  private isClosing = false;
  private allowEscDismiss = true;
  private modalEl: HTMLElement | null = null;

  constructor(callbacks: PickerCallbacks) {
    this.callbacks = callbacks;
    this.host = document.createElement("div");
    this.host.id = "yt-whos-watching-host";
    this.shadow = this.host.attachShadow({ mode: callbacks.shadowMode ?? "closed" });

    const style = document.createElement("style");
    style.textContent = OVERLAY_STYLES;

    this.overlay = document.createElement("section");
    this.overlay.className = "overlay is-entering";
    this.overlay.setAttribute("role", "dialog");
    this.overlay.setAttribute("aria-modal", "true");
    this.overlay.setAttribute("aria-label", DEFAULT_SETTINGS.overlayTitle);

    const topBar = document.createElement("div");
    topBar.className = "top-bar";

    const topSpacer = document.createElement("div");
    topSpacer.className = "top-spacer";

    const header = document.createElement("header");
    header.className = "header";
    const brandTag = document.createElement("div");
    brandTag.className = "brand-tag";
    brandTag.textContent = "Account Switcher";
    this.titleEl = document.createElement("h1");
    this.titleEl.className = "title";
    this.titleEl.textContent = DEFAULT_SETTINGS.overlayTitle;

    const modePill = document.createElement("div");
    modePill.className = "mode-pill";
    modePill.setAttribute("role", "group");
    modePill.setAttribute("aria-label", "Picker mode");

    this.autoModeBtn = document.createElement("button");
    this.autoModeBtn.type = "button";
    this.autoModeBtn.className = "mode-btn";
    this.autoModeBtn.textContent = "Auto";
    this.autoModeBtn.setAttribute("aria-pressed", "true");
    this.autoModeBtn.addEventListener("click", () => this.switchMode("auto"));

    this.manualModeBtn = document.createElement("button");
    this.manualModeBtn.type = "button";
    this.manualModeBtn.className = "mode-btn";
    this.manualModeBtn.textContent = "Manual";
    this.manualModeBtn.setAttribute("aria-pressed", "false");
    this.manualModeBtn.addEventListener("click", () => this.switchMode("manual"));

    modePill.append(this.autoModeBtn, this.manualModeBtn);

    const searchWrap = document.createElement("div");
    searchWrap.className = "search-wrap";
    this.searchInput = document.createElement("input");
    this.searchInput.type = "search";
    this.searchInput.className = "search-input";
    this.searchInput.placeholder = "Search by name, email, @handle, or ID…";
    this.searchInput.setAttribute("aria-label", "Search accounts");
    this.searchInput.addEventListener("input", () => {
      this.searchQuery = this.searchInput.value.trim().toLowerCase();
      this.renderAccounts(false);
    });
    searchWrap.append(this.searchInput);

    header.append(brandTag, this.titleEl, modePill, searchWrap);

    const topActions = document.createElement("div");
    topActions.className = "top-actions";
    if (callbacks.onOpenDashboard) {
      const dashBtn = document.createElement("button");
      dashBtn.type = "button";
      dashBtn.className = "icon-pill";
      dashBtn.textContent = "⚙ Dashboard";
      dashBtn.addEventListener("click", () => callbacks.onOpenDashboard?.());
      topActions.append(dashBtn);
    }

    topBar.append(topSpacer, header, topActions);

    const centerStage = document.createElement("div");
    centerStage.className = "center-stage";

    this.row = document.createElement("div");
    this.row.className = "profiles-row";
    this.row.setAttribute("role", "listbox");
    this.row.setAttribute("aria-label", "Accounts");

    this.emptyHint = document.createElement("div");
    this.emptyHint.className = "empty-hint";
    this.emptyHint.hidden = true;

    centerStage.append(this.row, this.emptyHint);

    const footer = document.createElement("footer");
    footer.className = "footer";

    const footerActions = document.createElement("div");
    footerActions.className = "footer-actions";

    this.continueBtn = document.createElement("button");
    this.continueBtn.type = "button";
    this.continueBtn.className = "continue-pill";
    this.continueBtn.textContent = "Continue without switching";
    this.continueBtn.addEventListener("click", () => this.dismiss());
    footerActions.append(this.continueBtn);

    if (callbacks.onRefresh) {
      const refreshBtn = document.createElement("button");
      refreshBtn.type = "button";
      refreshBtn.className = "continue-pill";
      refreshBtn.textContent = "Refresh accounts";
      refreshBtn.addEventListener("click", () => callbacks.onRefresh?.());
      footerActions.append(refreshBtn);
    }

    if (callbacks.onCaptureCurrentChannel) {
      const captureBtn = document.createElement("button");
      captureBtn.type = "button";
      captureBtn.className = "continue-pill";
      captureBtn.textContent = "Save current channel";
      captureBtn.addEventListener("click", () => callbacks.onCaptureCurrentChannel?.());
      footerActions.append(captureBtn);
    }

    this.statusNote = document.createElement("div");
    this.statusNote.className = "status-note";
    this.statusNote.setAttribute("aria-live", "polite");

    const kbdHint = document.createElement("div");
    kbdHint.className = "kbd-hint";
    kbdHint.textContent = "← → Navigate · / Search · Tab / ↓ Actions · Enter Select · Esc Dismiss";

    footer.append(footerActions, this.statusNote, kbdHint);
    this.overlay.append(topBar, centerStage, footer);
    this.shadow.append(style, this.overlay);

    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.swallowBackgroundKey = this.swallowBackgroundKey.bind(this);
  }

  applySettings(settings: ExtensionSettings): void {
    const title = settings.overlayTitle || DEFAULT_SETTINGS.overlayTitle;
    this.titleEl.textContent = title;
    this.overlay.setAttribute("aria-label", title);
    const theme: OverlayTheme = settings.theme ?? "midnight";
    this.overlay.setAttribute("data-theme", theme);
    this.allowEscDismiss = settings.allowEscDismiss !== false;
  }

  setLoading(loading: boolean): void {
    if (loading && this.autoAccounts.length === 0 && this.mode === "auto") {
      this.renderLoading();
    }
  }

  mount(
    accounts: AccountProfile[],
    mode: PickerMode = "auto",
    manualAccounts: AccountProfile[] = [],
    loading = false
  ): void {
    const parent = document.documentElement || document.body;
    if (!parent) return;
    this.isClosing = false;
    this.overlay.classList.remove("is-exiting", "is-selecting");
    this.overlay.classList.add("is-entering");

    if (!this.host.isConnected) {
      parent.appendChild(this.host);
      document.addEventListener("keydown", this.handleKeyDown, true);
      document.addEventListener("keyup", this.swallowBackgroundKey, true);
      document.addEventListener("keypress", this.swallowBackgroundKey, true);
    }
    if (loading && accounts.length === 0 && mode === "auto") {
      this.mode = mode;
      this.autoAccounts = accounts;
      this.manualAccounts = manualAccounts;
      this.renderLoading();
      return;
    }
    this.updateState(mode, accounts, manualAccounts);
  }

  updateAccounts(accounts: AccountProfile[]): void {
    this.updateState(this.mode, accounts, this.manualAccounts);
  }

  updateState(mode: PickerMode, autoAccounts: AccountProfile[], manualAccounts: AccountProfile[]): void {
    this.mode = mode;
    this.autoAccounts = autoAccounts;
    this.manualAccounts = manualAccounts;

    this.autoModeBtn.setAttribute("aria-pressed", String(mode === "auto"));
    this.manualModeBtn.setAttribute("aria-pressed", String(mode === "manual"));

    this.renderAccounts(true);
  }

  private matchesQuery(acc: AccountProfile, q: string): boolean {
    if (!q) return true;
    const fields = [
      acc.name,
      acc.email ?? "",
      acc.handle,
      acc.pageId ?? "",
      `authuser=${acc.authuser}`,
      String(acc.authuser)
    ];
    return fields.some((f) => f.toLowerCase().includes(q));
  }

  private renderAccounts(moveFocusToList: boolean): void {
    const activeList = this.mode === "auto" ? this.autoAccounts : this.manualAccounts;
    const filteredList = this.searchQuery
      ? activeList.filter((a) => this.matchesQuery(a, this.searchQuery))
      : activeList;

    const addEntry: AccountProfile = {
      id: "__add_account__",
      name: "Add account",
      handle: "",
      avatarUrl: "",
      authuser: 0,
      pageId: null,
      isActive: false,
      isAddAccount: true
    };
    this.visibleAccounts = [...filteredList, addEntry];

    if (this.searchQuery && filteredList.length === 0) {
      this.emptyHint.textContent = `No accounts match "${this.searchInput.value.trim()}".`;
      this.emptyHint.hidden = false;
    } else if (this.mode === "auto" && this.autoAccounts.length === 0) {
      this.emptyHint.textContent =
        this.manualAccounts.length > 0
          ? "No signed-in Google/YouTube accounts detected yet. Switch to Manual mode or sign in."
          : "No signed-in Google or YouTube accounts detected. Click + Add account to sign in or add a manual profile.";
      this.emptyHint.hidden = false;
    } else if (this.mode === "manual" && this.manualAccounts.length === 0) {
      this.emptyHint.textContent = "No saved profiles yet. Click + Add account to save a channel locally.";
      this.emptyHint.hidden = false;
    } else {
      this.emptyHint.hidden = true;
    }

    const active = activeList.find((a) => a.isActive);
    this.continueBtn.textContent = active
      ? `Continue as ${active.name}`
      : "Continue without switching";

    this.row.replaceChildren();
    this.visibleAccounts.forEach((acc, index) => {
      const slot = document.createElement("div");
      slot.className = "profile-slot";
      slot.style.setProperty("--stagger", String(Math.min(index, 7)));

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "profile-btn";
      btn.setAttribute("role", "option");

      const wrap = document.createElement("div");
      wrap.className = "avatar-wrap";

      const ring = document.createElement("div");
      ring.className = "avatar-ring";
      wrap.append(ring);

      const safeAvatar = acc.avatarUrl && !acc.isAddAccount ? sanitizeAvatarUrl(acc.avatarUrl) : "";
      if (safeAvatar) {
        const img = document.createElement("img");
        img.className = "avatar-img";
        img.src = safeAvatar;
        img.alt = acc.name;
        img.decoding = "async";
        img.loading = "eager";
        img.referrerPolicy = "no-referrer";
        img.addEventListener("error", () => {
          const fallback = document.createElement("div");
          fallback.className = "avatar-fallback";
          fallback.textContent = acc.name.charAt(0).toUpperCase() || "?";
          img.replaceWith(fallback);
        });
        wrap.append(img);
      } else {
        const fallback = document.createElement("div");
        fallback.className = "avatar-fallback";
        fallback.textContent = acc.isAddAccount ? "+" : (acc.name.charAt(0).toUpperCase() || "?");
        wrap.append(fallback);
      }

      if (acc.isActive && !acc.isAddAccount) {
        const dot = document.createElement("span");
        dot.className = "active-dot";
        dot.title = "Currently active";
        wrap.append(dot);
      }

      const nameEl = document.createElement("div");
      nameEl.className = "profile-name";
      nameEl.textContent = acc.name;

      const subtitle = acc.email || acc.handle || (acc.isAddAccount ? "Sign in or add" : "");
      const handleEl = document.createElement("div");
      handleEl.className = "profile-handle";
      handleEl.textContent = subtitle || "\u00a0";

      btn.append(wrap, nameEl, handleEl);

      if (!acc.isAddAccount) {
        const metaEl = document.createElement("div");
        metaEl.className = "profile-meta";
        metaEl.textContent = acc.pageId ? `Brand · #${acc.authuser}` : `Account #${acc.authuser}`;
        btn.append(metaEl);
      }

      btn.addEventListener("mouseenter", () => this.setFocus(index, false));
      btn.addEventListener("focus", () => this.setFocus(index, false));
      btn.addEventListener("click", () => this.choose(index));

      slot.append(btn);

      if (this.mode === "manual" && !acc.isAddAccount && this.callbacks.onDeleteManualProfile) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "delete-btn";
        delBtn.setAttribute("aria-label", `Remove ${acc.name}`);
        delBtn.textContent = "×";
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          void this.callbacks.onDeleteManualProfile?.(acc.id);
        });
        slot.append(delBtn);
      }

      this.row.append(slot);
    });

    const initialIdx = Math.max(0, filteredList.findIndex((a) => a.isActive));
    this.setFocus(initialIdx, moveFocusToList && this.shadow.activeElement !== this.searchInput);
  }

  setStatus(message: string): void {
    this.statusNote.textContent = message;
  }

  dismiss(): void {
    if (this.isClosing) return;
    this.closeAddModal();
    this.isClosing = true;
    this.overlay.classList.remove("is-entering");
    this.overlay.classList.add("is-exiting");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      this.unmount();
      this.callbacks.onDismiss();
    }, reduced ? 120 : 220);
  }

  unmount(): void {
    this.closeAddModal();
    document.removeEventListener("keydown", this.handleKeyDown, true);
    document.removeEventListener("keyup", this.swallowBackgroundKey, true);
    document.removeEventListener("keypress", this.swallowBackgroundKey, true);
    this.host.remove();
  }

  private renderLoading(): void {
    this.row.replaceChildren();
    const box = document.createElement("div");
    box.className = "loading-box";
    const spinner = document.createElement("div");
    spinner.className = "spinner";
    box.append(spinner);
    this.row.append(box);
    this.emptyHint.textContent = "Detecting your signed-in Google & YouTube accounts…";
    this.emptyHint.hidden = false;
  }

  private switchMode(nextMode: PickerMode): void {
    if (nextMode === this.mode) return;
    this.updateState(nextMode, this.autoAccounts, this.manualAccounts);
    this.callbacks.onModeChange?.(nextMode);
  }

  private openAddModal(): void {
    if (this.modalEl) return;
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";

    const card = document.createElement("form");
    card.className = "modal-card";

    const heading = document.createElement("h2");
    heading.textContent = "Add account or channel";

    const nameLabel = document.createElement("label");
    nameLabel.textContent = "Channel display name";
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.required = true;
    nameInput.placeholder = "e.g. Studio Channel";
    nameLabel.append(nameInput);

    const handleLabel = document.createElement("label");
    handleLabel.textContent = "Email or @handle (optional)";
    const handleInput = document.createElement("input");
    handleInput.type = "text";
    handleInput.placeholder = "you@example.com or @handle";
    handleLabel.append(handleInput);

    const authLabel = document.createElement("label");
    authLabel.textContent = "Google authuser index (0 = primary)";
    const authInput = document.createElement("input");
    authInput.type = "number";
    authInput.min = "0";
    authInput.value = "0";
    authLabel.append(authInput);

    const channelLabel = document.createElement("label");
    channelLabel.textContent = "Channel ID (UC...) or User ID (optional)";
    const channelInput = document.createElement("input");
    channelInput.type = "text";
    channelInput.placeholder = "e.g. UCxxxxxxxxxxxxxxxxxxxxxx";
    channelLabel.append(channelInput);

    const pageLabel = document.createElement("label");
    pageLabel.textContent = "Brand Page ID (21-digit, optional)";
    const pageInput = document.createElement("input");
    pageInput.type = "text";
    pageInput.placeholder = "Leave blank for primary channel";
    pageLabel.append(pageInput);

    const actions = document.createElement("div");
    actions.className = "modal-actions";

    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "btn-primary";
    saveBtn.textContent = "Save profile";

    const googleAddBtn = document.createElement("button");
    googleAddBtn.type = "button";
    googleAddBtn.className = "continue-pill";
    googleAddBtn.textContent = "Google Account Chooser";
    googleAddBtn.addEventListener("click", () => {
      this.closeAddModal();
      const addEntry = this.visibleAccounts.find((a) => a.isAddAccount);
      if (addEntry) {
        this.triggerSelection(addEntry, this.visibleAccounts.indexOf(addEntry));
      }
    });

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "continue-pill";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", () => this.closeAddModal());

    actions.append(saveBtn, googleAddBtn, cancelBtn);
    card.append(heading, nameLabel, handleLabel, channelLabel, authLabel, pageLabel, actions);

    card.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = nameInput.value.trim();
      if (!name) return;
      const rawHandle = handleInput.value.trim();
      const rawChan = channelInput.value.trim();
      const channelId = rawChan
        ? rawChan.startsWith("UC")
          ? rawChan
          : `UC${rawChan}`
        : undefined;
      const input: ManualProfileInput = {
        name,
        email: rawHandle.includes("@") && rawHandle.includes(".") ? rawHandle : undefined,
        handle: rawHandle,
        authuser: Math.max(0, Number.parseInt(authInput.value, 10) || 0),
        pageId: pageInput.value.trim() || null,
        channelId
      };
      this.closeAddModal();
      void this.callbacks.onSaveManualProfile?.(input);
    });

    backdrop.append(card);
    this.overlay.append(backdrop);
    this.modalEl = backdrop;
    nameInput.focus();
  }

  private closeAddModal(): void {
    if (this.modalEl) {
      this.modalEl.remove();
      this.modalEl = null;
    }
  }

  private setFocus(index: number, focusDom = true): void {
    const slots = this.row.querySelectorAll<HTMLElement>(".profile-slot");
    const buttons = this.row.querySelectorAll<HTMLButtonElement>(".profile-btn");
    if (buttons.length === 0) return;
    this.focusedIndex = (index + buttons.length) % buttons.length;
    slots.forEach((slot, i) => {
      slot.classList.toggle("is-focused", i === this.focusedIndex);
    });
    buttons.forEach((b, i) => {
      const active = i === this.focusedIndex;
      b.classList.toggle("is-focused", active);
      b.setAttribute("aria-selected", String(active));
    });
    if (focusDom) {
      buttons[this.focusedIndex]?.focus({ preventScroll: true });
    }
    buttons[this.focusedIndex]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  private choose(index: number): void {
    if (this.isClosing) return;
    const acc = this.visibleAccounts[index];
    if (!acc) return;

    if (acc.isAddAccount) {
      if (this.callbacks.onSaveManualProfile) {
        this.openAddModal();
      } else {
        this.triggerSelection(acc, index);
      }
      return;
    }

    // ALWAYS perform the real account switch when a profile card is clicked.
    // Use "Continue as ..." or Esc to dismiss without switching.
    this.triggerSelection(acc, index);
  }

  private triggerSelection(acc: AccountProfile, index: number): void {
    this.isClosing = true;
    const slots = this.row.querySelectorAll<HTMLElement>(".profile-slot");
    if (index >= 0) {
      slots[index]?.classList.add("is-chosen");
    }
    this.overlay.classList.remove("is-entering");
    this.overlay.classList.add("is-selecting");
    this.setStatus(`Switching to ${acc.name}… please wait`);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      // Keep the overlay opaque and mounted while native Brand Account / Google
      // account switching runs in the background (1-2s) until YouTube navigates.
      this.callbacks.onSelect(acc);
    }, reduced ? 20 : 140);
  }

  private isEventInsideOverlayInput(e: KeyboardEvent): boolean {
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    const origin = path[0];
    return origin instanceof HTMLInputElement || origin instanceof HTMLTextAreaElement;
  }

  private swallowBackgroundKey(e: KeyboardEvent): void {
    if (this.isClosing) return;
    if (!this.isEventInsideOverlayInput(e)) {
      e.stopImmediatePropagation();
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.isClosing) return;
    if (this.modalEl) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.closeAddModal();
      } else if (!this.isEventInsideOverlayInput(e)) {
        e.stopImmediatePropagation();
      }
      return;
    }

    const inInput = this.isEventInsideOverlayInput(e);
    if (inInput) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.searchQuery) {
          this.searchInput.value = "";
          this.searchQuery = "";
          this.renderAccounts(true);
        } else if (this.allowEscDismiss) {
          this.dismiss();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.choose(this.focusedIndex);
      } else if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.setFocus(0, true);
      } else {
        e.stopImmediatePropagation();
      }
      return;
    }

    if (e.key === "/") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.searchInput.focus();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.setFocus(this.focusedIndex + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.setFocus(this.focusedIndex - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.setFocus(0);
    } else if (e.key === "End") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.setFocus(this.visibleAccounts.length - 1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.continueBtn.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.setFocus(this.focusedIndex);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (this.searchQuery) {
        this.searchInput.value = "";
        this.searchQuery = "";
        this.renderAccounts(true);
      } else if (this.allowEscDismiss) {
        this.dismiss();
      }
    } else if (e.key !== "Tab" && e.key !== "Enter") {
      e.stopImmediatePropagation();
    }
  }
}
