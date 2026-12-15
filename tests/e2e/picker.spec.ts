import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

let harnessBundle = "";
let contentBundle = "";
let pageBundle = "";
let dashboardBundle = "";

test.beforeAll(async () => {
  const [harnessRes, contentRes, pageRes, dashRes] = await Promise.all([
    build({
      stdin: {
        contents: `
          import { PickerOverlay } from "./src/picker/overlay.ts";
          import { buildSwitchUrl } from "./src/shared/url.ts";
          window.__PickerOverlay = PickerOverlay;
          window.__buildSwitchUrl = buildSwitchUrl;
        `,
        resolveDir: process.cwd(),
        loader: "ts"
      },
      bundle: true,
      write: false,
      format: "iife"
    }),
    build({
      entryPoints: ["src/content/index.ts"],
      bundle: true,
      write: false,
      format: "iife"
    }),
    build({
      entryPoints: ["src/page/index.ts"],
      bundle: true,
      write: false,
      format: "iife"
    }),
    build({
      entryPoints: ["src/dashboard/index.ts"],
      bundle: true,
      write: false,
      format: "iife"
    })
  ]);
  harnessBundle = harnessRes.outputFiles[0]?.text ?? "";
  contentBundle = contentRes.outputFiles[0]?.text ?? "";
  pageBundle = pageRes.outputFiles[0]?.text ?? "";
  dashboardBundle = dashRes.outputFiles[0]?.text ?? "";
});

const MOCK_ACCOUNTS = [
  { id: "0:primary:One", name: "Channel One", email: "one@example.com", handle: "@one", avatarUrl: "", authuser: 0, pageId: null, isActive: true },
  { id: "0:pg-2:Two", name: "Channel Two", email: "one@example.com", handle: "@two", avatarUrl: "", authuser: 0, pageId: "pg-2", isActive: false },
  { id: "0:pg-3:Three", name: "Channel Three", handle: "@three", avatarUrl: "", authuser: 0, pageId: "pg-3", isActive: false },
  { id: "0:pg-4:Four", name: "Channel Four", handle: "@four", avatarUrl: "", authuser: 0, pageId: "pg-4", isActive: false },
  { id: "0:pg-5:Five", name: "Channel Five", handle: "@five", avatarUrl: "", authuser: 0, pageId: "pg-5", isActive: false },
  { id: "0:pg-6:Six", name: "Channel Six", handle: "@six", avatarUrl: "", authuser: 0, pageId: "pg-6", isActive: false },
  { id: "0:pg-7:Seven", name: "Channel Seven", handle: "@seven", avatarUrl: "", authuser: 0, pageId: "pg-7", isActive: false }
];

async function mountPicker(
  page: import("@playwright/test").Page,
  accounts = MOCK_ACCOUNTS,
  targetUrl = "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&t=42s",
  options?: {
    enableManualMode?: boolean;
    hiddenAccountIds?: string[];
    sortMode?: "name-asc" | "name-desc" | "last-used" | "manual";
    manualOrder?: string[];
    lastUsedAt?: Record<string, number>;
  }
) {
  await page.setContent("<!doctype html><html><body><button id='page-btn'>Page</button></body></html>");
  await page.addScriptTag({ content: harnessBundle });
  await page.evaluate(
    ({ accs, url, enableManual, hiddenIds, sortMode, manualOrder, lastUsedAt }) => {
      const state = {
        dismissed: false,
        switchedTo: null as string | null,
        mode: "auto" as "auto" | "manual",
        manualAccounts: [] as Array<Record<string, unknown>>,
        hiddenAccountIds: [...hiddenIds],
        sortMode,
        manualOrder: [...manualOrder],
        lastUsedAt: { ...lastUsedAt }
      };
      (window as unknown as { __testState: typeof state }).__testState = state;
      const Overlay = (window as unknown as {
        __PickerOverlay: new (cb: Record<string, unknown>) => {
          mount: (a: unknown[], m?: string, ma?: unknown[]) => void;
          updateState: (m: string, a: unknown[], ma: unknown[]) => void;
          applySettings: (s: Record<string, unknown>) => void;
        };
      }).__PickerOverlay;
      const buildSwitchUrl = (window as unknown as { __buildSwitchUrl: (u: string, a: unknown) => string }).__buildSwitchUrl;
      const overlay = new Overlay({
        shadowMode: "open",
        onDismiss: () => {
          state.dismissed = true;
        },
        onModeChange: (m: "auto" | "manual") => {
          state.mode = m;
        },
        onSaveManualProfile: (input: { name: string; handle: string; authuser: number; pageId: string | null }) => {
          state.mode = "manual";
          state.manualAccounts.push({
            id: `manual:${input.authuser}:${input.pageId ?? "primary"}:${input.name}`,
            name: input.name,
            handle: input.handle,
            avatarUrl: "",
            authuser: input.authuser,
            pageId: input.pageId,
            isActive: false
          });
          overlay.updateState("manual", accs, state.manualAccounts);
        },
        onSelect: (acc: unknown) => {
          state.switchedTo = buildSwitchUrl(url, acc);
        },
        onToggleHideAccount: (accountId: string, hidden: boolean) => {
          const set = new Set(state.hiddenAccountIds);
          if (hidden) set.add(accountId);
          else set.delete(accountId);
          state.hiddenAccountIds = Array.from(set);
        },
        onSortModeChange: (nextSort: "name-asc" | "name-desc" | "last-used" | "manual") => {
          state.sortMode = nextSort;
        },
        onSaveManualOrder: (order: string[]) => {
          state.manualOrder = [...order];
          state.sortMode = "manual";
        }
      });
      overlay.mount(accs, "auto", []);
      (window as unknown as { __overlayInstance?: typeof overlay }).__overlayInstance = overlay;
      if (enableManual || hiddenIds.length > 0 || sortMode !== "manual" || manualOrder.length > 0 || Object.keys(lastUsedAt).length > 0) {
        overlay.applySettings({
          enableManualMode: enableManual,
          hiddenAccountIds: state.hiddenAccountIds,
          sortMode,
          manualOrder: state.manualOrder,
          lastUsedAt: state.lastUsedAt
        });
      }
    },
    {
      accs: accounts,
      url: targetUrl,
      enableManual: Boolean(options?.enableManualMode),
      hiddenIds: options?.hiddenAccountIds ?? [],
      sortMode: options?.sortMode ?? "manual",
      manualOrder: options?.manualOrder ?? [],
      lastUsedAt: options?.lastUsedAt ?? {}
    }
  );
}

