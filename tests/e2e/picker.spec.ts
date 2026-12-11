import { expect, test } from "@playwright/test";
import { build } from "esbuild";

let harnessBundle = "";

test.beforeAll(async () => {
  const result = await build({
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
  });
  harnessBundle = result.outputFiles[0]?.text ?? "";
});

const MOCK_ACCOUNTS = [
  { id: "0:primary:One", name: "Channel One", handle: "@one", avatarUrl: "", authuser: 0, pageId: null, isActive: true },
  { id: "0:pg-2:Two", name: "Channel Two", handle: "@two", avatarUrl: "", authuser: 0, pageId: "pg-2", isActive: false },
  { id: "0:pg-3:Three", name: "Channel Three", handle: "@three", avatarUrl: "", authuser: 0, pageId: "pg-3", isActive: false },
  { id: "0:pg-4:Four", name: "Channel Four", handle: "@four", avatarUrl: "", authuser: 0, pageId: "pg-4", isActive: false },
  { id: "0:pg-5:Five", name: "Channel Five", handle: "@five", avatarUrl: "", authuser: 0, pageId: "pg-5", isActive: false },
  { id: "0:pg-6:Six", name: "Channel Six", handle: "@six", avatarUrl: "", authuser: 0, pageId: "pg-6", isActive: false },
  { id: "0:pg-7:Seven", name: "Channel Seven", handle: "@seven", avatarUrl: "", authuser: 0, pageId: "pg-7", isActive: false }
];

async function mountPicker(page: import("@playwright/test").Page, targetUrl = "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&t=42s") {
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: harnessBundle });
  await page.evaluate(
    ({ accounts, url }) => {
      const state = { dismissed: false, switchedTo: null as string | null, settingsOpened: false };
      (window as unknown as { __testState: typeof state }).__testState = state;
      const Overlay = (window as unknown as { __PickerOverlay: new (cb: Record<string, unknown>) => { mount: (a: unknown[]) => void } }).__PickerOverlay;
      const buildSwitchUrl = (window as unknown as { __buildSwitchUrl: (u: string, a: unknown) => string }).__buildSwitchUrl;
      const overlay = new Overlay({
        shadowMode: "open",
        onDismiss: () => {
          state.dismissed = true;
        },
        onOpenSettings: () => {
          state.settingsOpened = true;
        },
        onSelect: (acc: unknown) => {
          state.switchedTo = buildSwitchUrl(url, acc);
        }
      });
      overlay.mount(accounts);
    },
    { accounts: MOCK_ACCOUNTS, url: targetUrl }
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

test("keyboard navigation moves across profiles, Continue pill, and gear button", async ({ page }) => {
  await mountPicker(page);
  const options = page.getByRole("option");

  await page.keyboard.press("ArrowRight");
  await expect(options.nth(1)).toHaveClass(/is-focused/);

  await page.keyboard.press("End");
  await expect(options.nth(7)).toHaveClass(/is-focused/);

  await page.keyboard.press("Home");
  await expect(options.nth(0)).toHaveClass(/is-focused/);

  await page.keyboard.press("ArrowLeft");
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
  await expect(page.locator(".status-note")).toContainText("Switching to Channel Three...");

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
  expect(transform).toBe("none");
});
