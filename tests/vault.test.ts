import assert from "node:assert/strict";
import test from "node:test";
import { AUTO_TTL_MS, decryptVault, encryptVault, generateVaultKey } from "../src/shared/vault.ts";
import type { VaultPayload } from "../src/shared/types.ts";

const SAMPLE_PAYLOAD: VaultPayload = {
  mode: "auto",
  autoAccounts: [
    {
      id: "0:primary:Main",
      name: "Main",
      handle: "@main",
      avatarUrl: "",
      authuser: 0,
      pageId: null,
      isActive: true,
      source: "auto"
    }
  ],
  manualAccounts: [
    {
      id: "manual:1:pg-2:Work",
      name: "Work",
      handle: "@work",
      avatarUrl: "",
      authuser: 1,
      pageId: "pg-2",
      isActive: false,
      source: "manual"
    }
  ],
  autoUpdatedAt: 1_000_000
};

test("encryptVault and decryptVault perform AES-256-GCM round-trip with unique IVs", async () => {
  const key = await generateVaultKey();
  assert.equal(key.extractable, false);

  const enc1 = await encryptVault(SAMPLE_PAYLOAD, key, 1_000_000);
  const enc2 = await encryptVault(SAMPLE_PAYLOAD, key, 1_000_000);

  assert.notEqual(enc1.iv, enc2.iv);
  assert.notEqual(enc1.ciphertext, enc2.ciphertext);

  const dec = await decryptVault(enc1, key, 1_000_500);
  assert.equal(dec.autoExpired, false);
  assert.equal(dec.autoAccounts.length, 1);
  assert.equal(dec.manualAccounts.length, 1);
  assert.equal(dec.manualAccounts[0]?.name, "Work");
});

test("decryptVault detects tampered SHA-256 digest", async () => {
  const key = await generateVaultKey();
  const enc = await encryptVault(SAMPLE_PAYLOAD, key, 1_000_000);
  const tampered = { ...enc, sha256: "0".repeat(64) };

  await assert.rejects(() => decryptVault(tampered, key, 1_000_500), /integrity check failed/i);
});

test("decryptVault expires autoAccounts after 5-minute TTL while preserving manualAccounts", async () => {
  const key = await generateVaultKey();
  const enc = await encryptVault(SAMPLE_PAYLOAD, key, 1_000_000);

  const dec = await decryptVault(enc, key, 1_000_000 + AUTO_TTL_MS + 1);
  assert.equal(dec.autoExpired, true);
  assert.deepEqual(dec.autoAccounts, []);
  assert.equal(dec.manualAccounts.length, 1);
  assert.equal(dec.manualAccounts[0]?.name, "Work");
});