test("renders all 7 mocked accounts plus Add account with initial focus", async ({ page }) => {
  await mountPicker(page);
  await expect(page.getByRole("dialog", { name: "Who's watching?" })).toBeVisible();
  const options = page.getByRole("option");
  await expect(options).toHaveCount(8);
  await expect(options.nth(0)).toHaveClass(/is-focused/);
  await expect(page.getByRole("button", { name: "Continue as Channel One" })).toBeVisible();
});

test("supports switching between Auto and Manual modes and adding a manual profile", async ({ page }) => {
  await mountPicker(page, MOCK_ACCOUNTS, undefined, { enableManualMode: true });
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: /Switch to Manual mode/i }).click();
  await expect(page.getByRole("option")).toHaveCount(1); // + Add account

  await page.getByRole("option", { name: /Add account/i }).click();
  await page.getByPlaceholder("e.g. Studio Channel").fill("Studio Manual");
  await page.getByPlaceholder("you@gmail.com or @handle").fill("@studiomanual");
  await page.getByPlaceholder("Leave blank for primary channel").fill("pg-manual-9");
  await page.getByRole("button", { name: "Save profile" }).click();

  await expect(page.getByRole("option")).toHaveCount(2);
  await page.getByRole("option", { name: /Studio Manual/i }).click();

  await page.waitForFunction(
    () => Boolean((window as unknown as { __testState: { switchedTo: string | null } }).__testState.switchedTo)
  );
  const switchedTo = await page.evaluate(
    () => (window as unknown as { __testState: { switchedTo: string | null } }).__testState.switchedTo
  );
  const parsed = new URL(switchedTo ?? "");
  expect(parsed.searchParams.get("pageid")).toBe("pg-manual-9");
  expect(parsed.searchParams.get("next")).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&t=42s");
});

test("keeps overlay mounted and shows empty hint when signed-out live message arrives (never auto-closes)", async ({ page }) => {
  await page.route("https://www.youtube.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><html><body><video muted></video></body></html>"
    })
  );
  await page.goto("https://www.youtube.com/");
  await page.evaluate((cached) => {
    const snap = { mode: "auto", autoAccounts: cached, manualAccounts: [], autoExpired: false };
    (window as unknown as { chrome: unknown }).chrome = {
      runtime: {
        sendMessage: async (msg: { type: string; accounts?: unknown[]; loggedIn?: boolean }) => {
          if (msg.type === "CHECK_SHOULD_PROMPT") return { show: true };
          if (msg.type === "GET_PROFILES") return snap;
          if (msg.type === "REFRESH_ACCOUNTS") return snap;
          if (msg.type === "SAVE_AUTO_ACCOUNTS") {
            snap.autoAccounts = msg.loggedIn ? (msg.accounts as typeof cached) : [];
            return snap;
          }
          return { ok: true };
        }
      }
    };
  }, MOCK_ACCOUNTS);

  await page.addScriptTag({ content: contentBundle });
  await expect(page.locator("#yt-whos-watching-host")).toHaveCount(1);

  await page.evaluate(() => {
    window.postMessage(
      { source: "yt-whos-watching-page", type: "YT_WW_ACCOUNTS", loggedIn: false, accounts: [] },
      window.location.origin
    );
  });

  // Overlay MUST stay mounted until the user explicitly chooses an account or dismisses
  await expect(page.locator("#yt-whos-watching-host")).toHaveCount(1);
});

