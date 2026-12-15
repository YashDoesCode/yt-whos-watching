import assert from "node:assert/strict";
import test from "node:test";
import { exportConfig, parseAndValidateConfig } from "../src/shared/config.ts";
import { DEFAULT_SETTINGS, type ProfilesSnapshot } from "../src/shared/types.ts";

test("exportConfig and parseAndValidateConfig perform schema v1 round-trip without credentials", () => {
  const snapshot: ProfilesSnapshot = {
    mode: "auto",
    autoAccounts: [
      {
        id: "0:pg-1:Main",
        name: "Main",
        handle: "@main",
        avatarUrl: "https://yt3.ggpht.com/avatar1",
        authuser: 0,
        pageId: "pg-1",
        isActive: true
      }
    ],
    manualAccounts: [
      {
        id: "manual:1:pg-2:Work",
        name: "Work",
        handle: "@work",
        avatarUrl: "https://yt3.ggpht.com/work",
        authuser: 1,
        pageId: "pg-2",
        isActive: false,
        source: "manual"
      }
    ],
    autoExpired: false,
    settings: {
      ...DEFAULT_SETTINGS,
      theme: "oled",
      sortMode: "last-used",
      hiddenAccountIds: ["0:pg-9:Hidden"],
      manualOrder: ["0:pg-1:Main", "manual:1:pg-2:Work"],
      lastUsedAt: { "0:pg-1:Main": 1700000123 }
    }
  };

  const exported = exportConfig(snapshot, "2026-12-16T00:00:00.000Z");
  const json = JSON.stringify(exported);
  assert.ok(!json.includes("SAPISID"));
  assert.ok(!json.includes("cookie"));

  const parsed = parseAndValidateConfig(json);
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.settings.theme, "oled");
  assert.equal(parsed.settings.sortMode, "last-used");
  assert.deepEqual(parsed.hiddenAccountIds, ["0:pg-9:Hidden"]);
  assert.deepEqual(parsed.manualOrder, ["0:pg-1:Main", "manual:1:pg-2:Work"]);
  assert.deepEqual(parsed.lastUsedAt, { "0:pg-1:Main": 1700000123 });
  assert.equal(parsed.manualProfiles.length, 1);
  assert.equal(parsed.manualProfiles[0]?.avatarUrl, "https://yt3.ggpht.com/work");
});

test("parseAndValidateConfig rejects malformed JSON, wrong schemaVersion, and unsafe avatar URLs", () => {
  assert.throws(() => parseAndValidateConfig("{bad json"), /Invalid JSON/);

  assert.throws(
    () => parseAndValidateConfig(JSON.stringify({ schemaVersion: 99, settings: {} })),
    /schemaVersion/i
  );

  assert.throws(
    () =>
      parseAndValidateConfig(
        JSON.stringify({
          schemaVersion: 1,
          manualProfiles: [
            {
              id: "m-1",
              name: "Bad",
              authuser: 0,
              pageId: null,
              avatarUrl: "http://insecure.example.com/pic.jpg"
            }
          ]
        })
      ),
    /safe HTTPS URL/i
  );

  assert.throws(
    () =>
      parseAndValidateConfig(
        JSON.stringify({
          schemaVersion: 1,
          manualProfiles: [
            {
              id: "m-2",
              name: "XSS",
              authuser: 0,
              pageId: null,
              avatarUrl: "javascript:alert(1)"
            }
          ]
        })
      ),
    /safe HTTPS URL/i
  );
});
