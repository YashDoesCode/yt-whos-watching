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
    bypassTabs
  });
  assert.equal(first.show, true);

  const manualReload = evaluateNavigationPrompt({
    tabId: 10,
    frameId: 0,
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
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
    bypassTabs,
    now: 10_000
  });
  assert.equal(laterManualReload.show, true);
});

test("ignores auth intermediate routes (/signin, /channel_switcher)", () => {
  const bypassTabs = new Map<number, number>();
  assert.equal(
    evaluateNavigationPrompt({
      tabId: 30,
      frameId: 0,
      url: "https://www.youtube.com/signin?next=/",
      bypassTabs
    }).show,
    false
  );
  assert.equal(
    evaluateNavigationPrompt({
      tabId: 31,
      frameId: 0,
      url: "https://www.youtube.com/channel_switcher",
      bypassTabs
    }).show,
    false
  );
});

test("respects ExtensionSettings (enabled, promptOnReload, promptOnVideoOnly)", () => {
  const bypassTabs = new Map<number, number>();
  assert.equal(
    evaluateNavigationPrompt({
      tabId: 40,
      frameId: 0,
      url: "https://www.youtube.com/",
      bypassTabs,
      settings: { ...DEFAULT_SETTINGS, enabled: false }
    }).show,
    false
  );

  assert.equal(
    evaluateNavigationPrompt({
      tabId: 41,
      frameId: 0,
      url: "https://www.youtube.com/watch?v=abc",
      bypassTabs,
      navigationType: "reload",
      settings: { ...DEFAULT_SETTINGS, promptOnReload: false }
    }).show,
    false
  );

  assert.equal(
    evaluateNavigationPrompt({
      tabId: 42,
      frameId: 0,
      url: "https://www.youtube.com/",
      bypassTabs,
      settings: { ...DEFAULT_SETTINGS, promptOnVideoOnly: true }
    }).show,
    false
  );

  assert.equal(
    evaluateNavigationPrompt({
      tabId: 43,
      frameId: 0,
      url: "https://www.youtube.com/watch?v=abc",
      bypassTabs,
      settings: { ...DEFAULT_SETTINGS, promptOnVideoOnly: true }
    }).show,
    true
  );
});
