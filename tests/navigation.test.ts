import assert from "node:assert/strict";
import test from "node:test";
import { evaluateNavigationPrompt } from "../src/shared/navigation.ts";
import { DEFAULT_SETTINGS } from "../src/shared/types.ts";

test("prompts on first top-level youtube.com load in a new tab, not on subsequent in-tab nav", () => {
  const seenTabs = new Set<number>();
  const bypassTabs = new Map<number, number>();

  const first = evaluateNavigationPrompt({
    tabId: 10,
    frameId: 0,
    url: "https://www.youtube.com/",
    settings: DEFAULT_SETTINGS,
    seenTabs,
    bypassTabs
  });
  assert.equal(first.show, true);
  assert.equal(seenTabs.has(10), true);

  const second = evaluateNavigationPrompt({
    tabId: 10,
    frameId: 0,
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    settings: DEFAULT_SETTINGS,
    seenTabs,
    bypassTabs
  });
  assert.equal(second.show, false);
});

test("ignores YouTube iframes embedded on other sites (frameId !== 0)", () => {
  const seenTabs = new Set<number>();
  const bypassTabs = new Map<number, number>();

  const res = evaluateNavigationPrompt({
    tabId: 11,
    frameId: 42,
    url: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    settings: DEFAULT_SETTINGS,
    seenTabs,
    bypassTabs
  });
  assert.equal(res.show, false);
  assert.equal(seenTabs.has(11), false);
});

test("one-time bypass token suppresses prompt after account switch and is consumed", () => {
  const seenTabs = new Set<number>();
  const bypassTabs = new Map<number, number>([[25, 1_000]]);

  const postSwitch = evaluateNavigationPrompt({
    tabId: 25,
    frameId: 0,
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
    settings: DEFAULT_SETTINGS,
    seenTabs,
    bypassTabs,
    now: 2_500
  });
  assert.equal(postSwitch.show, false);
  assert.equal(postSwitch.consumedBypass, true);
  assert.equal(bypassTabs.has(25), false);
});

test("respects enabled=false and videoLinksOnly=true settings", () => {
  const seenTabs = new Set<number>();
  const bypassTabs = new Map<number, number>();

  const disabled = evaluateNavigationPrompt({
    tabId: 30,
    frameId: 0,
    url: "https://www.youtube.com/watch?v=abc",
    settings: { enabled: false, videoLinksOnly: false },
    seenTabs,
    bypassTabs
  });
  assert.equal(disabled.show, false);

  const homeWithVideoOnly = evaluateNavigationPrompt({
    tabId: 31,
    frameId: 0,
    url: "https://www.youtube.com/",
    settings: { enabled: true, videoLinksOnly: true },
    seenTabs,
    bypassTabs
  });
  assert.equal(homeWithVideoOnly.show, false);

  const watchWithVideoOnly = evaluateNavigationPrompt({
    tabId: 32,
    frameId: 0,
    url: "https://www.youtube.com/watch?v=abc&t=10s",
    settings: { enabled: true, videoLinksOnly: true },
    seenTabs,
    bypassTabs
  });
  assert.equal(watchWithVideoOnly.show, true);
});
