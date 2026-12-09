/**
 * Qalam Note - Sync Engine (WebDAV & Dropbox)
 */

import {
  db,
  cleanNoteForDb,
  cleanFolderForDb,
  cleanTagForDb,
  getDeletedSyncIds,
  addDeletedSyncId,
  addDeletedSyncIds,
  removeDeletedSyncId,
  saveSyncBackup,
  getSettings,
  getDefaultDeviceName,
} from '../db';
import type { Note, Folder, SyncConfig, Tag, GASConfig, E2EEConfig } from '../types';
import {
  isVaultUnlocked,
  getSessionMasterKey,
  encryptNotePayloadForSync,
  decryptNotePayloadFromSync,
  generateSalt,
  stripEncryptedNotePlaintext,
  deriveKey,
  encryptText,
  decryptText,
  uint8ArrayToBase64,
  base64ToUint8Array,
  NEW_KDF_ITERATIONS,
  LEGACY_KDF_ITERATIONS,
} from './crypto';

export const ENCRYPTED_NOTE_HEADER = '[Catatan Terenkripsi E2EE]';
export const ENCRYPTED_PAYLOAD_START = '-----BEGIN QALAM ENCRYPTED PAYLOAD-----';
export const ENCRYPTED_PAYLOAD_END = '-----END QALAM ENCRYPTED PAYLOAD-----';

export interface SyncStatus {
  inProgress: boolean;
  lastSync: number;
  message: string;
  error?: string;
  itemsUploaded: number;
  itemsDownloaded: number;
  decryptionFailedCount?: number;
  conflictsCount?: number;
  conflictNoteIds?: string[];
  folderTagConflictsCount?: number;
}

export interface SyncTransport {
  listRemote: () => Promise<RemoteSyncFile[]>;
  downloadRemote: (file: RemoteSyncFile) => Promise<string>;
  uploadRemote: (filename: string, content: string) => Promise<void>;
  deleteRemote: (filenameOrId: string) => Promise<void>;
}

/**
 * Formats timestamps for conflict copy note titles: YYYY-MM-DD HH:mm
 */
export function formatConflictTimestamp(ts: number): string {
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

/**
 * Computes deterministic SHA-256 hash (hex) of note content for conflict detection.
 * Uses title + body + tags + folder_id, or ciphertext/iv/salt when encrypted.
 */
export async function computeNoteContentHash(note: Partial<Note>): Promise<string> {
  let contentStr = '';
  if (note.is_encrypted) {
    const c = note.encrypted_data?.ciphertext || '';
    const iv = note.encrypted_data?.iv || '';
    const s = note.encrypted_data?.salt || '';
    contentStr = `enc:${c}:${iv}:${s}`;
  } else {
    const normTitle = (note.title || '').trim();
    const normBody = (note.body || '').replace(/\r\n/g, '\n').trim();
    const tagsStr = (note.tags || []).map((t) => t.trim()).filter(Boolean).slice().sort().join(',');
    const folderId = (note.folder_id || '').trim();
    const kanbanStr = note.is_kanban && note.kanban_data ? JSON.stringify(note.kanban_data) : '';
    contentStr = `${normTitle}\n${normBody}\n${tagsStr}\n${folderId}\n${note.is_todo ? '1' : '0'}\n${note.todo_completed || 0}\n${kanbanStr}`;
  }
  const enc = new TextEncoder();
  const hashBuf = await crypto.subtle.digest('SHA-256', enc.encode(contentStr));
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function localNoteSafeSpread(localNote: Note): Partial<Note> {
  return {
    id: localNote.id,
    created_time: localNote.created_time,
    order: localNote.order,
    published_info: localNote.published_info,
  };
}

/**
 * Helper to parse timestamps from numeric values or ISO 8601 strings.
 * CRITICAL: Returns 0 for missing or invalid timestamps so stale remote items never
 * erroneously appear "newer" than recently saved local changes.
 */
export function parseSyncTimestamp(val: any): number {
  if (!val) return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const num = Number(val);
  if (!isNaN(num) && num > 0) return num;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/, '$1T$2');
    const parsed = Date.parse(cleaned);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

/**
 * Formats timestamps as standard ISO 8601 strings
 */
export function formatSyncTimestamp(timeMs?: number): string {
  if (!timeMs || isNaN(timeMs) || timeMs <= 0) return new Date().toISOString();
  return new Date(timeMs).toISOString();
}

export function serializeNoteItem(
  item: Note | Folder,
  type: 'note' | 'folder',
  folderTitle?: string,
  e2eeData?: { v?: number; ciphertext: string; iv: string; salt?: string }
): string {
  const meta: Record<string, any> = {
    id: item.id,
    type_: type === 'note' ? 1 : 2,
    created_time: formatSyncTimestamp(item.created_time),
    updated_time: formatSyncTimestamp(item.updated_time),
    is_deleted: item.is_deleted ? 1 : 0,
  };

  let body = '';

  if (type === 'note') {
    const note = item as Note;
    meta.parent_id = note.folder_id || '';
    if (folderTitle) {
      meta.parent_title = folderTitle;
      meta.folder_title = folderTitle;
    }
    meta.is_todo = note.is_todo ? 1 : 0;
    meta.todo_completed = note.todo_completed || 0;
    meta.todo_due = note.todo_due || 0;
    meta.is_favorite = note.is_favorite ? 1 : 0;
    meta.is_pinned = note.is_pinned ? 1 : 0;
    meta.is_encrypted = note.is_encrypted ? 1 : 0;
    meta.tags = (note.tags || []).join(',');
    if (note.is_rtl) meta.is_rtl = 1;
    if (note.text_direction) meta.text_direction = note.text_direction;
    if (note.order !== undefined) meta.order = note.order;
    if (note.is_kanban) meta.is_kanban = 1;
    if (note.conflict_original_id) meta.conflict_original_id = note.conflict_original_id;

    // Client-Side E2EE Serialization:
    const activeE2EE = e2eeData || note.encrypted_data;
    if (note.is_encrypted && activeE2EE && activeE2EE.ciphertext && activeE2EE.iv) {
      meta.encryption_iv = activeE2EE.iv;
      if (activeE2EE.salt) meta.encryption_salt = activeE2EE.salt;
      if (activeE2EE.v) meta.encryption_v = activeE2EE.v;
      meta.encrypted_data = JSON.stringify({
        ...(activeE2EE.v ? { v: activeE2EE.v } : {}),
        ciphertext: activeE2EE.ciphertext,
        iv: activeE2EE.iv,
        salt: activeE2EE.salt || '',
      });
      // Do not leak plaintext tags in remote metadata
      meta.tags = '';
      body = `${ENCRYPTED_NOTE_HEADER}\n\n${ENCRYPTED_PAYLOAD_START}\n${activeE2EE.ciphertext}\n${ENCRYPTED_PAYLOAD_END}`;
    } else {
      if (note.kanban_data) meta.kanban_data = JSON.stringify(note.kanban_data);
      if (note.kanban_status) meta.kanban_status = note.kanban_status;
      if (note.encrypted_data) meta.encrypted_data = JSON.stringify(note.encrypted_data);
      if (note.attachments && note.attachments.length > 0) {
        meta.attachments = JSON.stringify(note.attachments);
      }
      body = `${note.title}\n\n${note.body}`;
    }

    if (note.published_info && note.published_info.is_published) {
      meta.published_info = JSON.stringify(note.published_info);
      meta.is_published = 1;
    }
  } else {
    const folder = item as Folder;
    meta.parent_id = folder.parent_id || '';
    meta.title = folder.title; // Explicitly preserve folder title in metadata for cross-device fidelity
    if (folder.order !== undefined) meta.order = folder.order;
    body = folder.title;
  }

  const metaString = Object.entries(meta)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');

  return `${body}\n\n${metaString}`;
}

export const serializeSyncItem = serializeNoteItem;
export const serializeJoplinItem = serializeNoteItem; // legacy alias

/**
 * Format a Tag into standard serialization
 */
export function serializeTagItem(tag: Tag): string {
  const meta: Record<string, any> = {
    id: tag.id,
    type_: 5,
    created_time: formatSyncTimestamp(tag.created_time),
    updated_time: formatSyncTimestamp(tag.updated_time),
  };
  const metaString = Object.entries(meta)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
  return `${tag.title}\n\n${metaString}`;
}

/**
 * Robust parser for serialized sync items
 */
export function parseSyncItem(rawContent: string): {
  type: 'note' | 'folder' | 'tag' | 'notetag' | 'unknown';
  meta: Record<string, string>;
  title: string;
  body: string;
  encryptedData?: { v?: number; ciphertext: string; iv: string; salt: string };
} {
  const lines = rawContent.replace(/\r\n/g, '\n').split('\n');
  const metaLines: string[] = [];
  let splitIndex = lines.length;

  // Scan backwards from bottom to detect trailing metadata block
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (line.trim() === '') {
      if (metaLines.length === 0) {
        // Skip trailing blank lines
        continue;
      }
      // Blank line before metadata marks the end of body
      splitIndex = i;
      break;
    }
    const match = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (match) {
      metaLines.unshift(line);
    } else {
      splitIndex = i + 1;
      break;
    }
  }

  const meta: Record<string, string> = {};
  for (const line of metaLines) {
    const match = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (match) {
      meta[match[1]] = match[2];
    }
  }

  const contentLines = lines.slice(0, splitIndex);
  const rawBody = contentLines.join('\n').trim();

  const typeNum = parseInt(meta.type_ || '1', 10);
  let type: 'note' | 'folder' | 'tag' | 'notetag' | 'unknown' = 'unknown';
  if (typeNum === 1) type = 'note';
  else if (typeNum === 2) type = 'folder';
  else if (typeNum === 5) type = 'tag';
  else if (typeNum === 6) type = 'notetag';
  else type = 'unknown';

  if (type === 'note') {
    const firstNewline = rawBody.indexOf('\n');
    let title = '';
    let body = '';
    if (firstNewline === -1) {
      title = rawBody;
      body = '';
    } else {
      title = rawBody.substring(0, firstNewline).trim();
      body = rawBody.substring(firstNewline + 1).replace(/^\n+/, '');
    }

    let encryptedData: { v?: number; ciphertext: string; iv: string; salt: string } | undefined = undefined;
    if (meta.encrypted_data) {
      try {
        encryptedData = JSON.parse(meta.encrypted_data);
      } catch {}
    }
    if (!encryptedData && meta.encryption_iv) {
      const sIdx = rawBody.indexOf(ENCRYPTED_PAYLOAD_START);
      const eIdx = rawBody.indexOf(ENCRYPTED_PAYLOAD_END);
      if (sIdx !== -1 && eIdx !== -1) {
        const cipher = rawBody.substring(sIdx + ENCRYPTED_PAYLOAD_START.length, eIdx).trim();
        const parsedV = meta.encryption_v ? Number(meta.encryption_v) : undefined;
        encryptedData = {
          ...(parsedV ? { v: parsedV } : {}),
          ciphertext: cipher,
          iv: meta.encryption_iv,
          salt: meta.encryption_salt || '',
        };
      }
    }

    return { type, meta, title, body, encryptedData };
  } else if (type === 'folder') {
    const folderTitle = (rawBody || meta.title || meta.name || '').trim();
    return { type, meta, title: folderTitle, body: '' };
  } else if (type === 'tag') {
    return { type, meta, title: (rawBody || meta.title || 'tag').trim(), body: '' };
  } else if (type === 'notetag') {
    return { type, meta, title: '', body: '' };
  } else {
    return { type: 'unknown', meta, title: '', body: '' };
  }
}

/**
 * Test WebDAV Connection
 */
export async function testWebDAVConnection(config: SyncConfig['webdav']): Promise<{ success: boolean; message: string }> {
  if (!config.url || !config.username) {
    return { success: false, message: 'Server URL and Username are required.' };
  }

  const cleanUrl = config.url.replace(/\/+$/, '');
  const authHeader = 'Basic ' + window.btoa(`${config.username}:${config.password}`);

  try {
    const response = await fetch(cleanUrl, {
      method: 'PROPFIND',
      headers: {
        'Authorization': authHeader,
        'Depth': '0',
      },
    });

    if (response.ok || response.status === 207 || response.status === 405) {
      return { success: true, message: 'WebDAV server responded successfully!' };
    } else if (response.status === 401) {
      return { success: false, message: 'Authentication failed. Please verify username and password.' };
    } else {
      return { success: false, message: `Server returned HTTP status ${response.status} ${response.statusText}` };
    }
  } catch (err: any) {
    return {
      success: false,
      message: `Network/CORS error: ${err.message || 'Could not connect'}. Ensure your WebDAV server allows CORS (Access-Control-Allow-Origin).`,
    };
  }
}

/**
 * Test Cloudflare Worker KV Sync Connection
 */
export async function testCloudflareSyncConnection(
  url: string,
  token?: string
): Promise<{ success: boolean; message: string }> {
  try {
    const cleanUrl = (url || '').trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      return { success: false, message: 'URL Cloudflare Worker belum diisi.' };
    }
    const cleanToken = (token || '').trim();
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cleanToken ? { 'Authorization': `Bearer ${cleanToken}`, 'x-sync-token': cleanToken } : {}),
      },
      body: JSON.stringify({ action: 'sync_test' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return {
        success: false,
        message: err.message || `Cloudflare Worker mengembalikan status HTTP ${res.status}`,
      };
    }
    const data = await res.json();
    if (data.success) {
      return {
        success: true,
        message: data.message || 'Koneksi Cloudflare Worker KV Sync berhasil!',
      };
    }
    return {
      success: false,
      message: data.message || 'Gagal memverifikasi Cloudflare Worker Sync.',
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || 'Gagal terhubung ke Cloudflare Worker (Pastikan CORS diizinkan dan Worker aktif).',
    };
  }
}

