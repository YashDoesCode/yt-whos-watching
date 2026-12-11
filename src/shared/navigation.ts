import type { PickerSettings } from "./types.ts";
import { isAuthIntermediateUrl, isVideoUrl, isYouTubeMainUrl } from "./url.ts";

export interface NavigationCheckInput {
  tabId: number;
  frameId: number;
  url: string;
  settings: PickerSettings;
  seenTabs: Set<number>;
  bypassTabs: Map<number, number>;
  now?: number;
  bypassTtlMs?: number;
}

export interface NavigationCheckResult {
  show: boolean;
  consumedBypass: boolean;
  markedSeen: boolean;
}

const DEFAULT_BYPASS_TTL_MS = 30_000;

/**
 * Determines whether the "Who's watching?" picker should be shown for a navigation.
 * Enforces: top-level frame only, first YouTube load per tab, and one-time bypass token
 * after a channel/account switch so reloads never loop.
 */
export function evaluateNavigationPrompt(input: NavigationCheckInput): NavigationCheckResult {
  const {
    tabId,
    frameId,
    url,
    settings,
    seenTabs,
    bypassTabs,
    now = Date.now(),
    bypassTtlMs = DEFAULT_BYPASS_TTL_MS
  } = input;

  if (tabId < 0 || frameId !== 0) {
    return { show: false, consumedBypass: false, markedSeen: false };
  }

  if (!isYouTubeMainUrl(url) || isAuthIntermediateUrl(url)) {
    return { show: false, consumedBypass: false, markedSeen: false };
  }

  const bypassTimestamp = bypassTabs.get(tabId);
  if (bypassTimestamp !== undefined) {
    bypassTabs.delete(tabId);
    seenTabs.add(tabId);
    if (now - bypassTimestamp <= bypassTtlMs) {
      return { show: false, consumedBypass: true, markedSeen: true };
    }
  }

  if (!settings.enabled) {
    return { show: false, consumedBypass: false, markedSeen: false };
  }

  if (settings.videoLinksOnly && !isVideoUrl(url)) {
    return { show: false, consumedBypass: false, markedSeen: false };
  }

  if (seenTabs.has(tabId)) {
    return { show: false, consumedBypass: false, markedSeen: false };
  }

  seenTabs.add(tabId);
  return { show: true, consumedBypass: false, markedSeen: true };
}
