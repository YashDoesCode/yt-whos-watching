import type { EncryptedVaultRecord, VaultPayload } from "./types.ts";

export const AUTO_REFRESH_MINUTES = 5;
export const AUTO_TTL_MS = AUTO_REFRESH_MINUTES * 60 * 1000;

const DB_NAME = "yt_ww_vault_keys";
const STORE_NAME = "keys";
const KEY_ID = "aes-gcm-master";

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function generateVaultKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false, // Non-extractable: raw key material can never be exported
    ["encrypt", "decrypt"]
  );
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Retrieves or creates the non-extractable AES-256-GCM CryptoKey stored strictly
 * in the extension background service worker's isolated IndexedDB.
 */
export async function getOrCreateVaultKey(): Promise<CryptoKey> {
  const db = await openKeyDb();
  const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(KEY_ID);
    req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
    req.onerror = () => reject(req.error);
  });
  if (existing) {
    db.close();
    return existing;
  }

  const key = await generateVaultKey();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(key, KEY_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return key;
}

export async function encryptVault(
  payload: VaultPayload,
  key: CryptoKey,
  now = Date.now(),
  ttlMs = AUTO_TTL_MS
): Promise<EncryptedVaultRecord> {
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(payload));
  const sha256 = await sha256Hex(plaintextBytes);
  const iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit random IV per write
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plaintextBytes)
  );

  return {
    v: 1,
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
    sha256,
    updatedAt: now,
    autoExpiresAt: payload.autoAccounts.length > 0 ? payload.autoUpdatedAt + ttlMs : 0
  };
}

export async function decryptVault(
  record: EncryptedVaultRecord,
  key: CryptoKey,
  now = Date.now()
): Promise<VaultPayload & { autoExpired: boolean }> {
  const iv = fromBase64(record.iv);
  const ciphertext = fromBase64(record.ciphertext);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext)
  );
  const plaintextBytes = new Uint8Array(decrypted);
  const actualSha = await sha256Hex(plaintextBytes);
  if (actualSha !== record.sha256) {
    throw new Error("Vault integrity check failed (SHA-256 mismatch)");
  }

  const parsed = JSON.parse(new TextDecoder().decode(plaintextBytes)) as VaultPayload;
  const autoExpired =
    parsed.autoAccounts.length > 0 && record.autoExpiresAt > 0 && now > record.autoExpiresAt;

  return {
    mode: parsed.mode === "manual" ? "manual" : "auto",
    autoAccounts: autoExpired ? [] : parsed.autoAccounts,
    manualAccounts: Array.isArray(parsed.manualAccounts) ? parsed.manualAccounts : [],
    autoUpdatedAt: autoExpired ? 0 : parsed.autoUpdatedAt,
    autoExpired
  };
}
