import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Note, E2EEConfig } from '../src/types';

// In-memory mock store for IndexedDB (`../src/db`) so crypto & pairing logic can be tested without browser IndexedDB
const mockDbState = vi.hoisted(() => ({
  notes: new Map<string, Note>(),
  settings: new Map<string, any>(),
  putCalls: 0,
  savedSettingsCalls: [] as any[],
}));

vi.mock('../src/db', () => {
  const stripEncryptedNotePlaintext = (note: Note): Note => {
    if (!note.is_encrypted) return note;
    return {
      ...note,
      title: '',
      body: '',
      body_html: '',
      tags: [],
      attachments: [],
      kanban_data: undefined,
    };
  };

  const cleanNoteForDb = (note: Note): Note => ({
    ...note,
    tags: Array.isArray(note.tags) ? note.tags : [],
    attachments: Array.isArray(note.attachments) ? note.attachments : [],
  });

  return {
    stripEncryptedNotePlaintext,
    cleanNoteForDb,
    cleanFolderForDb: (f: any) => f,
    cleanTagForDb: (t: any) => t,
    getDeletedSyncIds: async () => [],
    addDeletedSyncId: async () => {},
    addDeletedSyncIds: async () => {},
    removeDeletedSyncId: async () => {},
    saveSettings: async (partial: any) => {
      mockDbState.savedSettingsCalls.push(partial);
      const existing = mockDbState.settings.get('app_settings')?.value || {};
      const next = { ...existing, ...partial };
      mockDbState.settings.set('app_settings', { key: 'app_settings', value: next });
      return next;
    },
    db: {
      notes: {
        toArray: async () => Array.from(mockDbState.notes.values()).map((n) => ({ ...n })),
        put: async (note: Note) => {
          mockDbState.putCalls++;
          mockDbState.notes.set(note.id, { ...note });
        },
        get: async (id: string) => mockDbState.notes.get(id),
      },
      settings: {
        get: async (key: string) => mockDbState.settings.get(key),
        put: async (row: { key: string; value: any }) => {
          mockDbState.settings.set(row.key, row);
        },
      },
      transaction: async (_mode: string, ...args: any[]) => {
        const fn = args[args.length - 1];
        return await fn();
      },
    },
  };
});

import {
  setupMasterPassword,
  unlockVault,
  lockVault,
  isVaultUnlocked,
  createPasswordVerifier,
  deriveKey,
  encryptText,
  decryptText,
  encryptNotePayloadForSync,
  decryptNotePayloadFromSync,
  decryptAllEncryptedNotesInDb,
  upgradeVaultKdf,
  stripEncryptedNotePlaintext,
  generateSalt,
  base64ToUint8Array,
  NEW_KDF_ITERATIONS,
  LEGACY_KDF_ITERATIONS,
  VAULT_CHECK_PLAINTEXT,
} from '../src/services/crypto';
import {
  generateSyncPairingCode,
  parseSyncPairingCode,
  PairingError,
} from '../src/services/sync';