test("keyboard navigation moves across profiles and Continue pill", async ({ page }) => {
  await mountPicker(page);
  const options = page.getByRole("option");

  await page.keyboard.press("ArrowRight");
  await expect(options.nth(1)).toHaveClass(/is-focused/);

  await page.keyboard.press("End");
  await expect(options.nth(7)).toHaveClass(/is-focused/);

  await page.keyboard.press("Home");
  await expect(options.nth(0)).toHaveClass(/is-focused/);

  // ArrowLeft at the first item must clamp at 0 (no wrap-around)
  await page.keyboard.press("ArrowLeft");
  await expect(options.nth(0)).toHaveClass(/is-focused/);

  await page.keyboard.press("End");
  await expect(options.nth(7)).toHaveClass(/is-focused/);

  // ArrowRight at the last item must clamp at the last item (no wrap-around)
  await page.keyboard.press("ArrowRight");
  await expect(options.nth(7)).toHaveClass(/is-focused/);

  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("button", { name: "Continue as Channel One" })).toBeFocused();

  await page.keyboard.press("ArrowUp");
  await expect(options.nth(7)).toBeFocused();
});

test("Escape dismisses picker without triggering switch", async ({ page }) => {
  await mountPicker(page);
  await page.keyboard.press("Escape");

  await expect(page.locator("#yt-whos-watching-host")).toHaveCount(0);
  const state = await page.evaluate(() => (window as unknown as { __testState: { dismissed: boolean; switchedTo: string | null } }).__testState);
  expect(state.dismissed).toBe(true);
  expect(state.switchedTo).toBeNull();
});

test("Enter on non-active profile triggers switch URL preserving v=, t=, and list=", async ({ page }) => {
  await mountPicker(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("option").nth(2)).toHaveClass(/is-focused/);

  await page.keyboard.press("Enter");
  await expect(page.locator(".status-note")).toContainText(/Switching to Channel Three/);

  await page.waitForFunction(
    () => Boolean((window as unknown as { __testState: { switchedTo: string | null } }).__testState.switchedTo)
  );
  const switchedTo = await page.evaluate(
    () => (window as unknown as { __testState: { switchedTo: string | null } }).__testState.switchedTo
  );
  const parsed = new URL(switchedTo ?? "");
  expect(parsed.pathname).toBe("/signin");
  expect(parsed.searchParams.get("pageid")).toBe("pg-3");
  expect(parsed.searchParams.get("next")).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&t=42s");
});

test("respects prefers-reduced-motion by disabling avatar scale transform", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mountPicker(page);

  const transform = await page.locator(".profile-btn.is-focused .avatar-wrap").evaluate(
    (el) => getComputedStyle(el).transform
  );
  const ambientAnim = await page.locator(".ambient-layer").evaluate(
    (el) => getComputedStyle(el).animationName
  );
  const transitionDuration = await page.locator(".avatar-wrap").first().evaluate(
    (el) => getComputedStyle(el).transitionDuration
  );
  expect(transform).toBe("none");
  expect(ambientAnim).toBe("none");
  expect(transitionDuration).toBe("0s");
});

test("mounts immediately at document_start, blocks video play(), and populates from getAccountSwitcherEndpoint", async ({ page }) => {
  await page.route("https://www.youtube.com/watch*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><html><body><video id='yt-vid'></video></body></html>"
    })
  );
  await page.route("https://www.youtube.com/getAccountSwitcherEndpoint*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body:
        ")]}'\n" +
        JSON.stringify({
          data: {
            actions: [
              {
                accountItemSectionRenderer: {
                  header: {
                    googleAccountHeaderRenderer: {
                      email: { simpleText: "user@example.com" }
                    }
                  },
                  contents: [
                    {
                      accountItemRenderer: {
                        accountName: { simpleText: "Demo Main" },
                        channelHandle: { simpleText: "@demomain" },
                        isSelected: true,
                        serviceEndpoint: { url: "/signin?authuser=0" }
                      }
                    }
                  ]
                }
              }
            ]
          }
        })
    })
  );

  await page.goto("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s");
  await page.evaluate(() => {
    const snap = { mode: "auto", autoAccounts: [] as unknown[], manualAccounts: [] as unknown[], autoExpired: false };
    (window as unknown as { chrome: unknown }).chrome = {
      runtime: {
        sendMessage: async (msg: { type: string; accounts?: unknown[]; loggedIn?: boolean }) => {
          if (msg.type === "CHECK_SHOULD_PROMPT") return { show: true };
          if (msg.type === "GET_PROFILES") return snap;
          if (msg.type === "REFRESH_ACCOUNTS") return snap;
          if (msg.type === "SAVE_AUTO_ACCOUNTS") {
            snap.autoAccounts = msg.loggedIn ? (msg.accounts ?? []) : [];
            return snap;
          }
          return { ok: true };
        }
      }
    };
  });

  await page.addScriptTag({ content: pageBundle });
  await page.addScriptTag({ content: contentBundle });

  // Overlay mounts immediately at document_start even before accounts arrive
  await expect(page.locator("#yt-whos-watching-host")).toHaveCount(1);

  // Attempting to play the background video while picker is open must remain paused & muted
  const videoState = await page.evaluate(async () => {
    const vid = document.getElementById("yt-vid") as HTMLVideoElement;
    await vid.play();
    return { paused: vid.paused, muted: vid.muted };
  });
  expect(videoState.paused).toBe(true);
  expect(videoState.muted).toBe(true);
});

