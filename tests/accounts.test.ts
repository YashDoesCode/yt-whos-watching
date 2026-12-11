import assert from "node:assert/strict";
import test from "node:test";
import {
  computeSapisidHash,
  extractSapisidFromCookie,
  parseAccountMenuPayload
} from "../src/shared/accounts.ts";

test("extractSapisidFromCookie prefers SAPISID and falls back to __Secure-3PAPISID", () => {
  assert.equal(
    extractSapisidFromCookie("PREF=tz=Asia.Kolkata; __Secure-3PAPISID=fallback123; SAPISID=primary456"),
    "primary456"
  );
  assert.equal(
    extractSapisidFromCookie("PREF=tz=Asia.Kolkata; __Secure-3PAPISID=fallback123"),
    "fallback123"
  );
  assert.equal(extractSapisidFromCookie("PREF=tz=Asia.Kolkata"), null);
});

test("computeSapisidHash returns SAPISIDHASH <timestamp>_<40-hex-sha1>", async () => {
  const header = await computeSapisidHash("test-sapisid", "https://www.youtube.com", 1700000000);
  assert.match(header, /^SAPISIDHASH 1700000000_[0-9a-f]{40}$/);
  // Deterministic for fixed inputs
  const second = await computeSapisidHash("test-sapisid", "https://www.youtube.com", 1700000000);
  assert.equal(header, second);
});

test("parseAccountMenuPayload returns loggedIn=false when responseContext.loggedOut is true", () => {
  const payload = {
    responseContext: { mainAppWebResponseContext: { loggedOut: true } },
    actions: [
      {
        accountItemRenderer: {
          accountName: { simpleText: "Stale Channel" },
          isSelected: true
        }
      }
    ]
  };
  const result = parseAccountMenuPayload(payload);
  assert.equal(result.loggedIn, false);
  assert.deepEqual(result.accounts, []);
});

test("parseAccountMenuPayload filters disabled entries and extracts logged-in channels", () => {
  const payload = {
    responseContext: { mainAppWebResponseContext: { loggedOut: false } },
    items: [
      {
        accountItemRenderer: {
          accountName: { simpleText: "Active Channel" },
          channelHandle: { simpleText: "@active" },
          isSelected: true,
          serviceEndpoint: { url: "/signin?authuser=0&pageid=pg-1" }
        }
      },
      {
        accountItemRenderer: {
          accountName: { simpleText: "Disabled Channel" },
          isDisabled: true
        }
      }
    ]
  };
  const result = parseAccountMenuPayload(payload);
  assert.equal(result.loggedIn, true);
  assert.equal(result.accounts.length, 1);
  assert.equal(result.accounts[0]?.name, "Active Channel");
  assert.equal(result.accounts[0]?.pageId, "pg-1");
});