/**
 * Test Custom Self-Hosted Server Sync Connection
 */
export async function testCustomSyncConnection(
  url: string,
  token?: string
): Promise<{ success: boolean; message: string }> {
  try {
    const cleanUrl = (url || '').trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      return { success: false, message: 'URL Server Mandiri belum diisi.' };
    }
    const cleanToken = (token || '').trim();
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cleanToken ? { 'Authorization': `Bearer ${cleanToken}`, 'x-sync-token': cleanToken } : {}),
      },
      body: JSON.stringify({ action: 'sync_test' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return {
        success: false,
        message: err.message || `Server Mandiri mengembalikan status HTTP ${res.status}`,
      };
    }
    const data = await res.json();
    if (data.success) {
      return {
        success: true,
        message: data.message || 'Koneksi Server Mandiri Sync berhasil!',
      };
    }
    return {
      success: false,
      message: data.message || 'Gagal memverifikasi Server Mandiri Sync.',
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || 'Gagal terhubung ke Server Mandiri (Periksa koneksi jaringan dan URL).',
    };
  }
}


/**
 * Dropbox OAuth PKCE Helper Utilities (Official OAuth Flow)
 */
export function generateDropboxCodeVerifier(): string {
  const array = new Uint8Array(32);
  window.crypto.getRandomValues(array);
  return Array.from(array, byte => ('0' + (byte & 0xff).toString(16)).slice(-2)).join('');
}

export async function generateDropboxCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function buildDropboxAuthorizeUrl(appKey: string, codeChallenge: string): string {
  const cleanKey = appKey.trim();
  const params = new URLSearchParams({
    client_id: cleanKey,
    response_type: 'code',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    token_access_type: 'offline',
  });
  return `https://www.dropbox.com/oauth2/authorize?${params.toString()}`;
}

export async function exchangeDropboxCodeForToken(
  appKey: string,
  code: string,
  codeVerifier: string
): Promise<{
  success: boolean;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  account_id?: string;
  message: string;
}> {
  const cleanKey = appKey.trim();
  const cleanCode = code.trim();
  if (!cleanKey) {
    return { success: false, message: 'App Key Dropbox diperlukan.' };
  }
  if (!cleanCode) {
    return { success: false, message: 'Kode otorisasi dari Dropbox diperlukan.' };
  }

  try {
    const body = new URLSearchParams({
      code: cleanCode,
      grant_type: 'authorization_code',
      client_id: cleanKey,
      code_verifier: codeVerifier,
    });

    const res = await fetch('https://api.dropboxapi.com/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const data = await res.json();
    if (res.ok && data.access_token) {
      return {
        success: true,
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_in: data.expires_in,
        account_id: data.account_id,
        message: 'Otorisasi Dropbox berhasil! Token akses didapatkan.',
      };
    } else {
      const errDesc = data.error_description || data.error || 'Gagal menukarkan kode otorisasi.';
      return { success: false, message: errDesc };
    }
  } catch (err: any) {
    return { success: false, message: `Koneksi gagal: ${err.message}` };
  }
}

export async function refreshDropboxToken(
  appKey: string,
  refreshToken: string
): Promise<{ success: boolean; access_token?: string; message: string }> {
  try {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: appKey,
    });

    const res = await fetch('https://api.dropboxapi.com/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const data = await res.json();
    if (res.ok && data.access_token) {
      return {
        success: true,
        access_token: data.access_token,
        message: 'Token Dropbox berhasil diperbarui.',
      };
    } else {
      return { success: false, message: data.error_description || 'Gagal memperbarui token.' };
    }
  } catch (err: any) {
    return { success: false, message: err.message };
  }
}

/**
 * Test Dropbox Connection
 */
export async function testDropboxConnection(accessToken: string): Promise<{
  success: boolean;
  message: string;
  user?: string;
  email?: string;
  account_id?: string;
}> {
  if (!accessToken || accessToken.trim() === '') {
    return { success: false, message: 'Dropbox Access Token is required.' };
  }

  try {
    const response = await fetch('https://api.dropboxapi.com/2/users/get_current_account', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken.trim()}`,
      },
    });

    if (response.ok) {
      const data = await response.json();
      const displayName = data.name?.display_name || data.email || 'Pengguna Dropbox';
      return {
        success: true,
        message: `Terhubung sebagai ${displayName} (${data.email || ''})`,
        user: displayName,
        email: data.email,
        account_id: data.account_id,
      };
    } else {
      return { success: false, message: 'Token akses Dropbox tidak valid atau sudah kedaluwarsa.' };
    }
  } catch (err: any) {
    return { success: false, message: `Dropbox API connection error: ${err.message}` };
  }
}

/**
 * Helper to normalize Dropbox paths
 */
function normalizeDropboxPath(p?: string): string {
  if (!p) return '/QalamNote';
  const trimmed = p.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '/') return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/**
 * Escapes characters for Dropbox-API-Arg to be HTTP header safe
 */
function safeDropboxArg(obj: any): string {
  return JSON.stringify(obj).replace(/[\u007f-\uffff]/g, (c) =>
    '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4)
  );
}

export interface RemoteSyncFile {
  name: string;
  pathOrUrl: string;
}

/**
 * List files in Dropbox target directory with pagination and fallback
 */
async function listDropboxFiles(token: string, targetPath: string): Promise<{ files: RemoteSyncFile[]; activeBasePath: string }> {
  const normPath = normalizeDropboxPath(targetPath);

  const fetchEntriesForPath = async (
    pathStr: string,
    recursive: boolean = true
  ): Promise<{ entries: any[]; notFound: boolean }> => {
    const res = await fetch('https://api.dropboxapi.com/2/files/list_folder', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        path: pathStr,
        recursive,
        include_deleted: false,
      }),
    });

    if (res.status === 409) {
      return { entries: [], notFound: true };
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error_summary || `Dropbox list error: HTTP ${res.status}`);
    }

    const data = await res.json();
    let entries: any[] = data.entries || [];
    let cursor = data.cursor;
    let hasMore = data.has_more;

    while (hasMore && cursor) {
      const contRes = await fetch('https://api.dropboxapi.com/2/files/list_folder/continue', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ cursor }),
      });
      if (!contRes.ok) break;
      const contData = await contRes.json();
      if (Array.isArray(contData.entries)) {
        entries = entries.concat(contData.entries);
      }
      cursor = contData.cursor;
      hasMore = contData.has_more;
    }

    return { entries, notFound: false };
  };

  // 1. Try target path (e.g. /QalamNote) with recursive search
  let chosenBasePath = normPath;
  let result = await fetchEntriesForPath(normPath, true);
  let mdEntries = (result.entries || []).filter(
    (e) => e['.tag'] === 'file' && typeof e.name === 'string' && e.name.toLowerCase().endsWith('.md')
  );

  // 2. Fallback check: If target path had no .md files, check alternative location (root '' or '/QalamNote')
  if (mdEntries.length === 0) {
    const altPath = normPath === '' ? '/QalamNote' : '';
    const altResult = await fetchEntriesForPath(altPath, true);
    const altMd = (altResult.entries || []).filter(
      (e) => e['.tag'] === 'file' && typeof e.name === 'string' && e.name.toLowerCase().endsWith('.md')
    );
    if (altMd.length > 0) {
      result = altResult;
      chosenBasePath = altPath;
    }
  }

  const files = (result.entries || [])
    .filter((e) => e['.tag'] === 'file' && typeof e.name === 'string' && e.name.toLowerCase().endsWith('.md'))
    .map((e) => ({
      name: e.name,
      pathOrUrl: e.path_display || e.path_lower || (chosenBasePath ? `${chosenBasePath}/${e.name}` : `/${e.name}`),
    }));

  return { files, activeBasePath: chosenBasePath };
}

/**
 * Download a file from Dropbox
 */
async function downloadDropboxFile(token: string, path: string): Promise<string> {
  const res = await fetch('https://content.dropboxapi.com/2/files/download', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Dropbox-API-Arg': safeDropboxArg({ path }),
    },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to download ${path} from Dropbox (${res.status}): ${errText}`);
  }
  return await res.text();
}

/**
 * Upload a file to Dropbox
 */
async function uploadDropboxFile(token: string, path: string, content: string): Promise<void> {
  const res = await fetch('https://content.dropboxapi.com/2/files/upload', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Dropbox-API-Arg': safeDropboxArg({
        path,
        mode: 'overwrite',
        autorename: false,
        mute: true,
      }),
      'Content-Type': 'application/octet-stream',
    },
    body: new TextEncoder().encode(content),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error_summary || `Dropbox upload failed (${res.status})`);
  }
}

/**
 * List files on WebDAV server
 */
async function listWebDAVFiles(cleanUrl: string, authHeader: string): Promise<RemoteSyncFile[]> {
  try {
    const res = await fetch(cleanUrl + '/', {
      method: 'PROPFIND',
      headers: {
        'Authorization': authHeader,
        'Depth': '1',
      },
    });
    if (!res.ok && res.status !== 207) return [];
    const text = await res.text();
    const hrefMatches = Array.from(text.matchAll(/<[a-zA-Z0-9:]*href[^>]*>([^<]+)<\/[a-zA-Z0-9:]*href>/gi));
    const files: RemoteSyncFile[] = [];
    for (const match of hrefMatches) {
      const href = match[1].trim();
      const cleanHref = href.split('?')[0].split('#')[0];
      const decoded = decodeURIComponent(cleanHref);
      const filename = decoded.split('/').filter(Boolean).pop() || '';
      if (filename.toLowerCase().endsWith('.md')) {
        let fileUrl = cleanHref;
        if (!fileUrl.startsWith('http://') && !fileUrl.startsWith('https://')) {
          if (cleanHref.startsWith('/')) {
            const origin = new URL(cleanUrl).origin;
            fileUrl = `${origin}${cleanHref}`;
          } else {
            fileUrl = `${cleanUrl}/${cleanHref.replace(/^\.\//, '')}`;
          }
        }
        files.push({ name: filename, pathOrUrl: fileUrl });
      }
    }
    return files;
  } catch (err) {
    console.warn('WebDAV list error:', err);
    return [];
  }
}

/**
 * Download a file from WebDAV
 */
async function downloadWebDAVFile(url: string, authHeader: string): Promise<string> {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'Authorization': authHeader,
    },
  });
  if (!res.ok) throw new Error(`WebDAV download error (${res.status})`);
  return await res.text();
}

/**
 * Upload a file to WebDAV
 */
async function uploadWebDAVFile(url: string, authHeader: string, content: string): Promise<void> {
  let res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': authHeader,
      'Content-Type': 'text/markdown; charset=utf-8',
    },
    body: content,
  });

  // If directory not found, attempt to create directory via MKCOL and retry
  if (res.status === 404 || res.status === 409) {
    try {
      const parentUrl = url.substring(0, url.lastIndexOf('/'));
      await fetch(parentUrl, { method: 'MKCOL', headers: { 'Authorization': authHeader } });
      res = await fetch(url, {
        method: 'PUT',
        headers: {
          'Authorization': authHeader,
          'Content-Type': 'text/markdown; charset=utf-8',
        },
        body: content,
      });
    } catch {}
  }

  if (!res.ok && res.status !== 201 && res.status !== 204) {
    throw new Error(`WebDAV upload error (${res.status})`);
  }
}

/**
 * Delete a file on Dropbox
 */
