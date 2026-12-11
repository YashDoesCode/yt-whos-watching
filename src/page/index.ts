import { parseAccountMenuPayload } from "../shared/accounts.js";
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

function postAccounts(loggedIn: boolean, accounts: AccountProfile[]): void {
  window.postMessage(
    {
      source: MESSAGE_SOURCE,
      type: "YT_WW_ACCOUNTS",
      loggedIn,
      accounts
    },
    window.location.origin
  );
}

async function fetchLiveAccounts(): Promise<void> {
  try {
    const loggedInFlag = window.ytcfg?.get?.("LOGGED_IN");
    if (loggedInFlag === false) {
      postAccounts(false, []);
      return;
    }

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
    const parsed = parseAccountMenuPayload(json);
    postAccounts(parsed.loggedIn, parsed.accounts);
  } catch {
    // Silent fail: do not invent accounts when offline or unreachable.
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