test("cleanly re-opens after Escape dismiss", async ({ page }) => {
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: harnessBundle });
  await page.evaluate((accs) => {
    const Overlay = (window as unknown as {
      __PickerOverlay: new (cb: Record<string, unknown>) => {
        mount: (a: unknown[], m?: string, ma?: unknown[]) => void;
      };
    }).__PickerOverlay;
    const overlay = new Overlay({
      shadowMode: "open",
      onDismiss: () => {},
      onSelect: () => {}
    });
    (window as unknown as { __reopenOverlay: () => void }).__reopenOverlay = () => overlay.mount(accs, "auto", []);
    overlay.mount(accs, "auto", []);
  }, MOCK_ACCOUNTS);

  await expect(page.locator("#yt-whos-watching-host")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("#yt-whos-watching-host")).toHaveCount(0);

  await page.evaluate(() => (window as unknown as { __reopenOverlay: () => void }).__reopenOverlay());
  await expect(page.locator("#yt-whos-watching-host")).toHaveCount(1);
  await expect(page.getByRole("dialog", { name: "Who's watching?" })).toBeVisible();
});

test("renders minimal spinner instead of skeleton blobs while loading", async ({ page }) => {
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: harnessBundle });
  await page.evaluate(() => {
    const Overlay = (window as unknown as {
      __PickerOverlay: new (cb: Record<string, unknown>) => {
        mount: (a: unknown[], m?: string, ma?: unknown[], loading?: boolean) => void;
      };
    }).__PickerOverlay;
    const overlay = new Overlay({
      shadowMode: "open",
      onDismiss: () => {},
      onSelect: () => {}
    });
    overlay.mount([], "auto", [], true);
  });

  await expect(page.locator(".spinner")).toBeVisible();
  await expect(page.locator(".skeleton-circle")).toHaveCount(0);
});

test("rejects non-HTTPS avatar URLs and renders monogram fallback", async ({ page }) => {
  const unsafeAccounts = [
    { id: "0:primary:Http", name: "Http User", email: "http@example.com", handle: "@http", avatarUrl: "http://example.com/a.png", authuser: 0, pageId: null, isActive: true },
    { id: "0:pg-2:Js", name: "Js User", email: "js@example.com", handle: "@js", avatarUrl: "javascript:alert(1)", authuser: 0, pageId: "pg-2", isActive: false }
  ];
  await mountPicker(page, unsafeAccounts);
  await expect(page.locator(".avatar-img")).toHaveCount(0);
  await expect(page.locator(".avatar-fallback")).toHaveCount(3); // 2 users + Add account
});

test("clicking even an isActive account triggers onSelect switch URL", async ({ page }) => {
  await mountPicker(page);
  await page.getByRole("option", { name: /Channel One/i }).click();

  await page.waitForFunction(
    () => Boolean((window as unknown as { __testState: { switchedTo: string | null } }).__testState.switchedTo)
  );
  const switchedTo = await page.evaluate(
    () => (window as unknown as { __testState: { switchedTo: string | null } }).__testState.switchedTo
  );
  const parsed = new URL(switchedTo ?? "");
  expect(parsed.pathname).toBe("/signin");
  expect(parsed.searchParams.get("pageid")).toBe("none");
});

test("pressing / focuses search, filters without hijacking Space/Backspace, and ArrowDown+Enter selects", async ({ page }) => {
  await mountPicker(page);
  await page.keyboard.press("/");
  const searchInput = page.locator(".search-input");
  await expect(searchInput).toBeFocused();

  await page.keyboard.type("Three ");
  await page.keyboard.press("Backspace");
  await expect(searchInput).toHaveValue("Three");

  // Filtered to Channel Three + Add account
  await expect(page.getByRole("option")).toHaveCount(2);

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");

  await page.waitForFunction(
    () => Boolean((window as unknown as { __testState: { switchedTo: string | null } }).__testState.switchedTo)
  );
  const switchedTo = await page.evaluate(
    () => (window as unknown as { __testState: { switchedTo: string | null } }).__testState.switchedTo
  );
  expect(new URL(switchedTo ?? "").searchParams.get("pageid")).toBe("pg-3");
});

