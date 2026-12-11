import type { PickerSettings } from "./types.ts";
import { isAuthIntermediateUrl, isVideoUrl, isYouTubeMainUrl } from "./url.ts";

export interface NavigationCheckInput {
  tabId: number;
  frameId: number;
  url: string;
  settings: PickerSettings;
  bypassTabs: Map<number, number>;
  now?: number;
  bypassTtlMs?: number;
}

export interface NavigationCheckResult {
  show: boolean;
  consumedBypass: boolean;
}

const DEFAULT_BYPASS_TTL_MS = 30_000;

/**
 * Determines whether the "Who's watching?" picker should be shown for a full-document
 * YouTube load (new tab, direct link, or manual reload).
 * Suppresses: subframes (iframes), auth intermediate routes, disabled settings, and
 * the one-time post-switch reload/redirect guarded by bypassTabs.
 */
export function evaluateNavigationPrompt(input: NavigationCheckInput): NavigationCheckResult {
  const {
    tabId,
    frameId,
    url,
    settings,
    bypassTabs,
    now = Date.now(),
    bypassTtlMs = DEFAULT_BYPASS_TTL_MS
  } = input;

  if (tabId < 0 || frameId !== 0) {
    return { show: false, consumedBypass: false };
  }

  if (!isYouTubeMainUrl(url) || isAuthIntermediateUrl(url)) {
    return { show: false, consumedBypass: false };
  }

  const bypassTimestamp = bypassTabs.get(tabId);
  if (bypassTimestamp !== undefined) {
    bypassTabs.delete(tabId);
    if (now - bypassTimestamp <= bypassTtlMs) {
      return { show: false, consumedBypass: true };
    }
  }

  if (!settings.enabled) {
    return { show: false, consumedBypass: false };
  }

  if (settings.videoLinksOnly && !isVideoUrl(url)) {
    return { show: false, consumedBypass: false };
  }

  return { show: true, consumedBypass: false };
}
