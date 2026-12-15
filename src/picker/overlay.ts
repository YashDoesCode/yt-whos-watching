import { sanitizeAvatarUrl, sortAccounts } from "../shared/accounts.js";
import {
  DEFAULT_SETTINGS,
  type AccountProfile,
  type ControlSize,
  type ExtensionSettings,
  type ManualProfileInput,
  type OverlayTheme,
  type PickerMode,
  type SearchBarPosition,
  type SortMode,
  type TitlePosition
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
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: 36px 40px 32px;
  color: #f5f5f7;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
  -webkit-font-smoothing: antialiased;
  background: #0f0f12;
  isolation: isolate;
  will-change: opacity, transform;
}

/* Authentic YouTube Crimson-Red Ambient Backdrop Layer (compositor-only bloom) */
.ambient-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
  will-change: transform, opacity;
}

.ambient-layer::before {
  content: "";
  position: absolute;
  inset: -14% -12% -20%;
  pointer-events: none;
  background:
    radial-gradient(ellipse 78% 54% at 50% 92%, rgba(255, 0, 0, 0.24) 0%, rgba(192, 0, 14, 0.13) 42%, rgba(110, 0, 10, 0.04) 68%, transparent 86%),
    radial-gradient(ellipse 54% 40% at 82% 10%, rgba(220, 0, 0, 0.12) 0%, rgba(130, 0, 8, 0.04) 50%, transparent 78%);
  will-change: transform, opacity;
}

.ambient-orb {
  position: absolute;
  border-radius: 50%;
  will-change: transform, opacity;
}

.ambient-orb-1 {
  width: 78vw;
  height: 58vh;
  left: 11%;
  bottom: -22%;
  background: radial-gradient(circle, rgba(255, 0, 0, 0.18) 0%, rgba(185, 0, 10, 0.08) 44%, transparent 72%);
}

.ambient-orb-2 {
  width: 56vw;
  height: 44vh;
  right: 4%;
  top: -16%;
  background: radial-gradient(circle, rgba(215, 0, 0, 0.11) 0%, rgba(130, 0, 8, 0.04) 48%, transparent 72%);
}