async function deleteDropboxFile(token: string, path: string): Promise<void> {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  try {
    const res = await fetch('https://api.dropboxapi.com/2/files/delete_v2', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ path: cleanPath }),
    });
    if (!res.ok) {
      if (res.status === 409) {
        const errData = await res.json().catch(() => ({}));
        const summary = errData?.error_summary || '';
        // If file is already deleted or not found, it is considered successfully gone
        if (summary.includes('not_found')) {
          return;
        }
      }
      const errData = await res.json().catch(() => ({}));
      const summary = errData?.error_summary || `Dropbox delete error (${res.status})`;
      console.warn(`Dropbox delete warning for ${cleanPath}:`, summary);
    }
  } catch (err) {
    console.warn('Dropbox delete network error:', err);
  }
}

/**
 * Delete a file on WebDAV
 */
async function deleteWebDAVFile(url: string, authHeader: string): Promise<void> {
  try {
    const res = await fetch(url, {
      method: 'DELETE',
      headers: {
        'Authorization': authHeader,
      },
    });
    if (!res.ok && res.status !== 404 && res.status !== 204 && res.status !== 200) {
      console.warn(`WebDAV delete warning for ${url}: status ${res.status}`);
    }
  } catch (err) {
    console.warn('WebDAV delete network error:', err);
  }
}

let isGlobalSyncActive = false;
let isKdfUpgradeBlockingSync = false;

export function setSyncBlockedByKdfUpgrade(blocked: boolean): void {
  isKdfUpgradeBlockingSync = blocked;
}

export function isSyncBlockedByKdfUpgrade(): boolean {
  return isKdfUpgradeBlockingSync;
}

/**
 * Main Two-Way Synchronisation Execution (Bi-directional Sync for Dropbox & WebDAV)
 * Implements strict Local-First reconciliation: pending local edits/renames are ALWAYS
 * uploaded first so cloud never reverts active user work.
 */
