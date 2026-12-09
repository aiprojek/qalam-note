/**
 * Publishing Backend Templates & Provider Configurations for Qalam Note
 * Supports:
 * 1. Google Apps Script & Google Sheets (Default, Zero-cost spreadsheet backend)
 * 2. Cloudflare Worker Edge Serverless (KV/D1, <15ms latency, 100k requests/day free)
 * 3. Self-Hosted Custom Node.js / Express / Docker (100% data sovereignty on VPS/Railway/Fly.io)
 * 4. GitHub Gist / Repo (Direct personal cloud storage without servers)
 */

import type { PublishProviderType } from '../types';

export interface ProviderMeta {
  id: PublishProviderType;
  name: string;
  name_en?: string;
  badge: string;
  badge_en?: string;
  latency: string;
  cost: string;
  cost_en?: string;
  description_id: string;
  description_en: string;
  default_placeholder: string;
}

export const PUBLISH_PROVIDERS: ProviderMeta[] = [
  {
    id: 'gas',
    name: 'Google Apps Script & Sheets',
    name_en: 'Google Apps Script & Sheets',
    badge: 'Bawaan / Spreadsheet',
    badge_en: 'Default / Spreadsheet',
    latency: '~1.5s',
    cost: 'Gratis Selamanya',
    cost_en: 'Free Forever',
    description_id: 'Menyimpan data di Google Spreadsheet pribadi Anda. Mendukung multi-tab wiki dan pembersihan baris otomatis.',
    description_en: 'Stores data directly into your personal Google Sheet. Supports multi-tab wikis and auto-cleanup.',
    default_placeholder: 'https://script.google.com/macros/s/.../exec',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Worker (Edge KV)',
    name_en: 'Cloudflare Worker (Edge KV)',
    badge: 'Super Cepat <15ms',
    badge_en: 'Super Fast <15ms',
    latency: '<15ms',
    cost: 'Gratis 100k req/hari',
    cost_en: 'Free 100k req/day',
    description_id: 'Serverless di 300+ edge datacenter Cloudflare di seluruh dunia. Bebas CORS dan waktu muat instan.',
    description_en: 'Edge serverless across 300+ Cloudflare global datacenters. Zero CORS issues and instant load time.',
    default_placeholder: 'https://qalam-notes.username.workers.dev',
  },
  {
    id: 'custom',
    name: 'Server Mandiri (Self-Host)',
    name_en: 'Self-Hosted Server',
    badge: 'Kedaulatan Penuh',
    badge_en: 'Full Sovereignty',
    latency: '~50ms',
    cost: 'Mandiri (VPS/Docker)',
    cost_en: 'Self-Hosted (VPS/Docker)',
    description_id: 'Endpoint REST API mandiri yang di-host di VPS pribadi, Docker, Vercel, Railway, atau Fly.io.',
    description_en: 'Independent REST API endpoint hosted on your own VPS, Docker, Vercel, Railway, or Fly.io.',
    default_placeholder: 'https://api.domain-anda.com/qalam-publish',
  },
  {
    id: 'github_gist',
    name: 'GitHub Gist / Repository',
    name_en: 'GitHub Gist / Repository',
    badge: 'Cloud Pribadi Git',
    badge_en: 'Personal Git Cloud',
    latency: '~300ms',
    cost: 'Gratis Akun GitHub',
    cost_en: 'Free GitHub Account',
    description_id: 'Menyimpan catatan langsung sebagai Secret Gist di akun GitHub Anda via Personal Access Token.',
    description_en: 'Stores notes directly as Secret Gists in your personal GitHub account via Personal Access Token.',
    default_placeholder: 'ghp_xxxxxxxxxxxxxxxxxxxx (GitHub PAT)',
  },
];

/**
 * 1. CLOUDFLARE WORKER SCRIPT TEMPLATE (worker.js)
 */