/* Smooth 450ms bloom-in on startup + gentle ambient drift */
.overlay[data-ambient-animated="true"] .ambient-layer {
  animation: ambient-bloom-in 450ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.overlay[data-ambient-animated="true"] .ambient-orb-1 {
  animation:
    ambient-orb-enter 450ms cubic-bezier(0.22, 1, 0.36, 1) both,
    ambient-drift-1 16s ease-in-out 450ms infinite alternate;
}

.overlay[data-ambient-animated="true"] .ambient-orb-2 {
  animation:
    ambient-orb-enter 480ms cubic-bezier(0.22, 1, 0.36, 1) 40ms both,
    ambient-drift-2 20s ease-in-out 520ms infinite alternate;
}

.overlay[data-ambient-animated="false"] .ambient-layer,
.overlay[data-ambient-animated="false"] .ambient-orb-1,
.overlay[data-ambient-animated="false"] .ambient-orb-2 {
  animation: none;
}

@keyframes ambient-bloom-in {
  from {
    opacity: 0;
    transform: scale(0.92);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes ambient-orb-enter {
  from {
    opacity: 0;
    transform: scale(0.92);
  }
  to {
    opacity: 0.95;
    transform: scale(1);
  }
}

@keyframes ambient-drift-1 {
  0% { transform: translate3d(0, 0, 0) scale(1); opacity: 0.9; }
  50% { transform: translate3d(2.5%, -3%, 0) scale(1.05); opacity: 1; }
  100% { transform: translate3d(-2.5%, 2%, 0) scale(0.98); opacity: 0.88; }
}

@keyframes ambient-drift-2 {
  0% { transform: translate3d(0, 0, 0) scale(1); opacity: 0.78; }
  50% { transform: translate3d(-3%, 3%, 0) scale(1.06); opacity: 0.92; }
  100% { transform: translate3d(2%, -2%, 0) scale(0.97); opacity: 0.76; }
}

.overlay[data-theme="oled"] {
  background: #000000;
}

.overlay[data-theme="oled"] .ambient-layer {
  display: none;
}

.overlay[data-theme="slate"] {
  background:
    radial-gradient(ellipse 70% 50% at 50% 0%, rgba(99, 102, 241, 0.2) 0%, transparent 65%),
    #0b1120;
}

.overlay[data-theme="slate"] .ambient-layer {
  display: none;
}

/* YouTube TV-style smooth open & zoom-through exit */
.overlay.is-entering {
  animation: overlay-enter 400ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.overlay.is-exiting {
  animation: overlay-exit 320ms cubic-bezier(0.4, 0, 0.2, 1) both;
  pointer-events: none;
}

@keyframes overlay-enter {
  from { opacity: 0; transform: scale(1.035); }
  to { opacity: 1; transform: scale(1); }
}

@keyframes overlay-exit {
  from { opacity: 1; transform: scale(1); }
  to { opacity: 0; transform: scale(1.06); }
}

.top-bar,
.center-stage,
.footer {
  position: relative;
  z-index: 2;
}

.top-bar {
  position: relative;
  z-index: 20;
  width: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  transition: opacity 300ms cubic-bezier(0.22, 1, 0.36, 1), transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
}

.top-spacer {
  width: 44px;
}

.top-actions {
  position: relative;
  width: 44px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

/* Subtle three-dot overflow trigger */
.menu-trigger {
  appearance: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  border: 1px solid transparent;
  background: transparent;
  color: rgba(245, 245, 247, 0.56);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition:
    background-color 200ms ease,
    border-color 200ms ease,
    color 200ms ease,
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.menu-trigger:hover,
.menu-trigger:focus-visible,
.menu-trigger[aria-expanded="true"] {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.14);
  color: #ffffff;
  outline: none;
}

.menu-trigger:focus-visible {
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.75);
}

.menu-popover {
  position: absolute;
  top: 46px;
  right: 0;
  min-width: 224px;
  padding: 6px;
  border-radius: 14px;
  background: rgba(20, 20, 24, 0.94);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 30;
  transform-origin: top right;
  animation: menu-pop 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.menu-popover[hidden] {
  display: none;
}

@keyframes menu-pop {
  from { opacity: 0; transform: translateY(-6px) scale(0.95); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.menu-item {
  appearance: none;
  border: none;
  background: transparent;
  color: rgba(245, 245, 247, 0.9);
  padding: 10px 12px;
  border-radius: 9px;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  transition: background-color 140ms ease, color 140ms ease;
}

.menu-item:hover,
.menu-item:focus-visible {
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
  outline: none;
}

.menu-item-tag {
  font-size: 11px;
  color: rgba(245, 245, 247, 0.5);
  font-weight: 600;
}

.menu-divider {
  height: 1px;
  margin: 4px 8px;
  background: rgba(255, 255, 255, 0.09);
}

.menu-section-label {
  padding: 6px 12px 2px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: rgba(245, 245, 247, 0.44);
}

.menu-item.is-selected {
  color: #ffffff;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.06);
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
  animation: header-enter 420ms cubic-bezier(0.22, 1, 0.36, 1) 40ms both;
}

@keyframes header-enter {
  from { opacity: 0; transform: translateY(-12px); }
  to { opacity: 1; transform: translateY(0); }
}

/* YouTube logo badge + crisp wordmark */
.brand-logo {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  user-select: none;
}

.brand-logo svg {
  display: block;
  flex-shrink: 0;
}

.brand-wordmark {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.04em;
  color: #ffffff;
  line-height: 1;
}

.title {
  margin: 0;
  font-size: 32px;
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.18;
  text-align: center;
}

.title[hidden] {
  display: none;
}

.overlay[data-title-size="sm"] .title {
  font-size: 24px;
}

.overlay[data-title-size="md"] .title {
  font-size: 32px;
}

.overlay[data-title-size="lg"] .title {
  font-size: 44px;
}

.center-stage .title {
  margin-bottom: 10px;
}

/* Customizable Search Bar */
.search-wrap {
  margin-top: 6px;
  width: 100%;
  max-width: 320px;
}

.search-wrap[hidden] {
  display: none;
}

.overlay[data-search-size="sm"] .search-wrap {
  max-width: 240px;
}

.overlay[data-search-size="md"] .search-wrap {
  max-width: 320px;
}

.overlay[data-search-size="lg"] .search-wrap {
  max-width: 440px;
}

.search-input {
  width: 100%;
  padding: 9px 16px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: #f5f5f7;
  font: inherit;
  font-size: 13px;
  outline: none;
  transition: border-color 180ms ease, background-color 180ms ease, box-shadow 180ms ease;
}

.overlay[data-search-size="sm"] .search-input {
  padding: 7px 13px;
  font-size: 12px;
}

.overlay[data-search-size="lg"] .search-input {
  padding: 12px 20px;
  font-size: 15px;
}

.search-input::placeholder {
  color: rgba(245, 245, 247, 0.45);
}

.search-input:focus {
  border-color: rgba(255, 255, 255, 0.5);
  background: rgba(255, 255, 255, 0.11);
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.08);
}

.center-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  max-width: 100%;
}

.center-stage .search-wrap {
  margin: 4px 0 0;
}

.profiles-row {
  display: flex;
  flex-wrap: nowrap;
  align-items: flex-start;
  justify-content: safe center;
  gap: 34px;
  padding: 64px 56px;
  max-width: 100%;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
}

.profiles-row::-webkit-scrollbar {
  display: none;
}

/* Silky smooth 60fps hover & focus handoff (compositor-only transform + opacity) */
.profile-slot {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 0 0 auto;
  width: 168px;
  opacity: 0.76;
  will-change: transform, opacity;
  transition:
    opacity 240ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.profile-slot.is-focused {
  opacity: 1;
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
  width: 168px;
  outline: none;
  will-change: transform, opacity;
}

.profiles-row.is-first-render .profile-slot {
  animation: avatar-enter 360ms cubic-bezier(0.22, 1, 0.36, 1) calc(40ms + var(--stagger, 0) * 30ms) both;
}

@keyframes avatar-enter {
  from { opacity: 0; transform: scale(0.9) translateY(16px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}

.avatar-wrap {
  position: relative;
  width: 136px;
  height: 136px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.08);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.52);
  will-change: transform, opacity;
  transition:
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.avatar-ring {
  position: absolute;
  inset: -7px;
  border-radius: 50%;
  border: 3.5px solid #ffffff;
  box-shadow: 0 0 34px rgba(255, 255, 255, 0.28);
  opacity: 0;
  transform: scale(0.92);
  pointer-events: none;
  will-change: transform, opacity;
  transition:
    opacity 220ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.switch-ring {
  position: absolute;
  inset: -10px;
  border-radius: 50%;
  border: 3px solid transparent;
  border-top-color: #ff1e1e;
  border-right-color: rgba(255, 255, 255, 0.88);
  opacity: 0;
  pointer-events: none;
}

.active-dot {
  position: absolute;
  bottom: 4px;
  right: 4px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #22c55e;
  border: 3px solid #08080a;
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
  margin-top: 18px;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.3;
  max-width: 164px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0.78;
  will-change: transform, opacity;
  transition:
    opacity 220ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.profile-handle {
  margin-top: 3px;
  font-size: 12px;
  color: #b4b8c0;
  max-width: 164px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0.62;
  will-change: transform, opacity;
  transition:
    opacity 220ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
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
  transition: opacity 160ms ease, background-color 160ms ease;
}

.profile-slot:hover .delete-btn,
.profile-slot.is-focused .delete-btn,
.delete-btn:focus-visible {
  opacity: 1;
}

.delete-btn:hover {
  background: rgba(255, 59, 48, 0.85);
}

/* Smooth TV-style hover & keyboard focus */
.profile-btn.is-focused .avatar-wrap,
.profile-btn:focus-visible .avatar-wrap {
  transform: scale(1.13) translateY(-3px);
}

.profile-btn.is-focused .avatar-ring,
.profile-btn:focus-visible .avatar-ring {
  opacity: 1;
  transform: scale(1);
}

.profile-btn.is-focused .profile-name,
.profile-btn:focus-visible .profile-name {
  opacity: 1;
  transform: translateY(2px);
}

.profile-btn.is-focused .profile-handle,
.profile-btn:focus-visible .profile-handle {
  opacity: 1;
  transform: translateY(2px);
}

.profile-btn.is-signed-out .avatar-img,
.profile-btn.is-signed-out .avatar-fallback {
  filter: grayscale(100%);
  opacity: 0.45;
}

.profile-btn.is-signed-out .profile-name {
  opacity: 0.52;
}

.profile-btn.is-signed-out .profile-handle {
  color: rgba(255, 255, 255, 0.52);
  opacity: 0.9;
}

.profile-btn.is-signed-out.is-focused .avatar-img,
.profile-btn.is-signed-out.is-focused .avatar-fallback,
.profile-btn.is-signed-out:focus-visible .avatar-img,
.profile-btn.is-signed-out:focus-visible .avatar-fallback {
  opacity: 0.72;
}

.profile-btn.is-signed-out.is-focused .profile-name,
.profile-btn.is-signed-out:focus-visible .profile-name {
  opacity: 0.85;
}

.done-edit-pill {
  appearance: none;
  border: 1px solid #ffffff;
  background: #ffffff;
  color: #0f0f12;
  padding: 9px 24px;
  border-radius: 999px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 180ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.done-edit-pill[hidden] {
  display: none;
}

.done-edit-pill:hover,
.done-edit-pill:focus-visible {
  opacity: 0.92;
  transform: translateY(-1px);
  outline: none;
}

.profile-btn.is-hidden-in-edit .avatar-img,
.profile-btn.is-hidden-in-edit .avatar-fallback {
  filter: grayscale(100%);
  opacity: 0.34;
}

.profile-btn.is-hidden-in-edit .profile-name,
.profile-btn.is-hidden-in-edit .profile-handle {
  opacity: 0.45;
}

.edit-pill {
  margin-top: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.9);
}

.profile-btn.is-hidden-in-edit .edit-pill {
  border-color: rgba(255, 255, 255, 0.32);
  background: rgba(255, 255, 255, 0.18);
  color: #ffffff;
}

.reorder-controls {
  margin-top: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.move-btn {
  appearance: none;
  width: 28px;
  height: 24px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(255, 255, 255, 0.08);
  color: #f5f5f7;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background-color 140ms ease, opacity 140ms ease;
}

.move-btn:hover:not(:disabled),
.move-btn:focus-visible:not(:disabled) {
  background: rgba(255, 255, 255, 0.2);
  outline: none;
}

.move-btn:disabled {
  opacity: 0.25;
  cursor: default;
}

.profile-slot.is-dragging {
  opacity: 0.4;
}

.profile-slot.is-drag-over .avatar-wrap {
  transform: scale(1.08);
}

/* Native-feeling selection transition */
.overlay.is-selecting .top-bar {
  opacity: 0.22;
  transform: translateY(-6px);
  pointer-events: none;
}

.overlay.is-selecting .continue-pill,
.overlay.is-selecting .kbd-hint,
.overlay.is-selecting .center-stage .search-wrap,
.overlay.is-selecting .center-stage .title {
  opacity: 0;
  transform: translateY(6px);
  pointer-events: none;
}

.overlay.is-selecting .profile-slot:not(.is-chosen) {
  opacity: 0;
  transform: scale(0.86);
  pointer-events: none;
}

.overlay.is-selecting .profile-slot.is-chosen {
  opacity: 1;
  transform: translateY(-6px);
}

.overlay.is-selecting .profile-slot.is-chosen .avatar-wrap {
  transform: scale(1.2);
}

.overlay.is-selecting .profile-slot.is-chosen .avatar-ring {
  opacity: 0.35;
}

.overlay.is-selecting .profile-slot.is-chosen .switch-ring {
  opacity: 1;
  animation: spin 900ms cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite;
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
  border: 3px solid rgba(255, 255, 255, 0.14);
  border-top-color: #ff1e1e;
  animation: spin 720ms linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.empty-hint {
  margin-top: 6px;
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

.overlay.is-entering .footer {
  animation: footer-enter 440ms cubic-bezier(0.22, 1, 0.36, 1) 120ms both;
}

@keyframes footer-enter {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}

.continue-pill {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: #f5f5f7;
  padding: 11px 24px;
  border-radius: 999px;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 200ms ease,
    border-color 200ms ease,
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 260ms ease;
}

.continue-pill[hidden] {
  display: none;
}

.continue-pill:hover,
.continue-pill:focus-visible {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(255, 255, 255, 0.28);
  transform: translateY(-1px);
  outline: none;
}

.continue-pill:focus-visible {
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.75);
}

.status-note {
  font-size: 13px;
  font-weight: 500;
  color: rgba(245, 245, 247, 0.72);
  min-height: 18px;
  transition: opacity 200ms ease;
}

.kbd-hint {
  font-size: 12px;
  color: rgba(245, 245, 247, 0.38);
  transition: opacity 260ms ease, transform 260ms ease;
}

/* Inline Add Account modal (only when manual mode is enabled) */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  display: grid;
  place-items: center;
  padding: 24px;
  z-index: 40;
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
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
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
  .overlay[data-ambient-animated="true"] .ambient-layer,
  .overlay[data-ambient-animated="true"] .ambient-layer::before,
  .overlay[data-ambient-animated="true"] .ambient-orb-1,
  .overlay[data-ambient-animated="true"] .ambient-orb-2 { animation: none; }
  .overlay.is-entering { animation: fade-in-only 120ms linear both; }
  .overlay.is-exiting { animation: fade-out-only 120ms linear both; }
  .overlay.is-entering .header,
  .profiles-row.is-first-render .profile-slot,
  .overlay.is-entering .footer { animation: none; }
  .avatar-wrap, .avatar-ring, .profile-name, .profile-handle, .profile-slot { transition: none; }
  .profile-btn.is-focused .avatar-wrap,
  .profile-btn:focus-visible .avatar-wrap { transform: none; }
  .spinner, .switch-ring { animation: none; }
}

@keyframes fade-in-only {
  from { opacity: 0; }
  to { opacity: 1; }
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
  onToggleHideAccount?: (accountId: string, hidden: boolean) => Promise<void> | void;
  onSortModeChange?: (sortMode: SortMode) => Promise<void> | void;
  onSaveManualOrder?: (manualOrder: string[]) => Promise<void> | void;
  shadowMode?: "closed" | "open";
}

export class PickerOverlay {
  private readonly host: HTMLElement;
  private readonly shadow: ShadowRoot;
  private readonly overlay: HTMLElement;
  private readonly headerEl: HTMLElement;
  private readonly centerStage: HTMLElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly searchWrap: HTMLElement;
  private readonly searchInput: HTMLInputElement;
  private readonly row: HTMLElement;
  private readonly emptyHint: HTMLElement;
  private readonly continueBtn: HTMLButtonElement;
  private readonly doneEditBtn: HTMLButtonElement;
  private readonly statusNote: HTMLElement;
  private readonly menuBtn: HTMLButtonElement;
  private readonly menuPopover: HTMLElement;
  private readonly callbacks: PickerCallbacks;

  private mode: PickerMode = "auto";
  private sortMode: SortMode = DEFAULT_SETTINGS.sortMode;
  private manualOrder: string[] = [];
  private lastUsedAt: Record<string, number> = {};
  private manualModeEnabled = false;
  private isEditMode = false;
  private isReorderMode = false;
  private draggingAccountId: string | null = null;
  private hiddenAccountIds = new Set<string>();
  private pendingSelectTimer: ReturnType<typeof setTimeout> | null = null;
  private showTitle = true;
  private titlePosition: TitlePosition = "top";
  private showSearchBar = true;
  private searchBarPosition: SearchBarPosition = "below-title";
  private autoAccounts: AccountProfile[] = [];
  private manualAccounts: AccountProfile[] = [];
  private visibleAccounts: AccountProfile[] = [];
  private lastRenderSignature = "";
  private hasRenderedAccounts = false;
  private searchQuery = "";
  private searchForceVisible = false;
  private focusedIndex = 0;
  private isClosing = false;
  private allowEscDismiss = true;
  private menuOpen = false;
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
    this.overlay.setAttribute("data-ambient-animated", "true");
    this.overlay.setAttribute("data-title-size", "md");
    this.overlay.setAttribute("data-search-size", "md");

    // Fluid YouTube crimson ambient layer
    const ambientLayer = document.createElement("div");
    ambientLayer.className = "ambient-layer";
    ambientLayer.setAttribute("aria-hidden", "true");
    const orb1 = document.createElement("div");
    orb1.className = "ambient-orb ambient-orb-1";
    const orb2 = document.createElement("div");
    orb2.className = "ambient-orb ambient-orb-2";
    ambientLayer.append(orb1, orb2);

    const topBar = document.createElement("div");
    topBar.className = "top-bar";

    const topSpacer = document.createElement("div");
    topSpacer.className = "top-spacer";

    this.headerEl = document.createElement("header");
    this.headerEl.className = "header";

    // Crisp YouTube play badge + white wordmark
    const brandLogo = document.createElement("div");
    brandLogo.className = "brand-logo";
    brandLogo.setAttribute("aria-label", "YouTube");
    brandLogo.innerHTML =
      `<svg width="30" height="21" viewBox="0 0 28 20" fill="none" aria-hidden="true">` +
      `<path d="M27.42 3.12a3.52 3.52 0 0 0-2.48-2.49C22.75 0 14 0 14 0S5.25 0 3.06.63A3.52 3.52 0 0 0 .58 3.12C0 5.32 0 10 0 10s0 4.68.58 6.88a3.52 3.52 0 0 0 2.48 2.49C5.25 20 14 20 14 20s8.75 0 10.94-.63a3.52 3.52 0 0 0 2.48-2.49C28 14.68 28 10 28 10s0-4.68-.58-6.88Z" fill="#FF0000"/>` +
      `<path d="M11.2 14.29 18.48 10 11.2 5.71v8.58Z" fill="#FFFFFF"/>` +
      `</svg>` +
      `<span class="brand-wordmark">YouTube</span>`;

    this.titleEl = document.createElement("h1");
    this.titleEl.className = "title";
    this.titleEl.textContent = DEFAULT_SETTINGS.overlayTitle;

    this.searchWrap = document.createElement("div");
    this.searchWrap.className = "search-wrap";
    this.searchInput = document.createElement("input");
    this.searchInput.type = "search";
    this.searchInput.className = "search-input";
    this.searchInput.placeholder = "Search accounts…";
    this.searchInput.setAttribute("aria-label", "Search accounts");
    this.searchInput.addEventListener("input", () => {
      this.searchQuery = this.searchInput.value.trim().toLowerCase();
      this.renderAccounts(false);
    });
    this.searchWrap.append(this.searchInput);

    this.headerEl.append(brandLogo, this.titleEl, this.searchWrap);

    // Subtle three-dot overflow menu in top-right (contains Edit, Refresh, Settings)
    const topActions = document.createElement("div");
    topActions.className = "top-actions";

    this.menuBtn = document.createElement("button");
    this.menuBtn.type = "button";
    this.menuBtn.className = "menu-trigger";
    this.menuBtn.setAttribute("aria-label", "More options");
    this.menuBtn.setAttribute("aria-haspopup", "menu");
    this.menuBtn.setAttribute("aria-expanded", "false");
    this.menuBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>`;
    this.menuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.toggleMenu();
    });

    this.menuPopover = document.createElement("div");
    this.menuPopover.className = "menu-popover";
    this.menuPopover.setAttribute("role", "menu");
    this.menuPopover.hidden = true;
    this.menuPopover.addEventListener("click", (e) => e.stopPropagation());

    topActions.append(this.menuBtn, this.menuPopover);
    topBar.append(topSpacer, this.headerEl, topActions);

    this.centerStage = document.createElement("div");
    this.centerStage.className = "center-stage";

    this.row = document.createElement("div");
    this.row.className = "profiles-row";
    this.row.setAttribute("role", "listbox");
    this.row.setAttribute("aria-label", "Accounts");
    this.row.addEventListener("wheel", (e: WheelEvent) => {
      const maxScroll = Math.max(0, this.row.scrollWidth - this.row.clientWidth);
      if (maxScroll <= 0) return;
      const delta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta === 0) return;
      e.preventDefault();
      this.row.scrollLeft = Math.max(0, Math.min(maxScroll, this.row.scrollLeft + delta));
    }, { passive: false });

    this.emptyHint = document.createElement("div");
    this.emptyHint.className = "empty-hint";
    this.emptyHint.hidden = true;

    this.centerStage.append(this.row, this.emptyHint);

    const footer = document.createElement("footer");
    footer.className = "footer";

    this.continueBtn = document.createElement("button");
    this.continueBtn.type = "button";
    this.continueBtn.className = "continue-pill";
    this.continueBtn.textContent = "Continue without switching";
    this.continueBtn.addEventListener("click", () => this.dismiss());

    this.doneEditBtn = document.createElement("button");
    this.doneEditBtn.type = "button";
    this.doneEditBtn.className = "done-edit-pill";
    this.doneEditBtn.textContent = "Done";
    this.doneEditBtn.hidden = true;
    this.doneEditBtn.addEventListener("click", () => this.toggleEditMode(false));

    this.statusNote = document.createElement("div");
    this.statusNote.className = "status-note";
    this.statusNote.setAttribute("aria-live", "polite");

    const kbdHint = document.createElement("div");
    kbdHint.className = "kbd-hint";
    kbdHint.textContent = "← → Navigate · Enter Select · / Search · Esc Dismiss";

    footer.append(this.doneEditBtn, this.continueBtn, this.statusNote, kbdHint);
    this.overlay.append(ambientLayer, topBar, this.centerStage, footer);
    this.overlay.addEventListener("click", () => this.closeMenu());
    this.shadow.append(style, this.overlay);

    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.swallowBackgroundKey = this.swallowBackgroundKey.bind(this);
    this.rebuildMenu();
  }

  private applyLayoutPlacement(): void {
    // Title placement
    this.titleEl.hidden = !this.showTitle;
    if (this.titlePosition === "center-above-profiles") {
      if (this.titleEl.parentElement !== this.centerStage) {
        this.centerStage.insertBefore(this.titleEl, this.centerStage.firstChild);
      }
    } else if (this.titleEl.parentElement !== this.headerEl) {
      this.headerEl.append(this.titleEl);
    }

    // Search bar visibility & placement (avoid moving node when already in position so focus is preserved)
    this.searchWrap.hidden = !this.showSearchBar && !this.searchForceVisible && !this.searchQuery;
    if (this.searchBarPosition === "above-profiles") {
      if (this.searchWrap.parentElement !== this.centerStage || this.searchWrap.nextElementSibling !== this.row) {
        this.centerStage.insertBefore(this.searchWrap, this.row);
      }
    } else if (this.searchBarPosition === "below-profiles") {
      if (this.searchWrap.parentElement !== this.centerStage || this.centerStage.lastElementChild !== this.searchWrap) {
        this.centerStage.append(this.searchWrap);
      }
    } else if (this.searchWrap.parentElement !== this.headerEl || this.headerEl.lastElementChild !== this.searchWrap) {
      this.headerEl.append(this.searchWrap);
    }
  }

  private rebuildMenu(): void {
    this.menuPopover.replaceChildren();

    const editItem = document.createElement("button");
    editItem.type = "button";
    editItem.className = "menu-item";
    editItem.setAttribute("role", "menuitem");
    const editLabel = document.createElement("span");
    editLabel.textContent = this.isEditMode ? "Done editing" : "Edit";
    const editTag = document.createElement("span");
    editTag.className = "menu-item-tag";
    editTag.textContent = this.isEditMode ? "Exit" : "Hide/Show";
    editItem.append(editLabel, editTag);
    editItem.addEventListener("click", () => {
      this.closeMenu();
      this.toggleEditMode();
    });
    this.menuPopover.append(editItem);

    const sortDivider = document.createElement("div");
    sortDivider.className = "menu-divider";
    const sortLabel = document.createElement("div");
    sortLabel.className = "menu-section-label";
    sortLabel.textContent = "Sort by";
    this.menuPopover.append(sortDivider, sortLabel);

    const sortOptions: Array<{ mode: SortMode; label: string }> = [
      { mode: "name-asc", label: "Name A-Z" },
      { mode: "name-desc", label: "Name Z-A" },
      { mode: "last-used", label: "Last Used" },
      { mode: "manual", label: "Manual Sort" }
    ];
    for (const opt of sortOptions) {
      const item = document.createElement("button");
      item.type = "button";
      const isSelected = this.sortMode === opt.mode;
      item.className = isSelected ? "menu-item is-selected" : "menu-item";
      item.setAttribute("role", "menuitemradio");
      item.setAttribute("aria-checked", String(isSelected));
      const lbl = document.createElement("span");
      lbl.textContent = opt.label;
      const tag = document.createElement("span");
      tag.className = "menu-item-tag";
      tag.textContent = isSelected ? "✓" : opt.mode === "manual" ? "Reorder" : "";
      item.append(lbl, tag);
      item.addEventListener("click", () => {
        this.closeMenu();
        this.selectSortMode(opt.mode);
      });
      this.menuPopover.append(item);
    }

    const actionsDivider = document.createElement("div");
    actionsDivider.className = "menu-divider";
    this.menuPopover.append(actionsDivider);

    if (this.callbacks.onRefresh) {
      const refreshItem = document.createElement("button");
      refreshItem.type = "button";
      refreshItem.className = "menu-item";
      refreshItem.setAttribute("role", "menuitem");
      refreshItem.textContent = "Refresh accounts";
      refreshItem.addEventListener("click", () => {
        this.closeMenu();
        this.setStatus("Refreshing accounts…");
        this.callbacks.onRefresh?.();
      });
      this.menuPopover.append(refreshItem);
    }

    if (this.manualModeEnabled) {
      const modeItem = document.createElement("button");
      modeItem.type = "button";
      modeItem.className = "menu-item";
      modeItem.setAttribute("role", "menuitem");
      const label = document.createElement("span");
      label.textContent = this.mode === "auto" ? "Switch to Manual mode" : "Switch to Auto mode";
      const tag = document.createElement("span");
      tag.className = "menu-item-tag";
      tag.textContent = this.mode === "auto" ? "Auto" : "Manual";
      modeItem.append(label, tag);
      modeItem.addEventListener("click", () => {
        this.closeMenu();
        this.switchMode(this.mode === "auto" ? "manual" : "auto");
      });
      this.menuPopover.append(modeItem);

      if (this.callbacks.onCaptureCurrentChannel) {
        const captureItem = document.createElement("button");
        captureItem.type = "button";
        captureItem.className = "menu-item";
        captureItem.setAttribute("role", "menuitem");
        captureItem.textContent = "Save current channel";
        captureItem.addEventListener("click", () => {
          this.closeMenu();
          this.callbacks.onCaptureCurrentChannel?.();
        });
        this.menuPopover.append(captureItem);
      }
    }

    if (this.callbacks.onOpenDashboard) {
      if (this.menuPopover.childElementCount > 0) {
        const divider = document.createElement("div");
        divider.className = "menu-divider";
        this.menuPopover.append(divider);
      }
      const settingsItem = document.createElement("button");
      settingsItem.type = "button";
      settingsItem.className = "menu-item";
      settingsItem.setAttribute("role", "menuitem");
      settingsItem.textContent = "Settings & Dashboard";
      settingsItem.addEventListener("click", () => {
        this.closeMenu();
        this.callbacks.onOpenDashboard?.();
      });
      this.menuPopover.append(settingsItem);
    }
  }

  private toggleMenu(): void {
    if (this.menuOpen) {
      this.closeMenu();
    } else {
      this.rebuildMenu();
      this.menuOpen = true;
      this.menuPopover.hidden = false;
      this.menuBtn.setAttribute("aria-expanded", "true");
    }
  }

  private closeMenu(): void {
    if (!this.menuOpen) return;
    this.menuOpen = false;
    this.menuPopover.hidden = true;
    this.menuBtn.setAttribute("aria-expanded", "false");
  }

  applySettings(settings: ExtensionSettings): void {
    const title = settings.overlayTitle || DEFAULT_SETTINGS.overlayTitle;
    this.titleEl.textContent = title;
    this.overlay.setAttribute("aria-label", title);

    const theme: OverlayTheme = settings.theme ?? "midnight";
    this.overlay.setAttribute("data-theme", theme);
    this.overlay.setAttribute(
      "data-ambient-animated",
      String(settings.animateAmbientGradient !== false)
    );

    const titleSize: ControlSize = settings.titleSize ?? "md";
    const searchSize: ControlSize = settings.searchBarSize ?? "md";
    this.overlay.setAttribute("data-title-size", titleSize);
    this.overlay.setAttribute("data-search-size", searchSize);

    this.showTitle = settings.showTitle !== false;
    this.titlePosition = settings.titlePosition ?? "top";
    this.showSearchBar = settings.showSearchBar !== false;
    this.searchBarPosition = settings.searchBarPosition ?? "below-title";

    this.allowEscDismiss = settings.allowEscDismiss !== false;
    this.manualModeEnabled = Boolean(settings.enableManualMode);
    this.hiddenAccountIds = new Set(settings.hiddenAccountIds ?? []);
    this.sortMode = settings.sortMode ?? DEFAULT_SETTINGS.sortMode;
    this.manualOrder = Array.isArray(settings.manualOrder) ? [...settings.manualOrder] : [];
    this.lastUsedAt = settings.lastUsedAt ?? {};
    if (!this.manualModeEnabled && this.mode === "manual") {
      this.mode = "auto";
    }

    this.applyLayoutPlacement();
    this.rebuildMenu();
    if (this.hasRenderedAccounts) {
      this.renderAccounts(false);
    }
  }

  private getSortedBaseList(): AccountProfile[] {
    const baseList = this.mode === "auto" ? this.autoAccounts : this.manualAccounts;
    return sortAccounts(baseList, this.sortMode, this.manualOrder, this.lastUsedAt);
  }

  private selectSortMode(mode: SortMode): void {
    if (mode === "manual" && this.manualOrder.length === 0) {
      this.manualOrder = this.getSortedBaseList().map((a) => a.id);
    }
    this.sortMode = mode;
    if (mode === "manual") {
      this.isEditMode = true;
      this.isReorderMode = true;
      this.doneEditBtn.hidden = false;
      this.continueBtn.hidden = true;
      this.overlay.classList.add("is-edit-mode");
      this.setStatus("Drag cards or use ← → to reorder, then click Done.");
    } else {
      this.isReorderMode = false;
      if (this.isEditMode) {
        this.isEditMode = false;
        this.doneEditBtn.hidden = true;
        this.continueBtn.hidden = false;
        this.overlay.classList.remove("is-edit-mode");
        this.setStatus("");
      }
    }
    this.rebuildMenu();
    this.renderAccounts(false);
    void this.callbacks.onSortModeChange?.(mode);
  }

  private toggleEditMode(force?: boolean): void {
    const nextEdit = force ?? !this.isEditMode;
    if (!nextEdit && (this.isReorderMode || this.sortMode === "manual") && this.manualOrder.length > 0) {
      void this.callbacks.onSaveManualOrder?.([...this.manualOrder]);
    }
    this.isEditMode = nextEdit;
    this.isReorderMode = nextEdit && this.sortMode === "manual";
    if (this.isEditMode && this.sortMode === "manual") {
      this.manualOrder = this.getSortedBaseList().map((a) => a.id);
    }
    this.doneEditBtn.hidden = !this.isEditMode;
    this.continueBtn.hidden = this.isEditMode;
    this.overlay.classList.toggle("is-edit-mode", this.isEditMode);
    this.setStatus(
      this.isReorderMode
        ? "Drag cards or use ← → to reorder, click cards to hide/show, then click Done."
        : this.isEditMode
          ? "Click any account to hide or show it."
          : ""
    );
    this.rebuildMenu();
    this.renderAccounts(false);
  }

  private moveAccountOrder(accountId: string, delta: -1 | 1): void {
    const order = this.getSortedBaseList().map((a) => a.id);
    const fromIdx = order.indexOf(accountId);
    const toIdx = fromIdx + delta;
    if (fromIdx === -1 || toIdx < 0 || toIdx >= order.length) return;
    const [moved] = order.splice(fromIdx, 1);
    if (!moved) return;
    order.splice(toIdx, 0, moved);
    this.sortMode = "manual";
    this.manualOrder = order;
    this.renderAccounts(false);
  }

  private reorderAccountTo(sourceId: string, targetId: string): void {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const order = this.getSortedBaseList().map((a) => a.id);
    const fromIdx = order.indexOf(sourceId);
    const toIdx = order.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = order.splice(fromIdx, 1);
    if (!moved) return;
    order.splice(toIdx, 0, moved);
    this.sortMode = "manual";
    this.manualOrder = order;
    this.renderAccounts(false);
  }

  private toggleAccountHidden(acc: AccountProfile, forceHidden?: boolean): void {
    if (acc.isAddAccount) return;
    const currentlyHidden = this.hiddenAccountIds.has(acc.id);
    const nextHidden = forceHidden ?? !currentlyHidden;
    if (nextHidden) {
      this.hiddenAccountIds.add(acc.id);
    } else {
      this.hiddenAccountIds.delete(acc.id);
    }
    this.renderAccounts(false);
    void this.callbacks.onToggleHideAccount?.(acc.id, nextHidden);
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

    const effectiveMode: PickerMode = this.manualModeEnabled ? mode : "auto";

    if (!this.host.isConnected) {
      this.hasRenderedAccounts = false;
      this.lastRenderSignature = "";
      this.overlay.classList.add("is-entering");
      parent.appendChild(this.host);
      document.addEventListener("keydown", this.handleKeyDown, true);
      document.addEventListener("keyup", this.swallowBackgroundKey, true);
      document.addEventListener("keypress", this.swallowBackgroundKey, true);
    }
    if (loading && accounts.length === 0 && effectiveMode === "auto") {
      this.mode = effectiveMode;
      this.autoAccounts = accounts;
      this.manualAccounts = manualAccounts;
      this.renderLoading();
      return;
    }
    this.updateState(effectiveMode, accounts, manualAccounts);
  }

  updateAccounts(accounts: AccountProfile[]): void {
    this.updateState(this.mode, accounts, this.manualAccounts);
  }

  updateState(mode: PickerMode, autoAccounts: AccountProfile[], manualAccounts: AccountProfile[]): void {
    this.mode = this.manualModeEnabled ? mode : "auto";
    this.autoAccounts = autoAccounts;
    this.manualAccounts = manualAccounts;
    this.rebuildMenu();
    this.renderAccounts(true);
  }

  private matchesQuery(acc: AccountProfile, q: string): boolean {
    if (!q) return true;
    const fields = [
      acc.name,
      acc.email ?? "",
      acc.handle,
      acc.pageId ?? "",
      acc.channelId ?? "",
      `authuser=${acc.authuser}`,
      String(acc.authuser)
    ];
    return fields.some((f) => f.toLowerCase().includes(q));
  }

  private renderAccounts(moveFocusToList: boolean): void {
    const sortedBase = this.getSortedBaseList();
    const activeList = this.isEditMode
      ? sortedBase
      : sortedBase.filter((a) => !this.hiddenAccountIds.has(a.id));
    this.applyLayoutPlacement();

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
    const nextVisible = [...filteredList, addEntry];
    const hiddenSig = Array.from(this.hiddenAccountIds).sort().join(",");
    const lastUsedSig =
      this.sortMode === "last-used"
        ? sortedBase.map((a) => `${a.id}:${this.lastUsedAt[a.id] ?? 0}`).join(",")
        : "";
    const signature = [
      this.mode,
      this.sortMode,
      String(this.manualModeEnabled),
      String(this.isEditMode),
      String(this.isReorderMode),
      hiddenSig,
      this.manualOrder.join(","),
      lastUsedSig,
      this.searchQuery,
      ...nextVisible.map((a) => `${a.id}|${a.name}|${a.handle}|${a.email ?? ""}|${a.avatarUrl}|${a.isActive}|${Boolean(a.signedOut)}`)
    ].join("::");

    if (this.hasRenderedAccounts && signature === this.lastRenderSignature) {
      this.visibleAccounts = nextVisible;
      return;
    }
    this.lastRenderSignature = signature;
    this.visibleAccounts = nextVisible;

    if (this.searchQuery && filteredList.length === 0) {
      this.emptyHint.textContent = `No accounts match "${this.searchInput.value.trim()}".`;
      this.emptyHint.hidden = false;
    } else if (this.mode === "auto" && this.autoAccounts.length === 0) {
      this.emptyHint.textContent =
        "No signed-in Google or YouTube accounts detected yet. Click + Add account to sign in, or use ⋮ → Refresh accounts.";
      this.emptyHint.hidden = false;
    } else if (this.mode === "manual" && this.manualAccounts.length === 0) {
      this.emptyHint.textContent = "No saved profiles yet. Click + Add account to save a channel locally.";
      this.emptyHint.hidden = false;
    } else {
      this.emptyHint.hidden = true;
    }

    const active = activeList.find((a) => a.isActive && !a.signedOut);
    this.continueBtn.textContent = active
      ? `Continue as ${active.name}`
      : "Continue without switching";

    const shouldAnimateSlots = !this.hasRenderedAccounts;
    this.row.classList.toggle("is-first-render", shouldAnimateSlots);
    this.hasRenderedAccounts = true;

    this.row.replaceChildren();
    this.visibleAccounts.forEach((acc, index) => {
      const slot = document.createElement("div");
      slot.className = "profile-slot";
      slot.style.setProperty("--stagger", String(Math.min(index, 8)));

      const isHiddenInEdit = this.isEditMode && !acc.isAddAccount && this.hiddenAccountIds.has(acc.id);
      const btn = document.createElement("button");
      btn.type = "button";
      const btnClasses = ["profile-btn"];
      if (acc.signedOut && !acc.isAddAccount) btnClasses.push("is-signed-out");
      if (isHiddenInEdit) btnClasses.push("is-hidden-in-edit");
      btn.className = btnClasses.join(" ");
      btn.setAttribute("role", "option");

      const wrap = document.createElement("div");
      wrap.className = "avatar-wrap";

      const ring = document.createElement("div");
      ring.className = "avatar-ring";
      const switchRing = document.createElement("div");
      switchRing.className = "switch-ring";
      wrap.append(ring, switchRing);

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

      if (acc.isActive && !acc.signedOut && !acc.isAddAccount) {
        const dot = document.createElement("span");
        dot.className = "active-dot";
        dot.title = "Currently active";
        wrap.append(dot);
      }

      const nameEl = document.createElement("div");
      nameEl.className = "profile-name";
      nameEl.textContent = acc.name;

      const subtitle =
        acc.signedOut && !acc.isAddAccount
          ? "Signed out"
          : acc.handle || acc.email || (acc.isAddAccount ? "Sign in" : "");
      const handleEl = document.createElement("div");
      handleEl.className = "profile-handle";
      handleEl.textContent = subtitle || "\u00a0";

      btn.append(wrap, nameEl, handleEl);

      if (this.isEditMode && !acc.isAddAccount) {
        const editPill = document.createElement("span");
        editPill.className = "edit-pill";
        editPill.textContent = isHiddenInEdit ? "Hidden · Show" : "Hide";
        btn.append(editPill);
      }

      btn.addEventListener("mouseenter", () => this.setFocus(index, false));
      btn.addEventListener("focus", () => this.setFocus(index, false));
      btn.addEventListener("click", () => {
        if (this.isEditMode && !acc.isAddAccount) {
          this.toggleAccountHidden(acc);
          return;
        }
        this.choose(index);
      });
      if (!acc.isAddAccount) {
        btn.addEventListener("dblclick", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (this.pendingSelectTimer !== null) {
            clearTimeout(this.pendingSelectTimer);
            this.pendingSelectTimer = null;
          }
          this.isClosing = false;
          this.overlay.classList.remove("is-selecting");
          this.row.querySelectorAll(".profile-slot.is-chosen").forEach((s) => s.classList.remove("is-chosen"));
          if (!this.isEditMode) {
            this.toggleEditMode(true);
            this.toggleAccountHidden(acc, true);
          } else {
            this.toggleAccountHidden(acc);
          }
        });
      }

      slot.append(btn);

      if ((this.isReorderMode || (this.isEditMode && this.sortMode === "manual")) && !acc.isAddAccount) {
        slot.draggable = true;
        slot.addEventListener("dragstart", (e) => {
          this.draggingAccountId = acc.id;
          slot.classList.add("is-dragging");
          e.dataTransfer?.setData("text/plain", acc.id);
        });
        slot.addEventListener("dragover", (e) => {
          if (!this.draggingAccountId || this.draggingAccountId === acc.id) return;
          e.preventDefault();
          slot.classList.add("is-drag-over");
        });
        slot.addEventListener("dragleave", () => {
          slot.classList.remove("is-drag-over");
        });
        slot.addEventListener("drop", (e) => {
          e.preventDefault();
          slot.classList.remove("is-drag-over");
          const srcId = this.draggingAccountId || e.dataTransfer?.getData("text/plain") || "";
          this.draggingAccountId = null;
          if (srcId) {
            this.reorderAccountTo(srcId, acc.id);
          }
        });
        slot.addEventListener("dragend", () => {
          this.draggingAccountId = null;
          this.row.querySelectorAll(".profile-slot").forEach((s) => {
            s.classList.remove("is-dragging", "is-drag-over");
          });
        });

        const reorderControls = document.createElement("div");
        reorderControls.className = "reorder-controls";

        const moveLeftBtn = document.createElement("button");
        moveLeftBtn.type = "button";
        moveLeftBtn.className = "move-btn";
        moveLeftBtn.textContent = "←";
        moveLeftBtn.setAttribute("aria-label", `Move ${acc.name} left`);
        moveLeftBtn.disabled = index === 0;
        moveLeftBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.moveAccountOrder(acc.id, -1);
        });

        const moveRightBtn = document.createElement("button");
        moveRightBtn.type = "button";
        moveRightBtn.className = "move-btn";
        moveRightBtn.textContent = "→";
        moveRightBtn.setAttribute("aria-label", `Move ${acc.name} right`);
        moveRightBtn.disabled = index >= filteredList.length - 1;
        moveRightBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.moveAccountOrder(acc.id, 1);
        });

        reorderControls.append(moveLeftBtn, moveRightBtn);
        slot.append(reorderControls);
      }

      if (
        this.manualModeEnabled &&
        this.mode === "manual" &&
        !acc.isAddAccount &&
        this.callbacks.onDeleteManualProfile
      ) {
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
    this.closeMenu();
    this.closeAddModal();
    this.isClosing = true;
    this.overlay.classList.remove("is-entering");
    this.overlay.classList.add("is-exiting");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      this.unmount();
      this.callbacks.onDismiss();
    }, reduced ? 120 : 310);
  }

  unmount(): void {
    this.closeMenu();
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
    if (!this.manualModeEnabled || nextMode === this.mode) return;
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
    handleInput.placeholder = "you@gmail.com or @handle";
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
    channelInput.placeholder = "e.g. UCqqhZEKLZfHSMT1Hb2Gy8Kw";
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
    this.focusedIndex = Math.max(0, Math.min(index, buttons.length - 1));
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
      buttons[this.focusedIndex]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    } else {
      // Clear stale keyboard DOM focus from another card so hover focus handoff has zero double-highlight jitter.
      const activeEl = this.shadow.activeElement;
      if (activeEl instanceof HTMLButtonElement && activeEl.classList.contains("profile-btn") && activeEl !== buttons[this.focusedIndex]) {
        activeEl.blur();
      }
    }
  }

  private choose(index: number): void {
    if (this.isClosing) return;
    this.closeMenu();
    const acc = this.visibleAccounts[index];
    if (!acc) return;

    if (acc.isAddAccount) {
      if (this.manualModeEnabled && this.callbacks.onSaveManualProfile) {
        this.openAddModal();
      } else {
        this.triggerSelection(acc, index);
      }
      return;
    }

    this.triggerSelection(acc, index);
  }

  private triggerSelection(acc: AccountProfile, index: number): void {
    this.isClosing = true;
    this.closeMenu();
    const slots = this.row.querySelectorAll<HTMLElement>(".profile-slot");
    if (index >= 0) {
      slots[index]?.classList.add("is-chosen");
    }
    this.overlay.classList.remove("is-entering");
    this.overlay.classList.add("is-selecting");
    this.setStatus(acc.isAddAccount ? "Opening Google Account Chooser…" : `Switching to ${acc.name}…`);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (this.pendingSelectTimer !== null) {
      clearTimeout(this.pendingSelectTimer);
    }
    this.pendingSelectTimer = setTimeout(() => {
      this.pendingSelectTimer = null;
      this.callbacks.onSelect(acc);
    }, reduced ? 20 : 220);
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

    if (this.menuOpen && e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.closeMenu();
      this.menuBtn.focus();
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
          this.searchForceVisible = false;
          this.renderAccounts(true);
        } else if (this.searchForceVisible) {
          this.searchForceVisible = false;
          this.applyLayoutPlacement();
          this.setFocus(this.focusedIndex, true);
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
      this.searchForceVisible = true;
      this.applyLayoutPlacement();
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
      } else if (this.isEditMode) {
        this.toggleEditMode(false);
      } else if (this.allowEscDismiss) {
        this.dismiss();
      }
    } else if (e.key !== "Tab" && e.key !== "Enter") {
      e.stopImmediatePropagation();
    }
  }
}
