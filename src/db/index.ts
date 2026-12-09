import Dexie, { type Table } from 'dexie';
import type { Note, Folder, Tag, Attachment, AppSettings, AppLanguage, NoteRevision, SRSCard, SyncBackup } from '../types';

export class QalamDB extends Dexie {
  notes!: Table<Note, string>;
  folders!: Table<Folder, string>;
  tags!: Table<Tag, string>;
  attachments!: Table<Attachment, string>;
  settings!: Table<{ key: string; value: any }, string>;
  sync_logs!: Table<{ id: string; timestamp: number; type: string; message: string; details?: any }, string>;
  revisions!: Table<NoteRevision, string>;
  srs_cards!: Table<SRSCard, string>;
  sync_backups!: Table<SyncBackup, string>;

  constructor() {
    super('QalamNotesDB');
    this.version(1).stores({
      notes: 'id, folder_id, is_todo, todo_completed, is_favorite, is_pinned, is_deleted, is_encrypted, updated_time, created_time, *tags',
      folders: 'id, parent_id, is_deleted, order',
      tags: 'id, title',
      attachments: 'id, name, created_time',
      settings: 'key',
      sync_logs: 'id, timestamp, type',
    });
    this.version(2).stores({
      revisions: 'id, note_id, created_time',
    });
    this.version(3).stores({
      attachments: 'id, name, note_id, created_time',
    });
    this.version(4).stores({
      srs_cards: 'id, note_id, due_date, interval',
    });
    this.version(5).stores({
      sync_backups: 'id, note_id, timestamp',
    });
  }
}

export const db = new QalamDB();
export const JoplinDB = QalamDB;

/**
 * Saves a revision snapshot for a note (keeps history clean, debounced in UI)
 */
