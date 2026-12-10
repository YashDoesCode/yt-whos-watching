import type { AccountProfile } from "../shared/types.js";

interface YtCfgLike {
  get?: (key: string) => unknown;
}

declare global {
  interface Window {
    ytcfg?: YtCfgLike;
  }
}

const MESSAGE_SOURCE = "yt-whos-watching-page";

function postAccounts(accounts: AccountProfile[]): void {
  if (accounts.length === 0) return;
  window.postMessage(
    {
      source: MESSAGE_SOURCE,
      type: "YT_WW_ACCOUNTS",
      accounts
    },
    window.location.origin
  );
}

/**
 * Extracts display-only AccountProfile entries from an account_menu or accounts_list
 * JSON response without reading or forwarding cookies, tokens, or emails.
 */
function parseAccountMenuPayload(data: unknown): AccountProfile[] {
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
  return results;
}

function readText(field: unknown): string {
  if (!field || typeof field !== "object") return "";
  const obj = field as Record<string, unknown>;
  if (typeof obj.simpleText === "string") return obj.simpleText;
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) => (r && typeof r === "object" && typeof (r as Record<string, unknown>).text === "string" ? (r as Record<string, unknown>).text : ""))
      .join("");
  }
  return "";
}

function extractFromAccountItemRenderer(renderer: Record<string, unknown>): AccountProfile | null {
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

  // Extract non-secret authuser & pageId from navigation/service endpoint if present.
  let authuser = 0;
  let pageId: string | null = null;
  const endpointJson = JSON.stringify(renderer.serviceEndpoint ?? renderer.navigationEndpoint ?? {});
  const authMatch = /[?&]authuser=(\d+)/.exec(endpointJson);
  if (authMatch?.[1]) {
    authuser = Number(authMatch[1]);
  }
  const pageMatch = /[?&]pageid=([A-Za-z0-9_-]+)/.exec(endpointJson) ?? /"pageId":"([A-Za-z0-9_-]+)"/.exec(endpointJson);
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

async function fetchLiveAccounts(): Promise<void> {
  try {
    const context = window.ytcfg?.get?.("INNERTUBE_CONTEXT");
    if (!context || typeof context !== "object") return;

    const sessionIndex = window.ytcfg?.get?.("SESSION_INDEX");
    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    };
    if (typeof sessionIndex === "string" || typeof sessionIndex === "number") {
      headers["X-Goog-AuthUser"] = String(sessionIndex);
    }

    const res = await fetch("/youtubei/v1/account/account_menu?prettyPrint=false", {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({ context })
    });
    if (!res.ok) return;

    const json = (await res.json()) as unknown;
    const accounts = parseAccountMenuPayload(json);
    postAccounts(accounts);
  } catch {
    // Silent fail: cached accounts or "Continue as current" remain usable.
  }
}

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data as { source?: string; type?: string } | null;
  if (data?.source === "yt-whos-watching-content" && data.type === "YT_WW_REQUEST_ACCOUNTS") {
    void fetchLiveAccounts();
  }
});

// Proactively refresh once on document_idle so chrome.storage.local cache stays warm.
void fetchLiveAccounts();
