/**
 * Qalam Note - End-to-End Encryption (E2EE)
 * Uses Web Crypto API: PBKDF2-SHA256 + AES-GCM 256-bit with versioned KDF and AAD binding.
 */

import { db, saveSettings, stripEncryptedNotePlaintext, cleanNoteForDb } from '../db';
import type { Note, E2EEConfig, E2EECheckPayload, E2EEKdfConfig } from '../types';

export { stripEncryptedNotePlaintext };

export const NEW_KDF_ITERATIONS = 600000;
export const LEGACY_KDF_ITERATIONS = 100000;
export const VAULT_CHECK_PLAINTEXT = 'qalam-vault-check-v2';

// In-memory unlocked CryptoKey (cleared on lock or tab close)
let sessionMasterKey: CryptoKey | null = null;

function getWebCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API is not available in this environment.');
}

// Helper: Uint8Array <-> Base64
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return globalThis.btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = globalThis.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Normalizes a passphrase with NFKC and encodes it to UTF-8 bytes.
 */
export function normalizeAndEncodePassphrase(passphrase: string): Uint8Array {
  return new TextEncoder().encode(passphrase.normalize('NFKC'));
}

/**
 * Derives a 256-bit AES-GCM CryptoKey from a passphrase and salt using PBKDF2-SHA256.
 */
