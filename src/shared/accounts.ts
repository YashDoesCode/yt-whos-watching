import type { AccountProfile } from "./types.ts";

/** Strips Google/YouTube XSSI guard prefix (e.g. ")]}'\n") before JSON.parse. */
export function stripXssiPrefix(rawText: string): string {
  const trimmed = rawText.trimStart();
  if (trimmed.startsWith(")]}'")) {
    const newlineIdx = trimmed.indexOf("\n");
    return newlineIdx === -1 ? trimmed.slice(4) : trimmed.slice(newlineIdx + 1);
  }
  return trimmed;
}

/** Validates that an avatar URL uses HTTPS (blocks javascript:, data:, http:, etc.). */
export function sanitizeAvatarUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  const normalized = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(normalized);
    return parsed.protocol === "https:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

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

/** Extracts SAPISID, __Secure-1PAPISID, and __Secure-3PAPISID strictly in memory. */
export function extractAllSapisidCookies(cookieString: string): {
  sapisid: string | null;
  sapisid1p: string | null;
  sapisid3p: string | null;
} {
  const out = { sapisid: null as string | null, sapisid1p: null as string | null, sapisid3p: null as string | null };
  if (!cookieString) return out;
  for (const pair of cookieString.split(";")) {
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    const name = pair.slice(0, eq).trim();
    const val = pair.slice(eq + 1).trim();
    if (!val) continue;
    if (name === "SAPISID" && !out.sapisid) out.sapisid = val;
    else if (name === "__Secure-1PAPISID" && !out.sapisid1p) out.sapisid1p = val;
    else if (name === "__Secure-3PAPISID" && !out.sapisid3p) out.sapisid3p = val;
  }
  return out;
}

async function sha1Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Computes YouTube's in-memory SAPISIDHASH header value using Web Crypto SHA-1. */
export async function computeSapisidHash(
  sapisid: string,
  origin: string,
  timestampSec = Math.floor(Date.now() / 1000)
): Promise<string> {
  const hex = await sha1Hex(`${timestampSec} ${sapisid} ${origin}`);
  return `SAPISIDHASH ${timestampSec}_${hex}`;
}

/**
 * Computes YouTube's full multi-cookie Authorization header:
 * SAPISIDHASH + SAPISID1PHASH + SAPISID3PHASH (required by modern Chrome InnerTube endpoints).
 */
export async function computeYouTubeAuthHeader(
  cookieString: string,
  origin: string,
  timestampSec = Math.floor(Date.now() / 1000)
): Promise<string | null> {
  const { sapisid, sapisid1p, sapisid3p } = extractAllSapisidCookies(cookieString);
  const parts: string[] = [];

  const primary = sapisid ?? sapisid3p;
  if (primary) {
    const hex = await sha1Hex(`${timestampSec} ${primary} ${origin}`);
    parts.push(`SAPISIDHASH ${timestampSec}_${hex}`);
  }
  if (sapisid1p) {
    const hex = await sha1Hex(`${timestampSec} ${sapisid1p} ${origin}`);
    parts.push(`SAPISID1PHASH ${timestampSec}_${hex}`);
  }
  if (sapisid3p) {
    const hex = await sha1Hex(`${timestampSec} ${sapisid3p} ${origin}`);
    parts.push(`SAPISID3PHASH ${timestampSec}_${hex}`);
  }

  return parts.length > 0 ? parts.join(" ") : null;
}