export async function saveNoteRevision(noteId: string, title: string, body: string): Promise<NoteRevision | null> {
  if (!noteId || !body) return null;
  try {
    // Check if the latest revision is identical to current body to avoid redundant snapshots
    const latest = await db.revisions.where('note_id').equals(noteId).reverse().sortBy('created_time');
    if (latest.length > 0 && latest[0].body === body && latest[0].title === title) {
      return null;
    }

    const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;
    const rev: NoteRevision = {
      id: `rev_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      note_id: noteId,
      title: title || 'Untitled',
      body,
      created_time: Date.now(),
      word_count: wordCount,
    };
    await db.revisions.put(rev);

    // Keep at most 25 revisions per note to prevent unbounded local storage growth
    if (latest.length >= 25) {
      const toDelete = latest.slice(24);
      for (const r of toDelete) {
        await db.revisions.delete(r.id);
      }
    }
    return rev;
  } catch (err) {
    console.warn('Failed to save note revision:', err);
    return null;
  }
}

export async function getNoteRevisions(noteId: string): Promise<NoteRevision[]> {
  try {
    return await db.revisions.where('note_id').equals(noteId).reverse().sortBy('created_time');
  } catch (err) {
    console.warn('Failed to get note revisions:', err);
    return [];
  }
}

export async function deleteNoteRevision(id: string): Promise<void> {
  try {
    await db.revisions.delete(id);
  } catch (err) {
    console.warn('Failed to delete note revision:', err);
  }
}

/**
 * Tombstone / permanently deleted items management for cloud synchronization
 */
export async function getDeletedSyncIds(): Promise<string[]> {
  try {
    const row = await db.settings.get('sync_tombstones');
    return Array.isArray(row?.value) ? row.value : [];
  } catch {
    return [];
  }
}

export async function addDeletedSyncIds(ids: string[]): Promise<void> {
  const cleanList = ids.map((id) => (id || '').trim()).filter(Boolean);
  if (cleanList.length === 0) return;
  try {
    const current = await getDeletedSyncIds();
    const existingSet = new Set(current.map((x) => x.toLowerCase()));
    let changed = false;
    for (const id of cleanList) {
      if (!existingSet.has(id.toLowerCase())) {
        current.push(id);
        existingSet.add(id.toLowerCase());
        changed = true;
      }
    }
    if (changed) {
      const bounded = current.length > 1000 ? current.slice(-1000) : current;
      await db.settings.put({ key: 'sync_tombstones', value: bounded });
    }
  } catch (err) {
    console.warn('Failed to add sync tombstones:', err);
  }
}

export async function addDeletedSyncId(id: string): Promise<void> {
  if (!id) return;
  return addDeletedSyncIds([id]);
}

export async function removeDeletedSyncId(id: string): Promise<void> {
  if (!id) return;
  try {
    const current = await getDeletedSyncIds();
    const cleanId = id.trim().toLowerCase();
    const next = current.filter((x) => x.toLowerCase() !== cleanId);
    await db.settings.put({ key: 'sync_tombstones', value: next });
  } catch (err) {
    console.warn('Failed to remove sync tombstone:', err);
  }
}

/**
 * Sanitizes note objects to guarantee safe insertion into IndexedDB without multi-entry index or key errors
 */
export function cleanNoteForDb(note: Partial<Note> & { id?: string }): Note {
  const now = Date.now();
  const rawId = note.id ? String(note.id).trim() : '';
  const cleanId = rawId || `note-${now}-${Math.random().toString(36).substring(2, 8)}`;
  const cleanFolderId = note.folder_id ? String(note.folder_id).trim() : 'folder-welcome-01';

  // Safely extract tags: each element in *tags index must be a non-empty string
  let safeTags: string[] = [];
  if (Array.isArray(note.tags)) {
    safeTags = note.tags
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .map((t) => t.trim());
  } else if (typeof note.tags === 'string' && (note.tags as string).trim().length > 0) {
    safeTags = (note.tags as string)
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
  }

  return {
    id: cleanId,
    folder_id: cleanFolderId || 'folder-welcome-01',
    title: typeof note.title === 'string' ? note.title : '',
    body: typeof note.body === 'string' ? note.body : '',
    body_html: typeof note.body_html === 'string' ? note.body_html : '',
    is_todo: Boolean(note.is_todo),
    todo_completed:
      typeof note.todo_completed === 'number' && !isNaN(note.todo_completed) ? note.todo_completed : 0,
    todo_due: typeof note.todo_due === 'number' && !isNaN(note.todo_due) ? note.todo_due : 0,
    tags: safeTags,
    is_favorite: Boolean(note.is_favorite),
    is_pinned: Boolean(note.is_pinned),
    is_rtl: Boolean(note.is_rtl),
    text_direction: note.text_direction === 'rtl' ? 'rtl' : 'ltr',
    is_deleted: Boolean(note.is_deleted),
    is_encrypted: Boolean(note.is_encrypted),
    encrypted_data: note.encrypted_data || undefined,
    published_info: note.published_info || undefined,
    attachments: Array.isArray(note.attachments) ? note.attachments : [],
    created_time:
      typeof note.created_time === 'number' && !isNaN(note.created_time) && note.created_time > 0
        ? note.created_time
        : now,
    updated_time:
      typeof note.updated_time === 'number' && !isNaN(note.updated_time) && note.updated_time > 0
        ? note.updated_time
        : now,
    sync_time:
      typeof note.sync_time === 'number' && !isNaN(note.sync_time) && note.sync_time > 0
        ? note.sync_time
        : undefined,
    sync_status: (note.sync_status as any) || 'pending',
    order: typeof note.order === 'number' && !isNaN(note.order) ? note.order : 0,
    is_kanban: Boolean(note.is_kanban),
    kanban_data: note.kanban_data || undefined,
    kanban_status: note.kanban_status || undefined,
    base_remote_rev: typeof note.base_remote_rev === 'string' ? note.base_remote_rev : undefined,
    conflict_original_id: typeof note.conflict_original_id === 'string' ? note.conflict_original_id : undefined,
  };
}

/**
 * Removes all sensitive plaintext fields from an encrypted note before persisting to IndexedDB.
 * Plaintext must only live in React memory while the vault is unlocked.
 */
export function stripEncryptedNotePlaintext(note: Note): Note {
  if (!note.is_encrypted || !note.encrypted_data?.ciphertext || !note.encrypted_data?.iv) {
    return note;
  }
  return {
    ...note,
    title: '',
    body: '',
    body_html: '',
    tags: [],
    attachments: [],
    kanban_data: undefined,
  };
}

/**
 * Sanitizes folder objects to guarantee safe insertion into IndexedDB
 */
export function cleanFolderForDb(folder: Partial<Folder> & { id?: string }): Folder {
  const now = Date.now();
  const rawId = folder.id ? String(folder.id).trim() : '';
  const cleanId = rawId || `folder-${now}-${Math.random().toString(36).substring(2, 8)}`;
  const cleanTitle = typeof folder.title === 'string' && folder.title.trim() ? folder.title.trim() : 'Notebook';

  return {
    id: cleanId,
    title: cleanTitle,
    parent_id: typeof folder.parent_id === 'string' ? folder.parent_id.trim() : '',
    created_time:
      typeof folder.created_time === 'number' && !isNaN(folder.created_time) && folder.created_time > 0
        ? folder.created_time
        : now,
    updated_time:
      typeof folder.updated_time === 'number' && !isNaN(folder.updated_time) && folder.updated_time > 0
        ? folder.updated_time
        : now,
    sync_time:
      typeof folder.sync_time === 'number' && !isNaN(folder.sync_time) && folder.sync_time > 0
        ? folder.sync_time
        : undefined,
    sync_status: (folder.sync_status as any) || 'pending',
    is_deleted: Boolean(folder.is_deleted),
    order: typeof folder.order === 'number' && !isNaN(folder.order) ? folder.order : 0,
    published_info: folder.published_info || undefined,
  };
}

/**
 * Sanitizes tag objects to guarantee safe insertion into IndexedDB
 */
export function cleanTagForDb(tag: Partial<Tag> & { id?: string }): Tag {
  const now = Date.now();
  const rawId = tag.id ? String(tag.id).trim() : '';
  const cleanId = rawId || `tag-${now}-${Math.random().toString(36).substring(2, 6)}`;
  const cleanTitle = typeof tag.title === 'string' && tag.title.trim() ? tag.title.trim() : 'tag';

  return {
    id: cleanId,
    title: cleanTitle,
    created_time:
      typeof tag.created_time === 'number' && !isNaN(tag.created_time) && tag.created_time > 0
        ? tag.created_time
        : now,
    updated_time:
      typeof tag.updated_time === 'number' && !isNaN(tag.updated_time) && tag.updated_time > 0
        ? tag.updated_time
        : now,
  };
}

// Register Dexie hooks so ANY table mutation automatically passes through sanitizers
db.notes.hook('creating', function (_primKey, obj) {
  const cleaned = cleanNoteForDb(obj);
  Object.assign(obj, cleaned);
});

db.notes.hook('updating', function (mods: any) {
  if (mods.tags) {
    mods.tags = Array.isArray(mods.tags)
      ? mods.tags.filter((t: any): t is string => typeof t === 'string' && t.trim().length > 0).map((t: string) => t.trim())
      : [];
  }
  if (mods.order !== undefined) {
    mods.order = typeof mods.order === 'number' && !isNaN(mods.order) ? mods.order : 0;
  }
  if (mods.folder_id !== undefined) {
    mods.folder_id = String(mods.folder_id || 'folder-welcome-01').trim();
  }
  if (mods.updated_time !== undefined) {
    mods.updated_time = typeof mods.updated_time === 'number' && !isNaN(mods.updated_time) && mods.updated_time > 0 ? mods.updated_time : Date.now();
  }
});

db.folders.hook('creating', function (_primKey, obj) {
  const cleaned = cleanFolderForDb(obj);
  Object.assign(obj, cleaned);
});

db.folders.hook('updating', function (mods: any) {
  if (mods.order !== undefined) {
    mods.order = typeof mods.order === 'number' && !isNaN(mods.order) ? mods.order : 0;
  }
  if (mods.parent_id !== undefined) {
    mods.parent_id = typeof mods.parent_id === 'string' ? mods.parent_id.trim() : '';
  }
  if (mods.title !== undefined) {
    mods.title = typeof mods.title === 'string' && mods.title.trim() ? mods.title.trim() : 'Notebook';
  }
  if (mods.updated_time !== undefined) {
    mods.updated_time = typeof mods.updated_time === 'number' && !isNaN(mods.updated_time) && mods.updated_time > 0 ? mods.updated_time : Date.now();
  }
});

db.tags.hook('creating', function (_primKey, obj) {
  const cleaned = cleanTagForDb(obj);
  Object.assign(obj, cleaned);
});



export function getDefaultDeviceName(): string {
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    if (/android/i.test(ua)) return 'Android Device';
    if (/iphone|ipad|ipod/i.test(ua)) return 'Apple Device';
    if (/macintosh|mac os x/i.test(ua)) return 'Mac';
    if (/windows/i.test(ua)) return 'Windows PC';
    if (/linux/i.test(ua)) return 'Linux Device';
  }
  return 'Perangkat Ini';
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'qalam-dark',
  editor_mode: 'wysiwyg',
  markdown_view_mode: 'split',
  font_size: 14,
  date_format: 'DD/MM/YYYY',
  time_format: '24h',
  language: 'id',
  device_name: getDefaultDeviceName(),
  sync: {
    target: 'disabled',
    auto_sync_interval: 15,
    last_sync_time: 0,
    webdav: {
      url: 'https://webdav.nextcloud.com/remote.php/webdav/qalam/',
      username: '',
      password: '',
      path: '/qalam',
      cors_proxy: true,
    },
    dropbox: {
      access_token: '',
      path: '/QalamNote',
    },
    cloudflare: {
      url: '',
      token: '',
    },
    custom: {
      url: '',
      token: '',
    },
  },
  e2ee: {
    enabled: false,
    is_unlocked: false,
    salt: '',
    kdf: { alg: 'PBKDF2-SHA256', iterations: 600000 },
    auto_lock_minutes: 15,
  },
  gas: {
    provider: 'gas',
    web_app_url: '',
    author_name: 'Qalam User',
    auto_update_on_edit: true,
    publish_token: '',
  },
};

/**
 * Robust sanitizer that completely replaces any Joplin URLs, names, services, or leftovers
 */
export function sanitizeJoplinText(text: string): string {
  if (!text) return text;
  return text
    .replace(/https?:\/\/(?:discourse\.)?joplinapp\.org[^\s\)]*/gi, 'https://qalamnote.app')
    .replace(/discourse\.joplinapp\.org/gi, 'forum.qalamnote.app')
    .replace(/joplinapp\.org/gi, 'qalamnote.app')
    .replace(/Welcome to Joplin Web Notes!?/gi, 'Selamat Datang di Qalam Note!')
    .replace(/Welcome to Joplin/gi, 'Selamat Datang di Qalam Note')
    .replace(/Project Setup & Checklist/gi, 'Qalam Note: Menyiapkan Ruang Kerja')
    .replace(/Project Setup/gi, 'Menyiapkan Ruang Kerja')
    .replace(/Joplin\s*Web\s*Notes/gi, 'Qalam Note')
    .replace(/Joplin\s*Web\s*Note/gi, 'Qalam Note')
    .replace(/Joplin\s*Web/gi, 'Qalam Note')
    .replace(/Joplin\s*Cloud/gi, 'Qalam Cloud')
    .replace(/Joplin\s*Server/gi, 'Qalam Server')
    .replace(/Joplin\s*Web\s*Clipper/gi, 'Qalam Web Clipper')
    .replace(/Joplin\s*Desktop/gi, 'Qalam Note Desktop')
    .replace(/Joplin\s*Mobile/gi, 'Qalam Note Mobile')
    .replace(/Joplin\s*Notes/gi, 'Qalam Note')
    .replace(/Joplin\s*Note/gi, 'Qalam Note')
    .replace(/Joplin's/gi, "Qalam Note's")
    .replace(/joplin's/gi, "qalam's")
    .replace(/\s*\(seperti di Joplin\)/gi, '')
    .replace(/\s*\(like Joplin\)/gi, '')
    .replace(/\s*\(Gaya Simplenote\)/gi, '')
    .replace(/\s*\(Simplenote Style\)/gi, '')
    .replace(/layaknya Simplenote/gi, 'secara instan')
    .replace(/like Simplenote/gi, 'directly')
    .replace(/mirip Simplenote/gi, 'secara instan')
    .replace(/Simplenote/gi, 'Qalam Web')
    .replace(/Joplin/gi, 'Qalam Note')
    .replace(/joplin/g, 'qalam')
    .replace(/JOPLIN/g, 'QALAM NOTE');
}

/**
 * Returns default folders localized to the user's selected language
 */
export function getDefaultFolders(lang: AppLanguage = 'id'): Folder[] {
  const now = Date.now();
  if (lang === 'en') {
    return [
      {
        id: 'folder-welcome-01',
        title: 'Welcome to Qalam Note',
        parent_id: '',
        created_time: now,
        updated_time: now,
        is_deleted: false,
        order: 1,
      },
    ];
  }

  // Indonesian
  return [
    {
      id: 'folder-welcome-01',
      title: 'Selamat Datang di Qalam Note',
      parent_id: '',
      created_time: now,
      updated_time: now,
      is_deleted: false,
      order: 1,
    },
  ];
}

/**
 * Returns default tags localized to the user's selected language
 */
export function getDefaultTags(lang: AppLanguage = 'id'): Tag[] {
  const now = Date.now();
  if (lang === 'en') {
    return [
      { id: 'tag-welcome', title: 'welcome', created_time: now, updated_time: now },
      { id: 'tag-sync', title: 'sync', created_time: now, updated_time: now },
      { id: 'tag-security', title: 'security', created_time: now, updated_time: now },
      { id: 'tag-wiki', title: 'wiki', created_time: now, updated_time: now },
      { id: 'tag-publish', title: 'publish', created_time: now, updated_time: now },
      { id: 'tag-kanban', title: 'kanban', created_time: now, updated_time: now },
      { id: 'tag-editor', title: 'editor', created_time: now, updated_time: now },
      { id: 'tag-format', title: 'formatting', created_time: now, updated_time: now },
      { id: 'tag-productivity', title: 'productivity', created_time: now, updated_time: now },
      { id: 'tag-multimedia', title: 'multimedia', created_time: now, updated_time: now },
      { id: 'tag-license', title: 'license', created_time: now, updated_time: now },
      { id: 'tag-todo', title: 'todo', created_time: now, updated_time: now },
    ];
  }

  return [
    { id: 'tag-welcome', title: 'welcome', created_time: now, updated_time: now },
    { id: 'tag-sync', title: 'sinkronisasi', created_time: now, updated_time: now },
    { id: 'tag-security', title: 'keamanan', created_time: now, updated_time: now },
    { id: 'tag-wiki', title: 'wiki', created_time: now, updated_time: now },
    { id: 'tag-publish', title: 'publikasi', created_time: now, updated_time: now },
    { id: 'tag-kanban', title: 'kanban', created_time: now, updated_time: now },
    { id: 'tag-editor', title: 'editor', created_time: now, updated_time: now },
    { id: 'tag-format', title: 'format', created_time: now, updated_time: now },
    { id: 'tag-productivity', title: 'produktivitas', created_time: now, updated_time: now },
    { id: 'tag-multimedia', title: 'multimedia', created_time: now, updated_time: now },
    { id: 'tag-license', title: 'lisensi', created_time: now, updated_time: now },
    { id: 'tag-todo', title: 'tugas', created_time: now, updated_time: now },
  ];
}

/**
 * Returns preset notes localized cleanly to the user's selected language
 */
export function getSampleNotes(lang: AppLanguage = 'id'): Note[] {
  const now = Date.now();

  if (lang === 'en') {
    return [
      {
        id: 'note-01-welcome',
        folder_id: 'folder-welcome-01',
        title: '👋 Welcome to Qalam Note',
        body: `# Welcome to Qalam Note!

**Qalam Note** is a world-class, local-first second-brain and personal knowledge management (PKM) workstation designed for unrestricted writing in any world script (Latin & RTL), secured with client-side zero-knowledge encryption, and interconnected with bidirectional WikiLinks.

### 📚 Complete Guide & Knowledge Base (Click Links to Open):
1. [[☁️ Cloud Sync & Cross-Device Pairing Code]] — Connect WebDAV/Dropbox & pair a 2nd phone with 1 click.
2. [[🔐 End-to-End Encryption (E2EE) & Vault Security]] — Protect confidential notes with AES-GCM 256-bit encryption.
3. [[🌿 Publish Folders as Interactive Wiki (Zim-Style Digital Garden)]] — Turn notebooks & nested subfolders into a navigable public web wiki.
4. [[🌐 Web Publishing: Google Sheets, Cloudflare & Custom Server]] — Flexible hosting options with reader view.
5. [[📋 Multi-Project Kanban Boards & Client Live View]] — 4-column visual workflow with drag-and-drop and live client progress link.
6. [[🔍 Advanced Editor: Smart Markdown Paste, Source Inspector & Sync Scroll]] — Smart Paste, read-only Source Inspector, and bi-directional sync scroll.
7. [[📊 Advanced Formatting: Tables, Math KaTeX, Diagrams & RTL]] — Interactive tables, KaTeX formulas, Mermaid diagrams, and Arabic script.
8. [[⚡ Productivity Suite: Dual Editor, SRS Flashcards & Offline OCR]] — Split-screen dual editor (\`Ctrl+\\\`), SM-2 flashcards, offline OCR & social copy.
9. [[🎙️ Voice Memos, Freehand Sketches & Version History]] — Audio recording, drawing canvas, templates & time machine (\`Ctrl+Shift+H\`).
10. [[📜 GNU GPL v3 License, Privacy & Data Sovereignty]] — FOSS 4 software freedoms, zero-telemetry & SemVer 2.0.0.
11. [[✅ Workspace Setup & Task List]] — Interactive checklist, due date alarms, shortcuts cheat sheet, and multi-format exports.

---

### 🧠 Core Second Brain Features:
- **Bidirectional WikiLinks**: Type \`[[\` anywhere to link related notes instantly.
- **Interactive Folder Wiki (Zim-Style Digital Garden)**: Publish entire notebooks to the web with automated Google Sheets tabs and collapsible subfolder trees.
- **Multi-Project Dedicated Kanban Boards**: 4-column visual workflow with drag-and-drop and live client web publication.
- **Dual WYSIWYG & Markdown Editor**: Enhanced with Smart Markdown Paste, Read-Only Source Inspector with line numbers, and Bi-directional Sync Scroll.
- **Interactive Knowledge Graph (\`Ctrl+G\`)**: Explore interconnected thoughts in a 2D physics graph.
- **Universal Command Palette (\`Ctrl+K\`)**: Instant search and rapid keyboard actions.
- **Side-by-Side Dual Editor (\`Ctrl+\\\`) & Local OCR**: Split-screen editing and offline image-to-text extraction via WebAssembly.
- **Daily Notes (\`Alt+D\`) & Spaced Repetition Flashcards (SRS)**: Structured daily planners and self-paced study cards.
- **Revision History Time Machine (\`Ctrl+Shift+H\`)**: Restore past note snapshots anytime.
- **Voice Memos & Freehand Drawing**: Embed audio recordings or sketches directly in notes.
- **1-Click Export (\`Ctrl+P\`)**: Export clean Word documents (.docx), PDFs, or ZIP archives.

Create a new note or edit this one using the **+ New note** button above!`,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['welcome'],
        is_favorite: true,
        is_pinned: true,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000 * 12,
        updated_time: now - 3600000 * 12,
        sync_status: 'synced',
        order: 1,
      },
      {
        id: 'note-02-sync-pairing',
        folder_id: 'folder-welcome-01',
        title: '☁️ Cloud Sync & Cross-Device Pairing Code',
        body: `# Cloud Sync & Cross-Device Pairing Code

Qalam Note adheres to a strict **Local-First** philosophy: all your notes and attachments are stored locally on your device in browser IndexedDB, then synced securely to the cloud of your choice without third-party tracking servers.

### 1. Sync Storage Targets:
Open **Settings (\`Ctrl+,\`) > Synchronisation tab**:
- **WebDAV**: Connect your private Nextcloud, ownCloud, Synology NAS, Koofr, or any standard WebDAV server.
- **Dropbox**: Connect directly using official Dropbox OAuth 2.0 PKCE. Your notes are stored in \`/Apps/QalamNote\`.
- **Cloudflare Worker (Edge KV)**: Ultra-fast (<15ms) global edge sync powered by Cloudflare KV. Free 100k requests/day without maintenance.
- **Self-Hosted Server (Node.js / Docker)**: 100% data sovereignty. Runs a lightweight \`server.js\` script that stores encrypted sync files in \`sync_vault/\` on your VPS or Docker container.
- **Instant Keyboard Shortcut \`Ctrl+S\`**: Press \`Ctrl+S\` (or \`Cmd+S\` on macOS) anytime to trigger instant bidirectional sync without having to navigate menus!

---

### 2. ⚡ Cross-Device Pairing Code (No Password Retyping!)
No need to re-type complex server URLs, credentials, or long access tokens when you want to use Qalam Note on a second phone, tablet, or laptop:

#### How to Pair Devices:
1. **On Device 1 (Already Connected):**
   - Open **Settings > Synchronisation**.
   - Scroll down to **"Cross-Device Pairing Code"**.
   - Click **"Generate Pairing Code"**. A compact encoded code starting with \`QLMSYNC1_...\` is generated and copied to your clipboard (supports WebDAV, Dropbox, Cloudflare, and Self-Host).
2. **On Device 2 (Phone / Tablet / Second Computer):**
   - Open Qalam Note on your second device.
   - Go to **Settings > Synchronisation**.
   - Paste the code into **"Connect via Pairing Code from Another Device"**.
   - Click **"Apply & Connect"**.
3. **Done!** The second device is instantly configured, connection is verified, and ready for automatic background sync.

---

### 3. Sync + E2EE Security
When **End-to-End Encryption (E2EE)** is enabled, your notes are encrypted locally before being transmitted to WebDAV, Dropbox, Cloudflare, or your Self-Hosted Server. The remote storage only ever sees encrypted ciphertext that cannot be read without your master passphrase!`,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['sync'],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000 * 11,
        updated_time: now - 3600000 * 11,
        sync_status: 'synced',
        order: 2,
      },
      {
        id: 'note-03-e2ee',
        folder_id: 'folder-welcome-01',
        title: '🔐 End-to-End Encryption (E2EE) & Vault Security',
        body: `# End-to-End Encryption (E2EE) & Vault Security

Your privacy is our highest priority. Qalam Note provides client-side **AES-GCM 256-bit** encryption with PBKDF2 key derivation (100,000 iterations) using the modern Web Crypto API.

### Cryptographic Vault Architecture:
1. **Client-Side Key (Zero-Knowledge):** Encryption keys are derived directly from your master passphrase in your local browser memory. The key is **never** sent to any external server.
2. **Confidential Note Protection:** When the vault is locked, note content is scrambled into ciphertext that is impossible to decipher without your passphrase.
3. **Safe in the Cloud:** Synchronized notes on WebDAV or Dropbox remain encrypted with AES-256.

---

### How to Enable:
1. Open **Settings > Encryption tab** (or click the lock icon in the toolbar).
2. Enter your master passphrase (minimum 6 characters) and confirm it.
3. Click **"Enable End-to-End Encryption"**.
4. You can lock (*Lock Vault*) or unlock (*Unlock Vault*) your encrypted vault anytime.

> ⚠️ **IMPORTANT WARNING**: Because this encryption is *Zero-Knowledge*, there is no password recovery or reset mechanism. Please memorize and safeguard your master passphrase!`,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['security'],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000 * 10,
        updated_time: now - 3600000 * 10,
        sync_status: 'synced',
        order: 3,
      },
      {
        id: 'note-04-publish-wiki',
        folder_id: 'folder-welcome-01',
        title: '🌿 Publish Folders as Interactive Wiki (Zim-Style Digital Garden)',
        body: `# Publish Folders as Interactive Wiki (Zim-Style Digital Garden)

Turn an entire notebook—including all its nested subfolders and interconnected notes—into an elegant, searchable **Digital Garden** accessible to anyone on the web!

---

### 1. What is a Zim-Style Digital Garden?
Inspired by the renowned Zim Desktop Wiki methodology, Qalam Note enables you to publish a structured web wiki:
- **Hierarchical Sidebar Tree**: Readers see your entire notebook tree structure on the left sidebar, with collapsible folder icons.
- **Nested Subfolders as Sub-Topics**: If your published folder contains subfolders (and sub-subfolders), they are automatically bundled and rendered as nested sub-branches with breadcrumb trails (\`Home / Subfolder / Note Title\`).
- **Instant Client-Side SPA Navigation**: When readers click any internal \`[[WikiLink]]\`, the page switches instantly without reloading the browser.
- **Automatic Table of Contents (TOC)**: Automatically extracts \`H1\`–\`H3\` headings into an interactive sidebar outline that smoothly scrolls to sections.
- **Fast Instant Search**: Readers can filter across all pages in the wiki simultaneously.

---

### 2. Multi-Backend Publishing & Automated Cleanup:
Qalam Note's publishing engine is designed for zero storage waste across all backend options:
- **Google Sheets (Default)**: Automatically provisions a dedicated tab (\`Wiki - [FolderName]\`) in your spreadsheet. When you unpublish or delete a folder, its sheet tab is deleted immediately to preserve spreadsheet quota.
- **Cloudflare Worker (Edge KV)**: High-speed edge key-value storage (\`wiki:[folder_id]\`) across 300+ global datacenters with instant global propagation and zero CORS issues.
- **Self-Hosted Server (Node.js)**: Stores standalone JSON bundles in your private server directory with automatic file cleanup on unpublish.

---

### 3. How to Publish a Notebook:
1. Right-click any folder in the left sidebar (or click folder options > **"Publish as Wiki"**).
2. Customize the **Wiki Title**, **Description**, and choose the **Landing / Home Note** (defaults to \`index\` or \`readme\`).
3. Optional: Set a **Password Protection** (encrypted client-side using AES-GCM 256) for private team wikis.
4. Click **"Publish Wiki Now"** to generate your compact, shareable link!`,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['wiki', 'publish'],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000 * 9,
        updated_time: now - 3600000 * 9,
        sync_status: 'synced',
        order: 4,
      },
      {
        id: 'note-05-publish-gas',
        folder_id: 'folder-welcome-01',
        title: '🌐 Web Publishing: Google Sheets, Cloudflare & Custom Server',
        body: `# Web Publishing: Google Sheets, Cloudflare & Custom Server

Want to share an article, technical guide, meeting minutes, client progress dashboard, or public documentation without expensive hosting servers?

Qalam Note offers complete freedom in choosing your publishing backend according to your perspective:

---

### Comparison of the 4 Publishing Backends:

#### 1. 📊 Google Sheets & Google Apps Script (Default):
- **Characteristics**: Your own free Google Spreadsheet acts as a private, secure, and transparent cloud database.
- **Advantages**: 100% free with your personal Google account, zero credit card required, zero server maintenance, and data is organized neatly in readable spreadsheet rows that you can inspect anytime.
- **Special Features**: Supports multi-tab wikis (\`Wiki - [FolderName]\`) and automated cleanup upon unpublishing notes or folders.

#### 2. ⚡ Cloudflare Worker (Edge Serverless KV) — *Recommended Alternative*:
- **Characteristics**: Serverless execution deployed across 300+ Cloudflare global edge datacenters nearest to your readers.
- **Advantages**: Instant load times, 100,000 requests/day 100% FREE forever without needing a credit card, and native CORS headers that eliminate browser redirect delays.
- **Long-Term Protection**: A rock-solid, future-proof alternative if Google ever restricts or discontinues Google Apps Script web apps.

#### 3. 🌐 Self-Hosted Server (Node.js / Express / VPS / Docker / Railway):
- **Characteristics**: Delivers 100% data sovereignty (*self-hosted*).
- **Advantages**: A lightweight single-file script (\`server.js\`) that stores data cleanly in local JSON files on your own server (VPS, Raspberry Pi, Docker, Railway, Fly.io, etc.).
- **Zero Vendor Lock-in**: Completely independent of third-party ecosystems.

#### 4. 🐙 GitHub Gist / Repository:
- **Characteristics**: Connects directly to your personal GitHub account via Personal Access Token (PAT).
- **Advantages**: Notes are saved directly as *Secret Gists* under your personal profile without requiring any intermediary server.

---

### How to Configure Your Publishing Backend:
1. Open **Settings (Ctrl+,)** > **Web Publishing** tab.
2. Select your preferred provider card (Google Sheets, Cloudflare Worker, Self-Hosted Server, or GitHub Gist).
3. Click the **"Open Setup Guide & Copy Script"** button in the upper-right corner to view step-by-step instructions and copy ready-to-deploy scripts (\`Code.gs\`, \`worker.js\`, or \`server.js\`) in 1 click.
4. Paste your Web App URL, Worker endpoint, or token into the field provided, then click **"Apply & Save Settings"**.

---

### How to Publish Notes, Kanban Boards & Wikis:
- **Single Note**: Click the **Publish to Web** (globe icon 🌐) button on the editor toolbar, then click **"Publish Note"**.
- **Kanban Board (Client Live View)**: Click **"Publish Board"** to produce a real-time agile project progress dashboard for clients.
- **Folder Wiki (Digital Garden)**: Right-click any folder > **"Publish as Wiki"** to present all nested subfolders and notes as a modern interactive web book.
- **Compact Encrypted Links**: All generated public URLs use a clean, compact encrypted structure (**?k=\<cipher\>** or **?w=\<cipher\>**), keeping your actual backend URLs private.

---

### Updating & Unpublishing:
- **Update Note:** Edit this note or drag Kanban cards, re-open the publish modal, and click **"Update Note"**.
- **Unpublish:** Click **"Unpublish Note"** anytime to remove it from public access and delete its data from the backend.`,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['publish'],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000 * 8,
        updated_time: now - 3600000 * 8,
        sync_status: 'synced',
        order: 5,
      },
      {
        id: 'note-06-kanban',
        folder_id: 'folder-welcome-01',
        title: '📋 Multi-Project Kanban Boards & Client Live View',
        body: `# Multi-Project Kanban Boards & Client Live View

Manage projects, task pipelines, and client deliverables visually without leaving Qalam Note!

---

### 1. 4-Column Visual Agile Workflow
Switch between standard note writing and Kanban board mode:
- **Backlog**: New tasks, ideas, and incoming backlog items.
- **In Progress**: Active work currently being tackled.
- **Review**: Tasks undergoing quality assurance or client feedback.
- **Done**: Completed deliverables and archived tasks.

---

### 2. Task Cards & Drag-and-Drop:
- **Drag-and-Drop**: Smoothly drag cards between columns as work progresses.
- **Priority Badges**: Set High, Medium, or Low urgency.
- **Due Dates & Sub-Checklists**: Track milestones with progress percentages.

---

### 3. 🌐 Client Live Progress View:
Need to provide clients or stakeholders with a real-time progress update?
- Click **"Publish Board"** on the Kanban header.
- Generates a read-only live web link showing an interactive progress bar, column states, and completed milestones.
- As you move cards in Qalam Note, the client view stays up to date!

---

### 4. 1-Click Note <-> Kanban Conversion:
- Any regular checklist note with \`- [ ]\` items can be converted into a Kanban board with 1 click.
- Need plain text again? Convert the Kanban board back into a clean Markdown checklist anytime.`,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['kanban'],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000 * 7,
        updated_time: now - 3600000 * 7,
        sync_status: 'synced',
        order: 6,
      },
      {
        id: 'note-07-editor-splitview',
        folder_id: 'folder-welcome-01',
        title: '🔍 Advanced Editor: Smart Markdown Paste, Source Inspector & Sync Scroll',
        body: `# Advanced Editor: Smart Markdown Paste, Source Inspector & Sync Scroll

Qalam Note features a precision-engineered dual-engine editor designed for writing speed, clarity, and structural accuracy.

---

### 1. Flexible Three-State Editor Modes:
Toggle easily using the top bar buttons or shortcut \`Ctrl+Shift+E\`:
- **Rich Text (WYSIWYG)**: Word-processor visual editing with instant formatting.
- **Pure Markdown**: Distraction-free plain-text code view.
- **Markdown Split View**: Side-by-side editing pane with live rendered preview.

---

### 2. ⚡ Smart Markdown Paste Engine:
Pasting content from the web or other applications is completely frictionless:
- **Raw Markdown Detection**: Paste raw markdown text into WYSIWYG mode, and Qalam Note instantly parses headings, bold text, code blocks, and lists into live elements.
- **Clean HTML Stripping**: Paste rich articles from websites without getting messy bloated styles—clean semantic markdown is automatically preserved.

---

### 3. 🔬 Read-Only Source Inspector:
Need to verify the exact HTML/Markdown structure behind your visual document?
- Open the **Source Inspector** drawer.
- Features line numbering, syntax highlighting, and live bidirectional cursor tracking: click any paragraph in the visual editor, and the Inspector highlights the matching source code line!

---

### 4. ↕️ Bi-directional Synchronized Scrolling:
In Split View mode, scrolling the editor smoothly and proportionally synchronizes the preview pane to the exact matching paragraph, preventing you from losing context in long documents!`,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['editor'],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000 * 6,
        updated_time: now - 3600000 * 6,
        sync_status: 'synced',
        order: 7,
      },
      {
        id: 'note-08-formatting-tables',
        folder_id: 'folder-welcome-01',
        title: '📊 Advanced Formatting: Tables, Math KaTeX, Diagrams & RTL',
        body: `# Advanced Formatting: Tables, Math KaTeX, Diagrams & RTL

Qalam Note supports comprehensive rich formatting for academic, technical, business, and multilingual needs.

---

### 1. Interactive Table Engine
Create and format tables directly using the **Table** button on the editor toolbar:

| No | Feature Module | Offline Ready | Security / Encryption | Status |
| :---: | :--- | :---: | :---: | :---: |
| 1 | Dexie.js Storage | Yes (PWA) | AES-GCM 256-bit | Active |
| 2 | Dropbox Sync | Yes (Queue) | PKCE Token / Pairing | Active |
| 3 | GAS Web Publishing | Yes (Preview) | Google Sheets DB | Active |
| 4 | PDF & DOCX Export | Yes (Local) | Zero Server Transmission | Active |

*Tip: In Rich Text (WYSIWYG) mode, right-click or use the table popover menu to add/remove rows, columns, change text alignment, or export to CSV.*

---

### 2. Mathematical Formulas (KaTeX / LaTeX)
Write everyday arithmetic, algebra, fractions, powers, and roots effortlessly:
- **Everyday Arithmetic:** $15 + 27 = 42$, $50 - 18 = 32$, $7 \\times 8 = 56$, and $24 \\div 6 = 4$.
- **Fractions (Per-per-an):** Simple fraction $\\frac{1}{2} + \\frac{1}{3} = \\frac{5}{6}$, mixed number $2\\frac{1}{2} = \\frac{5}{2}$, and nested fraction $\\frac{\\frac{a}{b}}{\\frac{c}{d}} = \\frac{ad}{bc}$.
- **Powers & Roots:** $2^3 = 8$, $x^{-2} = \\frac{1}{x^2}$, $\\sqrt{25} = 5$, and $c = \\sqrt{a^2 + b^2}$.
- **Step-by-Step Calculation (Aligned):**
$$
\\begin{aligned}
2x + 5 &= 15 \\\\
2x &= 15 - 5 \\\\
2x &= 10 \\\\
x &= 5
\\end{aligned}
$$
- **Quadratic Formula:**
$$
x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}
$$

> 💡 **Official KaTeX Guide:** Open the math cheat sheet modal or explore the [Official KaTeX Supported Functions Guide (katex.org)](https://katex.org/docs/supported.html).

---

### 3. Flowcharts & Diagrams (Mermaid.js)
Generate flowcharts from clean plain-text syntax:

\`\`\`mermaid
graph TD
    A[New Note] --> B{Select Script Direction}
    B -->|Latin Script| C[LTR Mode]
    B -->|Arabic Script| D[RTL Mode]
    C --> E[Local IndexedDB Save]
    D --> E
    E --> F[Cloud Sync / Pairing Code]
    E --> G[Publish to Web via GAS]
\`\`\`

---

### 4. Bidirectional Writing (Bidi LTR & RTL)
Qalam Note natively supports Arabic, Hebrew, and mixed multilingual texts:

<div dir="rtl">

> **العِلْمُ صَيْدٌ وَالكِتَابَةُ قَيْدُهُ**

</div>

> *(Knowledge is prey, and writing is its bond)*

Use the **LTR** and **RTL** buttons on the toolbar to control direction per paragraph cleanly without disturbing surrounding layouts.`,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['formatting'],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000 * 5,
        updated_time: now - 3600000 * 5,
        sync_status: 'synced',
        order: 8,
      },
      {
        id: 'note-09-productivity-tools',
        folder_id: 'folder-welcome-01',
        title: '⚡ Productivity Suite: Dual Editor, SRS Flashcards & Offline OCR',
        body: `# Productivity Suite: Dual Editor, SRS Flashcards & Offline OCR

Power-user tools built directly into Qalam Note to accelerate learning, research, and content publishing.

---

### 1. 🪟 Side-by-Side Dual Note Editor (\`Ctrl+\\\`):
Work on two different notes at the same time:
- Press \`Ctrl+\\\` (or click the Split Editor icon).
- Open reference materials or research notes on the left while drafting your final document on the right.
- Both editor panes remain fully responsive and automatically save in real time!

---

### 2. 📇 Spaced Repetition System (SRS) Flashcards:
Master your study materials using the proven SuperMemo SM-2 algorithm:
- Turn key concepts or Q&A pairs into flashcards directly from your notes.
- Study cards with active recall intervals: **Again**, **Hard**, **Good**, and **Easy**.
- Review cards on schedule to commit knowledge to long-term memory.

---

### 3. 📷 100% Local Offline OCR (Tesseract.js):
Extract text from images, textbook photos, and screenshots:
- Drop or paste any image into the OCR tool.
- Text is recognized and extracted directly inside your browser using WebAssembly.
- **Zero Cloud Transmission**: Your private photos never leave your device!

---

### 4. 🔍 Advanced Search Operators:
Find any note in milliseconds:
- \`tag:wiki\` — Find notes tagged with wiki.
- \`folder:"My Project"\` — Filter by specific notebook.
- \`is:todo\` or \`is:favorite\` — Filter tasks or bookmarked notes.

---

### 5. 📢 Social Markdown Copy:
Publish ready-to-share summaries to social media:
- Click **Social Copy** on the note menu.
- Generates clean, properly formatted text ready for Twitter/X threads, LinkedIn posts, Discord, or WhatsApp without manual re-editing!`,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['productivity'],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000 * 4,
        updated_time: now - 3600000 * 4,
        sync_status: 'synced',
        order: 9,
      },
      {
        id: 'note-10-multimedia-productivity',
        folder_id: 'folder-welcome-01',
        title: '🎙️ Voice Memos, Freehand Sketches & Version History',
        body: `# Voice Memos, Freehand Sketches & Version History

Qalam Note is more than a standard text editor—it is a creative multimedia workstation that operates directly within your browser!

---

### 1. 🎙️ Voice Memo Recorder
Need to capture quick thoughts, lectures, or meetings without typing?
- **How to Record:** Click the **Microphone** icon on the editor toolbar.
- **Recorder Controls:** Features live duration timer, real-time waveform visualization, pause/resume, and instant save.
- **Safe Local Storage:** Audio recordings are stored directly in your device IndexedDB (high-fidelity WebM/OGG audio).
- **Interactive Audio Player:** Notes embed a native audio player that can be replayed instantly offline.

---

### 2. 🎨 Freehand Drawing & Sketch Canvas
Need to sketch a diagram, brainstorm an architecture plan, write formulas by hand, or sign a note?
- **How to Open:** Click the **Brush / Drawing Canvas** icon on the editor toolbar.
- **Creative Tools:** Customizable brush stroke widths, curated color palettes, eraser, and canvas clear button.
- **1-Click Insert:** Once finished, click **"Insert into Note"** to place a crisp transparent PNG sketch right inside your document.

---

### 3. ⏳ Version History Time Machine
Accidentally deleted a paragraph or need to review what you wrote yesterday?
- **Shortcut:** Press \`Ctrl+Shift+H\` (or go to **Tools > Revision History**).
- **Automatic Snapshots:** Qalam Note silently saves historical revisions in the background while you write.
- **Diff Comparison & Restore:** Inspect revision timestamps, compare differences, and restore past versions with 1 click!

---

### 4. 📋 Pre-built Note Templates
Save time with structured productivity frameworks:
- **Shortcut:** Press \`Ctrl+Shift+T\` (or click the **Templates** icon on the toolbar).
- **Included Templates:**
  - **Daily Planner:** Priorities, time blocks, and evening reflections.
  - **Meeting Minutes:** Objectives, attendees, discussion highlights, and action items.
  - **Book Summary:** Core premise, key quotes, and actionable takeaways.
  - **Cornell Note-Taking:** Cue keywords, notes column, and bottom summary.
- **Instant Daily Note:** Press \`Alt+D\` anytime to create or open today's journal note!`,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['multimedia'],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000 * 3,
        updated_time: now - 3600000 * 3,
        sync_status: 'synced',
        order: 10,
      },
      {
        id: 'note-11-license-sovereignty',
        folder_id: 'folder-welcome-01',
        title: '📜 GNU GPL v3 License, Privacy & Data Sovereignty',
        body: `# GNU GPL v3 License, Privacy & Data Sovereignty

Qalam Note is built upon an unwavering foundation of **Free and Open Source Software (FOSS)**, user data sovereignty, and uncompromising privacy.

---

### 1. Official License: GNU General Public License v3.0 (GNU GPL v3)
Qalam Note is licensed under the **GNU General Public License version 3.0 (GNU GPL v3)** published by the *Free Software Foundation (FSF)*.

#### 🌟 4 Essential User Freedoms:
1. **Freedom 0:** The freedom to run the program as you wish, for any purpose without commercial restrictions.
2. **Freedom 1:** The freedom to study how the program works and adapt it to your specific needs.
3. **Freedom 2:** The freedom to redistribute copies of the program to help your neighbor and community.
4. **Freedom 3:** The freedom to distribute copies of your modified versions under the same GNU GPL v3 terms (*Copyleft principle*).

Read the complete official license text at: [gnu.org/licenses/gpl-3.0.html](https://www.gnu.org/licenses/gpl-3.0.html).

---

### 2. Guaranteed Data Sovereignty & Zero Telemetry
- **Zero Telemetry:** Qalam Note contains zero tracking scripts, zero Google Analytics, and zero third-party reporting.
- **True Local-First:** Your notes, attachments, and settings are 100% stored on your machine using Dexie.js (IndexedDB).
- **Open Cryptographic Standards:** Client-side E2EE uses W3C standard Web Crypto API (AES-GCM 256-bit with PBKDF2). Master keys never leave your browser memory.
- **Zero Vendor Lock-in:** Export your notes anytime to Markdown (.md), PDF, Microsoft Word (.docx), HTML, or standard JSON backups.

---

### 3. Semantic Versioning (SemVer)
This application adheres to **Semantic Versioning 2.0.0 (MAJOR.MINOR.PATCH)**:
- **MAJOR (1.0.0):** Foundational architecture or database schema migrations.
- **MINOR (1.4.0):** Backwards-compatible features (e.g. Multi-Backend Publishing & Sync, Folder Wiki, Kanban Boards, Voice Memos).
- **PATCH (1.4.1):** Bug fixes, performance optimizations, and polish.

Check current version details, release dates, local storage usage, and changelogs under **Settings (Ctrl+,) > About tab**!`,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['license'],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000 * 2,
        updated_time: now - 3600000 * 2,
        sync_status: 'synced',
        order: 11,
      },
      {
        id: 'note-12-todo-workspace',
        folder_id: 'folder-welcome-01',
        title: '✅ Workspace Setup & Task List',
        body: `# Workspace Setup & Task List

Notes in **Qalam Note** support an integrated To-Do checklist mode with due date reminders!

### Today's Getting Started Checklist:
- [x] Explore the 3-panel Qalam Note workspace
- [x] Review the welcome guide and WikiLinks
- [ ] Create your first notebook in the left sidebar
- [ ] Toggle editor modes: Rich Text (WYSIWYG), Pure Markdown, or Split View (\`Ctrl+Shift+E\`)
- [ ] Try \`Ctrl+K\` to open the Universal Command Palette
- [ ] View note relationship connections by pressing \`Ctrl+G\`
- [ ] Set up WebDAV or Dropbox sync and try the Device Pairing Code
- [ ] Test publishing a notebook as an interactive Zim Wiki
- [ ] Install the PWA to your device home screen or desktop

---

### Exporting & Backups:
You can export this note or your entire library anytime:
- **Ctrl+P**: Quick export to PDF or plain Markdown (.md).
- **Note Options**: Export to Microsoft Word (.docx) or standalone HTML.
- **Folder ZIP Export**: Right-click any notebook in the sidebar to export all notes to a structured ZIP archive.`,
        is_todo: true,
        todo_completed: 0,
        todo_due: now + 86400000 * 2, // due in 2 days
        tags: ['todo'],
        is_favorite: true,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now - 3600000,
        updated_time: now - 3600000,
        sync_status: 'synced',
        order: 12,
      },
    ];
  }

  // Indonesian default
  return [
    {
      id: 'note-01-welcome',
      folder_id: 'folder-welcome-01',
      title: '👋 Selamat Datang di Qalam Note',
      body: `# Selamat Datang di Qalam Note!

**Qalam Note** adalah aplikasi *Second Brain* dan PKM modern berbasis *Local-First* yang dirancang untuk kebebasan menulis aksara dunia (Latin & RTL), aman dengan enkripsi lokal, dan saling terhubung dengan WikiLinks dua arah.

### 📚 Panduan Lengkap Memulai (Klik Tautan untuk Membuka):
1. [[☁️ Sinkronisasi Cloud & Kode Pairing Antar-Perangkat]] — Hubungkan WebDAV/Dropbox & sambungkan HP kedua dengan 1 klik.
2. [[🔐 Enkripsi End-to-End (E2EE) & Keamanan Brankas]] — Amankan catatan rahasia dengan AES-GCM 256-bit berbasis Web Crypto.
3. [[🌿 Publikasi Folder sebagai Wiki Interaktif (Zim-Style Digital Garden)]] — Terbitkan buku catatan & subfoldernya menjadi situs wiki publik interaktif.
4. [[🌐 Publikasi Web: Google Sheets, Cloudflare & Server Mandiri]] — Pilihan backend fleksibel dengan tampilan Reader View.
5. [[📋 Papan Kanban Multi-Proyek & Progres Klien]] — Alur kerja visual 4 kolom dengan drag-and-drop dan tautan progres web untuk klien.
6. [[🔍 Editor Lanjut: Smart Markdown Paste, Source Inspector & Sync Scroll]] — Smart Paste, penilik kode sumber (Inspector), dan sinkronisasi gulir dua arah.
7. [[📊 Format Lanjut: Tabel, Rumus KaTeX, Diagram & Aksara RTL]] — Contoh tabel interaktif, matematika KaTeX, diagram Mermaid, dan aksara Arab.
8. [[⚡ Alat Produktivitas: Layar Belah Dual Editor, Flashcard SRS & OCR Lokal]] — Buka dua catatan berdampingan (\`Ctrl+\\\`), kartu belajar SM-2, OCR lokal & salin medsos.
9. [[🎙️ Memo Suara, Sketsa Gambar & Riwayat Versi]] — Panduan audio memo, kanvas coretan, templat & mesin waktu (\`Ctrl+Shift+H\`).
10. [[📜 Lisensi GNU GPL v3, Privasi & Kedaulatan Data]] — Panduan lisensi FOSS, 4 kebebasan software & zero-telemetry.
11. [[✅ Rencana Memulai & Daftar Tugas]] — Coba checklist To-Do, daftar pintasan kibor, dan ekspor multi-format (DOCX, PDF, ZIP).

---

### 🧠 Fitur Produktivitas Utama:
- **Tautan Dua Arah (WikiLinks)**: Cukup ketik \`[[\` di mana saja untuk menautkan catatan secara instan.
- **Publikasi Wiki Interaktif (Zim-Style Digital Garden)**: Terbitkan seluruh buku catatan ke web dengan tab otomatis di Google Sheets dan pohon hierarki subfolder.
- **Papan Kanban Multi-Proyek**: Alur kerja visual 4 kolom dengan drag-and-drop dan publikasi web untuk pemantauan klien.
- **Editor Teks Kaya & Markdown Ganda**: Dilengkapi Smart Markdown Paste, Penampil Kode Sumber (Inspector) dengan nomor baris, dan Sinkronisasi Gulir Dua Arah.
- **Grafik Pengetahuan Interaktif (\`Ctrl+G\`)**: Visualisasikan hubungan antar ide dalam grafik fisika 2D.
- **Universal Command Palette (\`Ctrl+K\`)**: Akses seluruh perintah dan cari catatan layaknya Spotlight.
- **Layar Belah Multi-Catatan (\`Ctrl+\\\`) & OCR Lokal**: Buka dua catatan berdampingan serta pindai teks dari gambar secara lokal tanpa kirim ke server.
- **Catatan Harian (\`Alt+D\`) & Flashcard Pengulangan Berjarak (SRS)**: Jurnal harian otomatis dan kartu belajar mandiri dengan algoritma SM-2.
- **Riwayat Versi / Time Machine (\`Ctrl+Shift+H\`)**: Pulihkan snapshot catatan lampau kapan saja.
- **Rekam Suara & Sketsa Tangan**: Sisipkan memo audio atau coretan diagram langsung ke dalam catatan.
- **Cetak & Ekspor Dokumen (\`Ctrl+P\`)**: Unduh ke Word (.docx), PDF berformat rapi, atau arsip ZIP.

Silakan buat catatan baru atau sunting catatan ini dengan tombol **+ Catatan baru** di bilah atas!`,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: ['welcome'],
      is_favorite: true,
      is_pinned: true,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000 * 12,
      updated_time: now - 3600000 * 12,
      sync_status: 'synced',
      order: 1,
    },
    {
      id: 'note-02-sync-pairing',
      folder_id: 'folder-welcome-01',
      title: '☁️ Sinkronisasi Cloud & Kode Pairing Antar-Perangkat',
      body: `# Sinkronisasi Cloud & Kode Pairing Antar-Perangkat

Qalam Note menerapkan arsitektur **Local-First**: catatan Anda disimpan terlebih dahulu di browser perangkat Anda menggunakan IndexedDB, lalu disinkronkan secara aman ke cloud pilihan Anda tanpa server pihak ketiga.

### 1. Pilihan Target Sinkronisasi:
Buka **Pengaturan (\`Ctrl+,\`) > Tab Sinkronisasi**:
- **WebDAV**: Kompatibel dengan Nextcloud, ownCloud, Synology NAS, Koofr, atau server WebDAV pribadi. Cukup masukkan URL server, nama pengguna, dan kata sandi.
- **Dropbox**: Terhubung langsung menggunakan alur otorisasi resmi Dropbox (OAuth 2.0 PKCE) atau token akses pribadi. Catatan Anda disimpan aman di folder \`/Apps/QalamNote\`.
- **Cloudflare Worker (Edge KV)**: Sinkronisasi ultra cepat (<15ms) global edge berbasis Cloudflare KV. Kuota gratis 100.000 permintaan/hari tanpa perlu sewa server.
- **Server Mandiri (Node.js / Docker / VPS)**: Kedaulatan data 100%. Menggunakan berkas skrip \`server.js\` ringan yang menyimpan brankas berkas di folder \`sync_vault/\` server pribadi Anda.
- **Pintasan Cepat \`Ctrl+S\`**: Tekan \`Ctrl+S\` (atau \`Cmd+S\` di Mac) kapan saja untuk langsung menyinkronkan catatan aktif Anda ke cloud secara instan tanpa perlu repot membuka menu!

---

### 2. ⚡ Fitur Unggulan: Kode Pairing Antar-Perangkat (Device Pairing)
Tidak perlu mengetik ulang server, token panjang, atau kata sandi saat Anda ingin menggunakan Qalam Note di HP, tablet, atau laptop kedua!

#### Cara Menggunakan Kode Pairing:
1. **Di Perangkat Pertama (yang sudah terhubung sync):**
   - Buka **Pengaturan > Sinkronisasi**.
   - Gulir ke bagian **"Kode Pairing Antar-Perangkat"**.
   - Klik tombol **"Buat Kode Pairing"**. Kode ringkas terenkripsi berawalan \`QLMSYNC1_...\` akan disalin ke clipboard Anda (mendukung WebDAV, Dropbox, Cloudflare, dan Server Mandiri).
2. **Di Perangkat Kedua (HP / Tablet / Laptop Lain):**
   - Buka Qalam Note di perangkat kedua.
   - Buka **Pengaturan > Sinkronisasi**.
   - Tempelkan kode pairing tersebut ke kolom **"Sambungkan dari Kode Pairing Perangkat Lain"**.
   - Klik **"Terapkan & Sambungkan"**.
3. **Selesai!** Perangkat kedua langsung terhubung, koneksi diverifikasi otomatis, dan siap melakukan sinkronisasi instan.

---

### 3. Keamanan Sinkronisasi + E2EE
Jika Anda mengaktifkan **Enkripsi End-to-End (E2EE)**, catatan Anda dienkripsi secara lokal di perangkat sebelum dikirim ke WebDAV, Dropbox, Cloudflare, atau Server Mandiri. Pihak penyedia cloud hanya menyimpan ciphertext terenkripsi yang mustahil dibaca oleh siapa pun tanpa kata sandi utama Anda!`,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: ['sinkronisasi'],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000 * 11,
      updated_time: now - 3600000 * 11,
      sync_status: 'synced',
      order: 2,
    },
    {
      id: 'note-03-e2ee',
      folder_id: 'folder-welcome-01',
      title: '🔐 Enkripsi End-to-End (E2EE) & Keamanan Brankas',
      body: `# Enkripsi End-to-End (E2EE) & Keamanan Brankas

Privasi Anda adalah prioritas utama kami. Qalam Note menghadirkan enkripsi sisi-klien **AES-GCM 256-bit** dengan derivasi kunci PBKDF2 (100.000 putaran) berbasis Web Crypto API standar industri perbankan.

### Cara Kerja Brankas Kriptografi:
1. **Kunci Sisi-Klien (Zero-Knowledge):** Kunci enkripsi dibentuk langsung dari kata sandi utama (*master passphrase*) di memori perangkat Anda. Kunci ini **tidak pernah** dikirimkan ke server atau jaringan mana pun.
2. **Perlindungan Dokumen Rahasia:** Saat brankas dikunci, teks catatan diacak menjadi ciphertext yang mustahil diuraikan tanpa kata sandi.
3. **Aman di Cloud:** Berkas yang disinkronkan ke WebDAV atau Dropbox tetap dalam kondisi terenkripsi AES-256.

---

### Langkah Mengaktifkan:
1. Buka **Pengaturan > Tab Enkripsi** (atau klik ikon gembok di bilah alat).
2. Masukkan kata sandi utama Anda (minimal 6 karakter) dan lakukan konfirmasi.
3. Klik tombol **"Aktifkan Enkripsi End-to-End"**.
4. Anda dapat mengunci (*Lock Vault*) atau membuka (*Unlock Vault*) brankas catatan kapan pun.

> ⚠️ **PERINGATAN PENTING**: Karena enkripsi ini menerapkan prinsip *Zero-Knowledge*, tidak ada sistem pemulihan atau *reset password*. Harap simpan dan ingat kata sandi utama Anda dengan baik!`,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: ['keamanan'],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000 * 10,
      updated_time: now - 3600000 * 10,
      sync_status: 'synced',
      order: 3,
    },
    {
      id: 'note-04-publish-wiki',
      folder_id: 'folder-welcome-01',
      title: '🌿 Publikasi Folder sebagai Wiki Interaktif (Zim-Style Digital Garden)',
      body: `# Publikasi Folder sebagai Wiki Interaktif (Zim-Style Digital Garden)

Ubah satu buku catatan utuh—termasuk seluruh struktur subfolder bertingkat dan tautan antar-catatan di dalamnya—menjadi situs **Digital Garden** interaktif yang indah dan siap diakses siapa saja di web!

---

### 1. Apa itu Zim-Style Digital Garden?
Terinspirasi dari metode dokumentasi Zim Desktop Wiki yang legendaris, Qalam Note memungkinkan Anda mempublikasikan wiki web terstruktur:
- **Pohon Hierarki di Bilah Samping**: Pembaca dapat melihat pohon struktur folder dan catatan di bilah kiri, lengkap dengan ikon folder yang dapat dilipat (*collapsible*).
- **Subfolder Otomatis Jadi Sub-Bahasan**: Jika di dalam folder yang Anda publikasikan terdapat subfolder (dan sub-subfolder di dalamnya), semuanya otomatis terkemas dan menjadi sub-cabang bertingkat dengan riwayat navigasi remah roti (*breadcrumb*: \`Beranda / Subfolder / Judul Catatan\`).
- **Navigasi WikiLink Aktif (SPA)**: Setiap kali pembaca mengklik tautan \`[[Nama Catatan Lain]]\`, halaman berganti seketika (*client-side SPA*) tanpa perlu memuat ulang peramban.
- **Daftar Isi Otomatis (TOC)**: Ekstraksi otomatis dari heading \`H1\`–\`H3\` menjadi daftar isi di bilah kanan yang dapat diklik untuk melompat mulus (*smooth scroll*) ke bab yang dituju.
- **Pencarian Instan**: Pembaca dapat mencari kata kunci di seluruh halaman wiki secara bersamaan.

---

### 2. Multi-Backend & Pembersihan Otomatis (Auto-Cleanup):
Sistem publikasi Qalam Note dirancang hemat kuota dan menjaga backend Anda tetap bersih:
- **Google Sheets (Bawaan)**: Setiap folder yang dipublikasikan otomatis membuat tab lembar kerja (*sheet tab*) baru (\`Wiki - [Nama Folder]\`). Saat folder dicabut atau dihapus, tab sheet tersebut otomatis dihapus dari Google Spreadsheet Anda untuk menghemat kuota!
- **Cloudflare Worker (Edge KV)**: Data wiki dikemas dalam *namespace* KV edge (\`wiki:[folder_id]\`) berkinerja tinggi di 300+ pusat data global, dan otomatis dibersihkan saat dicabut.
- **Server Mandiri (Node.js)**: Berkas bundle JSON wiki disimpan rapi di server pribadi Anda dan otomatis dibersihkan dari direktori saat dicabut.

---

### 3. Cara Menerbitkan Folder:
1. Klik kanan pada folder mana pun di bilah sisi (atau klik menu opsi folder > **"Publikasikan sebagai Wiki"**).
2. Sesuaikan **Judul Wiki**, **Deskripsi**, dan tentukan **Catatan Beranda** (otomatis mendeteksi judul seperti \`index\` atau \`beranda\`).
3. Opsional: Pasang **Kata Sandi Perlindungan** (dienkripsi aman di sisi klien dengan AES-GCM 256) jika dokumen bersifat rahasia untuk tim Anda.
4. Klik **"Publikasikan Wiki Sekarang"** untuk mendapatkan tautan publik siap bagi!`,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: ['wiki', 'publikasi'],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000 * 9,
      updated_time: now - 3600000 * 9,
      sync_status: 'synced',
      order: 4,
    },
    {
      id: 'note-05-publish-gas',
      folder_id: 'folder-welcome-01',
      title: '🌐 Publikasi Web: Google Sheets, Cloudflare & Server Mandiri',
      body: `# Publikasi Web: Google Sheets, Cloudflare & Server Mandiri

Ingin membagikan artikel, materi presentasi, risalah rapat, dasbor progres proyek klien, atau dokumentasi publik kepada rekan atau audiens tanpa biaya sewa server?

Qalam Note memberikan kebebasan mutlak dalam memilih penyedia backend publikasi sesuai perspektif dan kebutuhan teknis Anda:

---

### Perbandingan 4 Opsi Backend Publikasi:

#### 1. 📊 Google Sheets & Google Apps Script (Bawaan):
- **Karakteristik**: Dokumen Google Spreadsheet gratis milik Anda sendiri bertindak sebagai basis data cloud yang aman, transparan, dan permanen.
- **Kelebihan**: 100% gratis dengan akun Google pribadi, tanpa perlu kartu kredit, tanpa perlu sewa server, dan data tersimpan dalam bentuk tabel spreadsheet yang dapat Anda tinjau langsung kapan saja.
- **Fitur Khusus**: Mendukung multi-tab wiki (\`Wiki - [Nama Folder]\`) dan pembersihan data otomatis (*auto-cleanup*) saat catatan atau folder dicabut.

#### 2. ⚡ Cloudflare Worker (Edge Serverless KV) — *Alternatif Rekomendasi*:
- **Karakteristik**: Berjalan di 300+ pusat data *edge* global Cloudflare yang terdekat dengan pembaca Anda.
- **Kelebihan**: Waktu muat instan, kuota gratis 100.000 permintaan per hari selamanya, serta dukungan header CORS native yang menghilangkan jeda redirect.
- **Solusi Jangka Panjang**: Menjadi alternatif utama yang sangat andal jika suatu saat Google membatasi atau menonaktifkan fitur Google Apps Script.

#### 3. 🌐 Server Mandiri (Node.js / Express / VPS / Docker / Railway):
- **Karakteristik**: Memberikan kedaulatan data 100% (*full data sovereignty*).
- **Kelebihan**: Berkas skrip mandiri satu file \`server.js\` ringan yang menyimpan data dalam format JSON lokal pada server pribadi Anda (VPS, Raspberry Pi, Docker, Railway, Fly.io, dsb.).
- **Tanpa Keterikatan Vendor**: Tidak bergantung pada ekosistem pihak ketiga mana pun.

#### 4. 🐙 GitHub Gist / Repository:
- **Karakteristik**: Terhubung langsung ke akun GitHub Anda melalui Personal Access Token (PAT).
- **Kelebihan**: Catatan tersimpan sebagai *Secret Gist* rapi di bawah profil GitHub pribadi Anda tanpa memerlukan server perantara.

---

### Cara Memilih & Mengatur Backend Publikasi:
1. Buka **Pengaturan (Ctrl+,)** > tab **Publikasi Web**.
2. Pilih kartu penyedia yang Anda inginkan (Google Sheets, Cloudflare Worker, Server Mandiri, atau GitHub Gist).
3. Klik tombol **"Buka Panduan Setup & Salin Kode"** di pojok kanan atas untuk melihat petunjuk langkah demi langkah dan menyalin skrip siap pakai (\`Code.gs\`, \`worker.js\`, atau \`server.js\`) hanya dengan 1 klik.
4. Masukkan URL Web App / endpoint Worker / token Anda ke kolom yang disediakan, lalu klik **"Terapkan & Simpan Pengaturan"**.

---

### Cara Menerbitkan Catatan, Papan Kanban & Digital Garden Wiki:
- **Catatan Tunggal**: Klik tombol **Publikasikan ke Web** (ikon bola dunia 🌐) di bilah alat editor, lalu klik **"Publikasikan Catatan"**.
- **Papan Kanban (Client Live View)**: Klik **"Publikasikan Board"** untuk menghasilkan dasbor progres proyek interaktif yang dapat dipantau klien secara langsung.
- **Folder sebagai Wiki (Digital Garden)**: Klik kanan pada folder di bilah samping > **"Publikasikan sebagai Wiki"** untuk menyajikan seluruh subfolder dan catatan bertingkat dalam tampilan buku wiki modern.
- **Tautan Ringkas Terenkripsi**: Tautan publik yang dihasilkan selalu menggunakan format kompak (**?k=\<cipher\>** atau **?w=\<cipher\>**), melindungi URL server asli Anda dari paparan publik.

---

### Memperbarui atau Mencabut Publikasi:
- **Perbarui Catatan:** Jika Anda mengedit catatan atau memindahkan kartu tugas, buka kembali modal publikasi dan klik **"Perbarui Catatan"**.
- **Cabut Publikasi:** Klik **"Cabut Publikasi"** sewaktu-waktu untuk menonaktifkan tautan publik dan menghapus baris data atau tab lembar kerja terkait secara otomatis.`,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: ['publikasi'],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000 * 8,
      updated_time: now - 3600000 * 8,
      sync_status: 'synced',
      order: 5,
    },
    {
      id: 'note-06-kanban',
      folder_id: 'folder-welcome-01',
      title: '📋 Papan Kanban Multi-Proyek & Progres Klien',
      body: `# Papan Kanban Multi-Proyek & Progres Klien

Kelola proyek, alur kerja tugas, dan laporan progres klien secara visual langsung dari dalam Qalam Note!

---

### 1. 4 Kolom Alur Kerja Visual yang Lincah:
Beralih dari mode catatan teks biasa ke mode Kanban board kapan saja:
- **Backlog**: Daftar ide baru, tugas masuk, dan rencana yang belum dikerjakan.
- **Dalam Proses**: Pekerjaan aktif yang sedang dikerjakan hari ini.
- **Tinjauan**: Tugas yang sedang dalam tahap revisi atau menunggu masukan klien.
- **Selesai**: Deliverable yang telah tuntas dikerjakan dan diarsipkan.

---

### 2. Fitur Kartu & Drag-and-Drop:
- **Tarik & Lepas (Drag-and-Drop)**: Geser kartu tugas antar-kolom dengan mulus seiring berjalannya pekerjaan.
- **Tag Prioritas**: Beri tanda urgensi Tinggi (*High*), Sedang (*Medium*), atau Rendah (*Low*).
- **Tenggat Waktu & Sub-Checklist**: Pantau persentase kemajuan tugas di setiap kartu.

---

### 3. 🌐 Tampilan Progres Klien Langsung (Client Live View):
Perlu memberikan pembaruan progres kepada klien atau atasan tanpa mereka harus mengunduh aplikasi?
- Klik tombol **"Publikasikan Board"** di bilah atas papan Kanban.
- Menghasilkan tautan web publik hanya-baca (*read-only*) yang memuat bilah progres persentase interaktif, kartu tugas, dan tonggak pencapaian (*milestones*).
- Setiap kali Anda memindahkan kartu di Qalam Note, tampilan klien akan selalu mutakhir!

---

### 4. Konversi 1-Klik Catatan <-> Kanban:
- Catatan daftar periksa yang memiliki format \`- [ ]\` dapat langsung diubah menjadi papan Kanban hanya dengan 1 klik.
- Perlu teks mentah kembali? Papan Kanban dapat dikonversi balik menjadi daftar Markdown rapi kapan saja.`,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: ['kanban'],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000 * 7,
      updated_time: now - 3600000 * 7,
      sync_status: 'synced',
      order: 6,
    },
    {
      id: 'note-07-editor-splitview',
      folder_id: 'folder-welcome-01',
      title: '🔍 Editor Lanjut: Smart Markdown Paste, Source Inspector & Sync Scroll',
      body: `# Editor Lanjut: Smart Markdown Paste, Source Inspector & Sync Scroll

Qalam Note dirancang dengan mesin editor ganda berpresisi tinggi untuk kecepatan menulis, kenyamanan visual, dan akurasi struktur dokumen.

---

### 1. Tiga Mode Tampilan Editor:
Beralih dengan mudah melalui tombol di bilah atas atau pintasan \`Ctrl+Shift+E\`:
- **Rich Text (WYSIWYG)**: Menulis visual layaknya aplikasi pengolah kata dengan format instan.
- **Markdown Murni**: Tampilan kode teks polos bebas gangguan.
- **Layar Belah Markdown (Split View)**: Panel penulisan kode di kiri dengan pratinjau hasil cetak di kanan.

---

### 2. ⚡ Mesin Smart Markdown Paste:
Menempelkan tulisan dari berbagai sumber kini sangat cerdas:
- **Deteksi Markdown Otomatis**: Tempel teks bersintaks Markdown ke mode visual WYSIWYG, dan Qalam Note langsung mengubahnya menjadi tajuk (*heading*), tebal, daftar bertitik, atau blok kode.
- **Pembersihan HTML**: Menyalin artikel dari situs web tidak lagi membawa gaya CSS yang merusak—kode HTML yang berantakan disaring otomatis menjadi Markdown semantik yang bersih.

---

### 3. 🔬 Penilik Kode Sumber (Source Inspector):
Ingin memeriksa struktur HTML atau Markdown di balik dokumen visual Anda tanpa merusak tata letak?
- Buka laci **Source Inspector**.
- Menampilkan nomor baris, penyorotan sintaks, dan pelacakan posisi kursor dua arah: klik paragraf di editor visual, dan Inspector langsung menyorot baris kode yang bersesuaian!

---

### 4. ↕️ Sinkronisasi Gulir Dua Arah (Bi-directional Sync Scroll):
Pada mode Layar Belah (*Split View*), saat Anda menggulir panel editor, panel pratinjau otomatis bergerak secara proporsional dan presisi mengikuti paragraf aktif, sehingga Anda tidak akan pernah kehilangan konteks pada dokumen panjang!`,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: ['editor'],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000 * 6,
      updated_time: now - 3600000 * 6,
      sync_status: 'synced',
      order: 7,
    },
    {
      id: 'note-08-formatting-tables',
      folder_id: 'folder-welcome-01',
      title: '📊 Format Lanjut: Tabel, Rumus KaTeX, Diagram & Aksara RTL',
      body: `# Format Lanjut: Tabel, Rumus KaTeX, Diagram & Aksara RTL

Qalam Note mendukung berbagai format penulisan kaya untuk kebutuhan akademis, teknis, bisnis, hingga sastra dwibahasa.

---

### 1. Mesin Tabel Interaktif
Anda dapat membuat dan mengedit tabel langsung dengan tombol **Tabel** di bilah alat:

| No | Modul Fitur | Dukungan Offline | Keamanan / Enkripsi | Status |
| :---: | :--- | :---: | :---: | :---: |
| 1 | Dexie.js Storage | Ya (PWA) | AES-GCM 256-bit | Aktif |
| 2 | Sinkronisasi Dropbox | Ya (Antrean) | Token PKCE / Pairing | Aktif |
| 3 | Publikasi GAS Web | Ya (Pratinjau) | Google Sheets DB | Aktif |
| 4 | Ekspor PDF & DOCX | Ya (Lokal) | Tanpa Kirim Server | Aktif |

*Tips: Di mode Rich Text (WYSIWYG), Anda dapat klik kanan atau klik ikon opsi tabel untuk menambah baris, kolom, mengatur perataan sel, atau mengekspor ke format CSV.*

---

### 2. Notasi Matematika (KaTeX / LaTeX)
Tulis perhitungan aritmatika harian, pecahan, pangkat, dan bentuk akar dengan mudah:
- **Operasi Aritmatika Dasar:** $15 + 27 = 42$, $50 - 18 = 32$, $7 \\times 8 = 56$, dan $24 \\div 6 = 4$.
- **Pecahan (Per-per-an):** Pecahan biasa $\\frac{1}{2} + \\frac{1}{3} = \\frac{5}{6}$, campuran $2\\frac{1}{2} = \\frac{5}{2}$, dan bertingkat $\\frac{\\frac{a}{b}}{\\frac{c}{d}} = \\frac{ad}{bc}$.
- **Pangkat & Akar:** $2^3 = 8$, $x^{-2} = \\frac{1}{x^2}$, $\\sqrt{25} = 5$, dan $c = \\sqrt{a^2 + b^2}$.
- **Perhitungan Aljabar Langkah demi Langkah:**
$$
\\begin{aligned}
2x + 5 &= 15 \\\\
2x &= 15 - 5 \\\\
2x &= 10 \\\\
x &= 5
\\end{aligned}
$$
- **Rumus Kuadratik (ABC):**
$$
x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}
$$

> 💡 **Panduan Resmi KaTeX:** Buka modal lembar pintasan rumus atau [Dokumentasi & Daftar Rumus Resmi KaTeX (katex.org)](https://katex.org/docs/supported.html) untuk panduan lengkap ratusan simbol matematika.

---

### 3. Diagram Alur & Grafik (Mermaid.js)
Gambarkan diagram alur proses secara otomatis menggunakan sintaks teks murni:

\`\`\`mermaid
graph TD
    A[Catatan Baru] --> B{Pilih Arah Tulisan}
    B -->|Aksara Latin| C[Mode LTR]
    B -->|Aksara Arab/RTL| D[Mode RTL]
    C --> E[Simpan Lokal Dexie.js]
    D --> E
    E --> F[Sinkron Cloud / Pairing Code]
    E --> G[Publikasikan ke Web GAS]
\`\`\`

---

### 4. Penulisan Dua Arah (Bidi LTR & RTL)
Qalam Note dirancang khusus untuk kenyamanan penulisan aksara Arab, Ibrani, maupun campuran Latin-Arab:

<div dir="rtl">

> **العِلْمُ صَيْدٌ وَالكِتَابَةُ قَيْدُهُ**

</div>

> *(Ilmu ibarat hewan buruan, dan tulisan adalah tali pengikatnya)*

Gunakan tombol **LTR** dan **RTL** di bilah alat untuk mengatur arah baca per paragraf dengan rapi tanpa merusak tata letak tulisan lainnya.`,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: ['format'],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000 * 5,
      updated_time: now - 3600000 * 5,
      sync_status: 'synced',
      order: 8,
    },
    {
      id: 'note-09-productivity-tools',
      folder_id: 'folder-welcome-01',
      title: '⚡ Alat Produktivitas: Layar Belah Dual Editor, Flashcard SRS & OCR Lokal',
      body: `# Alat Produktivitas: Layar Belah Dual Editor, Flashcard SRS & OCR Lokal

Koleksi alat bantu produktivitas tingkat lanjut yang dibangun langsung di dalam Qalam Note untuk mempercepat riset, belajar, dan penulisan konten.

---

### 1. 🪟 Layar Belah Dua Catatan Sekaligus (\`Ctrl+\\\`):
Buka dan sunting dua catatan berbeda dalam satu layar:
- Tekan \`Ctrl+\\\` (atau klik ikon Split Editor).
- Buka catatan referensi atau riset di sebelah kiri sambil menyusun naskah akhir di sebelah kanan.
- Kedua bilah editor beroperasi penuh secara mandiri dan menyimpan otomatis secara real-time!

---

### 2. 📇 Flashcard Pengulangan Berjarak (Spaced Repetition System / SRS):
Kuasai materi belajar dan hafalan menggunakan algoritma SuperMemo SM-2:
- Ubah poin penting atau pasangan tanya-jawab dari catatan menjadi kartu belajar aktif (*flashcards*).
- Nilai tingkat pengingatan Anda: **Lagi (Again)**, **Sulit (Hard)**, **Bagus (Good)**, dan **Mudah (Easy)**.
- Kartu akan muncul secara terjadwal untuk menanamkan pemahaman ke memori jangka panjang.

---

### 3. 📷 OCR Pindai Teks Lokal 100% Offline (Tesseract.js):
Ekstrak tulisan dari gambar, foto buku fisik, atau tangkapan layar:
- Seret atau tempel gambar apa pun ke dalam alat OCR.
- Teks dipindai dan diekstrak langsung di dalam peramban Anda menggunakan WebAssembly.
- **Kerahasiaan Terjamin**: Foto dan gambar Anda tidak pernah diunggah ke server mana pun!

---

### 4. 🔍 Operator Pencarian Canggih:
Temukan catatan spesifik dalam hitungan milidetik:
- \`tag:wiki\` — Menampilkan catatan dengan label wiki.
- \`folder:"Proyek Saya"\` — Menyaring berdasarkan buku catatan tertentu.
- \`is:todo\` atau \`is:favorite\` — Menyaring tugas atau catatan berbintang.

---

### 5. 📢 Salin Markdown Khusus Media Sosial:
Bagikan intisari tulisan ke media sosial dalam satu klik:
- Klik menu **Salin ke Media Sosial** pada opsi catatan.
- Teks otomatis diformat rapi dan siap ditempel langsung ke utas Twitter/X, artikel LinkedIn, pesan Discord, maupun WhatsApp tanpa perlu penyuntingan manual!`,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: ['produktivitas'],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000 * 4,
      updated_time: now - 3600000 * 4,
      sync_status: 'synced',
      order: 9,
    },
    {
      id: 'note-10-multimedia-productivity',
      folder_id: 'folder-welcome-01',
      title: '🎙️ Memo Suara, Sketsa Gambar & Riwayat Versi',
      body: `# Memo Suara, Sketsa Gambar & Riwayat Versi

Qalam Note bukan sekadar editor teks biasa—aplikasi ini dilengkapi dengan studio multimedia dan produktivitas kreatif langsung di peramban Anda!

---

### 1. 🎙️ Perekam Memo Suara (Voice Memo)
Ingin merekam ide cepat, kuliah, atau risalah rapat tanpa harus mengetik?
- **Cara Merekam:** Klik ikon **Mikrofon** di bilah alat editor.
- **Fitur Perekam:** Dilengkapi penghitung waktu (*live timer*), visualisasi gelombang audio, tombol jeda (*pause*), dan tombol simpan.
- **Penyimpanan Aman:** Rekaman suara disimpan langsung ke dalam basis data lokal IndexedDB perangkat Anda (format WebM/OGG audio beresolusi tinggi).
- **Pemutar Interaktif:** Catatan akan memuat pemutar audio bawaan yang dapat diputar ulang kapan saja secara instan.

---

### 2. 🎨 Kanvas Gambar Bebas & Sketsa Tangan (Freehand Drawing)
Perlu menggambar diagram alur, sketsa ide arsitektur, rumus corat-coret, atau tanda tangan?
- **Cara Membuka:** Klik ikon **Kuas / Kanvas Gambar** di bilah alat editor.
- **Alat Lengkap:** Pilihan ketebalan kuas, palet warna elegan, penghapus (*eraser*), dan tombol bersihkan kanvas (*clear*).
- **Penyisipan Cepat:** Begitu selesai, klik **"Sisipkan ke Catatan"**. Gambar akan langsung tertanam ke dalam catatan Anda dalam format PNG transparan berkualitas tajam.

---

### 3. ⏳ Mesin Waktu & Riwayat Versi (Revision History)
Pernah tidak sengaja menghapus paragraf penting atau ingin membandingkan draf catatan kemarin?
- **Pintasan:** Tekan \`Ctrl+Shift+H\` (atau buka menu **Alat > Riwayat Versi**).
- **Snapshot Otomatis:** Setiap kali Anda menyunting catatan, Qalam Note menyimpan snapshot versi secara berkala di latar belakang.
- **Pratinjau & Pemulihan:** Anda dapat melihat tanggal/jam versi sebelumnya, melihat perbandingan teks, dan memulihkan (*restore*) versi lampau dengan satu klik!

---

### 4. 📋 Templat Catatan Siap Pakai (Templates)
Hemat waktu dengan templat terstruktur untuk berbagai kebutuhan:
- **Pintasan:** Tekan \`Ctrl+Shift+T\` (atau klik ikon **Templat** di bilah alat).
- **Koleksi Bawaan:**
  - **Perencana Harian (Daily Planner):** Prioritas harian, jadwal blok waktu, dan refleksi sore.
  - **Notula Rapat (Meeting Minutes):** Agenda, peserta, catatan diskusi, dan daftar *Action Items*.
  - **Ringkasan Buku (Book Summary):** Pokok gagasan, kutipan kunci, dan wawasan utama.
  - **Metode Catatan Cornell (Cornell Note-Taking):** Isyarat kata kunci, catatan utama, dan rangkuman intisari.
- **Catatan Harian Instan:** Tekan \`Alt+D\` kapan saja untuk otomatis membuat atau membuka catatan harian hari ini!`,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: ['multimedia'],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000 * 3,
      updated_time: now - 3600000 * 3,
      sync_status: 'synced',
      order: 10,
    },
    {
      id: 'note-11-license-sovereignty',
      folder_id: 'folder-welcome-01',
      title: '📜 Lisensi GNU GPL v3, Privasi & Kedaulatan Data',
      body: `# Lisensi GNU GPL v3, Privasi & Kedaulatan Data

Qalam Note dibangun atas komitmen mendalam terhadap **Perangkat Lunak Bebas (Free and Open Source Software)**, kedaulatan data pengguna, dan privasi tanpa kompromi.

---

### 1. Lisensi Resmi: GNU General Public License v3.0 (GNU GPL v3)
Qalam Note dilindungi oleh lisensi **GNU General Public License versi 3.0 (GNU GPL v3)** yang diterbitkan oleh *Free Software Foundation (FSF)*.

#### 🌟 4 Kebebasan Mutlak yang Dimiliki Pengguna:
1. **Kebebasan 0:** Kebebasan untuk menjalankan aplikasi untuk tujuan apa pun tanpa batasan lisensi komersial.
2. **Kebebasan 1:** Kebebasan untuk mempelajari cara kerja kode sumber aplikasi dan menyesuaikannya sesuai kebutuhan pribadi atau organisasi.
3. **Kebebasan 2:** Kebebasan untuk menyebarluaskan dan membagikan salinan aplikasi kepada rekan atau siapa pun.
4. **Kebebasan 3:** Kebebasan untuk memodifikasi dan mendistribusikan karya turunan Anda—dengan syarat karya turunan tersebut tetap menggunakan lisensi GNU GPL v3 yang sama (*prinsip Copyleft*).

Teks resmi lisensi dapat dibaca di: [gnu.org/licenses/gpl-3.0.html](https://www.gnu.org/licenses/gpl-3.0.html).

---

### 2. Kedaulatan Data & Jaminan Privasi (Data Sovereignty)
- **Zero Telemetry:** Qalam Note tidak memuat pelacak analitik, tidak ada Google Analytics, tidak ada telemetry data, dan tidak ada pengiriman data ke server mana pun secara diam-diam.
- **Local-First Asli:** Catatan, lampiran, dan pengaturan Anda 100% tersimpan di mesin lokal peramban Anda menggunakan Dexie.js (IndexedDB).
- **Kriptografi Standar Terbuka:** Enkripsi E2EE menggunakan Web Crypto API standar W3C (AES-GCM 256-bit dan PBKDF2). Kunci enkripsi tidak pernah meninggalkan memori perangkat Anda.
- **Tanpa Keterikatan Vendor (No Vendor Lock-in):** Anda bebas mengekspor catatan Anda kapan saja ke format Markdown (.md), PDF, Microsoft Word (.docx), HTML, atau arsip cadangan JSON standar.

---

### 3. Pemversian Aplikasi SemVer (Semantic Versioning)
Aplikasi ini mengikuti standar **Semantic Versioning 2.0.0 (MAJOR.MINOR.PATCH)**:
- **MAJOR (1.0.0):** Perubahan arsitektur besar atau perombakan skema penyimpanan.
- **MINOR (1.4.0):** Penambahan fitur baru yang kompatibel ke belakang (seperti Sinkronisasi & Publikasi Multi-Backend, Wiki Folder, Papan Kanban, Memo Suara).
- **PATCH (1.4.1):** Perbaikan bug, peningkatan kinerja, dan penyempurnaan tampilan.

Anda dapat memeriksa versi terkini, tanggal rilis, kuota penyimpanan lokal, dan riwayat changelog lengkap di menu **Pengaturan (Ctrl+,) > Tab Tentang Aplikasi**!`,
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: ['lisensi'],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000 * 2,
      updated_time: now - 3600000 * 2,
      sync_status: 'synced',
      order: 11,
    },
    {
      id: 'note-12-todo-workspace',
      folder_id: 'folder-welcome-01',
      title: '✅ Rencana Memulai & Daftar Tugas',
      body: `# Rencana Memulai & Daftar Tugas

Catatan di **Qalam Note** memiliki mode To-Do terintegrasi dengan kotak centang dan batas waktu jatuh tempo (*due date*)!

### Daftar Tugas Hari Ini:
- [x] Eksplorasi tampilan 3-panel Qalam Note
- [x] Membaca panduan selamat datang dan WikiLinks
- [ ] Buat buku catatan (notebook) pertama Anda di bilah kiri
- [ ] Beralih mode editor: Rich Text (WYSIWYG), Markdown Murni, atau Split View (\`Ctrl+Shift+E\`)
- [ ] Coba pintasan \`Ctrl+K\` untuk membuka Universal Command Palette
- [ ] Uji grafik keterhubungan catatan dengan menekan \`Ctrl+G\`
- [ ] Hubungkan sinkronisasi WebDAV / Dropbox dan coba Kode Pairing
- [ ] Coba publikasi buku catatan sebagai wiki interaktif Zim
- [ ] Pasang aplikasi ke layar utama (PWA) agar dapat dibuka seperti aplikasi desktop/mobile

---

### Ekspor & Cadangan Data:
Anda dapat mengekspor catatan ini sewaktu-waktu:
- **Ctrl+P**: Ekspor cepat ke PDF atau berkas Markdown (.md).
- **Menu Opsi Catatan**: Ekspor ke dokumen Microsoft Word (.docx) atau berkas HTML mandiri.
- **Ekspor Folder (ZIP)**: Klik kanan pada folder di bilah sisi untuk mengunduh seluruh buku catatan ke arsip ZIP.`,
      is_todo: true,
      todo_completed: 0,
      todo_due: now + 86400000 * 2, // due in 2 days
      tags: ['tugas'],
      is_favorite: true,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now - 3600000,
      updated_time: now - 3600000,
      sync_status: 'synced',
      order: 12,
    },
  ];
}

