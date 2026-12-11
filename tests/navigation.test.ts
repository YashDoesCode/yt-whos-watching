import assert from "node:assert/strict";
import test from "node:test";
import { evaluateNavigationPrompt } from "../src/shared/navigation.ts";
import { DEFAULT_SETTINGS } from "../src/shared/types.ts";

test("prompts on new YouTube tab, direct video link, and manual tab reloads", () => {
  const bypassTabs = new Map<number, number>();

  const first = evaluateNavigationPrompt({
    tabId: 10,
    frameId: 0,
    url: "https://www.youtube.com/",
    settings: DEFAULT_SETTINGS,
    bypassTabs
  });
  assert.equal(first.show, true);

  const manualReload = evaluateNavigationPrompt({
    tabId: 10,
    frameId: 0,
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
    settings: DEFAULT_SETTINGS,
    bypassTabs
  });
  assert.equal(manualReload.show, true);
});

test("ignores YouTube iframes embedded on other sites (frameId !== 0)", () => {
  const bypassTabs = new Map<number, number>();

  const res = evaluateNavigationPrompt({
    tabId: 11,
    frameId: 42,
    url: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    settings: DEFAULT_SETTINGS,
    bypassTabs
  });
  assert.equal(res.show, false);
});

test("one-time bypass token suppresses post-switch reload and is consumed for future manual reloads", () => {
  const bypassTabs = new Map<number, number>([[25, 1_000]]);

  const postSwitch = evaluateNavigationPrompt({
    tabId: 25,
    frameId: 0,
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
    settings: DEFAULT_SETTINGS,
    bypassTabs,
    now: 2_500
  });
  assert.equal(postSwitch.show, false);
  assert.equal(postSwitch.consumedBypass, true);
  assert.equal(bypassTabs.has(25), false);

  const laterManualReload = evaluateNavigationPrompt({
    tabId: 25,
    frameId: 0,
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
    settings: DEFAULT_SETTINGS,
    bypassTabs,
    now: 10_000
  });
  assert.equal(laterManualReload.show, true);
});

test("respects enabled=false and videoLinksOnly=true settings", () => {
  const bypassTabs = new Map<number, number>();

  const disabled = evaluateNavigationPrompt({
    tabId: 30,
    frameId: 0,
    url: "https://www.youtube.com/watch?v=abc",
    settings: { enabled: false, videoLinksOnly: false },
    bypassTabs
  });
  assert.equal(disabled.show, false);

  const homeWithVideoOnly = evaluateNavigationPrompt({
    tabId: 31,
    frameId: 0,
    url: "https://www.youtube.com/",
    settings: { enabled: true, videoLinksOnly: true },
    bypassTabs
  });
  assert.equal(homeWithVideoOnly.show, false);

  const watchWithVideoOnly = evaluateNavigationPrompt({
    tabId: 32,
    frameId: 0,
    url: "https://www.youtube.com/watch?v=abc&t=10s",
    settings: { enabled: true, videoLinksOnly: true },
    bypassTabs
  });
  assert.equal(watchWithVideoOnly.show, true);
});