function readText(field: unknown): string {
  if (typeof field === "string") return field;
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

function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function pickAvatarUrl(photoField: unknown): string {
  const photo = photoField as { thumbnails?: Array<{ url?: string }> } | undefined;
  const thumbs = photo?.thumbnails;
  if (!Array.isArray(thumbs) || thumbs.length === 0) return "";
  const url = thumbs[thumbs.length - 1]?.url ?? thumbs[0]?.url ?? "";
  return sanitizeAvatarUrl(url);
}

function extractFromAccountItemRenderer(
  renderer: Record<string, unknown>,
  sectionEmail = ""
): AccountProfile | null {
  if (renderer.isDisabled === true) return null;
  const name = readText(renderer.accountName).trim();
  if (!name) return null;

  const channelHandle = readText(renderer.channelHandle).trim();
  const byline = readText(renderer.accountByline).trim();
  const email = sectionEmail || (looksLikeEmail(byline) ? byline : "");
  const handle = channelHandle || (!looksLikeEmail(byline) ? byline : "") || email;
  const isActive = Boolean(renderer.isSelected);
  const avatarUrl = pickAvatarUrl(renderer.accountPhoto);

  let authuser = 0;
  let pageId: string | null = null;
  const endpointJson = JSON.stringify(renderer.serviceEndpoint ?? renderer.navigationEndpoint ?? {});
  const authMatch =
    /[?&]authuser=(\d+)/.exec(endpointJson) ?? /"sessionIndex"\s*:\s*"?(\d+)"?/.exec(endpointJson);
  if (authMatch?.[1]) {
    authuser = Number(authMatch[1]);
  }
  const pageMatch =
    /[?&]pageid=([A-Za-z0-9_-]+)/.exec(endpointJson) ??
    /"pageId"\s*:\s*"([A-Za-z0-9_-]+)"/.exec(endpointJson) ??
    /"externalChannelId"\s*:\s*"([A-Za-z0-9_-]+)"/.exec(endpointJson);
  if (pageMatch?.[1]) {
    pageId = pageMatch[1];
  }

  return {
    id: `${authuser}:${pageId ?? "primary"}:${name}`,
    name,
    email: email || undefined,
    handle,
    avatarUrl,
    authuser,
    pageId,
    isActive,
    source: "auto"
  };
}

function extractFromActiveHeaderRenderer(renderer: Record<string, unknown>): AccountProfile | null {
  const name = readText(renderer.accountName).trim();
  if (!name) return null;
  const channelHandle = readText(renderer.channelHandle).trim();
  const emailRaw = readText(renderer.email).trim();
  const email = looksLikeEmail(emailRaw) ? emailRaw : "";
  const handle = channelHandle || email;
  const avatarUrl = pickAvatarUrl(renderer.accountPhoto);

  return {
    id: `0:primary:${name}`,
    name,
    email: email || undefined,
    handle,
    avatarUrl,
    authuser: 0,
    pageId: null,
    isActive: true,
    source: "auto"
  };
}

/**
 * Extracts display-only logged-in AccountProfile entries from getAccountSwitcherEndpoint,
 * accounts_list, or account_menu JSON payloads.
 * Returns loggedIn=false if responseContext indicates loggedOut.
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
  let activeHeaderFallback: AccountProfile | null = null;

  function visit(node: unknown, currentSectionEmail: string): void {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, currentSectionEmail);
      return;
    }

    const obj = node as Record<string, unknown>;
    let sectionEmail = currentSectionEmail;

    const section = obj.accountItemSectionRenderer as Record<string, unknown> | undefined;
    if (section && typeof section === "object") {
      const header = section.header as Record<string, unknown> | undefined;
      const googleHeader = header?.googleAccountHeaderRenderer as Record<string, unknown> | undefined;
      if (googleHeader) {
        const parsedEmail = readText(googleHeader.email).trim();
        if (looksLikeEmail(parsedEmail)) {
          sectionEmail = parsedEmail;
        }
      }
      if (section.contents) {
        visit(section.contents, sectionEmail);
      }
      return;
    }

    const renderer = obj.accountItemRenderer as Record<string, unknown> | undefined;
    if (renderer && typeof renderer === "object") {
      const profile = extractFromAccountItemRenderer(renderer, sectionEmail);
      if (profile && !seen.has(profile.id)) {
        seen.add(profile.id);
        results.push(profile);
      }
    }

    const activeHeader = obj.activeAccountHeaderRenderer as Record<string, unknown> | undefined;
    if (activeHeader && typeof activeHeader === "object" && !activeHeaderFallback) {
      activeHeaderFallback = extractFromActiveHeaderRenderer(activeHeader);
    }

    for (const [key, val] of Object.entries(obj)) {
      if (key === "accountItemRenderer" || key === "activeAccountHeaderRenderer") continue;
      if (val && typeof val === "object") {
        visit(val, sectionEmail);
      }
    }
  }

  visit(data, "");

  if (results.length === 0 && activeHeaderFallback) {
    results.push(activeHeaderFallback);
  }

  return { loggedIn: results.length > 0, accounts: results };
}

/** Parses raw response text (with optional ")]}'" XSSI prefix) from YouTube's switcher endpoint. */
export function parseAccountSwitcherText(rawText: string): { loggedIn: boolean; accounts: AccountProfile[] } {
  try {
    const cleaned = stripXssiPrefix(rawText);
    if (!cleaned || cleaned.startsWith("<")) return { loggedIn: false, accounts: [] };
    const parsed = JSON.parse(cleaned) as unknown;
    return parseAccountMenuPayload(parsed);
  } catch {
    return { loggedIn: false, accounts: [] };
  }
}

/**
 * Parses Google's https://accounts.google.com/ListAccounts response:
 * ["gaia.l.a.r", [ ["gaia.l.a", valid, name, email, avatarUrl, ...], ... ]]
 * Returns display-only AccountProfile entries with authuser index matching session position.
 */
export function parseGoogleListAccounts(rawText: string): AccountProfile[] {
  try {
    const cleaned = stripXssiPrefix(rawText);
    if (!cleaned || cleaned.startsWith("<")) return [];
    const parsed = JSON.parse(cleaned) as unknown;
    if (!Array.isArray(parsed) || !Array.isArray(parsed[1])) return [];

    const entries = parsed[1] as unknown[];
    const accounts: AccountProfile[] = [];

    entries.forEach((entry, index) => {
      if (!Array.isArray(entry)) return;
      // entry[9] === 0 indicates a signed-out/revoked session in ListAccounts
      if (entry[9] === 0) return;

      const rawName = typeof entry[2] === "string" ? entry[2].trim() : "";
      const rawEmail = typeof entry[3] === "string" ? entry[3].trim() : "";
      const rawAvatar = typeof entry[4] === "string" ? entry[4].trim() : "";
      const name = rawName || rawEmail;
      if (!name) return;

      accounts.push({
        id: `${index}:primary:${name}`,
        name,
        email: rawEmail || undefined,
        handle: rawEmail || "",
        avatarUrl: sanitizeAvatarUrl(rawAvatar),
        authuser: index,
        pageId: null,
        isActive: false,
        source: "auto"
      });
    });

    return accounts;
  } catch {
    return [];
  }
}

/**
 * Merges YouTube switcher channels (which include Brand Accounts & active state)
 * with Google ListAccounts entries (which catch Google/Gmail sign-ins even before
 * YouTube has synced or when a 2nd Google account hasn't created a channel yet).
 */
export function mergeAccountLists(
  youtubeAccounts: AccountProfile[],
  googleAccounts: AccountProfile[]
): AccountProfile[] {
  if (youtubeAccounts.length === 0) return googleAccounts;
  if (googleAccounts.length === 0) return youtubeAccounts;

  const googleByAuthuser = new Map<number, AccountProfile>();
  const googleByEmail = new Map<string, AccountProfile>();
  for (const g of googleAccounts) {
    googleByAuthuser.set(g.authuser, g);
    if (g.email) googleByEmail.set(g.email.toLowerCase(), g);
  }

  const seenAuthusers = new Set<number>();
  const seenEmails = new Set<string>();

  const merged: AccountProfile[] = youtubeAccounts.map((yt) => {
    seenAuthusers.add(yt.authuser);
    const match =
      (yt.email ? googleByEmail.get(yt.email.toLowerCase()) : undefined) ??
      googleByAuthuser.get(yt.authuser);

    const email = yt.email || match?.email;
    if (email) seenEmails.add(email.toLowerCase());

    return {
      ...yt,
      email,
      handle: yt.handle || email || "",
      avatarUrl: yt.avatarUrl || match?.avatarUrl || ""
    };
  });

  for (const g of googleAccounts) {
    const emailLower = g.email?.toLowerCase() ?? "";
    const alreadyPresent =
      (emailLower.length > 0 && seenEmails.has(emailLower)) || seenAuthusers.has(g.authuser);
    if (!alreadyPresent) {
      merged.push(g);
    }
  }

  return merged;
}