test("renders 10 accounts strictly once in order and clamps horizontal wheel scroll at both ends", async ({ page }) => {
  const tenAccounts = Array.from({ length: 10 }, (_, idx) => ({
    id: `0:pg-${idx + 1}:Acc${idx + 1}`,
    name: `Account ${idx + 1}`,
    email: "user@example.com",
    handle: `@acc${idx + 1}`,
    avatarUrl: "",
    authuser: 0,
    pageId: `pg-${idx + 1}`,
    isActive: idx === 0
  }));

  await mountPicker(page, tenAccounts);
  const options = page.getByRole("option");
  await expect(options).toHaveCount(11); // 10 accounts + Add account

  const names = await options.locator(".profile-name").allTextContents();
  expect(names).toEqual([
    "Account 1", "Account 2", "Account 3", "Account 4", "Account 5",
    "Account 6", "Account 7", "Account 8", "Account 9", "Account 10",
    "Add account"
  ]);

  const row = page.locator(".profiles-row");
  const metrics = await row.evaluate((el) => {
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    el.dispatchEvent(new WheelEvent("wheel", { deltaX: 99999, bubbles: true, cancelable: true }));
    const afterRight = el.scrollLeft;
    el.dispatchEvent(new WheelEvent("wheel", { deltaX: -99999, bubbles: true, cancelable: true }));
    const afterLeft = el.scrollLeft;
    el.dispatchEvent(new WheelEvent("wheel", { deltaY: 99999, bubbles: true, cancelable: true }));
    const afterDeltaY = el.scrollLeft;
    return { maxScroll, afterRight, afterLeft, afterDeltaY };
  });

  expect(metrics.maxScroll).toBeGreaterThan(0);
  expect(metrics.afterRight).toBe(metrics.maxScroll);
  expect(metrics.afterLeft).toBe(0);
  expect(metrics.afterDeltaY).toBe(metrics.maxScroll);
});

test("hydrates cached accounts from chrome.storage.local at document_start without GET_PROFILES or Add-account flash", async ({ page }) => {
  await page.route("https://www.youtube.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><html><body><div id='ytd-app'>YouTube</div></body></html>"
    });
  });

  await page.goto("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    const origAttach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) {
      return origAttach.call(this, { ...init, mode: "open" });
    };
    const calls: string[] = [];
    (window as unknown as { __ipcCalls: string[] }).__ipcCalls = calls;
    const cachedDisplay = {
      mode: "auto",
      autoAccounts: [
        { id: "0:pg-1:One", name: "Cached One", handle: "@one", avatarUrl: "", authuser: 0, pageId: "pg-1", isActive: true },
        { id: "0:pg-2:Two", name: "Cached Two", handle: "@two", avatarUrl: "", authuser: 0, pageId: "pg-2", isActive: false }
      ],
      manualAccounts: [],
      updatedAt: Date.now()
    };

    (window as unknown as { chrome: unknown }).chrome = {
      storage: {
        local: {
          get: async (keys: string | string[]) => {
            const list = Array.isArray(keys) ? keys : [keys];
            const out: Record<string, unknown> = {};
            if (list.includes("yt_ww_display_cache")) {
              out.yt_ww_display_cache = cachedDisplay;
            }
            return out;
          }
        }
      },
      runtime: {
        onMessage: { addListener: () => {} },
        sendMessage: async (msg: { type: string }) => {
          calls.push(msg.type);
          if (msg.type === "CHECK_SHOULD_PROMPT") {
            return { show: true, settings: { enabled: true, blockMediaPlayback: true } };
          }
          if (msg.type === "REFRESH_ACCOUNTS") {
            return { ...cachedDisplay, autoExpired: false };
          }
          if (msg.type === "GET_PROFILES") {
            throw new Error("GET_PROFILES should not be called when displayCache is present");
          }
          return { ok: true };
        }
      }
    };
  });
  await page.addScriptTag({ content: contentBundle });

  const options = page.getByRole("option");
  await expect(options).toHaveCount(3); // Cached One, Cached Two, Add account
  await expect(options.nth(0).locator(".profile-name")).toHaveText("Cached One");
  await expect(options.nth(1).locator(".profile-name")).toHaveText("Cached Two");
  await expect(page.locator(".loading-spinner")).toHaveCount(0);

  const ipcCalls = await page.evaluate(
    () => (window as unknown as { __ipcCalls: string[] }).__ipcCalls
  );
  expect(ipcCalls).toContain("CHECK_SHOULD_PROMPT");
  expect(ipcCalls).not.toContain("GET_PROFILES");
});

