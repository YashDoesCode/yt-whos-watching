import assert from "node:assert/strict";
import test from "node:test";
import {
  computeSapisidHash,
  diffCachedWithLiveAccounts,
  extractSapisidFromCookie,
  mergeAccountLists,
  parseAccountMenuPayload,
  parseAccountSwitcherText,
  parseChannelSwitcherHtml,
  parseGoogleListAccounts,
  sanitizeAvatarUrl,
  sortAccounts,
  stripXssiPrefix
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

test("stripXssiPrefix removes )]}' guard prefix", () => {
  assert.equal(stripXssiPrefix(")]}'\n{\"ok\":true}"), "{\"ok\":true}");
  assert.equal(stripXssiPrefix("  )]}'{\"ok\":true}"), "{\"ok\":true}");
  assert.equal(stripXssiPrefix("{\"ok\":true}"), "{\"ok\":true}");
});

test("parseAccountSwitcherText parses XSSI-prefixed getAccountSwitcherEndpoint response", () => {
  const raw = `)]}'\n${JSON.stringify({
    responseContext: { mainAppWebResponseContext: { loggedOut: false } },
    actions: [
      {
        accountItemSectionRenderer: {
          header: {
            googleAccountHeaderRenderer: { email: { simpleText: "user@example.com" } }
          },
          contents: [
            {
              accountItemRenderer: {
                accountName: { simpleText: "Primary Channel" },
                channelHandle: { simpleText: "@primary" },
                isSelected: true,
                serviceEndpoint: { url: "/signin?authuser=0" }
              }
            },
            {
              accountItemRenderer: {
                accountName: { simpleText: "Brand Studio" },
                channelHandle: { simpleText: "@brand" },
                isSelected: false,
                serviceEndpoint: { url: "/signin?authuser=0&pageid=pg-brand-1" }
              }
            }
          ]
        }
      }
    ]
  })}`;

  const result = parseAccountSwitcherText(raw);
  assert.equal(result.loggedIn, true);
  assert.equal(result.accounts.length, 2);
  assert.equal(result.accounts[0]?.email, "user@example.com");
  assert.equal(result.accounts[1]?.pageId, "pg-brand-1");
});

test("parseGoogleListAccounts extracts valid Google accounts, uses entry[7], and skips explicitly signed-out entries", () => {
  const raw = `)]}'\n${JSON.stringify([
    "gaia.l.a.r",
    [
      ["gaia.l.a", 1, "Alice", "alice@example.com", "//lh3.googleusercontent.com/a", 1, 1, 0, null, 0, 1],
      ["gaia.l.a", 1, "Signed Out", "out@example.com", "//lh3.googleusercontent.com/b", 1, 1, 1, null, 0, 0],
      ["gaia.l.a", 1, "Bob", "bob@example.com", "https://lh3.googleusercontent.com/c", 1, 1, 2, null, 1, 1]
    ]
  ])}`;

  const accounts = parseGoogleListAccounts(raw);
  assert.equal(accounts.length, 2);
  assert.equal(accounts[0]?.authuser, 0);
  assert.equal(accounts[0]?.avatarUrl, "https://lh3.googleusercontent.com/a");
  assert.equal(accounts[1]?.authuser, 2);
  assert.equal(accounts[1]?.email, "bob@example.com");
});

test("mergeAccountLists enriches YouTube channels and appends unrepresented Google accounts", () => {
  const yt = [
    {
      id: "0:primary:Primary",
      name: "Primary",
      handle: "@primary",
      avatarUrl: "",
      authuser: 0,
      pageId: null,
      isActive: true,
      source: "auto" as const
    }
  ];
  const google = [
    {
      id: "0:primary:Alice",
      name: "Alice",
      email: "alice@example.com",
      handle: "alice@example.com",
      avatarUrl: "https://lh3.googleusercontent.com/a",
      authuser: 0,
      pageId: null,
      isActive: false,
      source: "auto" as const
    },
    {
      id: "1:primary:Bob",
      name: "Bob",
      email: "bob@example.com",
      handle: "bob@example.com",
      avatarUrl: "https://lh3.googleusercontent.com/b",
      authuser: 1,
      pageId: null,
      isActive: false,
      source: "auto" as const
    }
  ];

  const merged = mergeAccountLists(yt, google);
  assert.equal(merged.length, 2);
  assert.equal(merged[0]?.email, "alice@example.com");
  assert.equal(merged[0]?.avatarUrl, "https://lh3.googleusercontent.com/a");
  assert.equal(merged[1]?.authuser, 1);
  assert.equal(merged[1]?.name, "Bob");
});

test("sanitizeAvatarUrl allows https URLs and rejects http/javascript/data URLs", () => {
  assert.equal(sanitizeAvatarUrl("https://yt3.ggpht.com/avatar.jpg"), "https://yt3.ggpht.com/avatar.jpg");
  assert.equal(sanitizeAvatarUrl("//yt3.ggpht.com/avatar.jpg"), "https://yt3.ggpht.com/avatar.jpg");
  assert.equal(sanitizeAvatarUrl("http://yt3.ggpht.com/avatar.jpg"), "");
  assert.equal(sanitizeAvatarUrl("javascript:alert(1)"), "");
  assert.equal(sanitizeAvatarUrl("data:image/svg+xml,<svg/>"), "");
});

test("parseChannelSwitcherHtml extracts 2 Google emails and 3 Brand Accounts from ytInitialData", () => {
  const ytInitialData = {
    contents: {
      twoColumnBrowseResultsRenderer: {
        tabs: [
          {
            tabRenderer: {
              content: {
                sectionListRenderer: {
                  contents: [
                    {
                      accountItemSectionRenderer: {
                        header: { googleAccountHeaderRenderer: { email: { simpleText: "first@example.com" } } },
                        contents: [
                          {
                            accountItemRenderer: {
                              accountName: { simpleText: "Brand One" },
                              channelHandle: { simpleText: "@brand1" },
                              isSelected: true,
                              serviceEndpoint: {
                                selectActiveIdentityEndpoint: {
                                  supportedTokens: [
                                    { datasyncIdToken: { datasyncIdToken: "pg-b1||gaia-1" } },
                                    { accountSigninToken: { signinUrl: "/signin?authuser=0\u0026pageid=pg-b1" } }
                                  ]
                                }
                              }
                            }
                          },
                          {
                            accountItemRenderer: {
                              accountName: { simpleText: "Brand Two" },
                              channelHandle: { simpleText: "@brand2" },
                              isSelected: false,
                              serviceEndpoint: {
                                selectActiveIdentityEndpoint: {
                                  supportedTokens: [
                                    { datasyncIdToken: { datasyncIdToken: "pg-b2||gaia-1" } }
                                  ]
                                }
                              }
                            }
                          },
                          {
                            accountItemRenderer: {
                              accountName: { simpleText: "Brand Three" },
                              channelHandle: { simpleText: "@brand3" },
                              isSelected: false,
                              serviceEndpoint: {
                                selectActiveIdentityEndpoint: {
                                  supportedTokens: [
                                    { datasyncIdToken: { datasyncIdToken: "pg-b3||gaia-1" } }
                                  ]
                                }
                              }
                            }
                          }
                        ]
                      }
                    },
                    {
                      accountItemSectionRenderer: {
                        header: { accountItemSectionHeaderRenderer: { title: { simpleText: "second@example.com" } } },
                        contents: [
                          {
                            channelSwitcherItemRenderer: {
                              accountName: { simpleText: "Second Personal" },
                              isSelected: false,
                              serviceEndpoint: {
                                selectActiveIdentityEndpoint: {
                                  supportedTokens: [
                                    { accountSigninToken: { signinUrl: "/signin%3Fauthuser=1%26next=%2F" } }
                                  ]
                                }
                              }
                            }
                          }
                        ]
                      }
                    }
                  ]
                }
              }
            }
          }
        ]
      }
    }
  };
  const html = `<html><script>var ytInitialData = ${JSON.stringify(ytInitialData)};</script></html>`;
  const parsed = parseChannelSwitcherHtml(html);

  assert.equal(parsed.loggedIn, true);
  assert.equal(parsed.accounts.length, 4);
  assert.equal(parsed.accounts[0]?.email, "first@example.com");
  assert.equal(parsed.accounts[0]?.pageId, "pg-b1");
  assert.ok(parsed.accounts[0]?.rawSwitchUrl?.includes("pageid=pg-b1"));
  assert.equal(parsed.accounts[1]?.pageId, "pg-b2");
  assert.equal(parsed.accounts[2]?.pageId, "pg-b3");
  assert.equal(parsed.accounts[3]?.email, "second@example.com");
  assert.equal(parsed.accounts[3]?.authuser, 1);
});

test("activeHeaderFallback deduplicates against matching Brand Account without creating duplicate card", () => {
  const payload = {
    actions: [
      {
        accountItemRenderer: {
          accountName: { simpleText: "Studio" },
          channelHandle: { simpleText: "@studio" },
          isSelected: false,
          serviceEndpoint: { url: "/signin?authuser=0&pageid=pg-studio" }
        }
      },
      {
        activeAccountHeaderRenderer: {
          accountName: { simpleText: "Studio" },
          channelHandle: { simpleText: "@studio" },
          email: { simpleText: "owner@example.com" }
        }
      }
    ]
  };
  const parsed = parseAccountMenuPayload(payload);
  assert.equal(parsed.accounts.length, 1);
  assert.equal(parsed.accounts[0]?.pageId, "pg-studio");
  assert.equal(parsed.accounts[0]?.isActive, true);
  assert.equal(parsed.accounts[0]?.email, "owner@example.com");
});

test("parseChannelSwitcherHtml parses hex-escaped ytInitialData, channelListItemRenderer, and urlEndpoint.url", () => {
  const payload = {
    contents: {
      channelSwitcherSectionRenderer: {
        email: { simpleText: "hex@example.com" },
        contents: [
          {
            channelListItemRenderer: {
              title: { simpleText: "Hex Channel" },
              handle: { simpleText: "@hex" },
              isSelected: true,
              navigationEndpoint: {
                urlEndpoint: {
                  url: "/signin?action_handle_signin=true&authuser=0&pageid=pg-hex"
                }
              }
            }
          }
        ]
      }
    }
  };
  const hexEncoded = JSON.stringify(payload).replace(/"/g, '\\"').replace(/\{/g, "\\x7b").replace(/\}/g, "\\x7d");
  const html = `<html><script>var ytInitialData = '${hexEncoded}';</script></html>`;
  const parsed = parseChannelSwitcherHtml(html, 0);

  assert.equal(parsed.loggedIn, true);
  assert.equal(parsed.accounts.length, 1);
  assert.equal(parsed.accounts[0]?.name, "Hex Channel");
  assert.equal(parsed.accounts[0]?.pageId, "pg-hex");
  assert.ok(parsed.accounts[0]?.rawSwitchUrl?.includes("pageid=pg-hex"));
});

test("mergeAccountLists never lets a 1-account isFallback overwrite a multi-account list", () => {
  const multi = [
    { id: "0:primary:A", name: "A", handle: "@a", avatarUrl: "", authuser: 0, pageId: null, isActive: false, source: "auto" as const },
    { id: "0:pg-b:B", name: "B", handle: "@b", avatarUrl: "", authuser: 0, pageId: "pg-b", isActive: false, source: "auto" as const }
  ];
  const fallbackOnly = [
    { id: "0:primary:B", name: "B", handle: "@b", avatarUrl: "", authuser: 0, pageId: null, isActive: true, isFallback: true, source: "auto" as const }
  ];
  const merged = mergeAccountLists(multi, fallbackOnly);
  assert.equal(merged.length, 2);
  assert.equal(merged[1]?.isActive, true);
});

test("diffCachedWithLiveAccounts marks missing accounts signedOut in-place on definitive live check", () => {
  const cached = [
    { id: "0:pg-1:One", name: "One", handle: "@one", avatarUrl: "https://yt3.ggpht.com/1", authuser: 0, pageId: "pg-1", isActive: true, source: "auto" as const },
    { id: "1:primary:Two", name: "Two", email: "two@example.com", handle: "@two", avatarUrl: "https://yt3.ggpht.com/2", authuser: 1, pageId: null, isActive: false, source: "auto" as const }
  ];
  const live = [
    { id: "0:pg-1:One", name: "One Updated", handle: "@one", avatarUrl: "", authuser: 0, pageId: "pg-1", isActive: true, source: "auto" as const },
    { id: "0:pg-3:Three", name: "Three", handle: "@three", avatarUrl: "", authuser: 0, pageId: "pg-3", isActive: false, source: "auto" as const }
  ];

  const diffed = diffCachedWithLiveAccounts(cached, live, { definitiveLiveCheck: true });
  assert.equal(diffed.length, 3);
  assert.equal(diffed[0]?.name, "One Updated");
  assert.equal(diffed[0]?.avatarUrl, "https://yt3.ggpht.com/1");
  assert.equal(diffed[0]?.signedOut, false);
  assert.equal(diffed[1]?.name, "Two");
  assert.equal(diffed[1]?.isActive, false);
  assert.equal(diffed[1]?.signedOut, true);
  assert.equal(diffed[2]?.name, "Three");
  assert.equal(diffed[2]?.signedOut, false);
});

test("diffCachedWithLiveAccounts marks all cached accounts signedOut when definitive check returns empty", () => {
  const cached = [
    { id: "0:pg-1:One", name: "One", handle: "@one", avatarUrl: "", authuser: 0, pageId: "pg-1", isActive: true, source: "auto" as const }
  ];
  const signedOut = diffCachedWithLiveAccounts(cached, [], { definitiveLiveCheck: true });
  assert.equal(signedOut.length, 1);
  assert.equal(signedOut[0]?.signedOut, true);
  assert.equal(signedOut[0]?.isActive, false);

  const transient = diffCachedWithLiveAccounts(cached, [], { definitiveLiveCheck: false });
  assert.equal(transient.length, 1);
  assert.equal(transient[0]?.signedOut, undefined);
});

test("diffCachedWithLiveAccounts excludes hidden accounts from active tracking and preserves them in cache", () => {
  const cached = [
    { id: "0:pg-1:One", name: "One", handle: "@one", avatarUrl: "", authuser: 0, pageId: "pg-1", isActive: true, source: "auto" as const },
    { id: "0:pg-2:Two", name: "Two", handle: "@two", avatarUrl: "", authuser: 0, pageId: "pg-2", isActive: false, source: "auto" as const }
  ];
  const live = [
    { id: "0:pg-1:One", name: "One Updated", handle: "@one", avatarUrl: "https://yt3.ggpht.com/1", authuser: 0, pageId: "pg-1", isActive: true, source: "auto" as const },
    { id: "0:pg-2:Two", name: "Two Live", handle: "@two", avatarUrl: "https://yt3.ggpht.com/2", authuser: 0, pageId: "pg-2", isActive: false, source: "auto" as const }
  ];
  const hiddenIds = new Set(["0:pg-2:Two"]);

  // Hidden account is NOT updated from live and NOT duplicated
  const diffed = diffCachedWithLiveAccounts(cached, live, { definitiveLiveCheck: true, hiddenIds });
  assert.equal(diffed.length, 2);
  assert.equal(diffed[0]?.name, "One Updated");
  assert.equal(diffed[0]?.signedOut, false);
  assert.equal(diffed[1]?.name, "Two");
  assert.equal(diffed[1]?.avatarUrl, "");
  assert.equal(diffed[1]?.signedOut, undefined);

  // Even if live check returns empty, hidden account is skipped and not marked signedOut
  const whenEmpty = diffCachedWithLiveAccounts(cached, [], { definitiveLiveCheck: true, hiddenIds });
  assert.equal(whenEmpty[0]?.signedOut, true);
  assert.equal(whenEmpty[1]?.signedOut, undefined);
});

test("sortAccounts supports name-asc, name-desc, last-used, and manual order with new accounts appended", () => {
  const list = [
    { id: "id-c", name: "Charlie", handle: "@c", avatarUrl: "", authuser: 0, pageId: "pg-c", isActive: false },
    { id: "id-a", name: "alpha", handle: "@a", avatarUrl: "", authuser: 0, pageId: "pg-a", isActive: true },
    { id: "id-b", name: "Bravo", handle: "@b", avatarUrl: "", authuser: 0, pageId: "pg-b", isActive: false },
    { id: "id-d", name: "Delta", handle: "@d", avatarUrl: "", authuser: 0, pageId: "pg-d", isActive: false }
  ];

  assert.deepEqual(
    sortAccounts(list, "name-asc").map((a) => a.id),
    ["id-a", "id-b", "id-c", "id-d"]
  );
  assert.deepEqual(
    sortAccounts(list, "name-desc").map((a) => a.id),
    ["id-d", "id-c", "id-b", "id-a"]
  );

  const lastUsedAt = { "id-b": 5000, "id-d": 2000 };
  assert.deepEqual(
    sortAccounts(list, "last-used", [], lastUsedAt).map((a) => a.id),
    ["id-b", "id-d", "id-c", "id-a"]
  );

  // Manual order places ranked items first, appending unranked items (id-c, id-d) stably in original order
  assert.deepEqual(
    sortAccounts(list, "manual", ["id-b", "id-a"]).map((a) => a.id),
    ["id-b", "id-a", "id-c", "id-d"]
  );
});