export async function deriveKey(
  passphrase: string,
  saltBytes: Uint8Array,
  iterations: number = NEW_KDF_ITERATIONS
): Promise<CryptoKey> {
  const webCrypto = getWebCrypto();
  const pwBytes = normalizeAndEncodePassphrase(passphrase);

  const keyMaterial = await webCrypto.subtle.importKey(
    'raw',
    pwBytes as BufferSource,
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return webCrypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Legacy verification hash helper (retained ONLY for one-time migration of legacy vaults).
 * Properly uses UTF-8 byte length and NFKC normalization so multi-byte scripts (Arabic, accents) never throw RangeError.
 */
export async function createPasswordVerifier(passphrase: string, saltBase64: string): Promise<string> {
  const webCrypto = getWebCrypto();
  const pw = normalizeAndEncodePassphrase(passphrase);
  const salt = base64ToUint8Array(saltBase64);
  const combined = new Uint8Array(pw.length + salt.length);
  combined.set(pw, 0);
  combined.set(salt, pw.length);

  const hashBuffer = await webCrypto.subtle.digest('SHA-256', combined);
  return uint8ArrayToBase64(new Uint8Array(hashBuffer));
}

/**
 * Generates a random 16-byte salt encoded in Base64.
 */
export function generateSalt(): string {
  const salt = getWebCrypto().getRandomValues(new Uint8Array(16));
  return uint8ArrayToBase64(salt);
}

/**
 * Set up master password for a new E2EE vault (PBKDF2 600,000 + encrypted check payload).
 */
export async function setupMasterPassword(passphrase: string): Promise<{
  salt: string;
  check: E2EECheckPayload;
  kdf: E2EEKdfConfig;
}> {
  const salt = generateSalt();
  const kdf: E2EEKdfConfig = { alg: 'PBKDF2-SHA256', iterations: NEW_KDF_ITERATIONS };
  const key = await deriveKey(passphrase, base64ToUint8Array(salt), kdf.iterations);
  const check = await encryptText(VAULT_CHECK_PLAINTEXT, key);
  sessionMasterKey = key;
  return { salt, check, kdf };
}

export interface UnlockVaultResult {
  ok: boolean;
  migratedConfig?: E2EEConfig;
}

/**
 * Unlock vault with master passphrase.
 * - New vaults verify by decrypting `check` ("qalam-vault-check-v2").
 * - Legacy vaults (only `verifier_hash`) verify once via legacy verifier, derive key (default 100,000 if no `kdf`),
 *   create `check`, remove `verifier_hash`, and persist migrated settings.
 */
export async function unlockVault(
  passphrase: string,
  config: Pick<E2EEConfig, 'salt' | 'check' | 'verifier_hash' | 'kdf' | 'enabled' | 'auto_lock_minutes'>
): Promise<UnlockVaultResult> {
  if (!passphrase || !config?.salt) {
    return { ok: false };
  }

  const iterations = config.kdf?.iterations ?? LEGACY_KDF_ITERATIONS;
  const kdf: E2EEKdfConfig = config.kdf ?? { alg: 'PBKDF2-SHA256', iterations };
  const saltBytes = base64ToUint8Array(config.salt);

  // 1. Modern check-based verification (no fast offline hash stored)
  if (config.check?.ciphertext && config.check?.iv) {
    try {
      const key = await deriveKey(passphrase, saltBytes, iterations);
      const plain = await decryptText(config.check.ciphertext, config.check.iv, key);
      if (plain !== VAULT_CHECK_PLAINTEXT) {
        return { ok: false };
      }
      sessionMasterKey = key;

      // Clean up any leftover verifier_hash or missing kdf field if present
      if (config.verifier_hash || !config.kdf) {
        const cleanedConfig: E2EEConfig = {
          enabled: config.enabled ?? true,
          is_unlocked: true,
          salt: config.salt,
          check: config.check,
          kdf,
          auto_lock_minutes: config.auto_lock_minutes ?? 15,
        };
        try {
          await saveSettings({ e2ee: cleanedConfig });
        } catch {}
        return { ok: true, migratedConfig: cleanedConfig };
      }

      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  // 2. Legacy verifier_hash one-time verification + automatic migration to `check`
  if (config.verifier_hash) {
    const computedVerifier = await createPasswordVerifier(passphrase, config.salt);
    if (computedVerifier !== config.verifier_hash) {
      return { ok: false };
    }

    const key = await deriveKey(passphrase, saltBytes, iterations);
    const check = await encryptText(VAULT_CHECK_PLAINTEXT, key);
    sessionMasterKey = key;

    const migratedConfig: E2EEConfig = {
      enabled: config.enabled ?? true,
      is_unlocked: true,
      salt: config.salt,
      check,
      kdf,
      auto_lock_minutes: config.auto_lock_minutes ?? 15,
    };

    try {
      await saveSettings({ e2ee: migratedConfig });
    } catch {
      // Safe fallback when called in unit test environments without IndexedDB
    }

    return { ok: true, migratedConfig };
  }

  return { ok: false };
}

/**
 * Lock vault (clears session key from memory).
 */
export function lockVault(): void {
  sessionMasterKey = null;
}

/**
 * Check if vault is currently unlocked in memory.
 */
export function isVaultUnlocked(): boolean {
  return sessionMasterKey !== null;
}

/**
 * Encrypts plaintext string using AES-GCM 256 with optional AAD.
 */
export async function encryptText(
  plaintext: string,
  customKey?: CryptoKey,
  aad?: string
): Promise<{ ciphertext: string; iv: string }> {
  const key = customKey || sessionMasterKey;
  if (!key) {
    throw new Error('E2EE Vault is locked. Please unlock first.');
  }

  const webCrypto = getWebCrypto();
  const enc = new TextEncoder();
  const encoded = enc.encode(plaintext);
  const iv = webCrypto.getRandomValues(new Uint8Array(12));

  const params: AesGcmParams = {
    name: 'AES-GCM',
    iv: iv as BufferSource,
  };
  if (aad) {
    params.additionalData = enc.encode(aad) as BufferSource;
  }

  const cipherBuffer = await webCrypto.subtle.encrypt(
    params,
    key,
    encoded as BufferSource
  );

  return {
    ciphertext: uint8ArrayToBase64(new Uint8Array(cipherBuffer)),
    iv: uint8ArrayToBase64(iv),
  };
}

/**
 * Decrypts AES-GCM 256 ciphertext with optional AAD.
 */
export async function decryptText(
  ciphertextBase64: string,
  ivBase64: string,
  customKey?: CryptoKey,
  aad?: string
): Promise<string> {
  const key = customKey || sessionMasterKey;
  if (!key) {
    throw new Error('E2EE Vault is locked. Please unlock first.');
  }

  const webCrypto = getWebCrypto();
  const ciphertext = base64ToUint8Array(ciphertextBase64);
  const iv = base64ToUint8Array(ivBase64);

  const params: AesGcmParams = {
    name: 'AES-GCM',
    iv: iv as BufferSource,
  };
  if (aad) {
    params.additionalData = new TextEncoder().encode(aad) as BufferSource;
  }

  const decryptedBuffer = await webCrypto.subtle.decrypt(
    params,
    key,
    ciphertext as BufferSource
  );

  return new TextDecoder().decode(decryptedBuffer);
}

/**
 * Encrypts arbitrary plaintext with a standalone passphrase (PBKDF2 600k + AES-GCM 256).
 * Used for password-protected published notes and digital garden wikis.
 */
export async function encryptWithPassword(
  plaintext: string,
  passphrase: string
): Promise<{ ciphertext: string; iv: string; salt: string }> {
  const salt = generateSalt();
  const key = await deriveKey(passphrase, base64ToUint8Array(salt), NEW_KDF_ITERATIONS);
  const res = await encryptText(plaintext, key);
  return { ...res, salt };
}

/**
 * Decrypts ciphertext with a standalone passphrase (supports both 600k and legacy 100k iterations).
 */
export async function decryptWithPassword(
  ciphertextBase64: string,
  ivBase64: string,
  saltBase64: string,
  passphrase: string
): Promise<string> {
  const saltBytes = base64ToUint8Array(saltBase64);
  try {
    const key600k = await deriveKey(passphrase, saltBytes, NEW_KDF_ITERATIONS);
    return await decryptText(ciphertextBase64, ivBase64, key600k);
  } catch {
    const keyLegacy = await deriveKey(passphrase, saltBytes, LEGACY_KDF_ITERATIONS);
    return await decryptText(ciphertextBase64, ivBase64, keyLegacy);
  }
}

export function getSessionMasterKey(): CryptoKey | null {
  return sessionMasterKey;
}

export function setSessionMasterKey(key: CryptoKey): void {
  sessionMasterKey = key;
}

export interface EncryptedNotePayload {
  title: string;
  body: string;
  tags?: string[];
  attachments?: any[];
  is_kanban?: boolean;
  kanban_data?: any;
}

export interface EncryptedPayloadEnvelope {
  v?: number;
  ciphertext: string;
  iv: string;
  salt: string;
}

export function buildNoteAad(noteId: string, updatedTime: number): string {
  return `${noteId}|${updatedTime}`;
}

/**
 * Encrypt a note's sensitive fields (title, body, tags, attachments, kanban) into v2 AES-GCM 256 ciphertext
 * bound to `${note.id}|${note.updated_time}` via AAD.
 */
export async function encryptNotePayloadForSync(
  note: {
    id: string;
    updated_time: number;
    title: string;
    body: string;
    tags?: string[];
    attachments?: any[];
    is_kanban?: boolean;
    kanban_data?: any;
  },
  saltBase64: string,
  customKey?: CryptoKey
): Promise<{
  v: 2;
  ciphertext: string;
  iv: string;
  salt: string;
}> {
  if (!note.id || typeof note.updated_time !== 'number' || !Number.isFinite(note.updated_time)) {
    throw new Error('Note id and updated_time are required for AAD encryption.');
  }

  const payload: EncryptedNotePayload = {
    title: note.title || '',
    body: note.body || '',
    tags: note.tags,
    attachments: note.attachments,
    is_kanban: note.is_kanban,
    kanban_data: note.kanban_data,
  };
  const json = JSON.stringify(payload);
  const aad = buildNoteAad(note.id, note.updated_time);
  const { ciphertext, iv } = await encryptText(json, customKey, aad);
  return { v: 2, ciphertext, iv, salt: saltBase64 };
}

/**
 * Decrypt a note's AES-GCM 256 ciphertext back into { title, body, tags, attachments, is_kanban, kanban_data }.
 * Supports both v2 (AAD `${note.id}|${note.updated_time}`) and legacy v1 (no AAD).
 */
export async function decryptNotePayloadFromSync(
  encrypted: { v?: number; ciphertext: string; iv: string },
  noteContext?: { id: string; updated_time: number },
  customKey?: CryptoKey
): Promise<EncryptedNotePayload> {
  if (encrypted.v === 2) {
    if (!noteContext?.id || typeof noteContext.updated_time !== 'number' || !Number.isFinite(noteContext.updated_time)) {
      throw new Error('Note id and updated_time are required to verify v2 AAD.');
    }
    const aad = buildNoteAad(noteContext.id, noteContext.updated_time);
    const json = await decryptText(encrypted.ciphertext, encrypted.iv, customKey, aad);
    return JSON.parse(json) as EncryptedNotePayload;
  }

  // Legacy v1 payload (no v field or v === 1, no AAD)
  const json = await decryptText(encrypted.ciphertext, encrypted.iv, customKey);
  return JSON.parse(json) as EncryptedNotePayload;
}

/**
 * Decrypts all encrypted notes into memory (React state) ONLY when vault is unlocked.
 * NEVER writes plaintext back to IndexedDB.
 */
export async function decryptAllEncryptedNotesInDb(): Promise<{
  decryptedCount: number;
  failedCount: number;
  updatedNotes: Note[];
}> {
  const allNotes = await db.notes.toArray();
  if (!isVaultUnlocked() || !sessionMasterKey) {
    return {
      decryptedCount: 0,
      failedCount: 0,
      updatedNotes: allNotes.map((n) => stripEncryptedNotePlaintext(n)),
    };
  }

  let decryptedCount = 0;
  let failedCount = 0;
  const updatedNotes: Note[] = [];

  for (const n of allNotes) {
    if (n.is_encrypted && n.encrypted_data?.ciphertext && n.encrypted_data?.iv) {
      try {
        const decrypted = await decryptNotePayloadFromSync(
          n.encrypted_data,
          { id: n.id, updated_time: n.updated_time },
          sessionMasterKey
        );
        updatedNotes.push({
          ...n,
          title: decrypted.title || '',
          body: decrypted.body || '',
          tags: decrypted.tags || [],
          attachments: decrypted.attachments || [],
          is_kanban: decrypted.is_kanban !== undefined ? decrypted.is_kanban : n.is_kanban,
          kanban_data: decrypted.kanban_data,
        });
        decryptedCount++;
      } catch (err) {
        console.warn(`Could not decrypt note ${n.id} in memory:`, err);
        failedCount++;
        updatedNotes.push(stripEncryptedNotePlaintext(n));
      }
    } else {
      updatedNotes.push(n);
    }
  }

  return { decryptedCount, failedCount, updatedNotes };
}

export interface KdfUpgradeProgress {
  stage: 'verifying' | 'decrypting' | 'deriving' | 'reencrypting' | 'saving' | 'done';
  current: number;
  total: number;
}

/**
 * Atomically upgrades vault key derivation to 600,000 PBKDF2-SHA256 iterations
 * and re-encrypts all encrypted notes to v2 AAD envelopes.
 * If any step fails before commit, old E2EE config and notes remain untouched.
 */
export async function upgradeVaultKdf(
  passphrase: string,
  currentE2EE: E2EEConfig,
  onProgress?: (progress: KdfUpgradeProgress) => void
): Promise<{
  newE2EEConfig: E2EEConfig;
  reencryptedCount: number;
  decryptedNotesForState: Note[];
}> {
  if (!passphrase || !currentE2EE?.enabled || !currentE2EE.salt) {
    throw new Error('E2EE belum aktif atau kata sandi kosong.');
  }

  const allNotes = await db.notes.toArray();
  const encryptedNotes = allNotes.filter((n) => n.is_encrypted);
  const total = encryptedNotes.length;

  onProgress?.({ stage: 'verifying', current: 0, total });

  const oldIterations = currentE2EE.kdf?.iterations ?? LEGACY_KDF_ITERATIONS;
  const oldSaltBytes = base64ToUint8Array(currentE2EE.salt);

  // Verify passphrase against current config WITHOUT mutating session/DB yet
  let oldKey: CryptoKey;
  if (currentE2EE.check?.ciphertext && currentE2EE.check?.iv) {
    oldKey = await deriveKey(passphrase, oldSaltBytes, oldIterations);
    try {
      const checkPlain = await decryptText(currentE2EE.check.ciphertext, currentE2EE.check.iv, oldKey);
      if (checkPlain !== VAULT_CHECK_PLAINTEXT) {
        throw new Error('Kata sandi utama salah.');
      }
    } catch {
      throw new Error('Kata sandi utama salah.');
    }
  } else if (currentE2EE.verifier_hash) {
    const computed = await createPasswordVerifier(passphrase, currentE2EE.salt);
    if (computed !== currentE2EE.verifier_hash) {
      throw new Error('Kata sandi utama salah.');
    }
    oldKey = await deriveKey(passphrase, oldSaltBytes, oldIterations);
  } else {
    throw new Error('Konfigurasi verifier E2EE tidak valid.');
  }

  // Decrypt all encrypted notes in memory first (fail-fast before any write)
  onProgress?.({ stage: 'decrypting', current: 0, total });
  const decryptedPayloads = new Map<string, EncryptedNotePayload>();
  for (let i = 0; i < encryptedNotes.length; i++) {
    const n = encryptedNotes[i];
    if (n.encrypted_data?.ciphertext && n.encrypted_data?.iv) {
      try {
        const plain = await decryptNotePayloadFromSync(
          n.encrypted_data,
          { id: n.id, updated_time: n.updated_time },
          oldKey
        );
        decryptedPayloads.set(n.id, plain);
      } catch (err: any) {
        throw new Error(
          `Gagal mendekripsi catatan "${n.id}" saat migrasi kunci. Proses dibatalkan tanpa mengubah konfigurasi lama.`
        );
      }
    } else {
      decryptedPayloads.set(n.id, {
        title: n.title || '',
        body: n.body || '',
        tags: n.tags,
        attachments: n.attachments,
        is_kanban: n.is_kanban,
        kanban_data: n.kanban_data,
      });
    }
    onProgress?.({ stage: 'decrypting', current: i + 1, total });
  }

  // Derive stronger 600,000-iteration key + new salt + check payload
  onProgress?.({ stage: 'deriving', current: 0, total });
  const newSalt = generateSalt();
  const newKey = await deriveKey(passphrase, base64ToUint8Array(newSalt), NEW_KDF_ITERATIONS);
  const newCheck = await encryptText(VAULT_CHECK_PLAINTEXT, newKey);

  // Re-encrypt all notes in memory
  onProgress?.({ stage: 'reencrypting', current: 0, total });
  const dbNotesToUpdate: Note[] = [];
  const stateNotesMap = new Map<string, Note>();

  for (let i = 0; i < encryptedNotes.length; i++) {
    const n = encryptedNotes[i];
    const plain = decryptedPayloads.get(n.id)!;
    const newUpdatedTime = Math.max(Date.now(), (n.updated_time || 0) + 1);
    const encData = await encryptNotePayloadForSync(
      {
        id: n.id,
        updated_time: newUpdatedTime,
        title: plain.title,
        body: plain.body,
        tags: plain.tags,
        attachments: plain.attachments,
        is_kanban: plain.is_kanban,
        kanban_data: plain.kanban_data,
      },
      newSalt,
      newKey
    );

    const fullDecryptedForState: Note = cleanNoteForDb({
      ...n,
      title: plain.title || '',
      body: plain.body || '',
      tags: plain.tags || [],
      attachments: plain.attachments || [],
      is_kanban: plain.is_kanban ?? n.is_kanban,
      kanban_data: plain.kanban_data,
      updated_time: newUpdatedTime,
      encrypted_data: encData,
      sync_status: 'pending',
    });

    stateNotesMap.set(n.id, fullDecryptedForState);
    dbNotesToUpdate.push(stripEncryptedNotePlaintext(fullDecryptedForState));
    onProgress?.({ stage: 'reencrypting', current: i + 1, total });
  }

  const newE2EEConfig: E2EEConfig = {
    enabled: true,
    is_unlocked: true,
    salt: newSalt,
    check: newCheck,
    kdf: { alg: 'PBKDF2-SHA256', iterations: NEW_KDF_ITERATIONS },
    auto_lock_minutes: currentE2EE.auto_lock_minutes ?? 15,
  };

  // Atomic commit: both notes and settings update together or roll back together
  onProgress?.({ stage: 'saving', current: total, total });
  await db.transaction('rw', db.notes, db.settings, async () => {
    for (const dbNote of dbNotesToUpdate) {
      await db.notes.put(dbNote);
    }
    const existingRow = await db.settings.get('app_settings');
    if (existingRow?.value) {
      const nextSettings = {
        ...existingRow.value,
        e2ee: newE2EEConfig,
      };
      await db.settings.put({ key: 'app_settings', value: nextSettings });
    }
  });

  sessionMasterKey = newKey;
  onProgress?.({ stage: 'done', current: total, total });

  const decryptedNotesForState = allNotes.map((n) => stateNotesMap.get(n.id) || n);
  return {
    newE2EEConfig,
    reencryptedCount: dbNotesToUpdate.length,
    decryptedNotesForState,
  };
}
