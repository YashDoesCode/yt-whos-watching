import assert from "node:assert/strict";
import test from "node:test";
import { buildSwitchUrl, isAuthIntermediateUrl, isVideoUrl, isYouTubeMainUrl } from "../src/shared/url.ts";
import type { AccountProfile } from "../src/shared/types.ts";

test("isYouTubeMainUrl accepts www and m youtube.com only", () => {
  assert.equal(isYouTubeMainUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), true);
  assert.equal(isYouTubeMainUrl("https://m.youtube.com/"), true);
  assert.equal(isYouTubeMainUrl("https://evil.example.com/?next=https://www.youtube.com"), false);
  assert.equal(isYouTubeMainUrl("javascript:alert(1)"), false);
});

test("isVideoUrl detects watch, shorts, and live URLs", () => {
  assert.equal(isVideoUrl("https://www.youtube.com/watch?v=abc123&t=42s"), true);
  assert.equal(isVideoUrl("https://www.youtube.com/shorts/xyz789"), true);
  assert.equal(isVideoUrl("https://www.youtube.com/live/stream1"), true);
  assert.equal(isVideoUrl("https://www.youtube.com/"), false);
  assert.equal(isVideoUrl("https://www.youtube.com/feed/subscriptions"), false);
});

test("isAuthIntermediateUrl detects /signin and /channel_switcher", () => {
  assert.equal(isAuthIntermediateUrl("https://www.youtube.com/signin?next=/"), true);
  assert.equal(isAuthIntermediateUrl("https://www.youtube.com/channel_switcher"), true);
  assert.equal(isAuthIntermediateUrl("https://www.youtube.com/watch?v=abc"), false);
});

test("buildSwitchUrl preserves v=, t=, and list= for Brand Account channel", () => {
  const brandAccount: AccountProfile = {
    id: "0:123456:Brand",
    name: "Brand Channel",
    handle: "@brand",
    avatarUrl: "",
    authuser: 0,
    pageId: "123456789012345",
    isActive: false
  };
  const target = "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&t=42s";
  const result = new URL(buildSwitchUrl(target, brandAccount));

  assert.equal(result.origin, "https://www.youtube.com");
  assert.equal(result.pathname, "/signin");
  assert.equal(result.searchParams.get("action_handle_signin"), "true");
  assert.equal(result.searchParams.get("authuser"), "0");
  assert.equal(result.searchParams.get("pageid"), "123456789012345");
  assert.equal(result.searchParams.get("feature"), "masthead_switcher");
  assert.equal(result.searchParams.get("skip_identity_prompt"), "true");
  assert.equal(result.searchParams.get("next"), target);
});

test("buildSwitchUrl sets pageid=none for primary channel and supports authuser=1", () => {
  const primaryAccount: AccountProfile = {
    id: "1:primary:Main",
    name: "Main",
    handle: "@main",
    avatarUrl: "",
    authuser: 1,
    pageId: null,
    isActive: false
  };
  const target = "https://www.youtube.com/watch?v=abc&t=99s";
  const result = new URL(buildSwitchUrl(target, primaryAccount));

  assert.equal(result.searchParams.get("authuser"), "1");
  assert.equal(result.searchParams.get("app"), "desktop");
  assert.equal(result.searchParams.get("pageid"), "none");
  assert.equal(result.searchParams.get("next"), target);
});

test("buildSwitchUrl preserves inner /signin and single-encoded next on accounts.google.com continue URLs", () => {
  const target = "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s";
  const url = buildSwitchUrl(target, {
    id: "1:primary:Second",
    name: "Second",
    handle: "@second",
    avatarUrl: "",
    authuser: 1,
    pageId: null,
    isActive: false,
    rawSwitchUrl:
      "https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26authuser%3D1%26next%3D%252F&service=youtube"
  });

  const outer = new URL(url);
  assert.equal(outer.origin, "https://accounts.google.com");
  const inner = new URL(outer.searchParams.get("continue") ?? "");
  assert.equal(inner.pathname, "/signin");
  assert.equal(inner.searchParams.get("action_handle_signin"), "true");
  assert.equal(inner.searchParams.get("next"), target);
});

test("buildSwitchUrl preserves target URL in AccountChooser continue parameter", () => {
  const addAccount: AccountProfile = {
    id: "__add_account__",
    name: "Add account",
    handle: "",
    avatarUrl: "",
    authuser: 0,
    pageId: null,
    isActive: false,
    isAddAccount: true
  };
  const target = "https://www.youtube.com/watch?v=abc&t=12s";
  const result = new URL(buildSwitchUrl(target, addAccount));

  assert.equal(result.origin, "https://accounts.google.com");
  assert.equal(result.pathname, "/AccountChooser");
  assert.equal(result.searchParams.get("uilel"), "3");
  const cont = new URL(result.searchParams.get("continue") ?? "");
  assert.equal(cont.searchParams.get("next"), target);
});

test("buildSwitchUrl uses validated rawSwitchUrl and rejects untrusted origins", () => {
  const target = "https://www.youtube.com/watch?v=abc&t=77s";
  const trusted = buildSwitchUrl(target, {
    id: "0:pg-1:Brand",
    name: "Brand",
    handle: "@brand",
    avatarUrl: "",
    authuser: 0,
    pageId: "pg-1",
    isActive: false,
    rawSwitchUrl: "https://www.youtube.com/signin?action_handle_signin=true&authuser=0&pageid=pg-1&next=%2F"
  });
  const parsedTrusted = new URL(trusted);
  assert.equal(parsedTrusted.origin, "https://www.youtube.com");
  assert.equal(parsedTrusted.searchParams.get("pageid"), "pg-1");
  assert.equal(parsedTrusted.searchParams.get("next"), target);

  const untrusted = buildSwitchUrl(target, {
    id: "0:pg-2:Evil",
    name: "Evil",
    handle: "@evil",
    avatarUrl: "",
    authuser: 0,
    pageId: "pg-2",
    isActive: false,
    rawSwitchUrl: "https://evil.example.com/phish?next=https://www.youtube.com/"
  });
  assert.equal(new URL(untrusted).origin, "https://www.youtube.com");
});
