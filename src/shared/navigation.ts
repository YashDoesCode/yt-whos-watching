import type { ExtensionSettings, NavigationType } from "./types.ts";
import { isAuthIntermediateUrl, isVideoUrl, isYouTubeMainUrl } from "./url.ts";

export interface NavigationCheckInput {
  tabId: number;
  frameId: number;
  url: string;
  bypassTabs: Map<number, number>;
  navigationType?: NavigationType;
  settings?: ExtensionSettings;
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
 * Suppresses: disabled extension, subframes (iframes), auth intermediate routes,
 * user-disabled trigger types, and the one-time post-switch redirect guarded by bypassTabs.
 */
export function evaluateNavigationPrompt(input: NavigationCheckInput): NavigationCheckResult {
  const {
    tabId,
    frameId,
    url,
    bypassTabs,
    navigationType,
    settings,
    now = Date.now(),
    bypassTtlMs = DEFAULT_BYPASS_TTL_MS
  } = input;

  if (settings && !settings.enabled) {
    return { show: false, consumedBypass: false };
  }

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

  if (settings) {
    if (settings.promptOnVideoOnly && !isVideoUrl(url)) {
      return { show: false, consumedBypass: false };
    }
    if (navigationType === "reload" && !settings.promptOnReload) {
      return { show: false, consumedBypass: false };
    }
    if (navigationType === "navigate" && !settings.promptOnNewTab) {
      return { show: false, consumedBypass: false };
    }
  }

  return { show: true, consumedBypass: false };
}