export const CLOUDFLARE_WORKER_SCRIPT_TEMPLATE = `/**
 * ====================================================================
 * QALAM NOTE - CLOUDFLARE WORKER PUBLISHING & SYNC BACKEND
 * Ultra-fast Edge Serverless (<15ms latency), 100k requests/day FREE.
 * Supports Web Publishing, Multi-Tab Wikis, and Full Vault Sync!
 * ====================================================================
 * Panduan Setup (Hanya 2 Menit):
 * 1. Buka dash.cloudflare.com > Workers & Pages > Create application > Create Worker.
 * 2. Di menu Workers & Pages > KV, buat KV Namespace dengan nama "QALAM_KV".
 * 3. Di halaman Worker Anda > Settings > Variables > KV Namespace Bindings:
 *    - Variable name: QALAM_KV
 *    - KV Namespace: Pilih "QALAM_KV" yang tadi dibuat.
 * 4. (WAJIB Keamanan): Tambahkan Secret Variable "SYNC_TOKEN" (string acak min 32 karakter) di Settings > Variables & Secrets.
 * 5. Buka tab "Code" pada Worker, hapus kode bawaan, lalu tempel SELURUH skrip ini.
 * 6. Klik tombol "Deploy".
 * 7. Salin URL Worker Anda (contoh: https://qalam-publish.username.workers.dev).
 * 8. Tempelkan URL & SYNC_TOKEN tersebut ke Pengaturan Publikasi atau Sinkronisasi Qalam Note!
 * ====================================================================
 */

export default {
  async fetch(request, env) {
    // 1. Handle CORS Preflight (OPTIONS)
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, x-sync-token",
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    const url = new URL(request.url);
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Content-Type": "application/json;charset=utf-8",
    };

    const jsonRes = (data, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: corsHeaders });

    const constantTimeEqual = (a, b) => {
      if (typeof a !== "string" || typeof b !== "string") return false;
      const enc = new TextEncoder();
      const bufA = enc.encode(a);
      const bufB = enc.encode(b);
      if (bufA.length !== bufB.length) return false;
      let diff = 0;
      for (let i = 0; i < bufA.length; i++) {
        diff |= bufA[i] ^ bufB[i];
      }
      return diff === 0;
    };

    try {
      // ----------------------------------------------------
      // GET REQUESTS: Baca Catatan, Wiki, atau Cek Status (Terbuka Tanpa Token)
      // ----------------------------------------------------
      if (request.method === "GET") {
        const noteId = url.searchParams.get("id");
        const wikiId = url.searchParams.get("w");

        // Ambil Catatan Tunggal / Papan Kanban
        if (noteId) {
          const rawNote = await env.QALAM_KV.get("note:" + noteId);
          if (!rawNote) {
            return jsonRes({ success: false, message: "Catatan tidak ditemukan" }, 404);
          }
          return jsonRes({ success: true, note: JSON.parse(rawNote) });
        }

        // Ambil Bundle Wiki Interaktif
        if (wikiId) {
          const rawWiki = await env.QALAM_KV.get("wiki:" + wikiId);
          if (!rawWiki) {
            return jsonRes({ success: false, message: "Wiki tidak ditemukan" }, 404);
          }
          return jsonRes({ success: true, wiki: JSON.parse(rawWiki) });
        }

        return jsonRes({
          status: "active",
          service: "Qalam Note Cloudflare Publishing & Sync Service",
          version: "1.8.1",
          timestamp: Date.now(),
        });
      }

      // ----------------------------------------------------
      // POST REQUESTS: Publikasi, Cabut, & Sinkronisasi Vault (Wajib Auth)
      // ----------------------------------------------------
      if (request.method === "POST") {
        let payload;
        const textData = await request.text();
        try {
          payload = JSON.parse(textData);
        } catch (e) {
          return jsonRes({ success: false, message: "Invalid JSON payload" }, 400);
        }

        const action = payload.action || "publish";

        // Verifikasi Token Akses Fail-Closed (Token hanya dari header Authorization: Bearer atau x-sync-token)
        const expectedToken = (env.SYNC_TOKEN || "").trim();
        const verifyAuth = () => {
          if (!expectedToken) return false;
          const rawAuth = request.headers.get("Authorization") || "";
          const bearerMatch = rawAuth.match(/^Bearer\\s+(.+)$/i);
          const authH = bearerMatch ? bearerMatch[1].trim() : "";
          const xToken = (request.headers.get("x-sync-token") || "").trim();
          return (
            (Boolean(authH) && constantTimeEqual(authH, expectedToken)) ||
            (Boolean(xToken) && constantTimeEqual(xToken, expectedToken))
          );
        };

        const authErrorResponse = (customMsg) => {
          if (!expectedToken) {
            return jsonRes({
              success: false,
              message: "SYNC_TOKEN belum diatur. Buka Cloudflare Dashboard > Workers > Settings > Variables & Secrets, lalu tambahkan Secret Variable bernama SYNC_TOKEN (minimal 32 karakter acak).",
            }, 401);
          }
          return jsonRes({ success: false, message: customMsg || "Unauthorized" }, 401);
        };

        // ==================================================
        // 1. AKSI SINKRONISASI VAULT ANTAR-PERANGKAT (SYNC)
        // ==================================================
        if (action === "sync_test") {
          if (!verifyAuth()) {
            return authErrorResponse("Token sinkronisasi tidak cocok / tidak valid");
          }
          const list = await env.QALAM_KV.list({ prefix: "sync:" });
          return jsonRes({
            success: true,
            message: "Koneksi Cloudflare Worker KV Sync berhasil!",
            files_count: list.keys.length,
          });
        }

        if (action === "sync_list") {
          if (!verifyAuth()) return authErrorResponse("Unauthorized");
          let allKeys = [];
          let cursor = undefined;
          let hasMore = true;
          while (hasMore) {
            const listRes = await env.QALAM_KV.list({ prefix: "sync:", cursor });
            if (listRes.keys) allKeys = allKeys.concat(listRes.keys);
            if (listRes.list_complete) {
              hasMore = false;
            } else {
              cursor = listRes.cursor;
            }
          }
          const files = allKeys.map((k) => ({
            name: k.name.replace(/^sync:/, ""),
          }));
          return jsonRes({ success: true, files });
        }

        if (action === "sync_get" || action === "sync_put" || action === "sync_del" || action === "sync_delete") {
          const fn = (payload.filename || "").trim();
          if (!fn || fn === "." || fn === ".." || !/^[a-zA-Z0-9._-]+$/.test(fn)) {
            return jsonRes({ success: false, message: "Nama berkas sinkronisasi tidak valid" }, 400);
          }
          payload.filename = fn;
        }

        if (action === "sync_get") {
          if (!verifyAuth()) return authErrorResponse("Unauthorized");
          const raw = await env.QALAM_KV.get("sync:" + payload.filename);
          if (raw === null) {
            return jsonRes({ success: false, message: "Berkas tidak ditemukan" }, 404);
          }
          return jsonRes({ success: true, content: raw });
        }

        if (action === "sync_put") {
          if (!verifyAuth()) return authErrorResponse("Unauthorized");
          await env.QALAM_KV.put("sync:" + payload.filename, payload.content || "");
          return jsonRes({ success: true, message: "Berkas berhasil disimpan ke edge KV" });
        }

        if (action === "sync_del" || action === "sync_delete") {
          if (!verifyAuth()) return authErrorResponse("Unauthorized");
          await env.QALAM_KV.delete("sync:" + payload.filename);
          return jsonRes({ success: true, message: "Berkas berhasil dihapus dari edge KV" });
        }

        // ==================================================
        // 2. AKSI PUBLIKASI CATATAN, KANBAN & WIKI
        // ==================================================

        // A. PUBLIKASI CATATAN TUNGGAL / KANBAN
        if (action === "publish") {
          if (!verifyAuth()) return authErrorResponse("Unauthorized");
          const noteId = (payload.id || "").trim();
          if (!noteId || !/^[a-zA-Z0-9._-]+$/.test(noteId)) {
            return jsonRes({ success: false, message: "ID catatan tidak valid" }, 400);
          }
          const noteData = {
            id: payload.id,
            slug: payload.slug,
            title: payload.title,
            content: payload.content,
            html: payload.html,
            author: payload.author || "Anonymous",
            tags: payload.tags || [],
            is_todo: Boolean(payload.is_todo),
            todo_completed: Number(payload.todo_completed || 0),
            is_kanban: Boolean(payload.is_kanban),
            kanban_data: payload.kanban_data,
            disable_copy: Boolean(payload.disable_copy),
            is_encrypted: Boolean(payload.is_encrypted),
            salt: payload.salt || "",
            encrypted_data: payload.encrypted_data,
            created_time: payload.created_time || Date.now(),
            updated_time: payload.updated_time || Date.now(),
            published_at: Date.now(),
          };
          await env.QALAM_KV.put("note:" + payload.id, JSON.stringify(noteData));
          return jsonRes({
            success: true,
            id: payload.id,
            message: "Catatan berhasil dipublikasikan ke Cloudflare KV edge!",
          });
        }

        // B. CABUT PUBLIKASI CATATAN TUNGGAL
        if (action === "unpublish") {
          if (!verifyAuth()) return authErrorResponse("Unauthorized");
          const noteId = (payload.id || "").trim();
          if (!noteId || !/^[a-zA-Z0-9._-]+$/.test(noteId)) {
            return jsonRes({ success: false, message: "ID catatan tidak valid" }, 400);
          }
          await env.QALAM_KV.delete("note:" + noteId);
          return jsonRes({
            success: true,
            message: "Catatan berhasil dicabut dari Cloudflare KV.",
          });
        }

        // C. PUBLIKASI BUNDLE WIKI FOLDER
        if (action === "publish_wiki") {
          if (!verifyAuth()) return authErrorResponse("Unauthorized");
          const bundleObj = typeof payload.bundle === "string"
            ? JSON.parse(payload.bundle)
            : payload.bundle;

          const targetId = (payload.folder_id || payload.id || "").trim();
          if (!targetId || !/^[a-zA-Z0-9._-]+$/.test(targetId)) {
            return jsonRes({ success: false, message: "ID folder/wiki tidak valid" }, 400);
          }
          await env.QALAM_KV.put("wiki:" + targetId, JSON.stringify(bundleObj));
          return jsonRes({
            success: true,
            folder_id: targetId,
            message: "Bundle Wiki berhasil dipublikasikan ke Cloudflare KV edge!",
          });
        }

        // D. CABUT PUBLIKASI WIKI FOLDER
        if (action === "unpublish_wiki" || action === "delete_wiki") {
          if (!verifyAuth()) return authErrorResponse("Unauthorized");
          const targetId = (payload.folder_id || payload.id || "").trim();
          if (!targetId || !/^[a-zA-Z0-9._-]+$/.test(targetId)) {
            return jsonRes({ success: false, message: "ID folder/wiki tidak valid" }, 400);
          }
          await env.QALAM_KV.delete("wiki:" + targetId);
          return jsonRes({
            success: true,
            message: "Wiki berhasil dicabut dari Cloudflare KV.",
          });
        }

        if (!verifyAuth()) return authErrorResponse("Unauthorized");
        return jsonRes({ success: false, message: "Aksi tidak dikenali" }, 400);
      }

      return jsonRes({ message: "Metode HTTP tidak diizinkan" }, 405);
    } catch (err) {
      return jsonRes({ success: false, error: err.message || "Internal server error" }, 500);
    }
  },
};`;

