import type { AccountProfile } from "../shared/types.js";

const OVERLAY_STYLES = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  display: block;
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
  padding: 44px 40px 40px;
  color: #f5f5f7;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
  -webkit-font-smoothing: antialiased;
  background:
    radial-gradient(ellipse 64% 44% at 50% 94%, rgba(255, 0, 0, 0.16) 0%, rgba(160, 0, 16, 0.08) 42%, transparent 72%),
    #0f0f12;
  will-change: opacity, transform;
}

.overlay.is-entering {
  animation: overlay-enter 220ms cubic-bezier(0.05, 0.7, 0.1, 1) both;
}

.overlay.is-exiting {
  animation: overlay-exit 240ms cubic-bezier(0.3, 0, 0.8, 0.15) both;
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

.header {
  text-align: center;
  will-change: opacity, transform;
}

.overlay.is-entering .header {
  animation: header-enter 240ms cubic-bezier(0.05, 0.7, 0.1, 1) 40ms both;
}

@keyframes header-enter {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}

.brand-tag {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(245, 245, 247, 0.58);
  margin-bottom: 8px;
}

.title {
  margin: 0;
  font-size: 26px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.profiles-row {
  display: flex;
  flex-wrap: nowrap;
  align-items: flex-start;
  justify-content: center;
  gap: 32px;
  padding: 28px 36px;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}

.profiles-row::-webkit-scrollbar {
  display: none;
}

.profile-slot {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 0 0 auto;
  width: 152px;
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
  width: 152px;
  outline: none;
  will-change: transform, opacity;
  transition: opacity 160ms cubic-bezier(0.2, 0, 0, 1);
}

.overlay.is-entering .profile-slot {
  animation: avatar-enter 280ms cubic-bezier(0.05, 0.7, 0.1, 1) calc(var(--stagger, 0) * 35ms) both;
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
  margin-top: 18px;
  font-size: 16px;
  font-weight: 500;
  line-height: 1.3;
  max-width: 148px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0.76;
  transition: opacity 180ms cubic-bezier(0.2, 0, 0, 1);
}

.profile-handle {
  margin-top: 3px;
  font-size: 13px;
  color: #9aa0a6;
  max-width: 148px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0;
  transition: opacity 180ms cubic-bezier(0.2, 0, 0, 1);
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
}

.gear-btn {
  margin-top: 12px;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.08);
  color: #f5f5f7;
  display: grid;
  place-items: center;
  cursor: pointer;
  opacity: 0;
  pointer-events: none;
  transform: translateY(-4px);
  transition: opacity 180ms cubic-bezier(0.2, 0, 0, 1), transform 180ms cubic-bezier(0.2, 0, 0, 1), background-color 140ms ease;
}

.profile-slot.is-focused .gear-btn {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0);
}