export async function executeSync(
  syncConfig: SyncConfig,
  onProgress?: (status: SyncStatus) => void,
  lang: 'id' | 'en' = 'id',
  customTransport?: SyncTransport
): Promise<SyncStatus> {
  const startTime = Date.now();
  const isId = lang === 'id';
  const status: SyncStatus = {
    inProgress: true,
    lastSync: startTime,
    message: isId ? 'Memulai sinkronisasi...' : 'Starting synchronization...',
    itemsUploaded: 0,
    itemsDownloaded: 0,
    decryptionFailedCount: 0,
    conflictsCount: 0,
    conflictNoteIds: [],
    folderTagConflictsCount: 0,
  };

  if (isKdfUpgradeBlockingSync) {
    status.inProgress = false;
    status.message = isId
      ? 'Sinkronisasi ditunda selama peningkatan keamanan kunci berlangsung...'
      : 'Sync is paused while key security upgrade is in progress...';
    if (onProgress) onProgress(status);
    return status;
  }

  if (isGlobalSyncActive) {
    status.inProgress = false;
    status.message = isId ? 'Sinkronisasi lain sedang berjalan...' : 'Another sync is already in progress...';
    if (onProgress) onProgress(status);
    return status;
  }
  isGlobalSyncActive = true;

  if (onProgress) onProgress(status);

  if (syncConfig.target === 'disabled' && !customTransport) {
    isGlobalSyncActive = false;
    status.inProgress = false;
    status.message = isId
      ? 'Sinkronisasi dinonaktifkan. Atur WebDAV atau Dropbox di Pengaturan.'
      : 'Sync is disabled. Configure WebDAV or Dropbox in Settings.';
    if (onProgress) onProgress(status);
    return status;
  }

  try {
    let listRemote: () => Promise<RemoteSyncFile[]>;
    let downloadRemote: (file: RemoteSyncFile) => Promise<string>;
    let uploadRemote: (filename: string, content: string) => Promise<void>;
    let deleteRemote: (filename: string) => Promise<void>;

    let remoteFiles: RemoteSyncFile[] = [];
    let remoteIdMap = new Map<string, RemoteSyncFile>();

    if (customTransport) {
      listRemote = customTransport.listRemote;
      downloadRemote = customTransport.downloadRemote;
      uploadRemote = async (filename: string, content: string) => {
        await customTransport.uploadRemote(filename, content);
        const lower = filename.replace(/\.md$/i, '').trim().toLowerCase();
        if (!remoteIdMap.has(lower)) {
          const entry = { name: filename, pathOrUrl: filename };
          remoteIdMap.set(lower, entry);
          remoteFiles.push(entry);
        }
      };
      deleteRemote = async (filenameOrId: string) => {
        const lower = filenameOrId.replace(/\.md$/i, '').trim().toLowerCase();
        await customTransport.deleteRemote(filenameOrId);
        remoteIdMap.delete(lower);
        const idx = remoteFiles.findIndex(
          (f) => f.name.replace(/\.md$/i, '').trim().toLowerCase() === lower
        );
        if (idx !== -1) remoteFiles.splice(idx, 1);
      };
    } else if (syncConfig.target === 'dropbox') {
      let token = syncConfig.dropbox.access_token;
      if (!token) {
        throw new Error(isId ? 'Token akses Dropbox belum diatur.' : 'Dropbox access token is missing.');
      }

      status.message = isId ? 'Menghubungkan ke Dropbox...' : 'Connecting to Dropbox...';
      if (onProgress) onProgress(status);

      // Verify or refresh token if needed
      if (syncConfig.dropbox.refresh_token && syncConfig.dropbox.app_key) {
        const testRes = await testDropboxConnection(token);
        if (!testRes.success) {
          status.message = isId ? 'Memperbarui token Dropbox...' : 'Refreshing Dropbox token...';
          if (onProgress) onProgress(status);
          const refreshRes = await refreshDropboxToken(
            syncConfig.dropbox.app_key,
            syncConfig.dropbox.refresh_token
          );
          if (refreshRes.success && refreshRes.access_token) {
            token = refreshRes.access_token;
            syncConfig.dropbox.access_token = token;
            const currentSettings = await db.settings.get('app_settings');
            if (currentSettings?.value?.sync?.dropbox) {
              currentSettings.value.sync.dropbox.access_token = token;
              await db.settings.put(currentSettings);
            }
          }
        }
      }

      const basePath = normalizeDropboxPath(syncConfig.dropbox.path);
      let dropboxActiveBasePath = basePath;

      listRemote = async () => {
        const res = await listDropboxFiles(token, basePath);
        dropboxActiveBasePath = res.activeBasePath;
        return res.files;
      };
      downloadRemote = (rf: RemoteSyncFile) =>
        downloadDropboxFile(token, rf.pathOrUrl || (dropboxActiveBasePath ? `${dropboxActiveBasePath}/${rf.name}` : `/${rf.name}`));
      uploadRemote = (filename: string, content: string) => {
        const fullPath = dropboxActiveBasePath ? `${dropboxActiveBasePath}/${filename}` : `/${filename}`;
        return uploadDropboxFile(token, fullPath, content);
      };
      deleteRemote = async (filenameOrId: string) => {
        const lower = filenameOrId.replace(/\.md$/i, '').trim().toLowerCase();
        const rf = remoteIdMap.get(lower);
        const pathToDelete =
          rf?.pathOrUrl ||
          (dropboxActiveBasePath
            ? `${dropboxActiveBasePath}/${filenameOrId.endsWith('.md') ? filenameOrId : `${filenameOrId}.md`}`
            : `/${filenameOrId.endsWith('.md') ? filenameOrId : `${filenameOrId}.md`}`);
        await deleteDropboxFile(token, pathToDelete);
        remoteIdMap.delete(lower);
        const idx = remoteFiles.findIndex(
          (f) => f.name.replace(/\.md$/i, '').trim().toLowerCase() === lower
        );
        if (idx !== -1) remoteFiles.splice(idx, 1);
      };
    } else if (syncConfig.target === 'webdav') {
      const webdav = syncConfig.webdav;
      const cleanUrl = webdav.url.replace(/\/+$/, '');
      const authHeader = 'Basic ' + window.btoa(`${webdav.username}:${webdav.password}`);

      status.message = isId
        ? `Menghubungkan ke WebDAV (${cleanUrl})...`
        : `Connecting to WebDAV (${cleanUrl})...`;
      if (onProgress) onProgress(status);

      listRemote = () => listWebDAVFiles(cleanUrl, authHeader);
      downloadRemote = (rf: RemoteSyncFile) =>
        downloadWebDAVFile(rf.pathOrUrl || `${cleanUrl}/${rf.name}`, authHeader);
      uploadRemote = (filename: string, content: string) =>
        uploadWebDAVFile(`${cleanUrl}/${filename}`, authHeader, content);
      deleteRemote = async (filenameOrId: string) => {
        const lower = filenameOrId.replace(/\.md$/i, '').trim().toLowerCase();
        const rf = remoteIdMap.get(lower);
        const urlToDelete =
          rf?.pathOrUrl ||
          `${cleanUrl}/${filenameOrId.endsWith('.md') ? filenameOrId : `${filenameOrId}.md`}`;
        await deleteWebDAVFile(urlToDelete, authHeader);
        remoteIdMap.delete(lower);
        const idx = remoteFiles.findIndex(
          (f) => f.name.replace(/\.md$/i, '').trim().toLowerCase() === lower
        );
        if (idx !== -1) remoteFiles.splice(idx, 1);
      };
    } else if (syncConfig.target === 'cloudflare') {
      const cfUrl = (syncConfig.cloudflare?.url || '').trim().replace(/\/+$/, '');
      const cfToken = (syncConfig.cloudflare?.token || '').trim();
      if (!cfUrl) {
        throw new Error(isId ? 'URL Cloudflare Worker belum diatur.' : 'Cloudflare Worker URL is missing.');
      }

      status.message = isId
        ? `Menghubungkan ke Cloudflare Edge Sync (${cfUrl})...`
        : `Connecting to Cloudflare Edge Sync (${cfUrl})...`;
      if (onProgress) onProgress(status);

      const makeRequest = async (action: string, payloadExtra: Record<string, any> = {}) => {
        const res = await fetch(cfUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(cfToken ? { 'Authorization': `Bearer ${cfToken}`, 'x-sync-token': cfToken } : {}),
          },
          body: JSON.stringify({
            action,
            ...payloadExtra,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.message || `Cloudflare sync error: HTTP ${res.status}`);
        }
        return await res.json();
      };

      listRemote = async () => {
        const data = await makeRequest('sync_list');
        return (data.files || []).map((f: any) => ({
          name: f.name,
          pathOrUrl: f.name,
        }));
      };
      downloadRemote = async (rf: RemoteSyncFile) => {
        const data = await makeRequest('sync_get', { filename: rf.name });
        return data.content || '';
      };
      uploadRemote = async (filename: string, content: string) => {
        await makeRequest('sync_put', { filename, content });
      };
      deleteRemote = async (filenameOrId: string) => {
        const lower = filenameOrId.replace(/\.md$/i, '').trim().toLowerCase();
        const fname = filenameOrId.endsWith('.md') ? filenameOrId : `${filenameOrId}.md`;
        await makeRequest('sync_del', { filename: fname });
        remoteIdMap.delete(lower);
        const idx = remoteFiles.findIndex(
          (f) => f.name.replace(/\.md$/i, '').trim().toLowerCase() === lower
        );
        if (idx !== -1) remoteFiles.splice(idx, 1);
      };
    } else if (syncConfig.target === 'custom') {
      const srvUrl = (syncConfig.custom?.url || '').trim().replace(/\/+$/, '');
      const srvToken = (syncConfig.custom?.token || '').trim();
      if (!srvUrl) {
        throw new Error(isId ? 'URL Server Mandiri belum diatur.' : 'Custom server URL is missing.');
      }

      status.message = isId
        ? `Menghubungkan ke Server Mandiri Sync (${srvUrl})...`
        : `Connecting to Custom Server Sync (${srvUrl})...`;
      if (onProgress) onProgress(status);

      const makeRequest = async (action: string, payloadExtra: Record<string, any> = {}) => {
        const res = await fetch(srvUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(srvToken ? { 'Authorization': `Bearer ${srvToken}`, 'x-sync-token': srvToken } : {}),
          },
          body: JSON.stringify({
            action,
            ...payloadExtra,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.message || `Server mandiri sync error: HTTP ${res.status}`);
        }
        return await res.json();
      };

      listRemote = async () => {
        const data = await makeRequest('sync_list');
        return (data.files || []).map((f: any) => ({
          name: f.name,
          pathOrUrl: f.name,
        }));
      };
      downloadRemote = async (rf: RemoteSyncFile) => {
        const data = await makeRequest('sync_get', { filename: rf.name });
        return data.content || '';
      };
      uploadRemote = async (filename: string, content: string) => {
        await makeRequest('sync_put', { filename, content });
      };
      deleteRemote = async (filenameOrId: string) => {
        const lower = filenameOrId.replace(/\.md$/i, '').trim().toLowerCase();
        const fname = filenameOrId.endsWith('.md') ? filenameOrId : `${filenameOrId}.md`;
        await makeRequest('sync_del', { filename: fname });
        remoteIdMap.delete(lower);
        const idx = remoteFiles.findIndex(
          (f) => f.name.replace(/\.md$/i, '').trim().toLowerCase() === lower
        );
        if (idx !== -1) remoteFiles.splice(idx, 1);
      };
    } else {
      throw new Error(`Target sinkronisasi tidak didukung: ${syncConfig.target}`);
    }

    // Step 1: List all remote files in the cloud storage
    status.message = isId ? 'Memeriksa berkas di cloud...' : 'Checking cloud files...';
    if (onProgress) onProgress(status);
    remoteFiles = await listRemote();

    // Step 2: Fetch all local items from Dexie and index them case-insensitively
    const localNotes = await db.notes.toArray();
    const localFolders = await db.folders.toArray();
    const localTags = await db.tags.toArray();

    const localNotesMap = new Map<string, Note>();
    for (const n of localNotes) {
      localNotesMap.set(n.id.toLowerCase(), n);
    }
    const localFoldersMap = new Map<string, Folder>();
    for (const f of localFolders) {
      localFoldersMap.set(f.id.toLowerCase(), f);
    }
    const localTagsMap = new Map<string, Tag>();
    for (const t of localTags) {
      localTagsMap.set(t.id.toLowerCase(), t);
      localTagsMap.set(t.title.toLowerCase(), t);
    }

    remoteIdMap.clear();
    for (const rf of remoteFiles) {
      const cleanId = rf.name.replace(/\.md$/i, '').trim().toLowerCase();
      remoteIdMap.set(cleanId, rf);
    }

    // Load permanently deleted item tombstones
    const deletedIds = await getDeletedSyncIds();
    const deletedIdsSet = new Set<string>(deletedIds.map((x) => x.trim().toLowerCase()));

    // Also populate deletedIdsSet and handledLocalIds with ALL locally soft-deleted folders and notes
    // so they are NEVER resurrected under any circumstance
    const handledLocalIds = new Set<string>();
    for (const f of localFolders) {
      const lower = f.id.trim().toLowerCase();
      if (f.is_deleted) {
        deletedIdsSet.add(lower);
        handledLocalIds.add(lower);
      }
    }
    for (const n of localNotes) {
      const lower = n.id.trim().toLowerCase();
      if (n.is_deleted) {
        deletedIdsSet.add(lower);
        handledLocalIds.add(lower);
      }
    }

    const syncErrors: string[] = [];
    let downloadedCount = 0;
    let uploadedCount = 0;
    let decryptionFailedCount = 0;
    let conflictsCount = 0;
    let folderTagConflictsCount = 0;
    const conflictNoteIds: string[] = [];

    const appSettings = await getSettings();
    const deviceName = (appSettings.device_name || '').trim() || getDefaultDeviceName();
    const e2eeSalt = appSettings.e2ee?.salt || generateSalt();

    // Helper: Parse a downloaded remote item into a normalized Note object + content hash
    const buildRemoteNote = async (
      itemId: string,
      parsed: ReturnType<typeof parseSyncItem>,
      localNote?: Note
    ): Promise<{ remoteNote: Note; remoteHash: string; targetFolderId: string }> => {
      const noteId = String(parsed.meta.id || itemId).trim();
      const lowerNoteId = noteId.toLowerCase();

      let attachmentsParsed: any = undefined;
      if (parsed.meta.attachments) {
        try {
          attachmentsParsed = JSON.parse(parsed.meta.attachments);
        } catch {}
      }
      const encryptedDataParsed = parsed.encryptedData || (() => {
        if (parsed.meta.encrypted_data) {
          try {
            return JSON.parse(parsed.meta.encrypted_data);
          } catch {}
        }
        return undefined;
      })();

      let publishedInfoParsed: any = undefined;
      if (parsed.meta.published_info) {
        try {
          publishedInfoParsed = JSON.parse(parsed.meta.published_info);
        } catch {}
      } else if (parsed.meta.is_published === '1') {
        publishedInfoParsed = {
          is_published: true,
          published_at: parseSyncTimestamp(parsed.meta.published_at) || Date.now(),
          public_url: parsed.meta.public_url || '',
          gas_url: parsed.meta.gas_url || '',
        };
      }

      if (publishedInfoParsed && typeof publishedInfoParsed.gas_url === 'string' && publishedInfoParsed.gas_url.trim()) {
        try {
          const currentSettingRow = await db.settings.get('app_settings');
          if (currentSettingRow?.value?.gas && !currentSettingRow.value.gas.web_app_url) {
            currentSettingRow.value.gas.web_app_url = publishedInfoParsed.gas_url.trim();
            await db.settings.put(currentSettingRow);
          }
        } catch {}
      }

      let targetFolderId = String(parsed.meta.parent_id || localNote?.folder_id || '').trim();
      const lowerTarget = targetFolderId.toLowerCase();
      const parentFolder = targetFolderId
        ? localFoldersMap.get(lowerTarget) ||
          Array.from(localFoldersMap.values()).find((f) => f.id.toLowerCase() === lowerTarget)
        : undefined;

      const isParentInvalidOrDeleted =
        !parentFolder ||
        parentFolder.is_deleted ||
        deletedIdsSet.has(lowerTarget);

      if (isParentInvalidOrDeleted) {
        const activeFolder = Array.from(localFoldersMap.values()).find((f) => !f.is_deleted);
        targetFolderId = activeFolder?.id || targetFolderId || 'folder-welcome-01';
      }

      let finalTitle = parsed.title || (parsed.body ? '' : (isId ? 'Catatan Tanpa Judul' : 'Untitled Note'));
      let finalBody = parsed.body || '';
      let finalAttachments = Array.isArray(attachmentsParsed)
        ? attachmentsParsed
        : ('attachments' in parsed.meta ? [] : (localNote?.attachments || []));
      let finalTags = 'tags' in parsed.meta
        ? parsed.meta.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : (localNote?.tags || []);
      let finalIsKanban = parsed.meta.is_kanban === '1';
      let finalKanbanData = undefined;
      if (parsed.meta.kanban_data) {
        try {
          finalKanbanData = JSON.parse(parsed.meta.kanban_data);
        } catch (kErr) {
          console.warn(`[Sync] Malformed kanban_data in remote note ${noteId}:`, kErr);
        }
      }
      const remoteUpdatedTime = parseSyncTimestamp(parsed.meta.updated_time);
      const isRemoteEncrypted = parsed.meta.is_encrypted === '1';

      if (isRemoteEncrypted && encryptedDataParsed?.ciphertext && encryptedDataParsed?.iv) {
        const masterKey = getSessionMasterKey();
        if (isVaultUnlocked() && masterKey) {
          try {
            const decrypted = await decryptNotePayloadFromSync(
              encryptedDataParsed,
              { id: noteId, updated_time: remoteUpdatedTime },
              masterKey
            );
            if (decrypted.is_kanban !== undefined) finalIsKanban = decrypted.is_kanban;
          } catch (decErr) {
            console.warn(`Could not decrypt remote note ${noteId} with session key:`, decErr);
            decryptionFailedCount++;
          }
        }
        finalTitle = '';
        finalBody = '';
        finalTags = [];
        finalAttachments = [];
        finalKanbanData = undefined;
      }

      const rawRemoteNote: Note = cleanNoteForDb({
        id: noteId,
        folder_id: targetFolderId,
        title: finalTitle,
        body: finalBody,
        body_html: '',
        is_todo: parsed.meta.is_todo === '1',
        todo_completed: Number(parsed.meta.todo_completed || 0),
        todo_due: Number(parsed.meta.todo_due || 0),
        tags: finalTags,
        is_favorite: parsed.meta.is_favorite === '1',
        is_pinned: parsed.meta.is_pinned === '1',
        is_rtl: parsed.meta.is_rtl === '1',
        text_direction:
          (parsed.meta.text_direction as any) || (parsed.meta.is_rtl === '1' ? 'rtl' : 'ltr'),
        is_deleted: parsed.meta.is_deleted === '1',
        is_encrypted: isRemoteEncrypted,
        encrypted_data: encryptedDataParsed || localNote?.encrypted_data,
        published_info: publishedInfoParsed || localNote?.published_info,
        attachments: finalAttachments,
        created_time: parseSyncTimestamp(parsed.meta.created_time),
        updated_time: remoteUpdatedTime,
        sync_time: Date.now(),
        sync_status: 'synced',
        order: Number(parsed.meta.order || 0),
        is_kanban: finalIsKanban,
        kanban_data: finalKanbanData,
        kanban_status: (parsed.meta.kanban_status as any) || undefined,
        conflict_original_id: parsed.meta.conflict_original_id || undefined,
      });

      const remoteNote: Note = rawRemoteNote.is_encrypted
        ? stripEncryptedNotePlaintext(rawRemoteNote)
        : rawRemoteNote;
      const remoteHash = await computeNoteContentHash(remoteNote);
      remoteNote.base_remote_rev = remoteHash;

      // Ensure localNotesMap key reference is tracked consistently
      void lowerNoteId;
      return { remoteNote, remoteHash, targetFolderId };
    };

    // Helper: Encrypt or prepare a note for upload, returning noteToSerialize & e2eeDataToUpload
    const prepareNoteForUpload = async (
      noteToPrep: Note
    ): Promise<{ noteToSerialize: Note; e2eeDataToUpload: Note['encrypted_data'] } | null> => {
      let e2eeDataToUpload = noteToPrep.encrypted_data;
      let noteToSerialize = noteToPrep;

      if (noteToPrep.is_encrypted) {
        if (e2eeDataToUpload?.ciphertext && e2eeDataToUpload?.iv) {
          // Reuse existing pre-encrypted ciphertext bound to note.id & note.updated_time
        } else {
          const masterKey = getSessionMasterKey();
          if (isVaultUnlocked() && masterKey) {
            const safeUpdatedTime =
              noteToPrep.updated_time && noteToPrep.updated_time > 0 ? noteToPrep.updated_time : Date.now();
            noteToSerialize = { ...noteToPrep, updated_time: safeUpdatedTime };
            const freshEnc = await encryptNotePayloadForSync(noteToSerialize, e2eeSalt, masterKey);
            e2eeDataToUpload = freshEnc;
          } else {
            console.warn(`Skipping note "${noteToPrep.id}" upload: Vault is locked and no ciphertext exists.`);
            return null;
          }
        }
      }
      return { noteToSerialize, e2eeDataToUpload };
    };

    // Helper: Ensure 'konflik-sync' tag on an encrypted or plaintext note
    const ensureConflictTagAndEncrypt = async (
      sourceNote: Note,
      targetId: string,
      newTitle?: string,
      newUpdatedTime?: number,
      originalId?: string
    ): Promise<Note | null> => {
      const nowTs = newUpdatedTime || Date.now();
      if (sourceNote.is_encrypted) {
        const masterKey = getSessionMasterKey();
        if (!isVaultUnlocked() || !masterKey) {
          return null;
        }
        let plainTitle = sourceNote.title || '';
        let plainBody = sourceNote.body || '';
        let plainTags = Array.isArray(sourceNote.tags) ? [...sourceNote.tags] : [];
        let plainAttachments = sourceNote.attachments || [];
        let plainKanbanData = sourceNote.kanban_data;
        let plainIsKanban = sourceNote.is_kanban;

        if (sourceNote.encrypted_data?.ciphertext && sourceNote.encrypted_data?.iv) {
          const decrypted = await decryptNotePayloadFromSync(
            sourceNote.encrypted_data,
            { id: sourceNote.id, updated_time: sourceNote.updated_time },
            masterKey
          );
          plainTitle = decrypted.title || '';
          plainBody = decrypted.body || '';
          plainTags = Array.isArray(decrypted.tags) ? [...decrypted.tags] : [];
          plainAttachments = decrypted.attachments || [];
          plainKanbanData = decrypted.kanban_data;
          if (decrypted.is_kanban !== undefined) plainIsKanban = decrypted.is_kanban;
        }

        if (!plainTags.includes('konflik-sync')) {
          plainTags.push('konflik-sync');
        }
        const computedTitle =
          newTitle !== undefined
            ? newTitle
            : `${plainTitle || (isId ? 'Catatan Tanpa Judul' : 'Untitled Note')}`;

        const tempFullNote: Note = cleanNoteForDb({
          ...sourceNote,
          id: targetId,
          title: computedTitle,
          body: plainBody,
          tags: plainTags,
          attachments: plainAttachments,
          is_kanban: plainIsKanban,
          kanban_data: plainKanbanData,
          is_deleted: false,
          is_encrypted: true,
          updated_time: nowTs,
          conflict_original_id: originalId,
          sync_time: nowTs,
          sync_status: 'synced',
        });

        const encData = await encryptNotePayloadForSync(tempFullNote, e2eeSalt, masterKey);
        const stripped = stripEncryptedNotePlaintext({
          ...tempFullNote,
          encrypted_data: encData,
        });
        stripped.base_remote_rev = await computeNoteContentHash(stripped);
        return stripped;
      } else {
        const nextTags = Array.isArray(sourceNote.tags) ? [...sourceNote.tags] : [];
        if (!nextTags.includes('konflik-sync')) {
          nextTags.push('konflik-sync');
        }
        const computedTitle =
          newTitle !== undefined
            ? newTitle
            : (sourceNote.title || (isId ? 'Catatan Tanpa Judul' : 'Untitled Note'));

        const nextNote: Note = cleanNoteForDb({
          ...sourceNote,
          id: targetId,
          title: computedTitle,
          tags: nextTags,
          is_deleted: false,
          updated_time: nowTs,
          conflict_original_id: originalId,
          sync_time: nowTs,
          sync_status: 'synced',
        });
        nextNote.base_remote_rev = await computeNoteContentHash(nextNote);
        return nextNote;
      }
    };

    // =========================================================================
    // STEP 3: UPLOAD LOCAL ITEMS, DETECT CONFLICTS & RECOGNIZE REMOTE DELETIONS
    // =========================================================================

    // 3.0 Propagate permanently deleted tombstones that are NO LONGER in localNotes/localFolders
    for (const delId of deletedIds) {
      const lower = delId.trim().toLowerCase();
      if (localNotesMap.has(lower) || localFoldersMap.has(lower)) {
        // Handled cleanly in 3a/3b with delete-vs-edit conflict detection
        continue;
      }
      handledLocalIds.add(lower);
      deletedIdsSet.add(lower);
      if (remoteIdMap.has(lower)) {
        try {
          await deleteRemote(delId);
        } catch (e: any) {
          console.warn(`Could not delete remote tombstone ${delId}:`, e);
        }
      }
    }

    // 3a. Upload Local Folders (New, Modified, Renamed, or Soft-Deleted)
    for (const folder of localFolders) {
      const lowerId = folder.id.trim().toLowerCase();
      const hasBeenSynced = typeof folder.sync_time === 'number' && folder.sync_time > 0;
      const isLocallyModified =
        folder.sync_status === 'pending' ||
        !hasBeenSynced ||
        folder.updated_time > (folder.sync_time || 0);
      const existsOnRemote = remoteIdMap.has(lowerId);

      if (folder.is_deleted) {
        handledLocalIds.add(lowerId);
        deletedIdsSet.add(lowerId);
        await addDeletedSyncId(folder.id);

        if (isLocallyModified || existsOnRemote) {
          try {
            await deleteRemote(folder.id);
            await db.folders.update(folder.id, { sync_time: Date.now(), sync_status: 'synced' });
          } catch (e: any) {
            console.warn(`Could not delete remote folder ${folder.id}:`, e);
          }
        }
      } else if (!hasBeenSynced || isLocallyModified) {
        handledLocalIds.add(lowerId);

        status.message = isId
          ? `Mengunggah folder "${folder.title}"...`
          : `Uploading notebook "${folder.title}"...`;
        if (onProgress) onProgress(status);

        try {
          let useLocalFolder = true;
          if (existsOnRemote && hasBeenSynced) {
            try {
              const rf = remoteIdMap.get(lowerId)!;
              const rawRf = await downloadRemote(rf);
              const parsedRf = parseSyncItem(rawRf);
              if (parsedRf.type === 'folder') {
                const remoteUpdated = parseSyncTimestamp(parsedRf.meta.updated_time);
                const remoteTitle = (parsedRf.title || parsedRf.meta.title || parsedRf.meta.name || '').trim();
                const remoteIsDeleted = parsedRf.meta.is_deleted === '1';
                if (remoteUpdated > (folder.sync_time || 0) && (remoteTitle !== folder.title || remoteIsDeleted)) {
                  folderTagConflictsCount++;
                  if (remoteUpdated > folder.updated_time && !remoteIsDeleted) {
                    const safeFolder = cleanFolderForDb({
                      ...folder,
                      title: remoteTitle || folder.title,
                      parent_id: String(parsedRf.meta.parent_id || '').trim(),
                      updated_time: remoteUpdated,
                      order: Number(parsedRf.meta.order || folder.order || 0),
                      sync_time: Date.now(),
                      sync_status: 'synced',
                    });
                    await db.folders.put(safeFolder);
                    localFoldersMap.set(lowerId, safeFolder);
                    downloadedCount++;
                    useLocalFolder = false;
                  }
                }
              }
            } catch {}
          }

          if (useLocalFolder) {
            const content = serializeNoteItem(folder, 'folder');
            await uploadRemote(`${folder.id}.md`, content);
            uploadedCount++;
            await db.folders.update(folder.id, { sync_time: Date.now(), sync_status: 'synced' });
          }
        } catch (e: any) {
          const errDetail = e?.message || String(e);
          console.warn(`Could not upload folder ${folder.id}:`, errDetail);
          syncErrors.push(`Folder "${folder.title}": ${errDetail}`);
        }
      } else if (hasBeenSynced && !existsOnRemote && remoteFiles.length > 0) {
        handledLocalIds.add(lowerId);
        deletedIdsSet.add(lowerId);
        await addDeletedSyncId(folder.id);
        await db.folders.update(folder.id, { is_deleted: true, sync_time: Date.now(), sync_status: 'synced' });
      }
    }

    // 3b. Process Local Notes (Conflicts, Uploads, Deletes)
    for (const note of localNotes) {
      const lowerId = note.id.trim().toLowerCase();
      const hasBeenSynced = typeof note.sync_time === 'number' && note.sync_time > 0;
      const hasLocalPendingEdits = note.sync_status === 'pending';
      const isLocallyModified = !hasBeenSynced || note.updated_time > (note.sync_time || 0);
      const localChanged = hasLocalPendingEdits || isLocallyModified;
      const existsOnRemote = remoteIdMap.has(lowerId);

      // Case 1: Locally Deleted Note -> Check Delete vs Remote Edit Conflict!
      if (note.is_deleted) {
        if (existsOnRemote) {
          try {
            const rf = remoteIdMap.get(lowerId)!;
            const rawRemote = await downloadRemote(rf);
            const parsedRemote = parseSyncItem(rawRemote);
            if (parsedRemote.type === 'note') {
              const { remoteNote, remoteHash } = await buildRemoteNote(rf.name.replace(/\.md$/i, ''), parsedRemote, note);
              const remoteEditedSinceSync =
                !remoteNote.is_deleted &&
                (note.base_remote_rev
                  ? remoteHash !== note.base_remote_rev
                  : remoteNote.updated_time > (note.sync_time || 0));

              if (remoteEditedSinceSync) {
                // EDIT vs DELETE CONFLICT: Never delete! Restore with 'konflik-sync' tag
                await saveSyncBackup(note, 'conflict_remote_delete');
                deletedIdsSet.delete(lowerId);
                await removeDeletedSyncId(note.id);
                handledLocalIds.add(lowerId);

                const taggedRestored = await ensureConflictTagAndEncrypt(remoteNote, note.id);
                if (taggedRestored) {
                  await db.notes.put(taggedRestored);
                  localNotesMap.set(lowerId, taggedRestored);
                  const prep = await prepareNoteForUpload(taggedRestored);
                  if (prep) {
                    const pFolder = localFolders.find((f) => f.id === taggedRestored.folder_id);
                    const serialized = serializeNoteItem(prep.noteToSerialize, 'note', pFolder?.title, prep.e2eeDataToUpload);
                    await uploadRemote(`${note.id}.md`, serialized);
                    uploadedCount++;
                  }
                } else {
                  const fallbackRestored: Note = cleanNoteForDb({
                    ...remoteNote,
                    is_deleted: false,
                    tags: remoteNote.is_encrypted ? [] : Array.from(new Set([...(remoteNote.tags || []), 'konflik-sync'])),
                    sync_time: Date.now(),
                    sync_status: 'synced',
                    base_remote_rev: remoteHash,
                  });
                  const stored = fallbackRestored.is_encrypted
                    ? stripEncryptedNotePlaintext(fallbackRestored)
                    : fallbackRestored;
                  await db.notes.put(stored);
                  localNotesMap.set(lowerId, stored);
                }

                conflictsCount++;
                conflictNoteIds.push(note.id);
                downloadedCount++;
                continue;
              }
            }

            // No remote edit conflict: safe to delete remote
            handledLocalIds.add(lowerId);
            deletedIdsSet.add(lowerId);
            await addDeletedSyncId(note.id);
            await deleteRemote(note.id);
            await db.notes.update(note.id, { sync_time: Date.now(), sync_status: 'synced' });
          } catch (e: any) {
            const errDetail = e?.message || String(e);
            console.warn(`Error resolving deleted note ${note.id}:`, errDetail);
            syncErrors.push(`Hapus "${(note.title || note.id).slice(0, 24)}": ${errDetail}`);
          }
        } else {
          handledLocalIds.add(lowerId);
          deletedIdsSet.add(lowerId);
          await addDeletedSyncId(note.id);
          if (hasLocalPendingEdits || isLocallyModified) {
            await db.notes.update(note.id, { sync_time: Date.now(), sync_status: 'synced' });
          }
        }
        continue;
      }

      // Case 2: Active Note Modified Locally
      if (!hasBeenSynced || localChanged) {
        status.message = isId
          ? `Memeriksa & mengunggah catatan "${(note.title || '').slice(0, 24)}"...`
          : `Checking & uploading note "${(note.title || '').slice(0, 24)}"...`;
        if (onProgress) onProgress(status);

        try {
          // 2a. Local was edited after syncing, but remote file no longer exists -> Edit vs Remote Delete!
          if (hasBeenSynced && note.base_remote_rev && !existsOnRemote && remoteFiles.length > 0) {
            await saveSyncBackup(note, 'conflict_remote_delete');
            deletedIdsSet.delete(lowerId);
            await removeDeletedSyncId(note.id);
            handledLocalIds.add(lowerId);

            const taggedAlive = await ensureConflictTagAndEncrypt(note, note.id);
            const noteToSave = taggedAlive || cleanNoteForDb({
              ...note,
              is_deleted: false,
              tags: note.is_encrypted ? [] : Array.from(new Set([...(note.tags || []), 'konflik-sync'])),
              sync_time: Date.now(),
              sync_status: 'synced',
            });
            const prep = await prepareNoteForUpload(noteToSave);
            if (!prep) continue;
            const pFolder = localFolders.find((f) => f.id === noteToSave.folder_id);
            const content = serializeNoteItem(prep.noteToSerialize, 'note', pFolder?.title, prep.e2eeDataToUpload);
            await uploadRemote(`${note.id}.md`, content);
            const newHash = await computeNoteContentHash({
              ...prep.noteToSerialize,
              encrypted_data: prep.e2eeDataToUpload,
            });
            const stored = noteToSave.is_encrypted
              ? stripEncryptedNotePlaintext({ ...noteToSave, encrypted_data: prep.e2eeDataToUpload, base_remote_rev: newHash, sync_time: Date.now(), sync_status: 'synced' })
              : { ...noteToSave, base_remote_rev: newHash, sync_time: Date.now(), sync_status: 'synced' as const };
            await db.notes.put(stored);
            localNotesMap.set(lowerId, stored);
            uploadedCount++;
            conflictsCount++;
            conflictNoteIds.push(note.id);
            continue;
          }

          // 2b. Remote file exists AND local already had a base_remote_rev -> Check for remote changes!
          if (existsOnRemote && note.base_remote_rev) {
            const rf = remoteIdMap.get(lowerId)!;
            const rawRemote = await downloadRemote(rf);
            const parsedRemote = parseSyncItem(rawRemote);

            if (parsedRemote.type === 'note') {
              const { remoteNote, remoteHash } = await buildRemoteNote(rf.name.replace(/\.md$/i, ''), parsedRemote, note);
              const prepLocal = await prepareNoteForUpload(note);
              if (!prepLocal) continue;

              const localPreparedNote: Note = note.is_encrypted
                ? stripEncryptedNotePlaintext({ ...prepLocal.noteToSerialize, encrypted_data: prepLocal.e2eeDataToUpload })
                : prepLocal.noteToSerialize;
              const localHash = await computeNoteContentHash(localPreparedNote);

              // Subcase: Remote soft-deleted while local edited -> Edit vs Delete Conflict!
              if (remoteNote.is_deleted) {
                await saveSyncBackup(note, 'conflict_remote_delete');
                handledLocalIds.add(lowerId);
                const taggedNote = await ensureConflictTagAndEncrypt(note, note.id);
                const finalNote = taggedNote || cleanNoteForDb({
                  ...note,
                  is_deleted: false,
                  tags: note.is_encrypted ? [] : Array.from(new Set([...(note.tags || []), 'konflik-sync'])),
                  sync_time: Date.now(),
                  sync_status: 'synced',
                });
                const finalPrep = await prepareNoteForUpload(finalNote);
                if (!finalPrep) continue;
                const pFolder = localFolders.find((f) => f.id === finalNote.folder_id);
                const content = serializeNoteItem(finalPrep.noteToSerialize, 'note', pFolder?.title, finalPrep.e2eeDataToUpload);
                await uploadRemote(`${note.id}.md`, content);
                const newHash = await computeNoteContentHash({
                  ...finalPrep.noteToSerialize,
                  encrypted_data: finalPrep.e2eeDataToUpload,
                });
                const stored = finalNote.is_encrypted
                  ? stripEncryptedNotePlaintext({ ...finalNote, encrypted_data: finalPrep.e2eeDataToUpload, base_remote_rev: newHash, sync_time: Date.now(), sync_status: 'synced' })
                  : { ...finalNote, base_remote_rev: newHash, sync_time: Date.now(), sync_status: 'synced' as const };
                await db.notes.put(stored);
                localNotesMap.set(lowerId, stored);
                uploadedCount++;
                conflictsCount++;
                conflictNoteIds.push(note.id);
                continue;
              }

              // Subcase: Identical content on both sides -> Synced cleanly without conflict or upload
              if (localHash === remoteHash) {
                handledLocalIds.add(lowerId);
                await db.notes.update(note.id, {
                  sync_time: Date.now(),
                  sync_status: 'synced',
                  base_remote_rev: remoteHash,
                });
                continue;
              }

              // Subcase: Remote ALSO changed (remoteHash !== base_remote_rev) -> CONFLICT COPY RESOLUTION!
              if (remoteHash !== note.base_remote_rev) {
                handledLocalIds.add(lowerId);

                if (note.is_encrypted && (!isVaultUnlocked() || !getSessionMasterKey())) {
                  // Cannot decrypt to re-bind conflict copy ID under locked vault; keep pending safely
                  syncErrors.push(
                    isId
                      ? `Konflik pada catatan terenkripsi "${note.id}": buka brankas untuk menyelesaikannya.`
                      : `Conflict on encrypted note "${note.id}": unlock vault to resolve.`
                  );
                  continue;
                }

                // 1. Save backup snapshot of local note before overwriting original ID with remote version
                await saveSyncBackup(
                  note.is_encrypted ? stripEncryptedNotePlaintext(note) : note,
                  'conflict_remote_overwrite'
                );

                // 2. Keep REMOTE version on the original note ID
                const rawRemoteMerged = cleanNoteForDb({
                  ...localNoteSafeSpread(note),
                  ...remoteNote,
                  id: note.id,
                  sync_time: Date.now(),
                  sync_status: 'synced',
                  base_remote_rev: remoteHash,
                });
                const remoteToStore = rawRemoteMerged.is_encrypted
                  ? stripEncryptedNotePlaintext(rawRemoteMerged)
                  : rawRemoteMerged;
                await db.notes.put(remoteToStore);
                localNotesMap.set(lowerId, remoteToStore);
                downloadedCount++;

                // 3. Save LOCAL version as a new conflict copy note + upload it immediately
                const conflictNow = Date.now();
                const conflictId = `note-${conflictNow}-${Math.random().toString(36).substring(2, 7)}`;
                let baseLocalTitle = note.title || '';
                if (note.is_encrypted && note.encrypted_data?.ciphertext && note.encrypted_data?.iv && getSessionMasterKey()) {
                  try {
                    const dec = await decryptNotePayloadFromSync(
                      note.encrypted_data,
                      { id: note.id, updated_time: note.updated_time },
                      getSessionMasterKey()!
                    );
                    baseLocalTitle = dec.title || '';
                  } catch {}
                }
                const conflictTitle = `${baseLocalTitle || (isId ? 'Catatan Tanpa Judul' : 'Untitled Note')} (konflik ${formatConflictTimestamp(conflictNow)} - ${deviceName})`;

                const conflictCopyNote = await ensureConflictTagAndEncrypt(
                  note,
                  conflictId,
                  conflictTitle,
                  conflictNow,
                  note.id
                );

                if (conflictCopyNote) {
                  handledLocalIds.add(conflictId.toLowerCase());
                  const cPrep = await prepareNoteForUpload(conflictCopyNote);
                  if (cPrep) {
                    const pFolder = localFolders.find((f) => f.id === conflictCopyNote.folder_id);
                    const cSerialized = serializeNoteItem(cPrep.noteToSerialize, 'note', pFolder?.title, cPrep.e2eeDataToUpload);
                    await uploadRemote(`${conflictId}.md`, cSerialized);
                    const cHash = await computeNoteContentHash({
                      ...cPrep.noteToSerialize,
                      encrypted_data: cPrep.e2eeDataToUpload,
                    });
                    const cStored = conflictCopyNote.is_encrypted
                      ? stripEncryptedNotePlaintext({ ...conflictCopyNote, encrypted_data: cPrep.e2eeDataToUpload, base_remote_rev: cHash })
                      : { ...conflictCopyNote, base_remote_rev: cHash };
                    await db.notes.put(cStored);
                    localNotesMap.set(conflictId.toLowerCase(), cStored);
                    uploadedCount++;
                  }
                  conflictsCount++;
                  conflictNoteIds.push(conflictId);
                }
                continue;
              }
              // Otherwise remoteHash === base_remote_rev (only local changed): proceed to normal upload below!
            }
          }

          // 2c. Normal upload (brand new note, legacy note without base_remote_rev, or remote unchanged)
          handledLocalIds.add(lowerId);
          const prep = await prepareNoteForUpload(note);
          if (!prep) continue;

          const parentFolder = localFolders.find((f) => f.id === note.folder_id);
          const content = serializeNoteItem(prep.noteToSerialize, 'note', parentFolder?.title, prep.e2eeDataToUpload);
          await uploadRemote(`${note.id}.md`, content);
          uploadedCount++;

          const newHash = await computeNoteContentHash({
            ...prep.noteToSerialize,
            encrypted_data: prep.e2eeDataToUpload,
          });
          const updatedStored = note.is_encrypted
            ? stripEncryptedNotePlaintext({
                ...prep.noteToSerialize,
                encrypted_data: prep.e2eeDataToUpload,
                sync_time: Date.now(),
                sync_status: 'synced',
                base_remote_rev: newHash,
              })
            : {
                ...prep.noteToSerialize,
                sync_time: Date.now(),
                sync_status: 'synced' as const,
                base_remote_rev: newHash,
              };
          await db.notes.put(updatedStored);
          localNotesMap.set(lowerId, updatedStored);
        } catch (e: any) {
          // Do NOT alter note.sync_status when upload/download fails midway
          const errDetail = e?.message || String(e);
          console.warn(`Could not sync local note ${note.id}:`, errDetail);
          syncErrors.push(`Catatan "${(note.title || note.id).slice(0, 24)}": ${errDetail}`);
        }
      } else if (hasBeenSynced && !existsOnRemote && remoteFiles.length > 0) {
        // REMOTE DELETION: Previously synced note was deleted on remote by another device (no local edits)
        await saveSyncBackup(note, 'remote_update');
        handledLocalIds.add(lowerId);
        deletedIdsSet.add(lowerId);
        await addDeletedSyncId(note.id);
        await db.notes.update(note.id, { is_deleted: true, sync_time: Date.now(), sync_status: 'synced' });
      }
    }

    // 3c. Upload Local Tags
    for (const tag of localTags) {
      const lowerId = tag.id.toLowerCase();
      if (!remoteIdMap.has(lowerId)) {
        handledLocalIds.add(lowerId);
        try {
          const content = serializeTagItem(tag);
          await uploadRemote(`${tag.id}.md`, content);
          uploadedCount++;
        } catch (e: any) {
          const errDetail = e?.message || String(e);
          console.warn(`Could not upload tag ${tag.id}:`, errDetail);
          syncErrors.push(`Tag "${tag.title}": ${errDetail}`);
        }
      }
    }

    // =========================================================================
    // STEP 4: DOWNLOAD REMAINING REMOTE FILES (CREATED/MODIFIED ON OTHER DEVICES)
    // =========================================================================
    if (remoteFiles.length > 0) {
      status.message = isId
        ? `Memeriksa pembaruan cloud (${remoteFiles.length} berkas)...`
        : `Checking cloud updates (${remoteFiles.length} files)...`;
      if (onProgress) onProgress(status);

      interface ParsedRemoteItem {
        rf: RemoteSyncFile;
        itemId: string;
        parsed: ReturnType<typeof parseSyncItem>;
      }

      const downloadedItems: ParsedRemoteItem[] = [];

      for (let i = 0; i < remoteFiles.length; i++) {
        const rf = remoteFiles[i];
        const itemId = rf.name.replace(/\.md$/i, '').trim();
        const lowerId = itemId.toLowerCase();

        if (handledLocalIds.has(lowerId) || deletedIdsSet.has(lowerId)) {
          if (deletedIdsSet.has(lowerId)) {
            try {
              await deleteRemote(itemId);
            } catch {}
          }
          continue;
        }

        try {
          const rawContent = await downloadRemote(rf);
          const parsed = parseSyncItem(rawContent);

          if (parsed.type === 'unknown') {
            continue;
          }

          const parsedId = String(parsed.meta.id || itemId).trim().toLowerCase();
          if (handledLocalIds.has(parsedId) || deletedIdsSet.has(parsedId)) {
            if (deletedIdsSet.has(parsedId)) {
              try {
                await deleteRemote(itemId);
              } catch {}
            }
            continue;
          }

          downloadedItems.push({ rf, itemId, parsed });
        } catch (dlErr: any) {
          const errDetail = dlErr?.message || String(dlErr);
          console.warn(`Error downloading remote file ${rf.name}:`, errDetail);
          syncErrors.push(`${rf.name}: ${errDetail}`);
        }
      }

      // 4a. Process Remote Folders FIRST
      const remoteFoldersList = downloadedItems.filter((x) => x.parsed.type === 'folder');
      for (const item of remoteFoldersList) {
        const { itemId, parsed } = item;
        const lowerId = itemId.toLowerCase();
        const folderTitle = (parsed.title || parsed.meta.title || parsed.meta.name || '').trim();
        const folderId = String(parsed.meta.id || itemId).trim();
        if (!folderId) continue;
        const lowerFolderId = folderId.toLowerCase();

        if (
          handledLocalIds.has(lowerId) ||
          handledLocalIds.has(lowerFolderId) ||
          deletedIdsSet.has(lowerId) ||
          deletedIdsSet.has(lowerFolderId)
        ) {
          try {
            await deleteRemote(itemId);
          } catch {}
          continue;
        }

        const remoteFolder: Folder = cleanFolderForDb({
          id: folderId,
          title: folderTitle || (isId ? 'Buku Catatan' : 'Notebook'),
          parent_id: String(parsed.meta.parent_id || '').trim(),
          created_time: parseSyncTimestamp(parsed.meta.created_time),
          updated_time: parseSyncTimestamp(parsed.meta.updated_time),
          sync_time: Date.now(),
          sync_status: 'synced',
          is_deleted: parsed.meta.is_deleted === '1',
          order: Number(parsed.meta.order || 0),
        });

        const localFolder =
          localFoldersMap.get(lowerFolderId) ||
          localFoldersMap.get(lowerId) ||
          Array.from(localFoldersMap.values()).find(
            (f) => f.id.toLowerCase() === lowerFolderId || f.id.toLowerCase() === lowerId
          );

        if (
          localFolder?.is_deleted ||
          deletedIdsSet.has(lowerId) ||
          deletedIdsSet.has(lowerFolderId)
        ) {
          try {
            await deleteRemote(itemId);
          } catch {}
          continue;
        }

        if (!localFolder) {
          if (!remoteFolder.is_deleted) {
            await db.folders.put(remoteFolder);
            localFoldersMap.set(remoteFolder.id.toLowerCase(), remoteFolder);
            downloadedCount++;
          }
        } else {
          const isLocalPending =
            localFolder.sync_status === 'pending' ||
            !localFolder.sync_time ||
            localFolder.updated_time > (localFolder.sync_time || 0);

          if (isLocalPending) {
            if (remoteFolder.updated_time > (localFolder.sync_time || 0) && remoteFolder.title !== localFolder.title) {
              folderTagConflictsCount++;
            }
            continue;
          }

          if (localFolder.is_deleted) {
            continue;
          }

          if (remoteFolder.updated_time > (localFolder.updated_time || 0)) {
            if (remoteFolder.is_deleted) {
              await db.folders.update(localFolder.id, {
                is_deleted: true,
                updated_time: remoteFolder.updated_time,
                sync_time: Date.now(),
                sync_status: 'synced',
              });
              await addDeletedSyncId(localFolder.id);
            } else {
              const safeFolder = cleanFolderForDb({
                ...localFolder,
                ...remoteFolder,
                sync_time: Date.now(),
                sync_status: 'synced',
              });
              await db.folders.put(safeFolder);
              localFoldersMap.set(safeFolder.id.toLowerCase(), safeFolder);
            }
            downloadedCount++;
          }
        }
      }

      // 4b. Process Remote Tags SECOND
      const remoteTagsList = downloadedItems.filter((x) => x.parsed.type === 'tag');
      for (const item of remoteTagsList) {
        const { itemId, parsed } = item;
        const tagId = String(parsed.meta.id || itemId).trim();
        if (!tagId) continue;
        const lowerTagId = tagId.toLowerCase();
        if (handledLocalIds.has(lowerTagId) || deletedIdsSet.has(lowerTagId)) continue;

        const remoteTag: Tag = cleanTagForDb({
          id: tagId,
          title: parsed.title || 'tag',
          created_time: parseSyncTimestamp(parsed.meta.created_time),
          updated_time: parseSyncTimestamp(parsed.meta.updated_time),
        });

        const localTag = localTagsMap.get(tagId) || localTagsMap.get(itemId);
        if (!localTag) {
          await db.tags.put(remoteTag);
          localTagsMap.set(remoteTag.id, remoteTag);
          downloadedCount++;
        } else if (remoteTag.updated_time > (localTag.updated_time || 0)) {
          if (remoteTag.title !== localTag.title) {
            folderTagConflictsCount++;
          }
          await db.tags.put(remoteTag);
          localTagsMap.set(remoteTag.id, remoteTag);
          downloadedCount++;
        }
      }

      // 4c. Process Remote Notes THIRD
      const remoteNotesList = downloadedItems.filter((x) => x.parsed.type === 'note');
      for (const item of remoteNotesList) {
        const { itemId, parsed } = item;
        const lowerId = itemId.toLowerCase();
        const noteId = String(parsed.meta.id || itemId).trim();
        if (!noteId) continue;
        const lowerNoteId = noteId.toLowerCase();

        if (
          handledLocalIds.has(lowerId) ||
          handledLocalIds.has(lowerNoteId) ||
          deletedIdsSet.has(lowerId) ||
          deletedIdsSet.has(lowerNoteId)
        ) {
          if (deletedIdsSet.has(lowerId) || deletedIdsSet.has(lowerNoteId)) {
            try {
              await deleteRemote(itemId);
            } catch {}
          }
          continue;
        }

        const localNote =
          localNotesMap.get(lowerNoteId) ||
          localNotesMap.get(lowerId) ||
          Array.from(localNotesMap.values()).find(
            (n) => n.id.toLowerCase() === lowerNoteId || n.id.toLowerCase() === lowerId
          );

        const { remoteNote, remoteHash, targetFolderId } = await buildRemoteNote(itemId, parsed, localNote);

        if (!localNote) {
          // Brand new note from remote storage
          if (!remoteNote.is_deleted && !deletedIdsSet.has(lowerId) && !deletedIdsSet.has(lowerNoteId)) {
            await db.notes.put(remoteNote);
            localNotesMap.set(remoteNote.id.toLowerCase(), remoteNote);
            downloadedCount++;
          }
        } else {
          // Local note was NOT modified (all local changes were already reconciled in Step 3b)
          const localHash = await computeNoteContentHash(localNote);

          const hasBase = typeof localNote.base_remote_rev === 'string' && localNote.base_remote_rev.length > 0;
          const remoteChanged = hasBase
            ? (remoteHash !== localNote.base_remote_rev || remoteNote.is_deleted !== localNote.is_deleted)
            : (remoteHash !== localHash || remoteNote.updated_time > (localNote.updated_time || 0));

          if (!remoteChanged) {
            if (!hasBase || localNote.sync_status !== 'synced') {
              await db.notes.update(localNote.id, {
                sync_time: Date.now(),
                sync_status: 'synced',
                base_remote_rev: remoteHash,
              });
            }
            continue;
          }

          if (remoteHash === localHash && remoteNote.is_deleted === localNote.is_deleted) {
            await db.notes.update(localNote.id, {
              sync_time: Date.now(),
              sync_status: 'synced',
              base_remote_rev: remoteHash,
            });
            continue;
          }

          // Backup local note before applying remote overwrite or delete
          await saveSyncBackup(
            localNote.is_encrypted ? stripEncryptedNotePlaintext(localNote) : localNote,
            'remote_update'
          );

          if (remoteNote.is_deleted) {
            await db.notes.update(localNote.id, {
              is_deleted: true,
              updated_time: remoteNote.updated_time,
              sync_time: Date.now(),
              sync_status: 'synced',
              base_remote_rev: remoteHash,
            });
          } else {
            const rawMerged = cleanNoteForDb({
              ...localNoteSafeSpread(localNote),
              ...remoteNote,
              folder_id: targetFolderId,
              sync_time: Date.now(),
              sync_status: 'synced',
              base_remote_rev: remoteHash,
            });
            const mergedNote = rawMerged.is_encrypted
              ? stripEncryptedNotePlaintext(rawMerged)
              : rawMerged;
            await db.notes.put(mergedNote);
            localNotesMap.set(mergedNote.id.toLowerCase(), mergedNote);
          }
          downloadedCount++;
        }
      }
    }

    // =========================================================================
    // STEP 5: INTEGRITY CHECK - Ensure active notes have an existing folder
    // =========================================================================
    const allRefreshedNotes = await db.notes.toArray();
    const allRefreshedFolders = await db.folders.toArray();
    const activeFolders = allRefreshedFolders.filter((f) => !f.is_deleted);
    const activeFolderMap = new Map<string, Folder>(activeFolders.map((f) => [f.id, f]));
    let fallbackFolderId = activeFolders[0]?.id;

    if (!fallbackFolderId) {
      const defaultFolder = cleanFolderForDb({
        id: 'folder-welcome-01',
        title: isId ? 'Selamat Datang di Qalam Note' : 'Welcome to Qalam Note',
        created_time: Date.now(),
        updated_time: Date.now(),
        sync_status: 'synced',
        is_deleted: false,
      });
      await db.folders.put(defaultFolder);
      fallbackFolderId = defaultFolder.id;
    }

    for (const n of allRefreshedNotes) {
      if (!n.is_deleted && (!n.folder_id || !activeFolderMap.has(n.folder_id))) {
        const nextHash =
          !n.is_encrypted && n.base_remote_rev
            ? await computeNoteContentHash({ ...n, folder_id: fallbackFolderId })
            : n.base_remote_rev;
        await db.notes.update(n.id, {
          folder_id: fallbackFolderId,
          ...(nextHash ? { base_remote_rev: nextHash } : {}),
        });
      }
    }

    // Step 6: Finalize sync status
    status.itemsDownloaded = downloadedCount;
    status.itemsUploaded = uploadedCount;
    status.decryptionFailedCount = decryptionFailedCount;
    status.conflictsCount = conflictsCount;
    status.conflictNoteIds = conflictNoteIds;
    status.folderTagConflictsCount = folderTagConflictsCount;
    status.inProgress = false;
    status.lastSync = Date.now();

    const ftConflictSuffix =
      folderTagConflictsCount > 0
        ? (isId
            ? ` (${folderTagConflictsCount} konflik folder/tag diselesaikan dengan versi terbaru)`
            : ` (${folderTagConflictsCount} folder/tag conflict(s) resolved via latest timestamp)`)
        : '';

    if (syncErrors.length > 0) {
      status.error = syncErrors.join('; ');
      status.message = isId
        ? `Sinkronisasi selesai dengan ${syncErrors.length} kendala: ${syncErrors[0]}${ftConflictSuffix}`
        : `Sync completed with ${syncErrors.length} issue(s): ${syncErrors[0]}${ftConflictSuffix}`;
    } else if (conflictsCount > 0) {
      status.message = isId
        ? `Sinkronisasi selesai dengan ${conflictsCount} konflik catatan (salinan bertag 'konflik-sync' dibuat).${ftConflictSuffix}`
        : `Sync completed with ${conflictsCount} note conflict(s) (copies tagged 'konflik-sync').${ftConflictSuffix}`;
    } else if (decryptionFailedCount > 0) {
      status.message = isId
        ? `Sinkronisasi selesai, tetapi ${decryptionFailedCount} catatan gagal didekripsi.${ftConflictSuffix}`
        : `Sync completed, but ${decryptionFailedCount} note(s) failed to decrypt.${ftConflictSuffix}`;
    } else if (downloadedCount > 0 || uploadedCount > 0) {
      status.message = isId
        ? `Sinkronisasi berhasil! ${uploadedCount} data diunggah, ${downloadedCount} data diunduh.${ftConflictSuffix}`
        : `Sync completed! ${uploadedCount} item(s) uploaded, ${downloadedCount} item(s) downloaded.${ftConflictSuffix}`;
    } else {
      status.message = isId
        ? `Sinkronisasi berhasil! Semua data lokal dan cloud sudah selaras.${ftConflictSuffix}`
        : `Sync completed! All local and cloud notes are fully up to date.${ftConflictSuffix}`;
    }

    // Log sync event in IndexedDB
    try {
      await db.sync_logs.add({
        id: 'sync-' + Date.now(),
        timestamp: Date.now(),
        type: syncConfig.target,
        message: status.message,
        details: {
          uploaded: status.itemsUploaded,
          downloaded: status.itemsDownloaded,
          conflicts: conflictsCount,
          folderTagConflicts: folderTagConflictsCount,
        },
      });
    } catch {}

    if (onProgress) onProgress(status);
    return status;
  } catch (err: any) {
    status.inProgress = false;
    status.error = err.message || 'Sync failed';
    status.message = isId
      ? `Sinkronisasi mengalami kendala: ${err.message}`
      : `Sync encountered an issue: ${err.message}`;
    if (onProgress) onProgress(status);
    return status;
  } finally {
    isGlobalSyncActive = false;
  }
}

