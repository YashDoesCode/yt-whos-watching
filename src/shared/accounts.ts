import type { AccountProfile, SortMode } from "./types.ts";
import { isValidSwitchUrl } from "./url.ts";

/** Strips Google/YouTube XSSI guard prefix (e.g. ")]}'\n") before JSON.parse. */
export function stripXssiPrefix(rawText: string): string {
  const trimmed = rawText.trimStart();
  if (trimmed.startsWith(")]}'")) {
    const newlineIdx = trimmed.indexOf("\n");
    return newlineIdx === -1 ? trimmed.slice(4) : trimmed.slice(newlineIdx + 1);
  }
  return trimmed;
}

/** Decodes escaped URLs (\u0026 -> &, \/ -> /, and safe percent-decoding when encoded). */
export function decodeEscapedUrl(raw: string): string {
  let out = raw.replace(/\\u0026/gi, "&").replace(/\\\//g, "/");
  if (/%26|%3D|%3F/i.test(out)) {
    try {
      out = decodeURIComponent(out);
    } catch {
      // Keep partially decoded string if malformed percent-encoding.
    }
  }
  return out;
}

/**
 * Upgrades Google/YouTube CDN avatar URLs (ggpht.com / googleusercontent.com)
 * from low-res defaults (e.g. =s48-c, =s88-c-k-...) to crisp 512px avatars.
 */
export function upgradeAvatarUrl(url: URL): string {
  const host = url.hostname.toLowerCase();
  const isGoogleImageCdn =
    host === "ggpht.com" ||
    host.endsWith(".ggpht.com") ||
    host === "googleusercontent.com" ||
    host.endsWith(".googleusercontent.com");

  if (!isGoogleImageCdn) {
    return url.toString();
  }

  let out = url.toString();
  // Match "=s48-c-k-c0x00ffffff-no-rj", "=s88-c", "=s64" at end of path (before ? or #)
  if (/=s\d+(?:-[^/?#]*)?(?=[?#]|$)/i.test(out)) {
    out = out.replace(/=s\d+(?=-[^/?#]*|[?#]|$)/i, "=s512");
    return out;
  }
  // Match "=w48-h48..." sizing
  if (/=w\d+-h\d+(?:-[^/?#]*)?(?=[?#]|$)/i.test(out)) {
    out = out.replace(/=w\d+-h\d+/i, "=s512");
    return out;
  }
  // Match legacy "/s48-c/" or "/s64-c-mo/" path segments
  if (/\/s\d+(-[a-z0-9-]+)?\//i.test(url.pathname)) {
    url.pathname = url.pathname.replace(/\/s\d+(-[a-z0-9-]+)?\//i, "/s512$1/");
    return url.toString();
  }
  return out;
}

/** Ensures avatar URLs are strictly HTTPS and upgrades Google/YouTube CDN avatars to high-res. */
export function sanitizeAvatarUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  const normalized = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "https:") return "";
    return upgradeAvatarUrl(parsed);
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

async function sha1Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Computes YouTube's full Authorization header including SAPISIDHASH, SAPISID1PHASH,
 * and SAPISID3PHASH when the respective cookies are present in memory.
 */
export async function computeYouTubeAuthHeader(
  cookieString: string,
  origin: string,
  timestampSec = Math.floor(Date.now() / 1000)
): Promise<string | null> {
  if (!cookieString) return null;
  const cookieMap = new Map<string, string>();
  for (const pair of cookieString.split(";")) {
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    const name = pair.slice(0, eq).trim();
    const val = pair.slice(eq + 1).trim();
    if (name && val) cookieMap.set(name, val);
  }

  const sapisid = cookieMap.get("SAPISID") ?? cookieMap.get("__Secure-3PAPISID");
  const sapisid1p = cookieMap.get("__Secure-1PAPISID");
  const sapisid3p = cookieMap.get("__Secure-3PAPISID") ?? cookieMap.get("SAPISID");

  const parts: string[] = [];
  if (sapisid) {
    parts.push(`SAPISIDHASH ${timestampSec}_${await sha1Hex(`${timestampSec} ${sapisid} ${origin}`)}`);
  }
  if (sapisid1p) {
    parts.push(`SAPISID1PHASH ${timestampSec}_${await sha1Hex(`${timestampSec} ${sapisid1p} ${origin}`)}`);
  }
  if (sapisid3p) {
    parts.push(`SAPISID3PHASH ${timestampSec}_${await sha1Hex(`${timestampSec} ${sapisid3p} ${origin}`)}`);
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

function extractUrlParams(urlStr: string): { authuser?: number; pageId?: string } {
  const decoded = decodeEscapedUrl(urlStr);
  const out: { authuser?: number; pageId?: string } = {};
  const authMatch = /[?&]authuser=(\d+)/.exec(decoded);
  if (authMatch?.[1]) {
    out.authuser = Number(authMatch[1]);
  }
  const pageMatch = /[?&]pageid=([A-Za-z0-9_-]+)/i.exec(decoded);
  if (pageMatch?.[1] && pageMatch[1].toLowerCase() !== "none") {
    out.pageId = pageMatch[1];
  }
  return out;
}

function extractDirectSwitchUrl(endpoint: Record<string, unknown> | undefined): string | undefined {
  if (!endpoint || typeof endpoint !== "object") return undefined;
  const urlEp = endpoint.urlEndpoint as { url?: string } | undefined;
  const webMeta = (endpoint.commandMetadata as { webCommandMetadata?: { url?: string } } | undefined)
    ?.webCommandMetadata;
  const signInEp = endpoint.signInEndpoint as
    | { nextEndpoint?: { commandMetadata?: { webCommandMetadata?: { url?: string } } } }
    | undefined;
  const candidates = [
    urlEp?.url,
    webMeta?.url,
    signInEp?.nextEndpoint?.commandMetadata?.webCommandMetadata?.url
  ];
  for (const raw of candidates) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const decoded = decodeEscapedUrl(raw.trim());
    const absolute = decoded.startsWith("/") ? `https://www.youtube.com${decoded}` : decoded;
    if (isValidSwitchUrl(absolute)) {
      return absolute;
    }
  }
  return undefined;
}

function extractSupportedTokens(endpoint: Record<string, unknown> | undefined): {
  authuser?: number;
  pageId?: string;
  rawSwitchUrl?: string;
} {
  if (!endpoint || typeof endpoint !== "object") return {};
  const selectEndpoint = (endpoint.selectActiveIdentityEndpoint ?? endpoint) as Record<string, unknown>;
  const tokens = selectEndpoint.supportedTokens;
  if (!Array.isArray(tokens)) return {};

  let authuser: number | undefined;
  let pageId: string | undefined;
  let rawSwitchUrl: string | undefined;

  for (const tokenObj of tokens) {
    if (!tokenObj || typeof tokenObj !== "object") continue;
    const t = tokenObj as Record<string, unknown>;

    const datasyncObj = t.datasyncIdToken as { datasyncIdToken?: string } | undefined;
    if (typeof datasyncObj?.datasyncIdToken === "string") {
      const [left, right] = datasyncObj.datasyncIdToken.split("||");
      if (left && left.trim().length > 0 && left !== right) {
        pageId = left.trim();
      }
    }

    const pageToken = t.pageIdToken as { pageId?: string } | undefined;
    if (typeof pageToken?.pageId === "string" && pageToken.pageId.trim().length > 0) {
      pageId = pageToken.pageId.trim();
    }

    const stateToken = t.accountStateToken as { obfuscatedGaiaId?: string } | undefined;
    if (!pageId && typeof stateToken?.obfuscatedGaiaId === "string" && stateToken.obfuscatedGaiaId.trim().length > 0) {
      pageId = stateToken.obfuscatedGaiaId.trim();
    }

    if (typeof t.delegatedSessionId === "string" && t.delegatedSessionId.trim().length > 0) {
      pageId = t.delegatedSessionId.trim();
    }

    const signinToken = t.accountSigninToken as { signinUrl?: string } | undefined;
    if (typeof signinToken?.signinUrl === "string") {
      const decoded = decodeEscapedUrl(signinToken.signinUrl);
      const absolute = decoded.startsWith("/") ? `https://www.youtube.com${decoded}` : decoded;
      const params = extractUrlParams(absolute);
      if (params.authuser !== undefined) authuser = params.authuser;
      if (params.pageId) pageId = params.pageId;
      if (isValidSwitchUrl(absolute)) {
        rawSwitchUrl = absolute;
      }
    }
  }

  return { authuser, pageId, rawSwitchUrl };
}

function extractFromAccountItemRenderer(
  renderer: Record<string, unknown>,
  sectionEmail = "",
  defaultAuthuser = 0
): AccountProfile | null {
  if (renderer.isDisabled === true) return null;
  const name = (readText(renderer.accountName) || readText(renderer.title)).trim();
  if (!name) return null;

  const channelHandle = readText(renderer.channelHandle).trim();
  const byline = (
    readText(renderer.accountByline) ||
    readText(renderer.subtitle) ||
    readText(renderer.subscriberCountText)
  ).trim();
  const email = sectionEmail || (looksLikeEmail(byline) ? byline : "");
  const handle = channelHandle || (!looksLikeEmail(byline) ? byline : "") || email;
  const isActive = Boolean(renderer.isSelected);
  const avatarUrl = pickAvatarUrl(renderer.accountPhoto ?? renderer.thumbnail);

  const serviceEp = renderer.serviceEndpoint as Record<string, unknown> | undefined;
  const navEp = renderer.navigationEndpoint as Record<string, unknown> | undefined;
  const tokenInfo = extractSupportedTokens(serviceEp ?? navEp);
  const directSwitchUrl = extractDirectSwitchUrl(navEp) ?? extractDirectSwitchUrl(serviceEp);
  const rawSwitchUrl = tokenInfo.rawSwitchUrl ?? directSwitchUrl;

  let authuser = tokenInfo.authuser ?? defaultAuthuser;
  let pageId: string | null = tokenInfo.pageId ?? null;
  let channelId: string | undefined;

  if (directSwitchUrl) {
    const directParams = extractUrlParams(directSwitchUrl);
    if (tokenInfo.authuser === undefined && directParams.authuser !== undefined) {
      authuser = directParams.authuser;
    }
    if (!pageId && directParams.pageId) {
      pageId = directParams.pageId;
    }
  }

  const endpointJson = decodeEscapedUrl(JSON.stringify(serviceEp ?? navEp ?? {}));
  const ucMatch = /"(?:externalChannelId|browseId)"\s*:\s*"(UC[A-Za-z0-9_-]{10,})"/.exec(endpointJson);
  if (ucMatch?.[1]) {
    channelId = ucMatch[1];
  }

  if (tokenInfo.authuser === undefined) {
    const authMatch =
      /[?&]authuser=(\d+)/.exec(endpointJson) ?? /"sessionIndex"\s*:\s*"?(\d+)"?/.exec(endpointJson);
    if (authMatch?.[1]) {
      authuser = Number(authMatch[1]);
    }
  }
  if (!pageId) {
    const pageMatch =
      /[?&]pageid=([A-Za-z0-9_-]+)/i.exec(endpointJson) ??
      /"pageId"\s*:\s*"([A-Za-z0-9_-]+)"/.exec(endpointJson) ??
      /"delegatedSessionId"\s*:\s*"([A-Za-z0-9_-]+)"/.exec(endpointJson);
    if (pageMatch?.[1] && pageMatch[1].toLowerCase() !== "none") {
      pageId = pageMatch[1];
    }
  }

  return {
    id: `${authuser}:${pageId ?? "primary"}:${name}`,
    name,
    email: email || undefined,
    handle,
    avatarUrl,
    authuser,
    pageId,
    channelId,
    isActive,
    rawSwitchUrl,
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
    isFallback: true,
    source: "auto"
  };
}

function normalizeMatchKey(value: string): string {
  return value.trim().toLowerCase().replace(/^@/, "");
}

function mergeFallbackIntoResults(results: AccountProfile[], fallback: AccountProfile): void {
  const fbName = normalizeMatchKey(fallback.name);
  const fbHandle = normalizeMatchKey(fallback.handle);
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (!r) continue;
    const sameName = fbName.length > 0 && normalizeMatchKey(r.name) === fbName;
    const sameHandle = fbHandle.length > 0 && normalizeMatchKey(r.handle) === fbHandle;
    if (sameName || sameHandle) {
      results[i] = {
        ...r,
        isActive: true,
        email: r.email || fallback.email,
        avatarUrl: r.avatarUrl || fallback.avatarUrl
      };
      return;
    }
  }
}

/**
 * Extracts display-only logged-in AccountProfile entries from channel_switcher,
 * getAccountSwitcherEndpoint, accounts_list, or account_menu JSON payloads.
 * Returns loggedIn=false if responseContext indicates loggedOut.
 */
export function parseAccountMenuPayload(
  data: unknown,
  defaultAuthuser = 0
): { loggedIn: boolean; accounts: AccountProfile[] } {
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

    const section = (
      obj.accountItemSectionRenderer ??
      obj.accountSectionListRenderer ??
      obj.channelSwitcherSectionRenderer
    ) as Record<string, unknown> | undefined;
    if (section && typeof section === "object") {
      const header = section.header as Record<string, unknown> | undefined;
      const googleHeader = header?.googleAccountHeaderRenderer as Record<string, unknown> | undefined;
      const itemSectionHeader = header?.accountItemSectionHeaderRenderer as Record<string, unknown> | undefined;
      const candidate =
        readText(googleHeader?.email).trim() ||
        readText(itemSectionHeader?.title).trim() ||
        readText(section.title).trim();
      if (looksLikeEmail(candidate)) {
        sectionEmail = candidate;
      }
      if (section.contents) {
        visit(section.contents, sectionEmail);
      }
      if (section.sections) {
        visit(section.sections, sectionEmail);
      }
      return;
    }

    const renderer = (
      obj.accountItemRenderer ??
      obj.channelSwitcherItemRenderer ??
      obj.channelListItemRenderer
    ) as Record<string, unknown> | undefined;
    if (renderer && typeof renderer === "object") {
      const profile = extractFromAccountItemRenderer(renderer, sectionEmail, defaultAuthuser);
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
      if (
        key === "accountItemRenderer" ||
        key === "channelSwitcherItemRenderer" ||
        key === "channelListItemRenderer" ||
        key === "activeAccountHeaderRenderer"
      ) {
        continue;
      }
      if (val && typeof val === "object") {
        visit(val, sectionEmail);
      }
    }
  }

  visit(data, "");

  if (activeHeaderFallback) {
    if (results.length > 0) {
      mergeFallbackIntoResults(results, activeHeaderFallback);
    } else {
      results.push(activeHeaderFallback);
    }
  }

  return { loggedIn: results.length > 0, accounts: results };
}

/** Parses raw response text (with optional ")]}'" XSSI prefix) from YouTube's switcher endpoint. */
export function parseAccountSwitcherText(
  rawText: string,
  defaultAuthuser = 0
): { loggedIn: boolean; accounts: AccountProfile[] } {
  try {
    const cleaned = stripXssiPrefix(rawText);
    if (!cleaned) return { loggedIn: false, accounts: [] };
    const parsed = JSON.parse(cleaned) as unknown;
    return parseAccountMenuPayload(parsed, defaultAuthuser);
  } catch {
    return { loggedIn: false, accounts: [] };
  }
}

function decodeHexEscapedJsonString(raw: string): string {
  return raw.replace(/\\x([0-9a-fA-F]{2})/g, (_m, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16))
  );
}

/** Extracts the balanced JSON object assigned to ytInitialData in /channel_switcher HTML. */
export function parseChannelSwitcherHtml(
  html: string,
  defaultAuthuser = 0
): { loggedIn: boolean; accounts: AccountProfile[] } {
  const markers = ["var ytInitialData = {", 'window["ytInitialData"] = {', "ytInitialData = {"];
  let startIdx = -1;
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx !== -1) {
      startIdx = idx + marker.length - 1;
      break;
    }
  }

  if (startIdx !== -1) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    let endIdx = -1;

    for (let i = startIdx; i < html.length; i++) {
      const ch = html[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\" && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          endIdx = i;
          break;
        }
      }
    }

    if (endIdx !== -1) {
      try {
        const parsed = JSON.parse(html.slice(startIdx, endIdx + 1)) as unknown;
        return parseAccountMenuPayload(parsed, defaultAuthuser);
      } catch {
        // Fall through to escaped string form
      }
    }
  }

  // Handle escaped string form: var ytInitialData = '\x7b\x22...\x7d'; or JSON.parse('\x7b...')
  const strMatch = /(?:ytInitialData\s*=\s*(?:JSON\.parse\()?['"])(\\x7b[\s\S]*?\\x7d)['"]/.exec(html);
  if (strMatch?.[1]) {
    try {
      const unescaped = decodeHexEscapedJsonString(strMatch[1]).replace(/\\'/g, "'").replace(/\\"/g, '"');
      const parsed = JSON.parse(unescaped) as unknown;
      return parseAccountMenuPayload(parsed, defaultAuthuser);
    } catch {
      return { loggedIn: false, accounts: [] };
    }
  }

  return { loggedIn: false, accounts: [] };
}

/**
 * Parses Google's https://accounts.google.com/ListAccounts response:
 * ["gaia.l.a.r", [ ["gaia.l.a", valid, name, email, avatarUrl, ..., sessionIndex(7), ...], ... ]]
 */
export function parseGoogleListAccounts(rawText: string): AccountProfile[] {
  try {
    const cleaned = stripXssiPrefix(rawText);
    if (!cleaned) return [];
    const parsed = JSON.parse(cleaned) as unknown;
    if (!Array.isArray(parsed) || !Array.isArray(parsed[1])) return [];

    const entries = parsed[1] as unknown[];
    const accounts: AccountProfile[] = [];

    entries.forEach((entry, index) => {
      if (!Array.isArray(entry)) return;
      // Only drop entries explicitly marked signed-out/invalid (entry[10] === 0 / false or entry[1] === 0)
      if (entry[10] === 0 || entry[10] === false || entry[1] === 0) return;

      const rawName = typeof entry[2] === "string" ? entry[2].trim() : "";
      const rawEmail = typeof entry[3] === "string" ? entry[3].trim() : "";
      const rawAvatar = typeof entry[4] === "string" ? entry[4].trim() : "";
      const name = rawName || rawEmail;
      if (!name) return;

      const sessionIndex =
        typeof entry[7] === "number" && Number.isInteger(entry[7]) && entry[7] >= 0
          ? entry[7]
          : index;

      accounts.push({
        id: `${sessionIndex}:primary:${name}`,
        name,
        email: rawEmail || undefined,
        handle: rawEmail || "",
        avatarUrl: sanitizeAvatarUrl(rawAvatar),
        authuser: sessionIndex,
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
 * with Google ListAccounts entries, preventing fallback records from duplicating real channels.
 */
export function mergeAccountLists(
  youtubeAccounts: AccountProfile[],
  googleAccounts: AccountProfile[]
): AccountProfile[] {
  const realYt = youtubeAccounts.filter((a) => !a.isFallback);
  const fallbackYt = youtubeAccounts.filter((a) => a.isFallback);

  // Deduplicate realYt entries by (authuser, pageId ?? primary, normalized name)
  const dedupedYt: AccountProfile[] = [];
  const ytKeyMap = new Map<string, number>();
  for (const yt of realYt) {
    const key = yt.pageId
      ? `${yt.authuser}:${yt.pageId}`
      : `${yt.authuser}:primary:${normalizeMatchKey(yt.name)}`;
    const existingIdx = ytKeyMap.get(key);
    if (existingIdx === undefined) {
      ytKeyMap.set(key, dedupedYt.length);
      dedupedYt.push(yt);
    } else {
      const prev = dedupedYt[existingIdx]!;
      dedupedYt[existingIdx] = {
        ...prev,
        email: prev.email || yt.email,
        handle: prev.handle || yt.handle,
        avatarUrl: prev.avatarUrl || yt.avatarUrl,
        rawSwitchUrl: prev.rawSwitchUrl || yt.rawSwitchUrl,
        isActive: prev.isActive || yt.isActive
      };
    }
  }

  const realGoogle = googleAccounts.filter((a) => !a.isFallback);
  const fallbackGoogle = googleAccounts.filter((a) => a.isFallback);
  const allFallbacks = [...fallbackYt, ...fallbackGoogle];

  const baseYt = dedupedYt.length > 0 ? dedupedYt : realGoogle.length > 0 ? [] : allFallbacks;
  if (baseYt.length === 0) return realGoogle;
  if (realGoogle.length === 0) {
    for (const fb of fallbackGoogle) {
      mergeFallbackIntoResults(baseYt, fb);
    }
    return baseYt;
  }

  const googleByAuthuser = new Map<number, AccountProfile>();
  const googleByEmail = new Map<string, AccountProfile>();
  for (const g of realGoogle) {
    googleByAuthuser.set(g.authuser, g);
    if (g.email) googleByEmail.set(g.email.toLowerCase(), g);
  }

  const seenAuthusers = new Set<number>();
  const seenEmails = new Set<string>();

  const merged: AccountProfile[] = baseYt.map((yt) => {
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

  // Merge any active state from fallbacks onto matching merged entries
  for (const fb of allFallbacks) {
    mergeFallbackIntoResults(merged, fb);
  }

  for (const g of realGoogle) {
    const emailLower = g.email?.toLowerCase() ?? "";
    const alreadyPresent =
      (emailLower.length > 0 && seenEmails.has(emailLower)) || seenAuthusers.has(g.authuser);
    if (!alreadyPresent) {
      merged.push(g);
    }
  }

  return merged;
}

function getAccountMatchKeys(acc: AccountProfile): string[] {
  const keys: string[] = [];
  if (acc.channelId) {
    keys.push(`chan:${acc.channelId}`);
  }
  if (acc.pageId) {
    keys.push(`page:${acc.pageId}`);
  }
  if (acc.email) {
    keys.push(`email:${acc.email.toLowerCase()}:page:${acc.pageId ?? "primary"}`);
  }
  if (acc.handle && acc.handle.startsWith("@")) {
    keys.push(`handle:${acc.handle.toLowerCase()}`);
  }
  const normName = normalizeMatchKey(acc.name);
  if (normName) {
    keys.push(`name:${acc.authuser}:${acc.pageId ?? "primary"}:${normName}`);
  }
  keys.push(`id:${acc.id}`);
  return keys;
}

/**
 * Diffs cached display accounts against a live account check in-place to avoid layout shifts.
 * Accounts in `hiddenIds` are excluded from active live tracking/diffing and preserved as cached.
 * Accounts present in `live` are marked `signedOut: false` with refreshed metadata.
 * Cached accounts missing from a definitive live check stay in the list with `signedOut: true`.
 */
export function diffCachedWithLiveAccounts(
  cached: AccountProfile[],
  live: AccountProfile[],
  options: { definitiveLiveCheck: boolean; hiddenIds?: ReadonlySet<string> }
): AccountProfile[] {
  const hiddenIds = options.hiddenIds;
  const isHidden = (acc: AccountProfile): boolean => Boolean(hiddenIds?.has(acc.id));

  if (live.length === 0) {
    if (!options.definitiveLiveCheck) {
      return cached;
    }
    return cached.map((a) => (isHidden(a) ? a : { ...a, isActive: false, signedOut: true }));
  }

  const usedLiveIndices = new Set<number>();
  const liveByKey = new Map<string, number>();
  live.forEach((item, idx) => {
    for (const key of getAccountMatchKeys(item)) {
      if (!liveByKey.has(key)) {
        liveByKey.set(key, idx);
      }
    }
  });

  const result: AccountProfile[] = [];
  for (const c of cached) {
    let matchedIdx: number | undefined;
    for (const key of getAccountMatchKeys(c)) {
      const idx = liveByKey.get(key);
      if (idx !== undefined && !usedLiveIndices.has(idx)) {
        matchedIdx = idx;
        break;
      }
    }

    if (isHidden(c)) {
      // Skip active tracking/diffing for hidden accounts, but consume any matching live entry
      // so it is not appended as a duplicate.
      if (matchedIdx !== undefined) {
        usedLiveIndices.add(matchedIdx);
      }
      result.push(c);
      continue;
    }

    if (matchedIdx !== undefined) {
      usedLiveIndices.add(matchedIdx);
      const l = live[matchedIdx]!;
      result.push({
        ...l,
        email: l.email || c.email,
        handle: l.handle || c.handle,
        avatarUrl: l.avatarUrl || c.avatarUrl,
        signedOut: false
      });
    } else if (options.definitiveLiveCheck) {
      result.push({
        ...c,
        isActive: false,
        signedOut: true
      });
    } else {
      result.push(c);
    }
  }

  live.forEach((l, idx) => {
    if (!usedLiveIndices.has(idx)) {
      result.push(isHidden(l) ? l : { ...l, signedOut: false });
    }
  });

  return result;
}

/**
 * Pure deterministic sorter for picker and Dashboard account lists.
 * Tie-breaks preserve original order; in "manual" mode, unranked/new accounts
 * append stably at the end in their original order.
 */
export function sortAccounts(
  accounts: AccountProfile[],
  sortMode: SortMode,
  manualOrder: string[] = [],
  lastUsedAt: Record<string, number> = {}
): AccountProfile[] {
  const indexed = accounts.map((account, idx) => ({ account, idx }));

  if (sortMode === "manual") {
    const rankMap = new Map<string, number>();
    manualOrder.forEach((id, rank) => {
      if (!rankMap.has(id)) {
        rankMap.set(id, rank);
      }
    });
    indexed.sort((a, b) => {
      const rankA = rankMap.get(a.account.id);
      const rankB = rankMap.get(b.account.id);
      if (rankA !== undefined && rankB !== undefined) {
        return rankA - rankB || a.idx - b.idx;
      }
      if (rankA !== undefined) return -1;
      if (rankB !== undefined) return 1;
      return a.idx - b.idx;
    });
    return indexed.map((entry) => entry.account);
  }

  if (sortMode === "last-used") {
    indexed.sort((a, b) => {
      const timeA = Number.isFinite(lastUsedAt[a.account.id]) ? (lastUsedAt[a.account.id] ?? 0) : 0;
      const timeB = Number.isFinite(lastUsedAt[b.account.id]) ? (lastUsedAt[b.account.id] ?? 0) : 0;
      if (timeB !== timeA) return timeB - timeA;
      return a.idx - b.idx;
    });
    return indexed.map((entry) => entry.account);
  }

  const direction = sortMode === "name-desc" ? -1 : 1;
  indexed.sort((a, b) => {
    const nameA = a.account.name.trim().toLowerCase();
    const nameB = b.account.name.trim().toLowerCase();
    const cmp = nameA.localeCompare(nameB);
    if (cmp !== 0) return cmp * direction;
    return a.idx - b.idx;
  });
  return indexed.map((entry) => entry.account);
}
