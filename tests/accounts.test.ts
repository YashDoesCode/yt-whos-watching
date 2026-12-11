import assert from "node:assert/strict";
import test from "node:test";
import { parseAccountMenuPayload } from "../src/shared/accounts.ts";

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