describe('Qalam Note E2EE Overhaul', () => {
  beforeEach(() => {
    lockVault();
    mockDbState.notes.clear();
    mockDbState.settings.clear();
    mockDbState.putCalls = 0;
    mockDbState.savedSettingsCalls = [];
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    lockVault();
  });

  it('handles 30-character Arabic passphrase for setup, verifier, and unlock without RangeError', async () => {
    const arabicPassphrase = 'كلمةسرعربيةطويلةوثلاثونحرفا١٢٣'; // 30 Arabic characters (60 UTF-8 bytes)
    expect(arabicPassphrase.length).toBe(30);

    // Ensure legacy verifier helper handles UTF-8 byte length cleanly
    const legacySalt = generateSalt();
    const verifier = await createPasswordVerifier(arabicPassphrase, legacySalt);
    expect(typeof verifier).toBe('string');
    expect(verifier.length).toBeGreaterThan(20);

    // Modern vault setup (PBKDF2 600,000 + encrypted check payload, no verifier_hash)
    const { salt, check, kdf } = await setupMasterPassword(arabicPassphrase);
    expect(kdf.alg).toBe('PBKDF2-SHA256');
    expect(kdf.iterations).toBe(NEW_KDF_ITERATIONS);
    expect(check.ciphertext).toBeTruthy();
    expect(check.iv).toBeTruthy();

    lockVault();
    expect(isVaultUnlocked()).toBe(false);

    const unlockRes = await unlockVault(arabicPassphrase, {
      enabled: true,
      salt,
      check,
      kdf,
      auto_lock_minutes: 15,
    });
    expect(unlockRes.ok).toBe(true);
    expect(isVaultUnlocked()).toBe(true);
  }, 15000);

  it('normalizes passphrases with NFKC consistently', async () => {
    const composed = 'caf\u00e9-\u064a';
    const decomposed = 'cafe\u0301-\u064a';
    expect(composed).not.toBe(decomposed);

    const { salt, check, kdf } = await setupMasterPassword(composed);
    lockVault();

    const unlockRes = await unlockVault(decomposed, {
      enabled: true,
      salt,
      check,
      kdf,
      auto_lock_minutes: 15,
    });
    expect(unlockRes.ok).toBe(true);
  }, 15000);

  it('rejects wrong passphrase cleanly', async () => {
    const { salt, check, kdf } = await setupMasterPassword('CorrectHorseBattery99');
    lockVault();

    const wrongRes = await unlockVault('WrongHorseBattery00', {
      enabled: true,
      salt,
      check,
      kdf,
      auto_lock_minutes: 15,
    });
    expect(wrongRes.ok).toBe(false);
    expect(isVaultUnlocked()).toBe(false);
  }, 15000);

  it('unlocks legacy vault (verifier_hash only, no kdf) at 100k iterations and migrates to check without verifier_hash', async () => {
    const legacyPass = 'sandi-lama-arab-مفتاح';
    const legacySalt = generateSalt();
    const verifierHash = await createPasswordVerifier(legacyPass, legacySalt);

    const legacyConfig: E2EEConfig = {
      enabled: true,
      is_unlocked: false,
      salt: legacySalt,
      verifier_hash: verifierHash,
      auto_lock_minutes: 10,
    };

    const res = await unlockVault(legacyPass, legacyConfig);
    expect(res.ok).toBe(true);
    expect(isVaultUnlocked()).toBe(true);
    expect(res.migratedConfig).toBeDefined();
    expect(res.migratedConfig?.verifier_hash).toBeUndefined();
    expect(res.migratedConfig?.check?.ciphertext).toBeTruthy();
    expect(res.migratedConfig?.check?.iv).toBeTruthy();
    expect(res.migratedConfig?.kdf).toEqual({
      alg: 'PBKDF2-SHA256',
      iterations: LEGACY_KDF_ITERATIONS,
    });

    // Ensure settings persistence removed verifier_hash
    expect(mockDbState.savedSettingsCalls.length).toBeGreaterThan(0);
    const persistedE2EE = mockDbState.savedSettingsCalls[mockDbState.savedSettingsCalls.length - 1].e2ee;
    expect(persistedE2EE.verifier_hash).toBeUndefined();
    expect(persistedE2EE.check).toBeDefined();

    // Subsequent unlock uses migrated `check` without `verifier_hash`
    lockVault();
    const secondUnlock = await unlockVault(legacyPass, res.migratedConfig!);
    expect(secondUnlock.ok).toBe(true);
    expect(secondUnlock.migratedConfig).toBeUndefined();
  }, 15000);

  it('decrypts legacy v1 payload (no v / no AAD)', async () => {
    const pass = 'my-vault-pass-v1';
    const salt = generateSalt();
    const key = await deriveKey(pass, base64ToUint8Array(salt), LEGACY_KDF_ITERATIONS);

    // Simulate v1 encryption (AES-GCM without AAD and without v: 2)
    const legacyPlainPayload = JSON.stringify({
      title: 'Catatan Lama v1',
      body: '<p>Isi rahasia versi satu</p>',
      tags: ['lama', 'arsip'],
    });
    const { ciphertext, iv } = await encryptText(legacyPlainPayload, key);

    const decrypted = await decryptNotePayloadFromSync(
      { ciphertext, iv },
      { id: 'note-legacy-1', updated_time: 1700000000000 },
      key
    );

    expect(decrypted.title).toBe('Catatan Lama v1');
    expect(decrypted.body).toBe('<p>Isi rahasia versi satu</p>');
    expect(decrypted.tags).toEqual(['lama', 'arsip']);
  });

  it('binds v2 ciphertext to note id and updated_time via AAD and rejects moved/tampered payloads', async () => {
    const pass = 'my-vault-pass-v2';
    const salt = generateSalt();
    const key = await deriveKey(pass, base64ToUint8Array(salt), NEW_KDF_ITERATIONS);

    const originalTime = 1763500000123;
    const envelope = await encryptNotePayloadForSync(
      {
        id: 'note-A',
        updated_time: originalTime,
        title: 'Rahasia A',
        body: 'Isi sensitif catatan A',
        tags: ['rahasia'],
      },
      salt,
      key
    );

    expect(envelope.v).toBe(2);

    // Valid context succeeds
    const validDecrypted = await decryptNotePayloadFromSync(
      envelope,
      { id: 'note-A', updated_time: originalTime },
      key
    );
    expect(validDecrypted.title).toBe('Rahasia A');
    expect(validDecrypted.body).toBe('Isi sensitif catatan A');

    // Transplanted ciphertext into another note ID fails AAD verification
    await expect(
      decryptNotePayloadFromSync(envelope, { id: 'note-B', updated_time: originalTime }, key)
    ).rejects.toThrow();

    // Transplanted / modified updated_time also fails AAD verification
    await expect(
      decryptNotePayloadFromSync(envelope, { id: 'note-A', updated_time: originalTime + 1 }, key)
    ).rejects.toThrow();
  }, 15000);

  it('strips plaintext from encrypted notes in IndexedDB and decrypts to memory only without DB writes', async () => {
    const pass = 'memory-isolation-pass';
    const { salt, check, kdf } = await setupMasterPassword(pass);
    const noteTime = 1763510000000;

    const fullNote: Note = {
      id: 'note-mem-1',
      folder_id: 'f-1',
      title: 'Judul Rahasia',
      body: 'Konten Sangat Rahasia',
      body_html: '<p>Konten Sangat Rahasia</p>',
      created_time: noteTime,
      updated_time: noteTime,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: true,
      tags: ['pribadi'],
      attachments: [
        {
          id: 'att-1',
          name: 'doc.pdf',
          mime: 'application/pdf',
          size: 12,
          dataUrl: 'data:text/plain;base64,QQ==',
          created_time: noteTime,
        },
      ],
      kanban_data: { columns: [] },
      sync_status: 'pending',
      order: 0,
    };

    const encData = await encryptNotePayloadForSync(fullNote, salt);
    const dbStoredNote = stripEncryptedNotePlaintext({
      ...fullNote,
      encrypted_data: encData,
    });

    // DB record has zero plaintext fields
    expect(dbStoredNote.title).toBe('');
    expect(dbStoredNote.body).toBe('');
    expect(dbStoredNote.body_html).toBe('');
    expect(dbStoredNote.tags).toEqual([]);
    expect(dbStoredNote.attachments).toEqual([]);
    expect(dbStoredNote.kanban_data).toBeUndefined();
    expect(dbStoredNote.encrypted_data?.ciphertext).toBeTruthy();

    mockDbState.notes.set(dbStoredNote.id, dbStoredNote);
    mockDbState.putCalls = 0;

    // Lock, then unlock and decrypt in memory
    lockVault();
    const unlocked = await unlockVault(pass, { enabled: true, salt, check, kdf, auto_lock_minutes: 15 });
    expect(unlocked.ok).toBe(true);

    const { decryptedCount, failedCount, updatedNotes } = await decryptAllEncryptedNotesInDb();
    expect(decryptedCount).toBe(1);
    expect(failedCount).toBe(0);
    expect(updatedNotes[0].title).toBe('Judul Rahasia');
    expect(updatedNotes[0].body).toBe('Konten Sangat Rahasia');
    expect(updatedNotes[0].tags).toEqual(['pribadi']);

    // Crucial: DB must remain ciphertext-only (zero writes back to db.notes)
    expect(mockDbState.putCalls).toBe(0);
    const dbRowAfter = mockDbState.notes.get('note-mem-1')!;
    expect(dbRowAfter.body).toBe('');
    expect(dbRowAfter.title).toBe('');
  }, 15000);

  it('atomically upgrades legacy 100k vault KDF to 600k iterations and preserves old config on wrong passphrase', async () => {
    const pass = 'upgrade-kdf-secret';
    const legacySalt = generateSalt();
    const oldKey = await deriveKey(pass, base64ToUint8Array(legacySalt), LEGACY_KDF_ITERATIONS);
    const oldCheck = await encryptText(VAULT_CHECK_PLAINTEXT, oldKey);

    const legacyE2EE: E2EEConfig = {
      enabled: true,
      is_unlocked: true,
      salt: legacySalt,
      check: oldCheck,
      kdf: { alg: 'PBKDF2-SHA256', iterations: LEGACY_KDF_ITERATIONS },
      auto_lock_minutes: 15,
    };

    const noteTime = 1763520000000;
    const legacyPayload = JSON.stringify({
      title: 'Catatan Upgrade KDF',
      body: 'Konten v1 di 100k iterasi',
      tags: ['migrasi'],
    });
    const oldEnc = await encryptText(legacyPayload, oldKey);

    mockDbState.notes.set(
      'note-up-1',
      stripEncryptedNotePlaintext({
        id: 'note-up-1',
        folder_id: 'f-1',
        title: '',
        body: '',
        created_time: noteTime,
        updated_time: noteTime,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: true,
        tags: [],
        encrypted_data: {
          ciphertext: oldEnc.ciphertext,
          iv: oldEnc.iv,
          salt: legacySalt,
        },
        sync_status: 'synced',
        order: 0,
      })
    );
    mockDbState.settings.set('app_settings', {
      key: 'app_settings',
      value: { e2ee: legacyE2EE },
    });

    // Wrong password must fail before touching DB
    await expect(upgradeVaultKdf('salah-sandi', legacyE2EE)).rejects.toThrow();
    expect(mockDbState.settings.get('app_settings')?.value.e2ee.kdf.iterations).toBe(LEGACY_KDF_ITERATIONS);

    // Valid passphrase upgrades cleanly to 600,000 + v2 AAD
    const stages: string[] = [];
    const upgraded = await upgradeVaultKdf(pass, legacyE2EE, (p) => {
      stages.push(p.stage);
    });

    expect(upgraded.reencryptedCount).toBe(1);
    expect(upgraded.newE2EEConfig.kdf?.iterations).toBe(NEW_KDF_ITERATIONS);
    expect(stages).toContain('verifying');
    expect(stages).toContain('decrypting');
    expect(stages).toContain('deriving');
    expect(stages).toContain('reencrypting');
    expect(stages).toContain('saving');
    expect(stages).toContain('done');

    const dbUpdatedNote = mockDbState.notes.get('note-up-1')!;
    expect(dbUpdatedNote.title).toBe('');
    expect(dbUpdatedNote.body).toBe('');
    expect(dbUpdatedNote.encrypted_data?.v).toBe(2);

    // Confirm upgraded vault unlocks with new config and decrypts re-encrypted note
    lockVault();
    const reUnlock = await unlockVault(pass, upgraded.newE2EEConfig);
    expect(reUnlock.ok).toBe(true);
    const afterMem = await decryptAllEncryptedNotesInDb();
    expect(afterMem.decryptedCount).toBe(1);
    expect(afterMem.updatedNotes[0].title).toBe('Catatan Upgrade KDF');
    expect(afterMem.updatedNotes[0].body).toBe('Konten v1 di 100k iterasi');
  }, 20000);

  it('encrypts pairing code with 6-digit PIN, omits verifier_hash, and rejects wrong PIN or codes > 10 minutes', async () => {
    vi.useFakeTimers();
    const baseNow = new Date('2026-12-01T10:00:00Z');
    vi.setSystemTime(baseNow);

    const { salt, check, kdf } = await setupMasterPassword('pairing-e2ee-pass');

    const { code, pin } = await generateSyncPairingCode(
      {
        target: 'webdav',
        auto_sync_interval: 15,
        last_sync_time: 0,
        webdav: {
          url: 'https://webdav.example.com/dav',
          username: 'user@example.com',
          password: 'super-secret-webdav-password',
          path: '/qalam',
          cors_proxy: true,
        },
        dropbox: { app_key: '', access_token: '', refresh_token: '', path: '/QalamNote' },
        cloudflare: { url: '', token: '' },
        custom: { url: '', token: '' },
      },
      undefined,
      {
        enabled: true,
        is_unlocked: true,
        salt,
        check,
        kdf,
        auto_lock_minutes: 15,
      }
    );

    expect(code.startsWith('QLMSYNC2_')).toBe(true);
    expect(pin).toMatch(/^\d{6}$/);
    expect(code.includes('super-secret-webdav-password')).toBe(false);

    // Decrypt with valid PIN within 10 minutes
    const parsed = await parseSyncPairingCode(code, pin);
    expect(parsed.target).toBe('webdav');
    expect(parsed.webdav.password).toBe('super-secret-webdav-password');
    expect(parsed.e2ee?.check).toEqual(check);
    expect(parsed.e2ee?.kdf).toEqual(kdf);
    expect(parsed.e2ee?.verifier_hash).toBeUndefined();

    // Reject wrong PIN
    const badPin = pin === '000000' ? '111111' : '000000';
    await expect(parseSyncPairingCode(code, badPin)).rejects.toBeInstanceOf(PairingError);

    // Reject codes older than 10 minutes (10m + 1s)
    vi.advanceTimersByTime(10 * 60 * 1000 + 1000);
    await expect(parseSyncPairingCode(code, pin)).rejects.toMatchObject({
      code: 'EXPIRED',
    });
  }, 20000);
});