/**
 * Export all data as standard JSON backup (encrypted notes preserve ciphertext without plaintext)
 */
export async function exportAllData(): Promise<string> {
  const rawNotes = await db.notes.toArray();
  const notes = rawNotes.map((n) =>
    n.is_encrypted && n.encrypted_data?.ciphertext && n.encrypted_data?.iv
      ? stripEncryptedNotePlaintext(n)
      : n
  );
  const folders = await db.folders.toArray();
  const tags = await db.tags.toArray();

  const exportPayload = {
    version: '1.0.0',
    app: 'Qalam Note',
    exported_at: new Date().toISOString(),
    folders,
    notes,
    tags,
  };

  return JSON.stringify(exportPayload, null, 2);
}

/**
 * Import data from JSON backup (ensuring encrypted notes never persist plaintext into IndexedDB)
 */
export async function importData(jsonString: string): Promise<{ notesImported: number; foldersImported: number }> {
  const data = JSON.parse(jsonString);
  let notesCount = 0;
  let foldersCount = 0;

  if (Array.isArray(data.folders)) {
    for (const f of data.folders) {
      const exists = await db.folders.get(f.id);
      if (!exists) {
        await db.folders.add(f);
        foldersCount++;
      }
    }
  }

  if (Array.isArray(data.notes)) {
    const currentSettings = await db.settings.get('app_settings');
    const e2eeSalt = currentSettings?.value?.e2ee?.salt || '';
    const masterKey = getSessionMasterKey();

    for (const rawNote of data.notes) {
      let noteToSave = cleanNoteForDb(rawNote);
      if (noteToSave.is_encrypted) {
        if (noteToSave.encrypted_data?.ciphertext && noteToSave.encrypted_data?.iv) {
          noteToSave = stripEncryptedNotePlaintext(noteToSave);
        } else if (isVaultUnlocked() && masterKey && e2eeSalt) {
          const enc = await encryptNotePayloadForSync(noteToSave, e2eeSalt, masterKey);
          noteToSave = stripEncryptedNotePlaintext({ ...noteToSave, encrypted_data: enc });
        }
      }

      const exists = await db.notes.get(noteToSave.id);
      if (!exists) {
        await db.notes.add(noteToSave);
        notesCount++;
      } else {
        await db.notes.put(noteToSave);
        notesCount++;
      }
    }
  }

  if (Array.isArray(data.tags)) {
    for (const t of data.tags) {
      const exists = await db.tags.get(t.id);
      if (!exists) {
        await db.tags.add(t);
      }
    }
  }

  return { notesImported: notesCount, foldersImported: foldersCount };
}