export const SAMPLE_NOTES = getSampleNotes('id');

/**
 * Deduplicates and aligns all 12 preset sample notes into the single welcome folder (folder-welcome-01),
 * deletes the 2 redundant pre-folders (folder-personal-02, folder-work-03), and moves any orphan notes to folder-welcome-01.
 */
export async function alignAndDeduplicatePresetNotes(
  sampleNotes: Note[],
  defaultFolders: Folder[],
  defaultTags: Tag[]
): Promise<void> {
  // Migrate legacy sample note IDs to new 12-curriculum IDs
  const legacyIdMap: Record<string, string> = {
    'note-05-formatting-tables': 'note-08-formatting-tables',
    'note-07-multimedia-productivity': 'note-10-multimedia-productivity',
    'note-08-license-sovereignty': 'note-11-license-sovereignty',
    'note-06-todo-workspace': 'note-12-todo-workspace',
  };

  for (const [oldId, newId] of Object.entries(legacyIdMap)) {
    try {
      const oldNote = await db.notes.get(oldId);
      const newNote = await db.notes.get(newId);
      if (oldNote && !newNote) {
        await db.notes.delete(oldId);
        await db.notes.put({
          ...oldNote,
          id: newId,
        });
      }
    } catch {}
  }

  const allNotes = await db.notes.toArray();
  const sampleMap = new Map<string, Note>();
  for (const s of sampleNotes) {
    sampleMap.set(s.id, s);
  }

  // Match note strictly by canonical sample ID (never match by broad title/body substrings)
  const matchSampleId = (note: Note): string | null => {
    if (sampleMap.has(note.id)) return note.id;
    return null;
  };

  const sampleNotesId = getSampleNotes('id');
  const sampleNotesEn = getSampleNotes('en');
  const idTitleMap = new Map(sampleNotesId.map((s) => [s.id, s.title]));
  const enTitleMap = new Map(sampleNotesEn.map((s) => [s.id, s.title]));

  const processedSampleIds = new Set<string>();

  // Process all canonical sample notes
  for (const sample of sampleNotes) {
    processedSampleIds.add(sample.id);

    // Find ALL notes in the DB matching this sample note (by ID or pattern)
    const matches = allNotes.filter((n) => matchSampleId(n) === sample.id);

    if (matches.length > 0) {
      // Pick keeper: prefer note that already has canonical sample.id, otherwise the first match
      const keeper = matches.find((n) => n.id === sample.id) || matches[0];

      // Note is a canonical prenote if its title matches known preset titles in either Indonesian or English
      const isKnownPresetTitle =
        keeper.title === sample.title ||
        keeper.title === idTitleMap.get(sample.id) ||
        keeper.title === enTitleMap.get(sample.id);

      // Only update sample content if user hasn't modified it as a personal note
      const isUntouchedSample =
        !keeper.sync_time &&
        (isKnownPresetTitle || keeper.updated_time === keeper.created_time || !keeper.updated_time);
      const isDeleted = Boolean(keeper.is_deleted);

      await db.notes.put({
        ...keeper,
        id: sample.id, // Guarantee canonical ID
        folder_id: keeper.folder_id || 'folder-welcome-01',
        title: isUntouchedSample ? sample.title : keeper.title,
        body: isUntouchedSample ? sample.body : keeper.body,
        body_html: '', // Clean empty string (never undefined for IndexedDB structured clone safety)
        tags: Array.isArray(keeper.tags) && keeper.tags.length ? keeper.tags.filter(Boolean) : sample.tags,
        is_todo: keeper.is_todo ?? sample.is_todo,
        todo_completed: keeper.todo_completed ?? sample.todo_completed,
        todo_due: keeper.todo_due ?? sample.todo_due,
        is_favorite: keeper.is_favorite ?? sample.is_favorite,
        is_pinned: keeper.is_pinned ?? sample.is_pinned,
        is_deleted: isDeleted, // Respect existing deletion state! Never un-delete a deleted note!
        is_encrypted: keeper.is_encrypted ?? false,
        sync_status: keeper.sync_status || 'synced',
        order: keeper.order ?? sample.order,
        updated_time: isUntouchedSample ? sample.updated_time : (keeper.updated_time || keeper.created_time || sample.updated_time),
      });

      // If keeper previously had a non-canonical ID, delete the old ID record to avoid duplication
      if (keeper.id !== sample.id) {
        await db.notes.delete(keeper.id);
      }

      // DELETE ALL OTHER DUPLICATES of this sample note
      for (const dup of matches) {
        if (dup.id !== keeper.id && dup.id !== sample.id) {
          await db.notes.delete(dup.id);
        }
      }
    } else {
      // Note does not exist at all in DB: check if user permanently deleted it before
      const deletedIds = new Set((await getDeletedSyncIds()).map((id) => id.toLowerCase()));
      if (!deletedIds.has(sample.id.toLowerCase())) {
        await db.notes.put({
          ...sample,
          folder_id: 'folder-welcome-01',
          body_html: '',
          sync_status: 'synced',
          is_deleted: false,
        });
      }
    }
  }

  // Move ANY notes residing in deleted pre-folders (folder-personal-02, folder-work-03) to folder-welcome-01
  const remainingNotes = await db.notes.toArray();
  for (const n of remainingNotes) {
    if (n.folder_id === 'folder-personal-02' || n.folder_id === 'folder-work-03') {
      await db.notes.update(n.id, { folder_id: 'folder-welcome-01' });
    } else {
      const matchId = matchSampleId(n);
      if (matchId && n.id !== matchId) {
        // Extra cleanup: delete any rogue duplicate matching a preset note
        await db.notes.delete(n.id);
      }
    }
  }

  // Ensure default notebook exists AND is active (never deleted)
  const existingFolders = await db.folders.toArray();
  const welcomeFolder = defaultFolders[0];

  const activeWelcomeFolder = existingFolders.find((f) => f.id === welcomeFolder.id && !f.is_deleted);
  if (!activeWelcomeFolder) {
    const existingRec = await db.folders.get(welcomeFolder.id);
    if (existingRec) {
      await db.folders.update(welcomeFolder.id, {
        is_deleted: false,
        title: welcomeFolder.title,
        updated_time: Date.now(),
        sync_status: 'synced',
      });
    } else {
      await db.folders.put({ ...welcomeFolder, is_deleted: false, sync_status: 'synced' });
    }
    await removeDeletedSyncId(welcomeFolder.id);
  } else {
    // If folder title matches one of the canonical titles, update to match current active language
    if (activeWelcomeFolder.title === 'Selamat Datang di Qalam Note' || activeWelcomeFolder.title === 'Welcome to Qalam Note') {
      if (activeWelcomeFolder.title !== welcomeFolder.title) {
        await db.folders.update(welcomeFolder.id, { title: welcomeFolder.title });
      }
    }
  }

  // Ensure canonical Welcome Guide note (note-01-welcome) exists AND is active (never deleted or lost in trash)
  const welcomeNote = sampleNotes.find((s) => s.id === 'note-01-welcome') || sampleNotes[0];
  const allNotesList = await db.notes.toArray();
  const activeWelcomeNote = allNotesList.find((n) => n.id === welcomeNote.id && !n.is_deleted);
  if (!activeWelcomeNote) {
    const existingNoteRec = await db.notes.get(welcomeNote.id);
    if (existingNoteRec) {
      await db.notes.update(welcomeNote.id, {
        is_deleted: false,
        folder_id: 'folder-welcome-01',
        title: welcomeNote.title,
        body: existingNoteRec.body || welcomeNote.body,
        body_html: '',
        sync_status: 'synced',
        updated_time: Date.now(),
      });
    } else {
      await db.notes.put({
        ...welcomeNote,
        folder_id: 'folder-welcome-01',
        body_html: '',
        is_deleted: false,
        sync_status: 'synced',
      });
    }
    await removeDeletedSyncId(welcomeNote.id);
  }

  // Delete legacy pre-folders and register tombstones so they are purged from cloud and never resurrected
  await addDeletedSyncIds(['folder-personal-02', 'folder-work-03']);
  await db.folders.delete('folder-personal-02');
  await db.folders.delete('folder-work-03');

  // Also clean up any legacy empty folders matching 'Pribadi'/'Personal' or 'Proyek & Tugas'/'Projects & Tasks'
  for (const f of existingFolders) {
    if (f.id === 'folder-personal-02' || f.id === 'folder-work-03') {
      await addDeletedSyncId(f.id);
      await db.folders.delete(f.id);
    } else if (
      /^(?:personal|pribadi)$/i.test(f.title.trim()) ||
      /^(?:projects & tasks|proyek & tugas)$/i.test(f.title.trim())
    ) {
      const count = await db.notes.where('folder_id').equals(f.id).count();
      if (count === 0) {
        await addDeletedSyncId(f.id);
        await db.folders.delete(f.id);
      }
    }
  }

  // Update localized tags
  for (const tag of defaultTags) {
    const existing = await db.tags.get(tag.id);
    if (existing) {
      await db.tags.put({
        ...tag,
        title: tag.title,
      });
    } else {
      await db.tags.put(tag);
    }
  }
}