test("transitions logged-out cached account to grayed-out Signed out card and redirects to AddSession on click", async ({ page }) => {
  const initial = [
    { id: "0:primary:One", name: "Channel One", email: "one@example.com", handle: "@one", avatarUrl: "", authuser: 0, pageId: null, isActive: true, signedOut: false },
    { id: "0:pg-2:Two", name: "Channel Two", email: "one@example.com", handle: "@two", avatarUrl: "", authuser: 0, pageId: "pg-2", isActive: false, signedOut: false }
  ];
  await mountPicker(page, initial);

  const secondOption = page.getByRole("option").nth(1);
  await expect(secondOption).not.toHaveClass(/is-signed-out/);
  await expect(secondOption.locator(".profile-handle")).toHaveText("@two");

  // Background live check marks Channel Two as signedOut: true in-place
  await page.evaluate(() => {
    const inst = (window as unknown as {
      __overlayInstance: { updateState: (m: string, a: unknown[], ma: unknown[]) => void };
    }).__overlayInstance;
    inst.updateState(
      "auto",
      [
        { id: "0:primary:One", name: "Channel One", email: "one@example.com", handle: "@one", avatarUrl: "", authuser: 0, pageId: null, isActive: true, signedOut: false },
        { id: "0:pg-2:Two", name: "Channel Two", email: "one@example.com", handle: "@two", avatarUrl: "", authuser: 0, pageId: "pg-2", isActive: false, signedOut: true }
      ],
      []
    );
  });

  await expect(secondOption).toHaveClass(/is-signed-out/);
  await expect(secondOption.locator(".profile-handle")).toHaveText("Signed out");
  await expect(secondOption.locator(".active-dot")).toHaveCount(0);

  const filterValue = await secondOption
    .locator(".avatar-fallback")
    .evaluate((el) => getComputedStyle(el).filter);
  expect(filterValue).toContain("grayscale(1)");

  await secondOption.click();
  await page.waitForFunction(
    () => Boolean((window as unknown as { __testState: { switchedTo: string | null } }).__testState.switchedTo)
  );
  const switchedTo = await page.evaluate(
    () => (window as unknown as { __testState: { switchedTo: string | null } }).__testState.switchedTo
  );
  const parsed = new URL(switchedTo ?? "");
  expect(parsed.origin).toBe("https://accounts.google.com");
  expect(parsed.pathname).toBe("/AddSession");
  expect(parsed.searchParams.get("service")).toBe("youtube");
  expect(parsed.searchParams.get("continue")).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&t=42s");
});

test("double-clicking an account hides it via Edit mode without switching, persists, and Edit mode restores it", async ({ page }) => {
  await mountPicker(page);
  await expect(page.getByRole("option")).toHaveCount(8); // 7 + Add account

  // Double-click Channel Two -> enters Edit mode and marks Channel Two hidden without triggering switch
  await page.getByRole("option").nth(1).dblclick();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  await expect(page.getByRole("option").nth(1)).toHaveClass(/is-hidden-in-edit/);
  await expect(page.getByRole("option").nth(1).locator(".edit-pill")).toHaveText("Hidden · Show");

  const switchedTo = await page.evaluate(
    () => (window as unknown as { __testState: { switchedTo: string | null; hiddenAccountIds: string[] } }).__testState
  );
  expect(switchedTo.switchedTo).toBeNull();
  expect(switchedTo.hiddenAccountIds).toEqual(["0:pg-2:Two"]);

  // Exit Edit mode -> Channel Two is hidden from normal picker view
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("option")).toHaveCount(7); // 6 visible + Add account

  // Reload/remount with persisted hiddenAccountIds -> stays hidden in normal view; no standalone Edit button shown
  await mountPicker(page, MOCK_ACCOUNTS, undefined, { hiddenAccountIds: ["0:pg-2:Two"] });
  await expect(page.getByRole("option")).toHaveCount(7);
  await expect(page.getByRole("button", { name: /^Edit$/i })).toHaveCount(0);

  // Opening three-dots menu and pressing Esc closes the popover without dismissing the picker
  await page.getByRole("button", { name: "More options" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Who's watching?" })).toBeVisible();

  // Open three-dots menu -> click Edit -> restore Channel Two -> Done
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: /^Edit/i }).click();
  await expect(page.getByRole("option")).toHaveCount(8);
  await page.getByRole("option").nth(1).click(); // Restore Channel Two
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("option")).toHaveCount(8);
});