.gear-btn:hover,
.gear-btn:focus-visible {
  background: rgba(255, 255, 255, 0.2);
  outline: 2px solid #ffffff;
  outline-offset: 2px;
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

.footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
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

@media (prefers-reduced-motion: reduce) {
  .overlay.is-entering { animation: overlay-enter 120ms linear both; }
  .overlay.is-exiting { animation: fade-out-only 120ms linear both; }
  .overlay.is-entering .header,
  .overlay.is-entering .profile-slot { animation: none; }
  .avatar-wrap, .avatar-ring, .profile-name, .profile-handle, .gear-btn { transition: none; }
  .profile-btn.is-focused .avatar-wrap,
  .profile-btn:focus-visible .avatar-wrap { transform: none; }
  .profile-slot.is-chosen .avatar-wrap { animation: none; }
}

@keyframes fade-out-only {
  from { opacity: 1; }
  to { opacity: 0; }
}
`;

export interface PickerCallbacks {
  onSelect: (account: AccountProfile) => void;
  onDismiss: () => void;
  onOpenSettings: () => void;
  shadowMode?: "closed" | "open";
}

function createGearIcon(): SVGSVGElement {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const circle = document.createElementNS(svgNs, "circle");
  circle.setAttribute("cx", "12");
  circle.setAttribute("cy", "12");
  circle.setAttribute("r", "3");

  const path = document.createElementNS(svgNs, "path");
  path.setAttribute(
    "d",
    "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
  );

  svg.append(circle, path);
  return svg;
}

export class PickerOverlay {
  private readonly host: HTMLElement;
  private readonly shadow: ShadowRoot;
  private readonly overlay: HTMLElement;
  private readonly row: HTMLElement;
  private readonly continueBtn: HTMLButtonElement;
  private readonly statusNote: HTMLElement;
  private readonly callbacks: PickerCallbacks;
  private accounts: AccountProfile[] = [];
  private focusedIndex = 0;
  private isClosing = false;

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
    this.overlay.setAttribute("aria-label", "Who's watching?");

    const header = document.createElement("header");
    header.className = "header";
    const brandTag = document.createElement("div");
    brandTag.className = "brand-tag";
    brandTag.textContent = "Account Switcher";
    const title = document.createElement("h1");
    title.className = "title";
    title.textContent = "Who's watching?";
    header.append(brandTag, title);

    this.row = document.createElement("div");
    this.row.className = "profiles-row";
    this.row.setAttribute("role", "listbox");
    this.row.setAttribute("aria-label", "Accounts");

    const footer = document.createElement("footer");
    footer.className = "footer";

    this.continueBtn = document.createElement("button");
    this.continueBtn.type = "button";
    this.continueBtn.className = "continue-pill";
    this.continueBtn.textContent = "Continue without switching";
    this.continueBtn.addEventListener("click", () => this.dismiss());

    this.statusNote = document.createElement("div");
    this.statusNote.className = "status-note";
    this.statusNote.setAttribute("aria-live", "polite");

    const kbdHint = document.createElement("div");
    kbdHint.className = "kbd-hint";
    kbdHint.textContent = "← → Navigate · Tab / ↓ Actions · Enter Select · Esc Dismiss";

    footer.append(this.continueBtn, this.statusNote, kbdHint);
    this.overlay.append(header, this.row, footer);
    this.shadow.append(style, this.overlay);

    this.handleKeyDown = this.handleKeyDown.bind(this);
  }

  mount(accounts: AccountProfile[]): void {
    if (accounts.length === 0) {
      this.unmount();
      return;
    }
    const parent = document.documentElement || document.body;
    if (!parent) return;
    if (!this.host.isConnected) {
      parent.appendChild(this.host);
      document.addEventListener("keydown", this.handleKeyDown, true);
    }
    this.updateAccounts(accounts);
  }

  updateAccounts(accounts: AccountProfile[]): void {
    if (accounts.length === 0) {
      this.unmount();
      return;
    }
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
    this.accounts = [...accounts, addEntry];

    const active = accounts.find((a) => a.isActive);
    this.continueBtn.textContent = active
      ? `Continue as ${active.name}`
      : "Continue without switching";

    this.row.replaceChildren();
    this.accounts.forEach((acc, index) => {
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

      if (acc.avatarUrl && !acc.isAddAccount) {
        const img = document.createElement("img");
        img.className = "avatar-img";
        img.src = acc.avatarUrl;
        img.alt = acc.name;
        img.decoding = "async";
        img.loading = "eager";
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

      const nameEl = document.createElement("div");
      nameEl.className = "profile-name";
      nameEl.textContent = acc.name;

      const handleEl = document.createElement("div");
      handleEl.className = "profile-handle";
      handleEl.textContent = acc.handle || "\u00a0";

      btn.append(wrap, nameEl, handleEl);
      btn.addEventListener("mouseenter", () => this.setFocus(index));
      btn.addEventListener("focus", () => this.setFocus(index));
      btn.addEventListener("click", () => this.choose(index));

      slot.append(btn);

      if (!acc.isAddAccount) {
        const gearBtn = document.createElement("button");
        gearBtn.type = "button";
        gearBtn.className = "gear-btn";
        gearBtn.setAttribute("aria-label", `Settings for ${acc.name}`);
        gearBtn.title = "Extension settings";
        gearBtn.append(createGearIcon());
        gearBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.callbacks.onOpenSettings();
        });
        slot.append(gearBtn);
      }

      this.row.append(slot);
    });

    const initialIdx = Math.max(0, accounts.findIndex((a) => a.isActive));
    this.setFocus(initialIdx);
  }

  setStatus(message: string): void {
    this.statusNote.textContent = message;
  }

  dismiss(): void {
    if (this.isClosing) return;
    this.isClosing = true;
    this.overlay.classList.remove("is-entering");
    this.overlay.classList.add("is-exiting");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      this.unmount();
      this.callbacks.onDismiss();
    }, reduced ? 120 : 240);
  }

  unmount(): void {
    document.removeEventListener("keydown", this.handleKeyDown, true);
    this.host.remove();
  }

  private setFocus(index: number): void {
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
    buttons[this.focusedIndex]?.focus({ preventScroll: true });
    buttons[this.focusedIndex]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  private choose(index: number): void {
    if (this.isClosing) return;
    const acc = this.accounts[index];
    if (!acc) return;

    if (acc.isActive) {
      this.dismiss();
      return;
    }

    this.isClosing = true;
    const slots = this.row.querySelectorAll<HTMLElement>(".profile-slot");
    slots[index]?.classList.add("is-chosen");
    this.overlay.classList.remove("is-entering");
    this.overlay.classList.add("is-selecting");
    this.setStatus(`Switching to ${acc.name}...`);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      this.overlay.classList.add("is-exiting");
      this.callbacks.onSelect(acc);
    }, reduced ? 20 : 180);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.isClosing) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      this.setFocus(this.focusedIndex + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      this.setFocus(this.focusedIndex - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      e.stopPropagation();
      this.setFocus(0);
    } else if (e.key === "End") {
      e.preventDefault();
      e.stopPropagation();
      this.setFocus(this.accounts.length - 1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      this.continueBtn.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      this.setFocus(this.focusedIndex);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      this.dismiss();
    }
  }
}
