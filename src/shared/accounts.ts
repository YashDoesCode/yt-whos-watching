import type { AccountProfile } from "./types.ts";

/** Reads SAPISID (or __Secure-3PAPISID fallback) strictly in memory from document.cookie. */
export function extractSapisidFromCookie(cookieString: string): string | null {
  if (!cookieString) return null;
  const pairs = cookieString.split(";");
  let fallback: string | null = null;
  for (const pair of pairs) {
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    const name = pair.slice(0, eq).trim();
    const val = pair.slice(eq + 1).trim();
    if (!val) continue;
    if (name === "SAPISID") return val;
    if (name === "__Secure-3PAPISID" && !fallback) {
      fallback = val;
    }
  }
  return fallback;
}

/** Computes YouTube's in-memory SAPISIDHASH header value using Web Crypto SHA-1. */
export async function computeSapisidHash(
  sapisid: string,
  origin: string,
  timestampSec = Math.floor(Date.now() / 1000)
): Promise<string> {
  const input = `${timestampSec} ${sapisid} ${origin}`;
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return `SAPISIDHASH ${timestampSec}_${hex}`;
}

function readText(field: unknown): string {
  if (!field || typeof field !== "object") return "";
  const obj = field as Record<string, unknown>;
  if (typeof obj.simpleText === "string") return obj.simpleText;
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) =>
        r && typeof r === "object" && typeof (r as Record<string, unknown>).text === "string"
          ? (r as Record<string, unknown>).text
          : ""
      )
      .join("");
  }
  return "";
}

function extractFromAccountItemRenderer(renderer: Record<string, unknown>): AccountProfile | null {
  if (renderer.isDisabled === true) return null;
  const name = readText(renderer.accountName).trim();
  if (!name) return null;

  const handle = readText(renderer.channelHandle).trim() || readText(renderer.accountByline).trim();
  const isActive = Boolean(renderer.isSelected);

  let avatarUrl = "";
  const photo = renderer.accountPhoto as { thumbnails?: Array<{ url?: string }> } | undefined;
  const thumbs = photo?.thumbnails;
  if (Array.isArray(thumbs) && thumbs.length > 0) {
    avatarUrl = thumbs[thumbs.length - 1]?.url ?? thumbs[0]?.url ?? "";
  }

  let authuser = 0;
  let pageId: string | null = null;
  const endpointJson = JSON.stringify(renderer.serviceEndpoint ?? renderer.navigationEndpoint ?? {});
  const authMatch = /[?&]authuser=(\d+)/.exec(endpointJson);
  if (authMatch?.[1]) {
    authuser = Number(authMatch[1]);
  }
  const pageMatch =
    /[?&]pageid=([A-Za-z0-9_-]+)/.exec(endpointJson) ?? /"pageId":"([A-Za-z0-9_-]+)"/.exec(endpointJson);
  if (pageMatch?.[1]) {
    pageId = pageMatch[1];
  }

  return {
    id: `${authuser}:${pageId ?? "primary"}:${name}`,
    name,
    handle,
    avatarUrl,
    authuser,
    pageId,
    isActive
  };
}

/**
 * Extracts display-only logged-in AccountProfile entries from an account_menu or
 * accounts_list JSON response. Returns empty array if responseContext indicates loggedOut.
 */
export function parseAccountMenuPayload(data: unknown): { loggedIn: boolean; accounts: AccountProfile[] } {
  if (!data || typeof data !== "object") {
    return { loggedIn: false, accounts: [] };
  }

  const root = data as Record<string, unknown>;
  const responseContext = root.responseContext as Record<string, unknown> | undefined;
  const mainApp = responseContext?.mainAppWebResponseContext as Record<string, unknown> | undefined;
  if (mainApp?.loggedOut === true) {
    return { loggedIn: false, accounts: [] };
  }

  const results: AccountProfile[] = [];
  const seen = new Set<string>();

  function visit(node: unknown): void {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }

    const obj = node as Record<string, unknown>;
    const renderer = obj.accountItemRenderer as Record<string, unknown> | undefined;
    if (renderer && typeof renderer === "object") {
      const profile = extractFromAccountItemRenderer(renderer);
      if (profile && !seen.has(profile.id)) {
        seen.add(profile.id);
        results.push(profile);
      }
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === "object") {
        visit(val);
      }
    }
  }

  visit(data);
  return { loggedIn: results.length > 0, accounts: results };
}
