/**
 * Qalam Note - Data Models & Types
 */

export interface Note {
  id: string;
  folder_id: string;
  title: string;
  body: string;
  body_html?: string;
  is_todo: boolean;
  todo_completed: number; // timestamp or 0
  todo_due: number; // timestamp or 0
  tags: string[]; // tag names
  is_favorite: boolean;
  is_pinned: boolean;
  is_rtl?: boolean; // Right-to-Left writing direction
  text_direction?: 'ltr' | 'rtl'; // Explicit writing direction (LTR or RTL)
  is_deleted: boolean; // soft deleted (in trash)
  is_encrypted: boolean;
  encrypted_data?: {
    v?: number;
    ciphertext: string;
    iv: string;
    salt: string;
  };
  published_info?: {
    is_published: boolean;
    published_at: number;
    public_url: string;
    gas_url: string;
    slug?: string;
    author_name?: string;
    disable_copy?: boolean;
    is_encrypted?: boolean;
    salt?: string;
    encrypted_data?: {
      ciphertext: string;
      iv: string;
      salt: string;
    };
  };
  attachments?: Attachment[];
  created_time: number;
  updated_time: number;
  is_kanban?: boolean;
  kanban_data?: KanbanBoardData;
  kanban_status?: KanbanStatus;
  sync_time?: number;
  sync_status: 'synced' | 'pending' | 'conflict';
  base_remote_rev?: string; // SHA-256 hash of remote content at last successful sync
  conflict_original_id?: string; // Original note ID if this note is an automatic conflict copy
  order: number;
}

export type KanbanStatus = 'todo' | 'in_progress' | 'backlog' | 'done';
export type KanbanPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface KanbanChecklistItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface KanbanCardItem {
  id: string;
  title: string;
  description?: string;
  due_date?: number; // timestamp or 0
  priority?: KanbanPriority;
  tags?: string[];
  checklist?: KanbanChecklistItem[];
  color?: string;
  created_at: number;
  updated_at?: number;
}

export interface KanbanBoardColumn {
  id: KanbanStatus;
  title: string;
  cards: KanbanCardItem[];
}

export interface KanbanBoardData {
  version?: number;
  columns: KanbanBoardColumn[];
}

export interface Folder {
  id: string;
  title: string;
  parent_id: string; // empty string for root
  created_time: number;
  updated_time: number;
  sync_time?: number;
  sync_status?: 'synced' | 'pending';
  is_deleted: boolean;
  order: number;
  published_info?: {
    is_published: boolean;
    published_at: number;
    public_url: string;
    gas_url: string;
    wiki_title?: string;
    landing_note_id?: string;
    is_encrypted?: boolean;
    salt?: string;
    author_name?: string;
    disable_copy?: boolean;
  };
}

export * from './wiki';

export interface Tag {
  id: string;
  title: string;
  created_time: number;
  updated_time: number;
}

export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  dataUrl?: string;
  blob?: Blob;
  note_id?: string;
  created_time: number;
}

export type SyncTarget = 'disabled' | 'webdav' | 'dropbox' | 'cloudflare' | 'custom';

export interface SyncConfig {
  target: SyncTarget;
  auto_sync_interval: number; // minutes (0 = manual only)
  last_sync_time: number;
  webdav: {
    url: string;
    username: string;
    password: string;
    path: string;
    cors_proxy: boolean;
  };
  dropbox: {
    app_key?: string;
    access_token: string;
    refresh_token?: string;
    token_expires_at?: number;
    account_email?: string;
    account_name?: string;
    path: string;
  };
  cloudflare?: {
    url: string;
    token?: string;
  };
  custom?: {
    url: string;
    token?: string;
  };
}

export interface E2EECheckPayload {
  ciphertext: string;
  iv: string;
}

export interface E2EEKdfConfig {
  alg: 'PBKDF2-SHA256';
  iterations: number;
}

export interface E2EEConfig {
  enabled: boolean;
  is_unlocked: boolean;
  salt: string;
  verifier_hash?: string; // Legacy verifier (auto-migrated to check and removed on unlock)
  check?: E2EECheckPayload; // AES-GCM check payload ("qalam-vault-check-v2")
  kdf?: E2EEKdfConfig;
  auto_lock_minutes?: number; // Inactivity auto-lock timeout in minutes (0 = never, default 15)
}

export type PublishProviderType = 'gas' | 'cloudflare' | 'custom' | 'github_gist';

export interface PublishConfig {
  provider?: PublishProviderType; // 'gas' | 'cloudflare' | 'custom' | 'github_gist' (default: 'gas')
  web_app_url: string;
  author_name: string;
  auto_update_on_edit: boolean;
  publish_token?: string;
  gas_url?: string;
  gas_token?: string;
  cloudflare_url?: string;
  cloudflare_token?: string;
  custom_url?: string;
  custom_token?: string;
  github_token?: string;
  github_gist_id?: string;
}

export type GASConfig = PublishConfig;

export type DateFormatOption = 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY' | 'D MMMM YYYY';
export type TimeFormatOption = '24h' | '12h';
export type AppLanguage = 'id' | 'en';

export interface AppSettings {
  theme: 'qalam-dark' | 'qalam-light' | 'qalam-nord';
  editor_mode: 'wysiwyg' | 'markdown';
  markdown_view_mode?: 'raw' | 'split';
  font_size: number;
  date_format: DateFormatOption;
  time_format: TimeFormatOption;
  language: AppLanguage;
  device_name?: string; // Device identifier for conflict resolution copy naming
  sync: SyncConfig;
  e2ee: E2EEConfig;
  gas: GASConfig;
}

export type NoteSortField = 'updated_time' | 'created_time' | 'title' | 'order';
export type NoteSortOrder = 'asc' | 'desc';
export type ViewFilter = 'all' | 'notes_only' | 'todos_only' | 'todos_incomplete' | 'kanban_only';

export interface NoteRevision {
  id: string;
  note_id: string;
  title: string;
  body: string;
  created_time: number;
  word_count?: number;
}

export interface NoteTemplate {
  id: string;
  title: string;
  description: string;
  content: string;
  icon?: string;
  category?: 'journal' | 'meeting' | 'study' | 'project' | 'general';
}

export type SRSRating = 'again' | 'hard' | 'good' | 'easy';

export interface SRSCard {
  id: string;
  note_id: string;
  note_title?: string;
  front: string;
  back: string;
  repetition: number;
  interval: number; // in days
  ease_factor: number; // SM-2 ease factor (default 2.5)
  due_date: number; // timestamp ms
  last_reviewed?: number;
}

export interface SyncBackup {
  id: string;
  note_id: string;
  note_title: string;
  snapshot: Note;
  timestamp: number;
  reason: 'conflict_remote_overwrite' | 'conflict_remote_delete' | 'remote_update';
}