export const PRENOTE_CURRICULUM_VERSION = '1.8.1';


/**
 * Updates preset sample notes and default folders when user changes language
 */
export async function updatePresetNotesLanguage(targetLang: AppLanguage): Promise<void> {
  const sampleNotes = getSampleNotes(targetLang);
  const defaultFolders = getDefaultFolders(targetLang);
  const defaultTags = getDefaultTags(targetLang);
  await alignAndDeduplicatePresetNotes(sampleNotes, defaultFolders, defaultTags);
}

/**
 * Synchronizes latest official preset guide notes (prenotes) into the database on version upgrade.
 * 
 * Safety & Privacy Principles:
 * 1. User-created personal notes are NEVER touched or modified.
 * 2. If an existing user has moved a prenote to trash (is_deleted: true) or permanently deleted it,
 *    it is NEVER resurrected automatically on version upgrades or app startups.
 * 3. Only genuine brand-new canonical guide notes introduced in a new version (never seen or deleted before)
 *    are inserted into 'folder-welcome-01'.
 * 4. Active, untouched canonical guides are refreshed with latest version instructions.
 * 5. Full restoration of all 12 canonical guides is only performed when explicitly requested by user (forceRestoreAll = true).
 */
export async function syncLatestPresetNotes(
  targetLang: AppLanguage = 'id',
  forceRestoreAll: boolean = false
): Promise<number> {
  const sampleNotes = getSampleNotes(targetLang);
  const defaultFolders = getDefaultFolders(targetLang);
  const defaultTags = getDefaultTags(targetLang);

  // 1. Ensure folder-welcome-01 exists
  const welcomeFolder = defaultFolders[0];
  const existingWelcome = await db.folders.get(welcomeFolder.id);
  if (!existingWelcome) {
    await db.folders.put({ ...welcomeFolder, sync_status: 'synced', is_deleted: false });
  } else if (existingWelcome.is_deleted && forceRestoreAll) {
    await db.folders.update(welcomeFolder.id, {
      is_deleted: false,
      title: welcomeFolder.title,
      sync_status: 'synced',
      updated_time: Date.now(),
    });
    await removeDeletedSyncId(welcomeFolder.id);
  }

  // 2. Ensure default tags exist
  for (const tag of defaultTags) {
    const existing = await db.tags.get(tag.id);
    if (!existing) {
      await db.tags.put(tag);
    }
  }

  let updatedOrAddedCount = 0;
  const deletedIds = new Set((await getDeletedSyncIds()).map((id) => id.toLowerCase()));

  // 3. Process each canonical preset note
  for (const sample of sampleNotes) {
    const lowerId = sample.id.toLowerCase();
    const existing = await db.notes.get(sample.id);

    if (forceRestoreAll) {
      // Explicit manual restoration requested by user in Settings:
      // Purge tombstone and restore note to active
      await removeDeletedSyncId(sample.id);
      await db.notes.put({
        ...sample,
        folder_id: 'folder-welcome-01',
        body_html: '',
        sync_status: 'synced',
        is_deleted: false,
        updated_time: Date.now(),
      });
      updatedOrAddedCount++;
      continue;
    }

    // The primary Welcome Guide (note-01-welcome) is canonical and must always be available
    if (sample.id === 'note-01-welcome') {
      await removeDeletedSyncId(sample.id);
      if (!existing || existing.is_deleted) {
        await db.notes.put({
          ...sample,
          folder_id: 'folder-welcome-01',
          body_html: '',
          sync_status: 'synced',
          is_deleted: false,
          updated_time: sample.updated_time,
        });
        updatedOrAddedCount++;
        continue;
      }
    }

    // Version-upgrade automatic migration (non-destructive):
    if (!existing) {
      // Note is missing from database:
      // If user previously permanently deleted this note, RESPECT their deletion!
      if (!deletedIds.has(lowerId)) {
        // Brand-new canonical prenote introduced in this version upgrade!
        await db.notes.put({
          ...sample,
          folder_id: 'folder-welcome-01',
          body_html: '',
          sync_status: 'synced',
          is_deleted: false,
          updated_time: sample.updated_time,
        });
        updatedOrAddedCount++;
      }
    } else if (existing.is_deleted) {
      // Note is in trash or marked deleted by user:
      // NEVER RESURRECT! Respect user deletion decision.
    } else {
      // Note exists and is active: if untouched by user, update to latest version and target language text
      const sampleNotesId = getSampleNotes('id');
      const sampleNotesEn = getSampleNotes('en');
      const idTitleMap = new Map(sampleNotesId.map((s) => [s.id, s.title]));
      const enTitleMap = new Map(sampleNotesEn.map((s) => [s.id, s.title]));

      const isKnownPresetTitle =
        existing.title === sample.title ||
        existing.title === idTitleMap.get(sample.id) ||
        existing.title === enTitleMap.get(sample.id);

      const isUntouchedSample =
        !existing.sync_time &&
        (isKnownPresetTitle || existing.updated_time === existing.created_time || !existing.updated_time);

      if (isUntouchedSample) {
        await db.notes.update(existing.id, {
          title: sample.title,
          body: sample.body,
          body_html: '',
          tags: sample.tags,
          order: sample.order,
          updated_time: sample.updated_time,
          folder_id: existing.folder_id || 'folder-welcome-01',
        });
        updatedOrAddedCount++;
      }
    }
  }

  // Also synchronize welcome folder title if it matches known title
  if (existingWelcome && (existingWelcome.title === 'Selamat Datang di Qalam Note' || existingWelcome.title === 'Welcome to Qalam Note')) {
    if (existingWelcome.title !== welcomeFolder.title) {
      await db.folders.update(welcomeFolder.id, { title: welcomeFolder.title });
    }
  }

  return updatedOrAddedCount;
}