/**
 * 2. CUSTOM SELF-HOSTED NODE.JS / EXPRESS SCRIPT TEMPLATE (server.js)
 */
export const CUSTOM_SERVERLESS_SCRIPT_TEMPLATE = `/**
 * ====================================================================
 * QALAM NOTE - CUSTOM SELF-HOSTED SERVER (NODE.JS / EXPRESS)
 * 100% Data Sovereignty, Zero-dependency local JSON & Vault store.
 * Compatible with VPS, Docker, Railway, Fly.io, or Render.
 * Supports Web Publishing, Multi-Tab Wikis, and Vault Synchronization!
 * ====================================================================
 * Panduan Menjalankan:
 * 1. Buat folder baru, simpan file ini sebagai server.js
 * 2. Buka terminal di folder tersebut dan jalankan:
 *      npm init -y
 *      npm install express cors
 * 3. (WAJIB Keamanan): Tentukan token rahasia (min 32 karakter) dengan:
 *      export SYNC_TOKEN="string-acak-minimal-32-karakter"
 * 4. Jalankan server:
 *      node server.js
 * 5. Pasang reverse-proxy HTTPS (Nginx, Caddy, atau Cloudflare Tunnel).
 * ====================================================================
 */

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.text({ limit: '50mb' }));

// Folder penyimpanan publikasi dan sinkronisasi
const DATA_DIR = path.join(__dirname, 'qalam_store');
const SYNC_DIR = path.join(DATA_DIR, 'sync_vault');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(SYNC_DIR)) fs.mkdirSync(SYNC_DIR, { recursive: true });

const EXPECTED_TOKEN = (process.env.SYNC_TOKEN || '').trim();

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

function verifyAuth(req) {
  if (!EXPECTED_TOKEN) return false;
  const rawAuth = req.headers['authorization'] || '';
  const bearerMatch = rawAuth.match(/^Bearer\\s+(.+)$/i);
  const authH = bearerMatch ? bearerMatch[1].trim() : '';
  const xToken = (req.headers['x-sync-token'] || '').trim();
  return (
    (Boolean(authH) && constantTimeEqual(authH, EXPECTED_TOKEN)) ||
    (Boolean(xToken) && constantTimeEqual(xToken, EXPECTED_TOKEN))
  );
}

function sendAuthError(res, customMsg) {
  if (!EXPECTED_TOKEN) {
    return res.status(401).json({
      success: false,
      message: 'SYNC_TOKEN belum diatur di environment server (export SYNC_TOKEN="...").',
    });
  }
  return res.status(401).json({ success: false, message: customMsg || 'Unauthorized' });
}

function sanitizeId(rawId) {
  return String(rawId || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

// GET: Baca catatan atau wiki untuk tampilan publik (Terbuka Tanpa Token)
app.get('/', (req, res) => {
  const { id, w } = req.query;

  // Baca Catatan
  if (id) {
    const safeId = sanitizeId(id);
    const file = path.join(DATA_DIR, \\\`note_\\\${safeId}.json\\\`);
    if (!safeId || !fs.existsSync(file)) {
      return res.status(404).json({ success: false, message: 'Catatan tidak ditemukan' });
    }
    const note = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return res.json({ success: true, note });
  }

  // Baca Wiki
  if (w) {
    const safeW = sanitizeId(w);
    const file = path.join(DATA_DIR, \\\`wiki_\\\${safeW}.json\\\`);
    if (!safeW || !fs.existsSync(file)) {
      return res.status(404).json({ success: false, message: 'Wiki tidak ditemukan' });
    }
    const wiki = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return res.json({ success: true, wiki });
  }

  return res.json({ status: 'ok', service: 'Qalam Custom Server', version: '1.8.1' });
});

// POST: Publikasi & Cabut Catatan / Wiki / Sinkronisasi Vault (Wajib Auth)
app.post('/', (req, res) => {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) {}
  }
  body = body || {};
  const action = body.action || 'publish';

  // ==================================================
  // 1. SINKRONISASI VAULT (SYNC)
  // ==================================================
  if (action === 'sync_test') {
    if (!verifyAuth(req)) {
      return sendAuthError(res, 'Token sinkronisasi tidak valid');
    }
    const count = fs.readdirSync(SYNC_DIR).filter((f) => f.endsWith('.md')).length;
    return res.json({
      success: true,
      message: 'Koneksi Server Mandiri Sync berhasil!',
      files_count: count,
    });
  }

  if (action === 'sync_list') {
    if (!verifyAuth(req)) return sendAuthError(res);
    const files = fs.readdirSync(SYNC_DIR)
      .filter((f) => f.endsWith('.md'))
      .map((name) => ({ name }));
    return res.json({ success: true, files });
  }

  function getSafeSyncFile(filename) {
    const raw = (filename || '').trim();
    if (!raw || raw === '.' || raw === '..' || !/^[a-zA-Z0-9._-]+$/.test(raw)) return null;
    const safeBase = path.basename(raw);
    if (!safeBase || safeBase === '.' || safeBase === '..') return null;
    const resolved = path.resolve(SYNC_DIR, safeBase);
    const syncDirResolved = path.resolve(SYNC_DIR);
    if (!resolved.startsWith(syncDirResolved + path.sep)) return null;
    return resolved;
  }

  if (action === 'sync_get') {
    if (!verifyAuth(req)) return sendAuthError(res);
    const targetFile = getSafeSyncFile(body.filename);
    if (!targetFile || !fs.existsSync(targetFile)) {
      return res.status(404).json({ success: false, message: 'Berkas tidak ditemukan' });
    }
    const content = fs.readFileSync(targetFile, 'utf-8');
    return res.json({ success: true, content });
  }

  if (action === 'sync_put') {
    if (!verifyAuth(req)) return sendAuthError(res);
    const targetFile = getSafeSyncFile(body.filename);
    if (!targetFile) return res.status(400).json({ success: false, message: 'Filename tidak valid' });
    fs.writeFileSync(targetFile, body.content || '', 'utf-8');
    return res.json({ success: true, message: 'Berkas berhasil disimpan di server mandiri' });
  }

  if (action === 'sync_del' || action === 'sync_delete') {
    if (!verifyAuth(req)) return sendAuthError(res);
    const targetFile = getSafeSyncFile(body.filename);
    if (targetFile && fs.existsSync(targetFile)) fs.unlinkSync(targetFile);
    return res.json({ success: true, message: 'Berkas berhasil dihapus' });
  }

  // ==================================================
  // 2. PUBLIKASI CATATAN & WIKI
  // ==================================================

  // 1. Publikasi Catatan
  if (action === 'publish') {
    if (!verifyAuth(req)) return sendAuthError(res);
    const safeId = sanitizeId(body.id);
    if (!safeId) return res.status(400).json({ success: false, message: 'ID catatan tidak valid' });
    const noteData = {
      id: body.id,
      slug: body.slug,
      title: body.title,
      content: body.content,
      html: body.html,
      author: body.author || 'Anonymous',
      tags: body.tags || [],
      is_todo: Boolean(body.is_todo),
      todo_completed: Number(body.todo_completed || 0),
      is_kanban: Boolean(body.is_kanban),
      kanban_data: body.kanban_data,
      disable_copy: Boolean(body.disable_copy),
      is_encrypted: Boolean(body.is_encrypted),
      salt: body.salt || '',
      encrypted_data: body.encrypted_data,
      created_time: body.created_time || Date.now(),
      updated_time: body.updated_time || Date.now(),
      published_at: Date.now(),
    };
    fs.writeFileSync(path.join(DATA_DIR, \\\`note_\\\${safeId}.json\\\`), JSON.stringify(noteData, null, 2));
    return res.json({ success: true, message: 'Catatan berhasil dipublikasikan di server mandiri!' });
  }

  // 2. Cabut Publikasi Catatan
  if (action === 'unpublish') {
    if (!verifyAuth(req)) return sendAuthError(res);
    const safeId = sanitizeId(body.id);
    const p = path.join(DATA_DIR, \\\`note_\\\${safeId}.json\\\`);
    if (safeId && fs.existsSync(p)) fs.unlinkSync(p);
    return res.json({ success: true, message: 'Catatan berhasil dicabut.' });
  }

  // 3. Publikasi Wiki
  if (action === 'publish_wiki') {
    if (!verifyAuth(req)) return sendAuthError(res);
    const targetId = sanitizeId(body.folder_id || body.id);
    if (!targetId) return res.status(400).json({ success: false, message: 'ID wiki tidak valid' });
    const bundle = typeof body.bundle === 'string' ? JSON.parse(body.bundle) : body.bundle;
    fs.writeFileSync(path.join(DATA_DIR, \\\`wiki_\\\${targetId}.json\\\`), JSON.stringify(bundle, null, 2));
    return res.json({ success: true, message: 'Wiki berhasil dipublikasikan di server mandiri!' });
  }

  // 4. Cabut Publikasi Wiki
  if (action === 'unpublish_wiki' || action === 'delete_wiki') {
    if (!verifyAuth(req)) return sendAuthError(res);
    const targetId = sanitizeId(body.folder_id || body.id);
    const p = path.join(DATA_DIR, \\\`wiki_\\\${targetId}.json\\\`);
    if (targetId && fs.existsSync(p)) fs.unlinkSync(p);
    return res.json({ success: true, message: 'Wiki berhasil dicabut.' });
  }

  if (!verifyAuth(req)) return sendAuthError(res);
  return res.status(400).json({ success: false, message: 'Aksi tidak dikenali' });
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(\\\`[Qalam Note] Server berjalan di http://localhost:\\\${PORT}\\\`);
});`;