/**
 * Pairing Code Structure & Multi-Device Encrypted Pairing Helpers (QLMSYNC2_...)
 */
export const PAIRING_MAX_AGE_MS = 10 * 60 * 1000;
const PAIRING_AAD = 'qalam-pairing-v2';

export interface SyncPairingPayload {
  v: 2;
  target: 'webdav' | 'dropbox' | 'cloudflare' | 'custom';
  ts: number;
  webdav?: {
    url: string;
    username: string;
    password: string;
    path: string;
    cors_proxy: boolean;
  };
  dropbox?: {
    app_key?: string;
    access_token: string;
    refresh_token?: string;
    account_name?: string;
    account_email?: string;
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
  auto_sync_interval?: number;
  gas?: {
    web_app_url: string;
    author_name?: string;
    auto_update_on_edit?: boolean;
    publish_token?: string;
  };
  e2ee?: {
    enabled: boolean;
    salt: string;
    check: {
      ciphertext: string;
      iv: string;
    };
    kdf: {
      alg: 'PBKDF2-SHA256';
      iterations: number;
    };
    auto_lock_minutes?: number;
  };
}

interface EncryptedPairingEnvelope {
  v: 2;
  salt: string;
  kdf: {
    alg: 'PBKDF2-SHA256';
    iterations: number;
  };
  iv: string;
  ct: string;
}

export type ParsedPairingResult = SyncConfig & { gas?: GASConfig; e2ee?: E2EEConfig };

export class PairingError extends Error {
  code: 'INVALID_FORMAT' | 'INVALID_PIN' | 'EXPIRED';
  constructor(code: 'INVALID_FORMAT' | 'INVALID_PIN' | 'EXPIRED', message: string) {
    super(message);
    this.name = 'PairingError';
    this.code = code;
  }
}

export function generatePairingPin(): string {
  const webCrypto = globalThis.crypto;
  if (!webCrypto?.getRandomValues) {
    throw new Error('Web Crypto CSPRNG is required for pairing PIN generation.');
  }
  const buf = new Uint32Array(1);
  const maxValid = 4294000000; // Multiple of 1,000,000 for unbiased modulo
  while (true) {
    webCrypto.getRandomValues(buf);
    if (buf[0] < maxValid) {
      return String(buf[0] % 1000000).padStart(6, '0');
    }
  }
}

function toBase64Url(bytes: Uint8Array): string {
  return uint8ArrayToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(b64u: string): Uint8Array {
  let b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) {
    b64 += '=';
  }
  return base64ToUint8Array(b64);
}

export async function generateSyncPairingCode(
  syncConfig: SyncConfig,
  gasConfig?: GASConfig,
  e2eeConfig?: E2EEConfig
): Promise<{ code: string; pin: string; expiresAt: number }> {
  if (syncConfig.target === 'disabled') {
    throw new Error('Target sinkronisasi belum dipilih (masih Nonaktif).');
  }

  const now = Date.now();
  const payload: SyncPairingPayload = {
    v: 2,
    target: syncConfig.target,
    ts: now,
    auto_sync_interval: syncConfig.auto_sync_interval || 15,
  };

  if (e2eeConfig && e2eeConfig.enabled && e2eeConfig.salt) {
    if (!e2eeConfig.check?.ciphertext || !e2eeConfig.check?.iv) {
      throw new Error(
        'Brankas E2EE masih menggunakan format verifier lama. Silakan buka kunci brankas Anda sekali terlebih dahulu agar termigrasi sebelum membuat kode pairing.'
      );
    }
    payload.e2ee = {
      enabled: true,
      salt: e2eeConfig.salt,
      check: e2eeConfig.check,
      kdf: e2eeConfig.kdf || { alg: 'PBKDF2-SHA256', iterations: LEGACY_KDF_ITERATIONS },
      auto_lock_minutes: e2eeConfig.auto_lock_minutes ?? 15,
    };
  }

  if (gasConfig && gasConfig.web_app_url && gasConfig.web_app_url.trim()) {
    payload.gas = {
      web_app_url: gasConfig.web_app_url.trim(),
      author_name: gasConfig.author_name || 'Anonymous',
      auto_update_on_edit: gasConfig.auto_update_on_edit !== false,
      ...(gasConfig.publish_token ? { publish_token: gasConfig.publish_token.trim() } : {}),
    };
  }

  if (syncConfig.target === 'webdav') {
    if (!syncConfig.webdav.url) {
      throw new Error('URL WebDAV belum diisi.');
    }
    payload.webdav = {
      url: syncConfig.webdav.url,
      username: syncConfig.webdav.username,
      password: syncConfig.webdav.password,
      path: syncConfig.webdav.path || '/qalam',
      cors_proxy: syncConfig.webdav.cors_proxy !== false,
    };
  } else if (syncConfig.target === 'dropbox') {
    if (!syncConfig.dropbox.access_token) {
      throw new Error('Dropbox belum diotorisasi / belum ada token akses.');
    }
    payload.dropbox = {
      app_key: syncConfig.dropbox.app_key || '',
      access_token: syncConfig.dropbox.access_token,
      refresh_token: syncConfig.dropbox.refresh_token || '',
      account_name: syncConfig.dropbox.account_name || '',
      account_email: syncConfig.dropbox.account_email || '',
      path: syncConfig.dropbox.path || '/QalamNote',
    };
  } else if (syncConfig.target === 'cloudflare') {
    if (!syncConfig.cloudflare?.url) {
      throw new Error('URL Cloudflare Worker belum diisi.');
    }
    payload.cloudflare = {
      url: syncConfig.cloudflare.url,
      token: syncConfig.cloudflare.token || '',
    };
  } else if (syncConfig.target === 'custom') {
    if (!syncConfig.custom?.url) {
      throw new Error('URL Server Mandiri belum diisi.');
    }
    payload.custom = {
      url: syncConfig.custom.url,
      token: syncConfig.custom.token || '',
    };
  }

  const pin = generatePairingPin();
  const pairingSalt = generateSalt();
  const pairingKey = await deriveKey(pin, base64ToUint8Array(pairingSalt), NEW_KDF_ITERATIONS);
  const { ciphertext, iv } = await encryptText(JSON.stringify(payload), pairingKey, PAIRING_AAD);

  const envelope: EncryptedPairingEnvelope = {
    v: 2,
    salt: pairingSalt,
    kdf: { alg: 'PBKDF2-SHA256', iterations: NEW_KDF_ITERATIONS },
    iv,
    ct: ciphertext,
  };

  const envelopeBytes = new TextEncoder().encode(JSON.stringify(envelope));
  return {
    code: `QLMSYNC2_${toBase64Url(envelopeBytes)}`,
    pin,
    expiresAt: now + PAIRING_MAX_AGE_MS,
  };
}

export async function parseSyncPairingCode(
  code: string,
  pin: string
): Promise<ParsedPairingResult> {
  const clean = (code || '').trim();
  const cleanPin = (pin || '').trim();

  if (!clean.startsWith('QLMSYNC2_')) {
    throw new PairingError(
      'INVALID_FORMAT',
      'Kode pairing tidak valid atau masih memakai format lama tidak terenkripsi. Gunakan kode terenkripsi QLMSYNC2_.'
    );
  }
  if (!/^\d{6}$/.test(cleanPin)) {
    throw new PairingError('INVALID_PIN', 'PIN harus terdiri dari 6 digit angka.');
  }

  let envelope: EncryptedPairingEnvelope;
  try {
    const rawBytes = fromBase64Url(clean.slice('QLMSYNC2_'.length));
    envelope = JSON.parse(new TextDecoder().decode(rawBytes)) as EncryptedPairingEnvelope;
    if (
      envelope?.v !== 2 ||
      !envelope.salt ||
      !envelope.iv ||
      !envelope.ct
    ) {
      throw new Error('Bad envelope');
    }
  } catch {
    throw new PairingError('INVALID_FORMAT', 'Format kode pairing QLMSYNC2_ rusak atau tidak lengkap.');
  }

  let payload: SyncPairingPayload;
  try {
    const iterations = envelope.kdf?.iterations || NEW_KDF_ITERATIONS;
    const pairingKey = await deriveKey(cleanPin, base64ToUint8Array(envelope.salt), iterations);
    const decryptedJson = await decryptText(envelope.ct, envelope.iv, pairingKey, PAIRING_AAD);
    payload = JSON.parse(decryptedJson) as SyncPairingPayload;
  } catch {
    throw new PairingError('INVALID_PIN', 'PIN 6 digit salah atau kode pairing tidak dapat didekripsi.');
  }

  if (!payload || payload.v !== 2 || typeof payload.ts !== 'number') {
    throw new PairingError('INVALID_FORMAT', 'Isi kode pairing tidak valid.');
  }

  const ageMs = Date.now() - payload.ts;
  if (ageMs > PAIRING_MAX_AGE_MS || payload.ts > Date.now() + 60000) {
    throw new PairingError(
      'EXPIRED',
      'Kode pairing telah kedaluwarsa (lebih dari 10 menit). Buat kode baru di perangkat pertama.'
    );
  }

  const gasConfig: GASConfig | undefined =
    payload.gas && payload.gas.web_app_url
      ? {
          web_app_url: payload.gas.web_app_url,
          author_name: payload.gas.author_name || 'Anonymous',
          auto_update_on_edit: payload.gas.auto_update_on_edit !== false,
          ...(payload.gas.publish_token ? { publish_token: payload.gas.publish_token } : {}),
        }
      : undefined;

  const e2eeConfig: E2EEConfig | undefined =
    payload.e2ee && payload.e2ee.enabled && payload.e2ee.check?.ciphertext && payload.e2ee.check?.iv
      ? {
          enabled: true,
          is_unlocked: false,
          salt: payload.e2ee.salt,
          check: payload.e2ee.check,
          kdf: payload.e2ee.kdf || { alg: 'PBKDF2-SHA256', iterations: LEGACY_KDF_ITERATIONS },
          auto_lock_minutes: payload.e2ee.auto_lock_minutes ?? 15,
        }
      : undefined;

  const defaultWebdav = {
    url: 'https://webdav.nextcloud.com/remote.php/webdav/qalam/',
    username: '',
    password: '',
    path: '/qalam',
    cors_proxy: true,
  };
  const defaultDropbox = {
    app_key: '',
    access_token: '',
    refresh_token: '',
    path: '/QalamNote',
  };
  const defaultCloudflare = {
    url: '',
    token: '',
  };
  const defaultCustom = {
    url: '',
    token: '',
  };

  if (payload.target === 'webdav' && payload.webdav) {
    return {
      target: 'webdav',
      auto_sync_interval: payload.auto_sync_interval || 15,
      last_sync_time: 0,
      gas: gasConfig,
      e2ee: e2eeConfig,
      webdav: {
        url: payload.webdav.url,
        username: payload.webdav.username || '',
        password: payload.webdav.password || '',
        path: payload.webdav.path || '/qalam',
        cors_proxy: payload.webdav.cors_proxy !== false,
      },
      dropbox: defaultDropbox,
      cloudflare: defaultCloudflare,
      custom: defaultCustom,
    };
  } else if (payload.target === 'dropbox' && payload.dropbox) {
    return {
      target: 'dropbox',
      auto_sync_interval: payload.auto_sync_interval || 15,
      last_sync_time: 0,
      gas: gasConfig,
      e2ee: e2eeConfig,
      webdav: defaultWebdav,
      dropbox: {
        app_key: payload.dropbox.app_key || '',
        access_token: payload.dropbox.access_token,
        refresh_token: payload.dropbox.refresh_token || '',
        account_name: payload.dropbox.account_name || '',
        account_email: payload.dropbox.account_email || '',
        path: payload.dropbox.path || '/QalamNote',
      },
      cloudflare: defaultCloudflare,
      custom: defaultCustom,
    };
  } else if (payload.target === 'cloudflare' && payload.cloudflare) {
    return {
      target: 'cloudflare',
      auto_sync_interval: payload.auto_sync_interval || 15,
      last_sync_time: 0,
      gas: gasConfig,
      e2ee: e2eeConfig,
      webdav: defaultWebdav,
      dropbox: defaultDropbox,
      cloudflare: {
        url: payload.cloudflare.url,
        token: payload.cloudflare.token || '',
      },
      custom: defaultCustom,
    };
  } else if (payload.target === 'custom' && payload.custom) {
    return {
      target: 'custom',
      auto_sync_interval: payload.auto_sync_interval || 15,
      last_sync_time: 0,
      gas: gasConfig,
      e2ee: e2eeConfig,
      webdav: defaultWebdav,
      dropbox: defaultDropbox,
      cloudflare: defaultCloudflare,
      custom: {
        url: payload.custom.url,
        token: payload.custom.token || '',
      },
    };
  }

  throw new PairingError('INVALID_FORMAT', 'Target sinkronisasi pada kode pairing tidak dikenali.');
}