/**
 * Manual restoration of all preset guide notes (triggered explicitly by user from Settings).
 * Re-instates all 12 canonical guides into 'folder-welcome-01' without touching personal notes.
 */
export async function restoreAllPresetNotes(targetLang: AppLanguage = 'id'): Promise<number> {
  const count = await syncLatestPresetNotes(targetLang, true);
  await db.settings.put({ key: 'prenote_curriculum_version', value: PRENOTE_CURRICULUM_VERSION });
  return count;
}

/**
 * Initialize default settings & sample data if database is empty,
 * deduplicates preset notes, removes deleted pre-folders, and aligns localized content.
 */
export async function initDatabase(): Promise<void> {
  // 1. Determine active language from settings or default 'id'
  let currentLang: AppLanguage = 'id';
  try {
    const savedSettingRow = await db.settings.get('app_settings');
    if (savedSettingRow?.value?.language) {
      currentLang = savedSettingRow.value.language;
    }
  } catch {}

  const sampleNotes = getSampleNotes(currentLang);
  const defaultFolders = getDefaultFolders(currentLang);
  const defaultTags = getDefaultTags(currentLang);

  const foldersCount = await db.folders.count();
  if (foldersCount === 0) {
    try {
      if (await Dexie.exists('JoplinNotesDB')) {
        const legacyDb = new Dexie('JoplinNotesDB');
        legacyDb.version(1).stores({
          notes: 'id, folder_id, is_todo, todo_completed, is_favorite, is_pinned, is_deleted, is_encrypted, updated_time, created_time, *tags',
          folders: 'id, parent_id, is_deleted, order',
          tags: 'id, title',
          attachments: 'id, name, created_time',
          settings: 'key',
          sync_logs: 'id, timestamp, type',
        });
        await legacyDb.open();
        const legacyFolders = await legacyDb.table('folders').toArray();
        const legacyNotes = await legacyDb.table('notes').toArray();
        const legacyTags = await legacyDb.table('tags').toArray();
        const legacyAttachments = await legacyDb.table('attachments').toArray();
        const legacySettings = await legacyDb.table('settings').toArray();
        if (legacyFolders.length > 0) {
          const sanitizedFolders = legacyFolders.map((f: any) => ({
            ...f,
            title: sanitizeJoplinText(f.title),
          }));
          const sanitizedNotes = legacyNotes.map((n: any) => ({
            ...n,
            title: sanitizeJoplinText(n.title),
            body: sanitizeJoplinText(n.body),
          }));
          await db.folders.bulkAdd(sanitizedFolders);
          if (sanitizedNotes.length > 0) await db.notes.bulkAdd(sanitizedNotes);
          if (legacyTags.length > 0) await db.tags.bulkAdd(legacyTags);
          if (legacyAttachments.length > 0) await db.attachments.bulkAdd(legacyAttachments);
          if (legacySettings.length > 0) await db.settings.bulkAdd(legacySettings);
        }
        legacyDb.close();
        try {
          await Dexie.delete('JoplinNotesDB');
        } catch {}
      }
    } catch {
      // Proceed to default seed
    }

    const currentCount = await db.folders.count();
    if (currentCount === 0) {
      await db.folders.bulkAdd(defaultFolders);
      await db.tags.bulkAdd(defaultTags);
      await db.notes.bulkAdd(sampleNotes);
    }
  }

  // Active deduplication, migration, and curriculum version check
  try {
    const curVersionRow = await db.settings.get('prenote_curriculum_version');
    const isCurriculumStale = !curVersionRow || curVersionRow.value !== PRENOTE_CURRICULUM_VERSION;
    const isSeeded = await db.settings.get('db_seeded_v1');

    // ONLY perform non-destructive migration on first run or when official curriculum version is upgraded
    if (!isSeeded || isCurriculumStale) {
      await alignAndDeduplicatePresetNotes(sampleNotes, defaultFolders, defaultTags);
      await syncLatestPresetNotes(currentLang, false);
      await db.settings.put({ key: 'db_seeded_v1', value: true });
      await db.settings.put({ key: 'prenote_curriculum_version', value: PRENOTE_CURRICULUM_VERSION });
    }

    // Sanitize any residual third-party app occurrences in unencrypted user notes
    const allNotes = await db.notes.toArray();
    for (const note of allNotes) {
      if (note.is_encrypted) continue;
      let needsUpdate = false;
      let newTitle = note.title;
      let newBody = note.body;
      let clearBodyHtml = false;

      if (/joplin|simplenote/i.test(note.title)) {
        newTitle = sanitizeJoplinText(note.title);
        needsUpdate = true;
      }
      if (/joplin|simplenote/i.test(note.body)) {
        newBody = sanitizeJoplinText(note.body);
        needsUpdate = true;
      }
      if (note.body_html && /joplin|simplenote/i.test(note.body_html)) {
        clearBodyHtml = true;
        needsUpdate = true;
      }

      if (needsUpdate) {
        await db.notes.update(note.id, {
          title: newTitle,
          body: newBody,
          body_html: clearBodyHtml ? undefined : note.body_html,
        });
      }
    }

    // One-time migration: strip leftover plaintext from encrypted notes in IndexedDB
    const plaintextStrippedFlag = await db.settings.get('e2ee_plaintext_stripped_v1');
    if (!plaintextStrippedFlag?.value) {
      const notesForMigration = await db.notes.toArray();
      for (const note of notesForMigration) {
        if (note.is_encrypted && note.encrypted_data?.ciphertext && note.encrypted_data?.iv) {
          const hasLeftoverPlaintext = Boolean(
            note.title ||
              note.body ||
              note.body_html ||
              (note.tags && note.tags.length > 0) ||
              (note.attachments && note.attachments.length > 0) ||
              note.kanban_data
          );
          if (hasLeftoverPlaintext) {
            await db.notes.put(stripEncryptedNotePlaintext(note));
          }
        }
      }
      await db.settings.put({ key: 'e2ee_plaintext_stripped_v1', value: true });
    }

    // Sanitize tags
    const existingTags = await db.tags.toArray();
    for (const tag of existingTags) {
      if (/joplin/i.test(tag.title)) {
        await db.tags.put({
          ...tag,
          title: tag.title.replace(/joplin/gi, 'qalam'),
          updated_time: Date.now(),
        });
      }
    }
  } catch (err) {
    console.error('Error during data sanitation and deduplication:', err);
  }

    // Guarantee that canonical Welcome Guide note (note-01-welcome) is always present and active
    const welcomeNote = sampleNotes.find((s) => s.id === 'note-01-welcome') || sampleNotes[0];
    const existingWelcomeNote = await db.notes.get(welcomeNote.id);
    if (!existingWelcomeNote || existingWelcomeNote.is_deleted) {
      await removeDeletedSyncId(welcomeNote.id);
      await db.notes.put({
        ...welcomeNote,
        folder_id: 'folder-welcome-01',
        body_html: '',
        is_deleted: false,
        sync_status: 'synced',
        updated_time: Date.now(),
      });
    }

    // Ensure default settings exist and sanitize any legacy Joplin values
    const existingSettings = await db.settings.get('app_settings');
  if (!existingSettings) {
    await db.settings.put({ key: 'app_settings', value: DEFAULT_SETTINGS });
  } else {
    let settingsUpdated = false;
    const val = { ...existingSettings.value };
    if (val.theme && typeof val.theme === 'string' && val.theme.startsWith('joplin-')) {
      val.theme = val.theme.replace('joplin-', 'qalam-');
      settingsUpdated = true;
    }
    if (val.gas?.author_name === 'Joplin User') {
      val.gas.author_name = 'Qalam User';
      settingsUpdated = true;
    }
    if (val.sync?.dropbox?.path && /joplin/i.test(val.sync.dropbox.path)) {
      val.sync.dropbox.path = '/QalamNote';
      settingsUpdated = true;
    }
    if (val.sync?.webdav?.path && /joplin/i.test(val.sync.webdav.path)) {
      val.sync.webdav.path = '/qalam';
      settingsUpdated = true;
    }
    if (val.sync?.webdav?.url && /joplin/i.test(val.sync.webdav.url)) {
      val.sync.webdav.url = val.sync.webdav.url.replace(/joplin/gi, 'qalam');
      settingsUpdated = true;
    }
    if (settingsUpdated) {
      await db.settings.put({ key: 'app_settings', value: val });
    }
  }
}