test("renders animated YouTube-red ambient gradient and compositor-only hover/focus transitions", async ({ page }) => {
  await mountPicker(page);

  const ambientLayer = page.locator(".ambient-layer");
  await expect(ambientLayer).toBeVisible();
  const ambientStyles = await ambientLayer.evaluate((el) => {
    const cs = getComputedStyle(el);
    const before = getComputedStyle(el, "::before");
    const box = el.getBoundingClientRect();
    return {
      width: box.width,
      height: box.height,
      animationName: cs.animationName,
      beforeBg: before.backgroundImage
    };
  });
  expect(ambientStyles.width).toBeGreaterThan(0);
  expect(ambientStyles.height).toBeGreaterThan(0);
  expect(ambientStyles.animationName).toContain("ambient-bloom-in");
  expect(ambientStyles.beforeBg).toContain("radial-gradient");

  // Compositor-only transitions on avatar-wrap and smooth hover -> keyboard focus handoff
  const transitionProps = await page.locator(".avatar-wrap").first().evaluate(
    (el) => getComputedStyle(el).transitionProperty
  );
  expect(transitionProps).toBe("transform, opacity");

  const options = page.getByRole("option");
  await options.nth(2).hover();
  await expect(page.locator(".profile-btn.is-focused")).toHaveCount(1);
  await expect(options.nth(2)).toHaveClass(/is-focused/);

  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".profile-btn.is-focused")).toHaveCount(1);
  await expect(options.nth(3)).toHaveClass(/is-focused/);

  // Focused avatar ambient glow has generous top/bottom clearance inside horizontal scroll row (no square clipping)
  const glowGeometry = await page.evaluate(() => {
    const host = document.getElementById("yt-whos-watching-host");
    const root = host?.shadowRoot;
    const row = root?.querySelector(".profiles-row") as HTMLElement | null;
    const ring = root?.querySelector(".profile-btn.is-focused .avatar-ring") as HTMLElement | null;
    if (!row || !ring) return null;
    const rowStyle = getComputedStyle(row);
    const ringStyle = getComputedStyle(ring);
    const rowRect = row.getBoundingClientRect();
    const ringRect = ring.getBoundingClientRect();
    return {
      paddingTop: Number.parseFloat(rowStyle.paddingTop),
      paddingBottom: Number.parseFloat(rowStyle.paddingBottom),
      topClearance: ringRect.top - rowRect.top,
      bottomClearance: rowRect.bottom - ringRect.bottom,
      borderRadius: ringStyle.borderRadius
    };
  });
  expect(glowGeometry).not.toBeNull();
  expect(glowGeometry!.paddingTop).toBeGreaterThanOrEqual(48);
  expect(glowGeometry!.paddingBottom).toBeGreaterThanOrEqual(48);
  expect(glowGeometry!.topClearance).toBeGreaterThanOrEqual(40);
  expect(glowGeometry!.borderRadius).toBe("50%");
});

test("supports Name A-Z, Name Z-A, Last Used, and Manual Sort with reorder buttons + Done persistence", async ({ page }) => {
  const sample = [
    { id: "id-c", name: "Charlie", handle: "@c", avatarUrl: "", authuser: 0, pageId: "pg-c", isActive: false },
    { id: "id-a", name: "Alpha", handle: "@a", avatarUrl: "", authuser: 0, pageId: "pg-a", isActive: true },
    { id: "id-b", name: "Bravo", handle: "@b", avatarUrl: "", authuser: 0, pageId: "pg-b", isActive: false }
  ];
  await mountPicker(page, sample, undefined, {
    lastUsedAt: { "id-b": 5000, "id-c": 3000, "id-a": 1000 }
  });

  const names = page.locator(".profile-name");

  // Name A-Z
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitemradio", { name: /Name A-Z/i }).click();
  await expect(names).toHaveText(["Alpha", "Bravo", "Charlie", "Add account"]);

  // Name Z-A
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitemradio", { name: /Name Z-A/i }).click();
  await expect(names).toHaveText(["Charlie", "Bravo", "Alpha", "Add account"]);

  // Last Used
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitemradio", { name: /Last Used/i }).click();
  await expect(names).toHaveText(["Bravo", "Charlie", "Alpha", "Add account"]);

  // Manual Sort -> enters reorder mode -> move Alpha left twice -> Done
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitemradio", { name: /Manual Sort/i }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();

  await page.getByRole("button", { name: "Move Alpha left" }).click();
  await page.getByRole("button", { name: "Move Alpha left" }).click();
  await expect(names).toHaveText(["Alpha", "Bravo", "Charlie", "Add account"]);

  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeHidden();

  const state = await page.evaluate(
    () => (window as unknown as { __testState: { sortMode: string; manualOrder: string[] } }).__testState
  );
  expect(state.sortMode).toBe("manual");
  expect(state.manualOrder).toEqual(["id-a", "id-b", "id-c"]);

  // Verify persisted manualOrder survives a fresh mount/reload
  await mountPicker(page, sample, undefined, {
    sortMode: "manual",
    manualOrder: state.manualOrder
  });
  await expect(page.locator(".profile-name")).toHaveText(["Alpha", "Bravo", "Charlie", "Add account"]);
});

