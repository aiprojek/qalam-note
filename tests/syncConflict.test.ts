import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { AppSettings, Folder, Note, SyncBackup, SyncConfig, Tag } from '../src/types';

interface DeviceStore {
  deviceName: string;
  notes: Map<string, Note>;
  folders: Map<string, Folder>;
  tags: Map<string, Tag>;
  settings: Map<string, any>;
  deletedIds: Set<string>;
  syncBackups: Map<string, SyncBackup>;
  syncLogs: any[];
}

function createDeviceStore(deviceName: string): DeviceStore {
  return {
    deviceName,
    notes: new Map(),
    folders: new Map(),
    tags: new Map(),
    settings: new Map(),
    deletedIds: new Set(),
    syncBackups: new Map(),
    syncLogs: [],
  };
}

const harness = vi.hoisted(() => {
  const defaultStore: DeviceStore = {
    deviceName: 'Perangkat Ini',
    notes: new Map(),
    folders: new Map(),
    tags: new Map(),
    settings: new Map(),
    deletedIds: new Set(),
    syncBackups: new Map(),
    syncLogs: [],
  };
  return {
    activeStore: defaultStore,
    remoteFiles: new Map<string, string>(),
  };
});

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

  const cleanNoteForDb = (note: Partial<Note> & { id?: string }): Note => {
    const now = Date.now();
    return {
      id: String(note.id || `note-${now}`),
      folder_id: String(note.folder_id || 'folder-welcome-01'),
      title: typeof note.title === 'string' ? note.title : 'Untitled Note',
      body: typeof note.body === 'string' ? note.body : '',
      body_html: typeof note.body_html === 'string' ? note.body_html : '',
      created_time: typeof note.created_time === 'number' && note.created_time > 0 ? note.created_time : now,
      updated_time: typeof note.updated_time === 'number' && note.updated_time > 0 ? note.updated_time : now,
      sync_time: typeof note.sync_time === 'number' && note.sync_time > 0 ? note.sync_time : undefined,
      sync_status: note.sync_status || 'pending',
      is_todo: Boolean(note.is_todo),
      todo_completed: Number(note.todo_completed || 0),
      todo_due: Number(note.todo_due || 0),
      tags: Array.isArray(note.tags) ? [...note.tags] : [],
      is_favorite: Boolean(note.is_favorite),
      is_pinned: Boolean(note.is_pinned),
      is_rtl: Boolean(note.is_rtl),
      text_direction: note.text_direction || (note.is_rtl ? 'rtl' : 'ltr'),
      is_deleted: Boolean(note.is_deleted),
      is_encrypted: Boolean(note.is_encrypted),
      encrypted_data: note.encrypted_data,
      published_info: note.published_info,
      attachments: Array.isArray(note.attachments) ? [...note.attachments] : [],
      order: Number(note.order || 0),
      is_kanban: Boolean(note.is_kanban),
      kanban_data: note.kanban_data,
      kanban_status: note.kanban_status,
      base_remote_rev: typeof note.base_remote_rev === 'string' ? note.base_remote_rev : undefined,
      conflict_original_id: typeof note.conflict_original_id === 'string' ? note.conflict_original_id : undefined,
    };
  };

  const cleanFolderForDb = (f: Partial<Folder> & { id?: string }): Folder => {
    const now = Date.now();
    return {
      id: String(f.id || `folder-${now}`),
      title: String(f.title || 'Notebook'),
      parent_id: String(f.parent_id || ''),
      created_time: Number(f.created_time || now),
      updated_time: Number(f.updated_time || now),
      sync_time: f.sync_time,
      sync_status: f.sync_status || 'pending',
      is_deleted: Boolean(f.is_deleted),
      order: Number(f.order || 0),
      published_info: f.published_info,
    };
  };

  const cleanTagForDb = (t: Partial<Tag> & { id?: string }): Tag => {
    const now = Date.now();
    return {
      id: String(t.id || `tag-${now}`),
      title: String(t.title || 'tag'),
      created_time: Number(t.created_time || now),
      updated_time: Number(t.updated_time || now),
    };
  };

  const getDefaultDeviceName = () => harness.activeStore.deviceName || 'Perangkat Ini';

  const getSettings = async (): Promise<AppSettings> => {
    const row = harness.activeStore.settings.get('app_settings')?.value || {};
    return {
      theme: 'qalam-dark',
      editor_mode: 'wysiwyg',
      markdown_view_mode: 'split',
      font_size: 14,
      date_format: 'DD/MM/YYYY',
      time_format: '24h',
      language: 'id',
      device_name: harness.activeStore.deviceName,
      sync: {
        target: 'webdav',
        auto_sync_interval: 15,
        last_sync_time: 0,
        webdav: { url: '', username: '', password: '', path: '/qalam', cors_proxy: true },
        dropbox: { access_token: '', path: '/QalamNote' },
        cloudflare: { url: '', token: '' },
        custom: { url: '', token: '' },
      },
      e2ee: { enabled: false, is_unlocked: false, salt: '', auto_lock_minutes: 15 },
      gas: { provider: 'gas', web_app_url: '', author_name: 'Qalam User', auto_update_on_edit: true, publish_token: '' },
      ...row,
    };
  };

  const saveSyncBackup = async (snapshot: Note, reason: SyncBackup['reason']): Promise<SyncBackup | null> => {
    const backup: SyncBackup = {
      id: `backup_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      note_id: snapshot.id,
      note_title: snapshot.title || 'Untitled',
      snapshot: { ...snapshot },
      timestamp: Date.now() + harness.activeStore.syncBackups.size,
      reason,
    };
    harness.activeStore.syncBackups.set(backup.id, backup);
    const sorted = Array.from(harness.activeStore.syncBackups.values()).sort((a, b) => a.timestamp - b.timestamp);
    if (sorted.length > 20) {
      for (const old of sorted.slice(0, sorted.length - 20)) {
        harness.activeStore.syncBackups.delete(old.id);
      }
    }
    return backup;
  };

  return {
    stripEncryptedNotePlaintext,
    cleanNoteForDb,
    cleanFolderForDb,
    cleanTagForDb,
    getDefaultDeviceName,
    getSettings,
    saveSyncBackup,
    getDeletedSyncIds: async () => Array.from(harness.activeStore.deletedIds),
    addDeletedSyncId: async (id: string) => {
      harness.activeStore.deletedIds.add(id.toLowerCase());
    },
    addDeletedSyncIds: async (ids: string[]) => {
      for (const id of ids) harness.activeStore.deletedIds.add(id.toLowerCase());
    },
    removeDeletedSyncId: async (id: string) => {
      harness.activeStore.deletedIds.delete(id.toLowerCase());
    },
    db: {
      notes: {
        toArray: async () => Array.from(harness.activeStore.notes.values()).map((n) => ({ ...n })),
        put: async (note: Note) => {
          const cleaned = cleanNoteForDb(note);
          harness.activeStore.notes.set(cleaned.id, cleaned);
        },
        update: async (id: string, mods: Partial<Note>) => {
          const cur = harness.activeStore.notes.get(id);
          if (cur) {
            harness.activeStore.notes.set(id, cleanNoteForDb({ ...cur, ...mods }));
          }
        },
        get: async (id: string) => harness.activeStore.notes.get(id),
        delete: async (id: string) => {
          harness.activeStore.notes.delete(id);
        },
      },
      folders: {
        toArray: async () => Array.from(harness.activeStore.folders.values()).map((f) => ({ ...f })),
        put: async (folder: Folder) => {
          const cleaned = cleanFolderForDb(folder);
          harness.activeStore.folders.set(cleaned.id, cleaned);
        },
        update: async (id: string, mods: Partial<Folder>) => {
          const cur = harness.activeStore.folders.get(id);
          if (cur) {
            harness.activeStore.folders.set(id, cleanFolderForDb({ ...cur, ...mods }));
          }
        },
      },
      tags: {
        toArray: async () => Array.from(harness.activeStore.tags.values()).map((t) => ({ ...t })),
        put: async (tag: Tag) => {
          const cleaned = cleanTagForDb(tag);
          harness.activeStore.tags.set(cleaned.id, cleaned);
        },
      },
      settings: {
        get: async (key: string) => harness.activeStore.settings.get(key),
        put: async (row: { key: string; value: any }) => {
          harness.activeStore.settings.set(row.key, row);
        },
      },
      sync_logs: {
        add: async (row: any) => {
          harness.activeStore.syncLogs.push(row);
        },
      },
    },
  };
});

import { executeSync, type SyncTransport } from '../src/services/sync';
import { cleanFolderForDb, cleanNoteForDb, stripEncryptedNotePlaintext } from '../src/db';
import {
  setupMasterPassword,
  lockVault,
  encryptNotePayloadForSync,
  decryptNotePayloadFromSync,
  getSessionMasterKey,
} from '../src/services/crypto';

const dummySyncConfig: SyncConfig = {
  target: 'webdav',
  auto_sync_interval: 15,
  last_sync_time: 0,
  webdav: { url: 'https://mock.local', username: 'u', password: 'p', path: '/qalam', cors_proxy: false },
  dropbox: { access_token: '', path: '/QalamNote' },
  cloudflare: { url: '', token: '' },
  custom: { url: '', token: '' },
};

function createMemoryTransport(): SyncTransport {
  return {
    listRemote: async () =>
      Array.from(harness.remoteFiles.keys()).map((name) => ({
        name,
        pathOrUrl: name,
      })),
    downloadRemote: async (rf) => {
      const content = harness.remoteFiles.get(rf.name);
      if (content === undefined) {
        throw new Error(`Remote file not found: ${rf.name}`);
      }
      return content;
    },
    uploadRemote: async (filename, content) => {
      harness.remoteFiles.set(filename, content);
    },
    deleteRemote: async (filenameOrId) => {
      const lower = filenameOrId.replace(/\.md$/i, '').trim().toLowerCase();
      for (const key of Array.from(harness.remoteFiles.keys())) {
        if (key.replace(/\.md$/i, '').trim().toLowerCase() === lower) {
          harness.remoteFiles.delete(key);
        }
      }
    },
  };
}

function seedBaseFolder(store: DeviceStore, ts = 1700000000000) {
  const folder = cleanFolderForDb({
    id: 'folder-work-01',
    title: 'Catatan Kerja',
    created_time: ts,
    updated_time: ts,
    sync_status: 'pending',
    is_deleted: false,
    order: 1,
  });
  store.folders.set(folder.id, folder);
}

describe('Sync Conflict Handling & Data Safety', () => {
  let deviceA: DeviceStore;
  let deviceB: DeviceStore;
  let transport: SyncTransport;

  beforeEach(() => {
    lockVault();
    harness.remoteFiles.clear();
    deviceA = createDeviceStore('Laptop A');
    deviceB = createDeviceStore('Ponsel B');
    seedBaseFolder(deviceA);
    transport = createMemoryTransport();
  });

  afterEach(() => {
    lockVault();
  });

  it('1. resolves concurrent edits on A and B into 2 notes (remote kept + conflict copy tagged konflik-sync) with zero text loss', async () => {
    const t0 = 1760000000000;
    const noteA0 = cleanNoteForDb({
      id: 'note-shared-1',
      folder_id: 'folder-work-01',
      title: 'Rencana Proyek',
      body: 'Baris awal bersama',
      tags: ['kerja'],
      created_time: t0,
      updated_time: t0,
      sync_status: 'pending',
    });

    // Device A uploads initial baseline
    harness.activeStore = deviceA;
    deviceA.notes.set(noteA0.id, noteA0);
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    // Device B downloads baseline
    harness.activeStore = deviceB;
    await executeSync(dummySyncConfig, undefined, 'id', transport);
    const noteB0 = deviceB.notes.get('note-shared-1')!;
    expect(noteB0.base_remote_rev).toBeTruthy();

    // Both A and B edit independently before syncing
    deviceA.notes.set(
      'note-shared-1',
      cleanNoteForDb({
        ...deviceA.notes.get('note-shared-1')!,
        body: 'Edit dari Perangkat A: tambah target Q3',
        updated_time: t0 + 10_000,
        sync_status: 'pending',
      })
    );
    deviceB.notes.set(
      'note-shared-1',
      cleanNoteForDb({
        ...deviceB.notes.get('note-shared-1')!,
        body: 'Edit dari Perangkat B: tambah anggaran Q3',
        updated_time: t0 + 20_000,
        sync_status: 'pending',
      })
    );

    // A syncs first (no conflict yet)
    harness.activeStore = deviceA;
    const statusA1 = await executeSync(dummySyncConfig, undefined, 'id', transport);
    expect(statusA1.conflictsCount).toBe(0);

    // B syncs second -> detects remoteHash !== base_remote_rev -> creates conflict copy!
    harness.activeStore = deviceB;
    const statusB = await executeSync(dummySyncConfig, undefined, 'id', transport);
    expect(statusB.conflictsCount).toBe(1);
    expect(statusB.conflictNoteIds?.length).toBe(1);

    const bNotes = Array.from(deviceB.notes.values()).filter((n) => !n.is_deleted);
    expect(bNotes.length).toBe(2);

    const originalOnB = bNotes.find((n) => n.id === 'note-shared-1')!;
    const conflictCopyOnB = bNotes.find((n) => n.id !== 'note-shared-1')!;

    expect(originalOnB.body).toBe('Edit dari Perangkat A: tambah target Q3');
    expect(conflictCopyOnB.body).toBe('Edit dari Perangkat B: tambah anggaran Q3');
    expect(conflictCopyOnB.tags).toContain('konflik-sync');
    expect(conflictCopyOnB.tags).toContain('kerja');
    expect(conflictCopyOnB.conflict_original_id).toBe('note-shared-1');
    expect(conflictCopyOnB.title).toMatch(/^Rencana Proyek \(konflik \d{4}-\d{2}-\d{2} \d{2}:\d{2} - Ponsel B\)$/);

    // Safety backup snapshot stored before overwriting local note
    expect(deviceB.syncBackups.size).toBe(1);
    const savedBackup = Array.from(deviceB.syncBackups.values())[0];
    expect(savedBackup.snapshot.body).toBe('Edit dari Perangkat B: tambah anggaran Q3');

    // Syncing A again pulls down the conflict copy so both devices hold both versions
    harness.activeStore = deviceA;
    await executeSync(dummySyncConfig, undefined, 'id', transport);
    const aNotes = Array.from(deviceA.notes.values()).filter((n) => !n.is_deleted);
    expect(aNotes.length).toBe(2);
    expect(aNotes.some((n) => n.body.includes('Perangkat A'))).toBe(true);
    expect(aNotes.some((n) => n.body.includes('Perangkat B') && n.tags.includes('konflik-sync'))).toBe(true);
  });

  it('2. single-side edit on A propagates to B cleanly without conflict copies', async () => {
    const t0 = 1760000000000;
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-single-1',
      cleanNoteForDb({
        id: 'note-single-1',
        folder_id: 'folder-work-01',
        title: 'Catatan Tunggal',
        body: 'Isi versi 1',
        created_time: t0,
        updated_time: t0,
        sync_status: 'pending',
      })
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    harness.activeStore = deviceB;
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    // Only A edits
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-single-1',
      cleanNoteForDb({
        ...deviceA.notes.get('note-single-1')!,
        body: 'Isi versi 2 dari A',
        updated_time: t0 + 5000,
        sync_status: 'pending',
      })
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    // B syncs without editing
    harness.activeStore = deviceB;
    const statusB = await executeSync(dummySyncConfig, undefined, 'id', transport);
    expect(statusB.conflictsCount).toBe(0);
    const activeB = Array.from(deviceB.notes.values()).filter((n) => !n.is_deleted);
    expect(activeB.length).toBe(1);
    expect(activeB[0].body).toBe('Isi versi 2 dari A');
    expect(activeB[0].tags).not.toContain('konflik-sync');
  });

  it('3. ignores clock skew when B clock is 1 hour behind (download and conflict detection use hashes)', async () => {
    const t0 = 1760005000000;
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-clock-1',
      cleanNoteForDb({
        id: 'note-clock-1',
        folder_id: 'folder-work-01',
        title: 'Uji Jam Mundur',
        body: 'Awal',
        created_time: t0,
        updated_time: t0,
        sync_status: 'pending',
      })
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    harness.activeStore = deviceB;
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    // A makes a new edit whose timestamp is older than B's local updated_time (simulate A/B clock mismatch of 1 hour)
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-clock-1',
      cleanNoteForDb({
        ...deviceA.notes.get('note-clock-1')!,
        body: 'Perubahan valid meski timestamp lebih kecil 1 jam',
        updated_time: t0 - 3600_000,
        sync_status: 'pending',
      })
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    // B did NOT edit -> still receives A's change because remoteHash !== base_remote_rev
    harness.activeStore = deviceB;
    const statusBDownload = await executeSync(dummySyncConfig, undefined, 'id', transport);
    expect(statusBDownload.conflictsCount).toBe(0);
    expect(deviceB.notes.get('note-clock-1')!.body).toBe('Perubahan valid meski timestamp lebih kecil 1 jam');

    // Now test concurrent edits while B's clock is 1 hour BEHIND
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-clock-1',
      cleanNoteForDb({
        ...deviceA.notes.get('note-clock-1')!,
        body: 'Edit A kedua',
        updated_time: t0 + 1000,
        sync_status: 'pending',
      })
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    harness.activeStore = deviceB;
    deviceB.notes.set(
      'note-clock-1',
      cleanNoteForDb({
        ...deviceB.notes.get('note-clock-1')!,
        body: 'Edit B kedua dengan jam mundur 1 jam',
        updated_time: t0 - 3600_000,
        sync_status: 'pending',
      })
    );
    const statusBConflict = await executeSync(dummySyncConfig, undefined, 'id', transport);
    expect(statusBConflict.conflictsCount).toBe(1);

    const activeB = Array.from(deviceB.notes.values()).filter((n) => !n.is_deleted);
    expect(activeB.length).toBe(2);
    expect(activeB.some((n) => n.body === 'Edit A kedua')).toBe(true);
    expect(activeB.some((n) => n.body === 'Edit B kedua dengan jam mundur 1 jam' && n.tags.includes('konflik-sync'))).toBe(true);
  });

  it('4. edit vs delete conflict: restores note tagged konflik-sync instead of deleting data', async () => {
    const t0 = 1760010000000;
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-del-edit-1',
      cleanNoteForDb({
        id: 'note-del-edit-1',
        folder_id: 'folder-work-01',
        title: 'Catatan Penting',
        body: 'Konten awal penting',
        created_time: t0,
        updated_time: t0,
        sync_status: 'pending',
      })
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    harness.activeStore = deviceB;
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    // Scenario 4a: A edits and syncs; B deletes locally, then B syncs -> B restores instead of deleting!
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-del-edit-1',
      cleanNoteForDb({
        ...deviceA.notes.get('note-del-edit-1')!,
        body: 'Edit penting oleh A',
        updated_time: t0 + 5000,
        sync_status: 'pending',
      })
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    harness.activeStore = deviceB;
    deviceB.notes.set(
      'note-del-edit-1',
      cleanNoteForDb({
        ...deviceB.notes.get('note-del-edit-1')!,
        is_deleted: true,
        updated_time: t0 + 10000,
        sync_status: 'pending',
      })
    );
    const statusB = await executeSync(dummySyncConfig, undefined, 'id', transport);
    expect(statusB.conflictsCount).toBe(1);

    const rescuedOnB = deviceB.notes.get('note-del-edit-1')!;
    expect(rescuedOnB.is_deleted).toBe(false);
    expect(rescuedOnB.body).toBe('Edit penting oleh A');
    expect(rescuedOnB.tags).toContain('konflik-sync');

    // Scenario 4b: B deletes and syncs FIRST (removing from remote), while A edits before syncing -> A keeps note & tags konflik-sync!
    harness.activeStore = deviceB;
    // Remove konflik-sync tag & sync so both agree on baseline again
    deviceB.notes.set(
      'note-del-edit-1',
      cleanNoteForDb({ ...rescuedOnB, tags: [], updated_time: t0 + 20000, sync_status: 'pending' })
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);
    harness.activeStore = deviceA;
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    // Now B deletes and syncs first (remote file deleted, while folder remains on remote)
    harness.activeStore = deviceB;
    deviceB.notes.set(
      'note-del-edit-1',
      cleanNoteForDb({ ...deviceB.notes.get('note-del-edit-1')!, is_deleted: true, updated_time: t0 + 30000, sync_status: 'pending' })
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    // A edits before syncing
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-del-edit-1',
      cleanNoteForDb({
        ...deviceA.notes.get('note-del-edit-1')!,
        body: 'Edit lokal A setelah B hapus',
        updated_time: t0 + 35000,
        sync_status: 'pending',
      })
    );
    const statusA = await executeSync(dummySyncConfig, undefined, 'id', transport);
    expect(statusA.conflictsCount).toBe(1);
    const rescuedOnA = deviceA.notes.get('note-del-edit-1')!;
    expect(rescuedOnA.is_deleted).toBe(false);
    expect(rescuedOnA.body).toBe('Edit lokal A setelah B hapus');
    expect(rescuedOnA.tags).toContain('konflik-sync');
  });

  it('5. identical content modified on both A and B syncs cleanly with zero conflict copy', async () => {
    const t0 = 1760020000000;
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-same-1',
      cleanNoteForDb({
        id: 'note-same-1',
        folder_id: 'folder-work-01',
        title: 'Sama',
        body: 'Awal',
        created_time: t0,
        updated_time: t0,
        sync_status: 'pending',
      })
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    harness.activeStore = deviceB;
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    // Both edit to identical content independently
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-same-1',
      cleanNoteForDb({
        ...deviceA.notes.get('note-same-1')!,
        body: 'Konten identik',
        updated_time: t0 + 1000,
        sync_status: 'pending',
      })
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    harness.activeStore = deviceB;
    deviceB.notes.set(
      'note-same-1',
      cleanNoteForDb({
        ...deviceB.notes.get('note-same-1')!,
        body: 'Konten identik',
        updated_time: t0 + 5000,
        sync_status: 'pending',
      })
    );
    const statusB = await executeSync(dummySyncConfig, undefined, 'id', transport);
    expect(statusB.conflictsCount).toBe(0);

    const activeB = Array.from(deviceB.notes.values()).filter((n) => !n.is_deleted);
    expect(activeB.length).toBe(1);
    expect(activeB[0].sync_status).toBe('synced');
    expect(activeB[0].tags).not.toContain('konflik-sync');
  });

  it('6. encrypted note conflict produces ciphertext-only conflict copy in DB and both versions decrypt cleanly', async () => {
    const t0 = 1760030000000;
    const { salt } = await setupMasterPassword('test-conflict-e2ee-pass');
    const masterKey = getSessionMasterKey()!;
    const e2eeSettings = {
      e2ee: { enabled: true, is_unlocked: true, salt, auto_lock_minutes: 15 },
    };
    deviceA.settings.set('app_settings', { key: 'app_settings', value: e2eeSettings });
    deviceB.settings.set('app_settings', { key: 'app_settings', value: e2eeSettings });

    // Create initial encrypted note on A (stored stripped in DB)
    const enc0 = await encryptNotePayloadForSync(
      {
        id: 'note-enc-1',
        updated_time: t0,
        title: 'Catatan Rahasia',
        body: 'Isi awal terenkripsi',
        tags: ['rahasia'],
      },
      salt,
      masterKey
    );

    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-enc-1',
      stripEncryptedNotePlaintext(
        cleanNoteForDb({
          id: 'note-enc-1',
          folder_id: 'folder-work-01',
          title: 'Catatan Rahasia',
          body: 'Isi awal terenkripsi',
          tags: ['rahasia'],
          is_encrypted: true,
          encrypted_data: enc0,
          created_time: t0,
          updated_time: t0,
          sync_status: 'pending',
        })
      )
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    harness.activeStore = deviceB;
    await executeSync(dummySyncConfig, undefined, 'id', transport);
    expect(deviceB.notes.get('note-enc-1')!.base_remote_rev).toBeTruthy();

    // Concurrent encrypted edits on A and B
    const tA = t0 + 10_000;
    const encA = await encryptNotePayloadForSync(
      {
        id: 'note-enc-1',
        updated_time: tA,
        title: 'Catatan Rahasia',
        body: 'Versi terenkripsi dari A',
        tags: ['rahasia'],
      },
      salt,
      masterKey
    );
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-enc-1',
      stripEncryptedNotePlaintext(
        cleanNoteForDb({
          ...deviceA.notes.get('note-enc-1')!,
          updated_time: tA,
          encrypted_data: encA,
          sync_status: 'pending',
        })
      )
    );
    await executeSync(dummySyncConfig, undefined, 'id', transport);

    const tB = t0 + 20_000;
    const encB = await encryptNotePayloadForSync(
      {
        id: 'note-enc-1',
        updated_time: tB,
        title: 'Catatan Rahasia',
        body: 'Versi terenkripsi dari B',
        tags: ['rahasia'],
      },
      salt,
      masterKey
    );
    harness.activeStore = deviceB;
    deviceB.notes.set(
      'note-enc-1',
      stripEncryptedNotePlaintext(
        cleanNoteForDb({
          ...deviceB.notes.get('note-enc-1')!,
          updated_time: tB,
          encrypted_data: encB,
          sync_status: 'pending',
        })
      )
    );

    const statusB = await executeSync(dummySyncConfig, undefined, 'id', transport);
    expect(statusB.conflictsCount).toBe(1);

    const bNotes = Array.from(deviceB.notes.values()).filter((n) => !n.is_deleted);
    expect(bNotes.length).toBe(2);

    const origStored = bNotes.find((n) => n.id === 'note-enc-1')!;
    const copyStored = bNotes.find((n) => n.id !== 'note-enc-1')!;

    // Plaintext MUST NOT be written into DB for either note
    expect(origStored.title).toBe('');
    expect(origStored.body).toBe('');
    expect(copyStored.title).toBe('');
    expect(copyStored.body).toBe('');
    expect(copyStored.is_encrypted).toBe(true);
    expect(copyStored.conflict_original_id).toBe('note-enc-1');

    // Both decrypt cleanly using session masterKey bound to each note's ID & updated_time
    const origDecrypted = await decryptNotePayloadFromSync(
      origStored.encrypted_data!,
      { id: origStored.id, updated_time: origStored.updated_time },
      masterKey
    );
    const copyDecrypted = await decryptNotePayloadFromSync(
      copyStored.encrypted_data!,
      { id: copyStored.id, updated_time: copyStored.updated_time },
      masterKey
    );

    expect(origDecrypted.body).toBe('Versi terenkripsi dari A');
    expect(copyDecrypted.body).toBe('Versi terenkripsi dari B');
    expect(copyDecrypted.tags).toContain('konflik-sync');
    expect(copyDecrypted.tags).toContain('rahasia');
    expect(copyDecrypted.title).toMatch(/^Catatan Rahasia \(konflik \d{4}-\d{2}-\d{2} \d{2}:\d{2} - Ponsel B\)$/);
  }, 20000);

  it('7. preserves pending sync_status when mid-sync transfer fails', async () => {
    const t0 = 1760040000000;
    harness.activeStore = deviceA;
    deviceA.notes.set(
      'note-fail-1',
      cleanNoteForDb({
        id: 'note-fail-1',
        folder_id: 'folder-work-01',
        title: 'Gagal Upload',
        body: 'Belum selesai',
        created_time: t0,
        updated_time: t0,
        sync_status: 'pending',
      })
    );

    const failingTransport: SyncTransport = {
      ...transport,
      uploadRemote: async (filename, content) => {
        if (filename.startsWith('note-fail-1')) {
          throw new Error('Simulated network failure');
        }
        harness.remoteFiles.set(filename, content);
      },
    };

    const status = await executeSync(dummySyncConfig, undefined, 'id', failingTransport);
    expect(status.error).toBeTruthy();
    expect(deviceA.notes.get('note-fail-1')!.sync_status).toBe('pending');
  });
});