export async function getSettings(): Promise<AppSettings> {
  const row = await db.settings.get('app_settings');
  return row ? { ...DEFAULT_SETTINGS, ...row.value } : DEFAULT_SETTINGS;
}

export async function saveSettings(settings: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const mergedE2EE = { ...current.e2ee, ...(settings.e2ee || {}) };
  if (settings.e2ee && settings.e2ee.check && !settings.e2ee.verifier_hash) {
    delete mergedE2EE.verifier_hash;
  }
  const updated: AppSettings = {
    ...current,
    ...settings,
    sync: { ...current.sync, ...(settings.sync || {}) },
    e2ee: mergedE2EE,
    gas: { ...current.gas, ...(settings.gas || {}) },
  };
  await db.settings.put({ key: 'app_settings', value: updated });
  return updated;
}

/**
 * Saves a pre-sync or pre-overwrite snapshot to sync_backups table (capped at 20 entries)
 */
export async function saveSyncBackup(
  snapshot: Note,
  reason: SyncBackup['reason']
): Promise<SyncBackup | null> {
  if (!snapshot || !snapshot.id) return null;
  try {
    const backup: SyncBackup = {
      id: `backup_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      note_id: snapshot.id,
      note_title: snapshot.title || 'Untitled',
      snapshot: { ...snapshot },
      timestamp: Date.now(),
      reason,
    };
    await db.sync_backups.put(backup);

    const allBackups = await db.sync_backups.orderBy('timestamp').toArray();
    if (allBackups.length > 20) {
      const excess = allBackups.slice(0, allBackups.length - 20);
      for (const b of excess) {
        await db.sync_backups.delete(b.id);
      }
    }
    return backup;
  } catch (err) {
    console.warn('Failed to save sync backup:', err);
    return null;
  }
}

/**
 * Loads recent sync backups ordered by newest first
 */
export async function getSyncBackups(): Promise<SyncBackup[]> {
  try {
    return await db.sync_backups.orderBy('timestamp').reverse().toArray();
  } catch (err) {
    console.warn('Failed to load sync backups:', err);
    return [];
  }
}

/**
 * Restores a note from a previous sync backup into active notes table
 */
export async function restoreSyncBackup(backupId: string): Promise<Note | null> {
  try {
    const backup = await db.sync_backups.get(backupId);
    if (!backup || !backup.snapshot) return null;
    const restoredNote = cleanNoteForDb({
      ...backup.snapshot,
      updated_time: Date.now(),
      sync_status: 'pending',
    });
    await db.notes.put(restoredNote);
    return restoredNote;
  } catch (err) {
    console.error('Failed to restore sync backup:', err);
    return null;
  }
}