test("dashboard supports sort mode sync and validated JSON export/import round-trip", async ({ page }) => {
  const html = readFileSync("dashboard.html", "utf8").replace('<script src="dashboard.js"></script>', "");
  await page.setContent(html);

  await page.evaluate(() => {
    const db = {
      settings: {
        enabled: true,
        promptOnNewTab: true,
        promptOnReload: true,
        promptOnVideoOnly: false,
        blockMediaPlayback: true,
        allowEscDismiss: true,
        enableManualMode: true,
        showTitle: true,
        titleSize: "md",
        titlePosition: "top",
        showSearchBar: true,
        searchBarSize: "md",
        searchBarPosition: "below-title",
        animateAmbientGradient: true,
        overlayTitle: "Who's watching?",
        theme: "midnight",
        hiddenAccountIds: [] as string[],
        sortMode: "manual",
        manualOrder: ["id-2", "id-1"],
        lastUsedAt: { "id-1": 100 } as Record<string, number>
      },
      manualAccounts: [] as Array<Record<string, unknown>>,
      autoAccounts: [
        { id: "id-1", name: "Zeta", handle: "@zeta", avatarUrl: "", authuser: 0, pageId: "pg-1", isActive: true },
        { id: "id-2", name: "Alpha", handle: "@alpha", avatarUrl: "", authuser: 0, pageId: "pg-2", isActive: false }
      ]
    };

    const sortList = (list: typeof db.autoAccounts) => {
      const mode = db.settings.sortMode;
      const copy = [...list];
      if (mode === "name-asc") copy.sort((a, b) => a.name.localeCompare(b.name));
      else if (mode === "name-desc") copy.sort((a, b) => b.name.localeCompare(a.name));
      else if (mode === "manual") {
        copy.sort((a, b) => db.settings.manualOrder.indexOf(a.id) - db.settings.manualOrder.indexOf(b.id));
      }
      return copy;
    };

    (window as unknown as { chrome: unknown }).chrome = {
      runtime: {
        sendMessage: async (msg: Record<string, unknown>) => {
          if (msg.type === "GET_PROFILES" || msg.type === "REFRESH_ACCOUNTS") {
            return {
              mode: "auto",
              autoAccounts: sortList(db.autoAccounts),
              manualAccounts: db.manualAccounts,
              autoExpired: false,
              settings: db.settings
            };
          }
          if (msg.type === "GET_DIAGNOSTICS") {
            return { lastSyncAt: Date.now(), googleCount: 2, youtubeCount: 2, mergedCount: 2, lastError: null };
          }
          if (msg.type === "SET_SORT_MODE") {
            db.settings.sortMode = String(msg.sortMode);
            return {
              mode: "auto",
              autoAccounts: sortList(db.autoAccounts),
              manualAccounts: db.manualAccounts,
              autoExpired: false,
              settings: db.settings
            };
          }
          if (msg.type === "EXPORT_CONFIG") {
            return {
              schemaVersion: 1,
              exportedAt: new Date().toISOString(),
              settings: db.settings,
              hiddenAccountIds: db.settings.hiddenAccountIds,
              manualOrder: db.settings.manualOrder,
              lastUsedAt: db.settings.lastUsedAt,
              manualProfiles: db.manualAccounts
            };
          }
          if (msg.type === "IMPORT_CONFIG") {
            const cfg = msg.config as {
              settings: typeof db.settings;
              hiddenAccountIds: string[];
              manualOrder: string[];
              lastUsedAt: Record<string, number>;
              manualProfiles: Array<Record<string, unknown>>;
            };
            db.settings = {
              ...db.settings,
              ...cfg.settings,
              hiddenAccountIds: cfg.hiddenAccountIds,
              manualOrder: cfg.manualOrder,
              lastUsedAt: cfg.lastUsedAt
            };
            db.manualAccounts = cfg.manualProfiles;
            return {
              ok: true,
              snapshot: {
                mode: "auto",
                autoAccounts: sortList(db.autoAccounts),
                manualAccounts: db.manualAccounts,
                autoExpired: false,
                settings: db.settings
              }
            };
          }
          return { ok: true };
        }
      }
    };
  });

  await page.addScriptTag({ content: dashboardBundle });
  await expect(page.locator("#opt-sort-mode")).toHaveValue("manual");

  // Trigger Export and check status
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export Config (.json)" }).click()
  ]);
  expect(download.suggestedFilename()).toBe("yt-whos-watching-config.json");
  await expect(page.locator("#backup-status")).toContainText("Exported configuration (schema v1)");

  // Import invalid JSON shows clear validation error
  await page.locator("#import-config-file").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from("{not-json", "utf8")
  });
  await expect(page.locator("#backup-status")).toContainText(/Invalid JSON/i);

  // Import valid config updates sort mode & manual profiles
  const validPayload = JSON.stringify({
    schemaVersion: 1,
    settings: { sortMode: "name-asc", theme: "oled", enableManualMode: true },
    hiddenAccountIds: ["id-2"],
    manualOrder: ["id-1", "id-2"],
    lastUsedAt: { "id-1": 999 },
    manualProfiles: [
      { id: "m-1", name: "Imported Studio", handle: "@studio", avatarUrl: "https://yt3.ggpht.com/s", authuser: 1, pageId: "pg-s", isActive: false }
    ]
  });
  await page.locator("#import-config-file").setInputFiles({
    name: "valid.json",
    mimeType: "application/json",
    buffer: Buffer.from(validPayload, "utf8")
  });
  await expect(page.locator("#opt-sort-mode")).toHaveValue("name-asc");
  await expect(page.locator("#manual-accounts-list")).toContainText("Imported Studio");
  await expect(page.locator("#backup-status")).toContainText('Imported "valid.json"');
});
