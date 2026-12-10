import React, { useState } from 'react';
import {
  X,
  Copy,
  Check,
  FileCode,
  ExternalLink,
  HelpCircle,
  Zap,
  Server,
  FileSpreadsheet,
  Github,
} from 'lucide-react';
import {
  CLOUDFLARE_WORKER_SCRIPT_TEMPLATE,
  CUSTOM_SERVERLESS_SCRIPT_TEMPLATE,
  PUBLISH_PROVIDERS,
} from '../../services/publishBackends';
import { GAS_SCRIPT_CODE_TEMPLATE } from '../../services/gas';
import type { AppLanguage, PublishProviderType } from '../../types';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { getT } from '../../utils/i18n';

interface GASSetupHelpModalProps {
  onClose: () => void;
  language?: AppLanguage;
  theme?: string;
  initialProvider?: PublishProviderType;
}

export const GASSetupHelpModal: React.FC<GASSetupHelpModalProps> = ({
  onClose,
  language = 'id',
  theme = 'qalam-dark',
  initialProvider = 'gas',
}) => {
  const [activeTab, setActiveTab] = useState<PublishProviderType>(initialProvider);
  const [copied, setCopied] = useState(false);
  const isId = language === 'id';
  const t = getT(language);
  const modalRef = useFocusTrap<HTMLDivElement>(true, onClose);
  const isLight =
    theme === 'qalam-light' ||
    theme === 'light' ||
    theme === 'joplin-light' ||
    (typeof document !== 'undefined' && document.documentElement.classList.contains('light'));

  const getActiveCode = () => {
    switch (activeTab) {
      case 'cloudflare':
        return CLOUDFLARE_WORKER_SCRIPT_TEMPLATE;
      case 'custom':
        return CUSTOM_SERVERLESS_SCRIPT_TEMPLATE;
      case 'gas':
      default:
        return GAS_SCRIPT_CODE_TEMPLATE;
    }
  };

  const handleCopyCode = () => {
    const code = getActiveCode();
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 backdrop-blur-xs select-none transition-colors animate-in fade-in duration-150 ${
        isLight ? 'bg-slate-900/45' : 'bg-black/75'
      }`}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="gas-setup-help-title"
        className={`w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[94vh] sm:max-h-[90vh] transition-colors ${
          isLight ? 'bg-white border-slate-300 text-slate-800' : 'bg-[#202b3e] border-slate-700 text-slate-100'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-4 sm:px-6 py-3.5 border-b shrink-0 ${
            isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#1a2333] border-slate-700/80 text-slate-100'
          }`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div
              className={`p-2 rounded-xl shrink-0 ${
                activeTab === 'cloudflare'
                  ? isLight ? 'bg-amber-100 text-amber-700' : 'bg-amber-500/15 text-amber-400'
                  : activeTab === 'custom'
                  ? isLight ? 'bg-purple-100 text-purple-700' : 'bg-purple-500/15 text-purple-400'
                  : activeTab === 'github_gist'
                  ? isLight ? 'bg-slate-200 text-slate-800' : 'bg-slate-700/50 text-slate-200'
                  : isLight ? 'bg-emerald-100 text-emerald-700' : 'bg-emerald-500/15 text-emerald-400'
              }`}
            >
              {activeTab === 'cloudflare' ? (
                <Zap className="w-5 h-5" aria-hidden="true" />
              ) : activeTab === 'custom' ? (
                <Server className="w-5 h-5" aria-hidden="true" />
              ) : activeTab === 'github_gist' ? (
                <Github className="w-5 h-5" aria-hidden="true" />
              ) : (
                <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h3 id="gas-setup-help-title" className={`text-sm sm:text-base font-bold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {isId ? 'Panduan Setup Backend Publikasi' : 'Publishing Backend Setup Guide'}
              </h3>
              <p className={`text-[11px] sm:text-xs truncate ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                {isId
                  ? 'Pilih provider backend yang sesuai dengan kebutuhan & kedaulatan data Anda'
                  : 'Choose the backend provider matching your needs & data sovereignty'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className={`p-2 rounded-lg transition min-h-[38px] min-w-[38px] flex items-center justify-center shrink-0 ${
              isLight
                ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/80'
                : 'text-slate-400 hover:text-white hover:bg-slate-700/80'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Provider Tabs */}
        <div
          role="tablist"
          aria-label={isId ? 'Pilih provider publikasi' : 'Select publishing provider'}
          className={`flex items-center gap-1 px-4 sm:px-6 py-2 border-b overflow-x-auto custom-scrollbar shrink-0 ${
            isLight ? 'bg-slate-100/80 border-slate-200' : 'bg-[#161e2e] border-slate-700/70'
          }`}
        >
          {PUBLISH_PROVIDERS.map((prov) => {
            const isActive = activeTab === prov.id;
            return (
              <button
                key={prov.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setActiveTab(prov.id);
                  setCopied(false);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                  isActive
                    ? isLight
                      ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                      : 'bg-blue-600 text-white shadow-xs'
                    : isLight
                    ? 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                }`}
              >
                {prov.id === 'gas' && <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />}
                {prov.id === 'cloudflare' && <Zap className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />}
                {prov.id === 'custom' && <Server className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />}
                {prov.id === 'github_gist' && <Github className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />}
                <span>{language === 'id' ? prov.name : (prov.name_en || prov.name)}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 custom-scrollbar text-xs sm:text-sm leading-relaxed flex-1 min-h-0">
          {/* TAB 1: GOOGLE APPS SCRIPT (GAS) */}
          {activeTab === 'gas' && (
            <>
              <div
                className={`rounded-xl border p-3.5 sm:p-4 transition-colors ${
                  isLight
                    ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
                    : 'bg-emerald-950/20 border-emerald-800/40 text-slate-300'
                }`}
              >
                <h4 className={`font-bold mb-1 flex items-center gap-1.5 ${isLight ? 'text-emerald-950' : 'text-emerald-300'}`}>
                  <HelpCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                  {isId ? 'Google Sheets & Apps Script (Bawaan)' : 'Google Sheets & Apps Script (Default)'}
                </h4>
                <p className={`text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-emerald-900/80' : 'text-slate-300'}`}>
                  {isId
                    ? 'Google Spreadsheet pribadi Anda bertindak sebagai basis data cloud gratis! Skrip ini mendukung Catatan Tunggal ("PublishedNotes") dan Wiki Folder Multi-Tab ("Wiki - [Nama Folder]"). Saat catatan atau wiki dicabut/dihapus, baris atau tab sheet-nya otomatis dihapus agar rapi dan hemat kuota.'
                    : 'Your personal Google Sheet acts as the free cloud database! Supports Single Notes ("PublishedNotes") and Multi-Tab Folder Wikis ("Wiki - [Folder Name]"). Deleting or unpublishing automatically cleans up rows or dedicated sheet tabs.'}
                </p>
              </div>

              <div>
                <h4 className={`font-bold mb-2.5 text-xs uppercase tracking-wider ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  {isId ? 'Langkah Setup Cepat (2 Menit)' : 'Quick 2-Minute Setup Steps'}
                </h4>
                {isId ? (
                  <ol className={`space-y-2 pl-4 list-decimal text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    <li>
                      Buka{' '}
                      <a href="https://sheets.new" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-0.5 font-semibold">
                        sheets.new <ExternalLink className="w-2.5 h-2.5" />
                      </a>{' '}
                      untuk membuat spreadsheet baru. Beri judul <strong>"Qalam Notes Store"</strong>.
                    </li>
                    <li>Di menu atas Google Spreadsheet, klik <strong>Ekstensi &gt; Apps Script</strong>.</li>
                    <li>Hapus semua kode di editor <code>Code.gs</code>, lalu tempel kode skrip di bawah dan simpan (<code>Ctrl+S</code>).</li>
                    <li>
                      <strong>Wajib Keamanan (Token Publikasi):</strong> Di bilah kiri Apps Script, buka <strong>Project Settings (ikon roda gigi)</strong> &gt; gulir ke bagian <strong>Script properties</strong> &gt; klik <strong>Add script property</strong>:
                      <div className="mt-1 p-2 rounded-lg bg-slate-900/80 border border-slate-700/60 font-mono text-[10px] text-emerald-300">
                        Property: <strong>PUBLISH_TOKEN</strong><br />
                        Value: <strong>[string acak minimal 32 karakter, mis. hasil generator password]</strong>
                      </div>
                      Klik <strong>Save script properties</strong>.
                    </li>
                    <li>Klik tombol biru <strong>Terapkan (Deploy)</strong> &gt; <strong>Penerapan baru (New deployment)</strong> (atau <em>Kelola penerapan &gt; Versi baru</em> jika memperbarui skrip).</li>
                    <li>Pilih jenis <strong>Aplikasi web (Web app)</strong>.</li>
                    <li>Atur <strong>Jalankan sebagai (Execute as)</strong> ke <strong>Saya (Me)</strong>.</li>
                    <li>Atur <strong>Yang memiliki akses (Who has access)</strong> ke <strong>Siapa saja (Anyone)</strong> (pembacaan GET tetap terbuka; penulisan POST dilindungi token).</li>
                    <li>Klik <strong>Terapkan</strong>, berikan izin Google, lalu salin <strong>URL Aplikasi Web</strong>.</li>
                    <li>Tempelkan <strong>URL</strong> dan <strong>PUBLISH_TOKEN</strong> yang sama ke kolom Pengaturan Publikasi di Qalam Note!</li>
                  </ol>
                ) : (
                  <ol className={`space-y-2 pl-4 list-decimal text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    <li>
                      Open{' '}
                      <a href="https://sheets.new" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-0.5 font-semibold">
                        sheets.new <ExternalLink className="w-2.5 h-2.5" />
                      </a>{' '}
                      to create a new Google Sheet. Name it <strong>"Qalam Notes Store"</strong>.
                    </li>
                    <li>In the top menu bar, click <strong>Extensions &gt; Apps Script</strong>.</li>
                    <li>Clear any default code in <code>Code.gs</code>, paste the script code shown below, and save (<code>Ctrl+S</code>).</li>
                    <li>
                      <strong>Required Security (Publish Token):</strong> On the left sidebar of Apps Script, open <strong>Project Settings (gear icon)</strong> &gt; scroll to <strong>Script properties</strong> &gt; click <strong>Add script property</strong>:
                      <div className="mt-1 p-2 rounded-lg bg-slate-900/80 border border-slate-700/60 font-mono text-[10px] text-emerald-300">
                        Property: <strong>PUBLISH_TOKEN</strong><br />
                        Value: <strong>[random secret string of at least 32 characters]</strong>
                      </div>
                      Click <strong>Save script properties</strong>.
                    </li>
                    <li>Click the blue <strong>Deploy</strong> button &gt; <strong>New deployment</strong> (or <em>Manage deployments &gt; New version</em> when updating).</li>
                    <li>Click the gear icon next to "Select type" and choose <strong>Web app</strong>.</li>
                    <li>Set <strong>Execute as</strong> to <strong>Me</strong>.</li>
                    <li>Set <strong>Who has access</strong> to <strong>Anyone</strong> (public GET stays open for readers; POST writes require your token).</li>
                    <li>Click <strong>Deploy</strong>, grant Google permissions, and copy the <strong>Web App URL</strong>.</li>
                    <li>Paste both the <strong>Web App URL</strong> and your <strong>PUBLISH_TOKEN</strong> into Qalam Note's Publishing Settings!</li>
                  </ol>
                )}
              </div>
            </>
          )}

          {/* TAB 2: CLOUDFLARE WORKER (EDGE KV) */}
          {activeTab === 'cloudflare' && (
            <>
              <div
                className={`rounded-xl border p-3.5 sm:p-4 transition-colors ${
                  isLight
                    ? 'bg-amber-50/90 border-amber-200 text-amber-950'
                    : 'bg-amber-950/20 border-amber-800/40 text-slate-300'
                }`}
              >
                <h4 className={`font-bold mb-1 flex items-center gap-1.5 ${isLight ? 'text-amber-950' : 'text-amber-300'}`}>
                  <Zap className="w-4 h-4 text-amber-500 shrink-0" />
                  {isId ? 'Cloudflare Worker (Edge Serverless) — Rekomendasi Modern' : 'Cloudflare Worker (Edge Serverless) — Modern Recommendation'}
                </h4>
                <p className={`text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-amber-900/80' : 'text-slate-300'}`}>
                  {isId
                    ? 'Alternatif terbaik jika ingin kecepatan kilat (<15ms) dan bebas dari pembatasan Google Apps Script. 100.000 request per hari GRATIS selamanya tanpa kartu kredit. Mendukung catatan tunggal, papan Kanban, dan bundle wiki folder.'
                    : 'The best alternative for lightning speed (<15ms) and zero Google Apps Script limits. 100,000 requests/day FREE forever without credit card. Supports notes, Kanban boards, and folder wiki bundles.'}
                </p>
              </div>

              <div>
                <h4 className={`font-bold mb-2.5 text-xs uppercase tracking-wider ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  {isId ? 'Langkah Setup Cloudflare Worker (2 Menit)' : 'Cloudflare Worker 2-Minute Setup Steps'}
                </h4>
                {isId ? (
                  <ol className={`space-y-2 pl-4 list-decimal text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    <li>
                      Buka{' '}
                      <a href="https://dash.cloudflare.com" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-0.5 font-semibold">
                        dash.cloudflare.com <ExternalLink className="w-2.5 h-2.5" />
                      </a>{' '}
                      &gt; menu <strong>Workers &amp; Pages</strong>.
                    </li>
                    <li>
                      Klik tab <strong>KV</strong> di bilah samping &gt; klik <strong>Create a namespace</strong> &gt; beri nama <code>QALAM_KV</code>.
                    </li>
                    <li>
                      Kembali ke menu <strong>Workers &amp; Pages</strong> &gt; klik <strong>Create application</strong> &gt; <strong>Create Worker</strong> &gt; klik <strong>Deploy</strong>.
                    </li>
                    <li>
                      Masuk ke Worker yang baru dibuat &gt; buka <strong>Settings &gt; Variables &amp; Secrets</strong>:
                      <div className="mt-1 p-2 rounded-lg bg-slate-900/80 border border-slate-700/60 font-mono text-[10px] text-emerald-300 space-y-1">
                        <div><strong>KV Namespace Binding:</strong> Variable name: <code>QALAM_KV</code> → KV Namespace: <code>QALAM_KV</code></div>
                        <div><strong>Secret Variable (WAJIB):</strong> Name: <code>SYNC_TOKEN</code> → Value: <strong>[string acak min 32 karakter]</strong></div>
                      </div>
                    </li>
                    <li>
                      Buka tab <strong>Code</strong> pada Worker, hapus seluruh kode bawaan, lalu tempel kode skrip di bawah.
                    </li>
                    <li>Klik <strong>Deploy</strong>. Salin URL Worker Anda (contoh: <code>https://qalam-notes.username.workers.dev</code>).</li>
                    <li>Tempelkan <strong>URL Worker</strong> dan <strong>SYNC_TOKEN</strong> tersebut ke Pengaturan Publikasi / Sinkronisasi Qalam Note!</li>
                  </ol>
                ) : (
                  <ol className={`space-y-2 pl-4 list-decimal text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    <li>
                      Go to{' '}
                      <a href="https://dash.cloudflare.com" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-0.5 font-semibold">
                        dash.cloudflare.com <ExternalLink className="w-2.5 h-2.5" />
                      </a>{' '}
                      &gt; <strong>Workers &amp; Pages</strong> menu.
                    </li>
                    <li>
                      Click the <strong>KV</strong> tab in the left sidebar &gt; click <strong>Create a namespace</strong> &gt; name it <code>QALAM_KV</code>.
                    </li>
                    <li>
                      Go back to <strong>Workers &amp; Pages</strong> &gt; click <strong>Create application</strong> &gt; <strong>Create Worker</strong> &gt; click <strong>Deploy</strong>.
                    </li>
                    <li>
                      Open your newly created Worker &gt; navigate to <strong>Settings &gt; Variables &amp; Secrets</strong>:
                      <div className="mt-1 p-2 rounded-lg bg-slate-900/80 border border-slate-700/60 font-mono text-[10px] text-emerald-300 space-y-1">
                        <div><strong>KV Namespace Binding:</strong> Variable name: <code>QALAM_KV</code> → KV Namespace: <code>QALAM_KV</code></div>
                        <div><strong>Secret Variable (REQUIRED):</strong> Name: <code>SYNC_TOKEN</code> → Value: <strong>[random string min 32 chars]</strong></div>
                      </div>
                    </li>
                    <li>
                      Open the <strong>Code</strong> tab in the Worker, clear the default template, then paste the script code below.
                    </li>
                    <li>Click <strong>Deploy</strong>. Copy your Worker URL (e.g. <code>https://qalam-notes.username.workers.dev</code>).</li>
                    <li>Paste both the <strong>Worker URL</strong> and <strong>SYNC_TOKEN</strong> into Qalam Note Publishing / Sync Settings!</li>
                  </ol>
                )}
              </div>
            </>
          )}

          {/* TAB 3: CUSTOM NODE.JS / DOCKER / VPS */}
          {activeTab === 'custom' && (
            <>
              <div
                className={`rounded-xl border p-3.5 sm:p-4 transition-colors ${
                  isLight
                    ? 'bg-purple-50/90 border-purple-200 text-purple-950'
                    : 'bg-purple-950/20 border-purple-800/40 text-slate-300'
                }`}
              >
                <h4 className={`font-bold mb-1 flex items-center gap-1.5 ${isLight ? 'text-purple-950' : 'text-purple-300'}`}>
                  <Server className="w-4 h-4 text-purple-400 shrink-0" />
                  {isId ? 'Server Mandiri (Node.js / VPS / Docker / Railway)' : 'Self-Hosted Server (Node.js / VPS / Docker / Railway)'}
                </h4>
                <p className={`text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-purple-900/80' : 'text-slate-300'}`}>
                  {isId
                    ? 'Solusi 100% kedaulatan data tanpa ketergantungan pihak ketiga mana pun. Skrip Node.js ringan yang menyimpan data ke sistem berkas JSON lokal. Sangat cocok di-host di VPS pribadi, Railway, Fly.io, atau Render.'
                    : '100% data sovereignty with zero third-party dependencies. Lightweight Node.js server that stores data directly to local JSON storage. Ideal for self-hosting on your private VPS, Railway, Fly.io, or Render.'}
                </p>
              </div>

              <div>
                <h4 className={`font-bold mb-2.5 text-xs uppercase tracking-wider ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  {isId ? 'Langkah Menjalankan di Server / VPS' : 'Steps to Run on Your Server / VPS'}
                </h4>
                {isId ? (
                  <ol className={`space-y-2 pl-4 list-decimal text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    <li>Buat folder baru di server Anda, simpan kode di bawah sebagai <code>server.js</code>.</li>
                    <li>Jalankan perintah instalasi:
                      <div className="mt-1 p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-[11px] text-emerald-400">
                        npm init -y &amp;&amp; npm install express cors
                      </div>
                    </li>
                    <li>Atur token rahasia wajib (min 32 karakter acak) lalu jalankan server:
                      <div className="mt-1 p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-[11px] text-emerald-400">
                        export SYNC_TOKEN="string-acak-minimal-32-karakter" &amp;&amp; node server.js
                      </div>
                    </li>
                    <li>Gunakan reverse-proxy HTTPS seperti Nginx, Caddy, atau Cloudflare Tunnel untuk mengekspos endpoint Anda secara aman (contoh: <code>https://api.domainanda.com/qalam-publish</code>).</li>
                    <li>Tempelkan URL dan <code>SYNC_TOKEN</code> tersebut ke pengaturan Qalam Note!</li>
                  </ol>
                ) : (
                  <ol className={`space-y-2 pl-4 list-decimal text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    <li>Create a new folder on your server and save the code below as <code>server.js</code>.</li>
                    <li>Run the dependency installation command:
                      <div className="mt-1 p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-[11px] text-emerald-400">
                        npm init -y &amp;&amp; npm install express cors
                      </div>
                    </li>
                    <li>Set the required secret token (min 32 random chars) and start the server:
                      <div className="mt-1 p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-[11px] text-emerald-400">
                        export SYNC_TOKEN="random-secret-at-least-32-chars" &amp;&amp; node server.js
                      </div>
                    </li>
                    <li>Use an HTTPS reverse-proxy like Nginx, Caddy, or Cloudflare Tunnel to expose your endpoint securely (e.g. <code>https://api.yourdomain.com/qalam-publish</code>).</li>
                    <li>Paste that HTTPS URL and <code>SYNC_TOKEN</code> into Qalam Note Settings!</li>
                  </ol>
                )}
              </div>
            </>
          )}

          {/* TAB 4: GITHUB GIST */}
          {activeTab === 'github_gist' && (
            <div className="space-y-3">
              <div
                className={`rounded-xl border p-3.5 sm:p-4 transition-colors ${
                  isLight
                    ? 'bg-slate-100 border-slate-300 text-slate-800'
                    : 'bg-slate-900/80 border-slate-700 text-slate-200'
                }`}
              >
                <h4 className={`font-bold mb-1 flex items-center gap-1.5 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  <Github className="w-4 h-4 text-slate-400 shrink-0" />
                  {isId ? 'GitHub Gist / Repository — Gratis Selamanya' : 'GitHub Gist / Repository — Free Forever'}
                </h4>
                <p className={`text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  {isId
                    ? 'Manfaatkan akun GitHub pribadi Anda untuk mempublikasikan catatan dan wiki sebagai Secret Gist atau file repositori tanpa perlu membuat server apa pun.'
                    : 'Leverage your personal GitHub account to publish notes and wikis as Secret Gists or repository files with zero server setup.'}
                </p>
              </div>

              <div>
                <h4 className={`font-bold mb-2 text-xs uppercase tracking-wider ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  {isId ? 'Cara Mendapatkan GitHub Personal Access Token (PAT):' : 'How to Obtain a GitHub Personal Access Token (PAT):'}
                </h4>
                {isId ? (
                  <ol className={`space-y-2 pl-4 list-decimal text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    <li>
                      Buka{' '}
                      <a href="https://github.com/settings/tokens" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-0.5 font-semibold">
                        github.com/settings/tokens <ExternalLink className="w-2.5 h-2.5" />
                      </a>.
                    </li>
                    <li>Klik <strong>Generate new token (classic)</strong>.</li>
                    <li>Beri catatan nama (contoh: <code>Qalam Note Publisher</code>).</li>
                    <li>Centang izin lingkup (scopes): <strong>gist</strong> (dan <strong>repo</strong> jika ingin publikasi repositori).</li>
                    <li>Klik <strong>Generate token</strong> di bagian bawah dan salin token yang diawali dengan <code>ghp_...</code>.</li>
                    <li>Tempelkan token tersebut di tab Pengaturan Publikasi Qalam Note!</li>
                  </ol>
                ) : (
                  <ol className={`space-y-2 pl-4 list-decimal text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    <li>
                      Open{' '}
                      <a href="https://github.com/settings/tokens" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-0.5 font-semibold">
                        github.com/settings/tokens <ExternalLink className="w-2.5 h-2.5" />
                      </a>.
                    </li>
                    <li>Click <strong>Generate new token</strong> &gt; <strong>Generate new token (classic)</strong>.</li>
                    <li>Enter a note name (e.g. <code>Qalam Note Publisher</code>).</li>
                    <li>Check the scope permissions: <strong>gist</strong> (and <strong>repo</strong> if publishing to git repositories).</li>
                    <li>Click <strong>Generate token</strong> at the bottom and copy the token starting with <code>ghp_...</code>.</li>
                    <li>Paste the token into the Publishing Settings in Qalam Note!</li>
                  </ol>
                )}
              </div>
            </div>
          )}

          {/* Script Code Block (Shown for gas, cloudflare, custom) */}
          {activeTab !== 'github_gist' && (
            <div>
              <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                <span className={`font-semibold text-xs sm:text-sm ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                  {activeTab === 'gas'
                    ? isId ? 'Kode Google Apps Script (Code.gs):' : 'Google Apps Script Code (Code.gs):'
                    : activeTab === 'cloudflare'
                    ? isId ? 'Kode Cloudflare Worker (worker.js):' : 'Cloudflare Worker Code (worker.js):'
                    : isId ? 'Kode Server Mandiri (server.js):' : 'Self-Hosted Server Code (server.js):'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs transition shadow-xs active:scale-95 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span>
                    {copied
                      ? isId
                        ? 'Kode Disalin!'
                        : 'Code Copied!'
                      : isId
                      ? 'Salin Kode Skrip'
                      : 'Copy Script Code'}
                  </span>
                </button>
              </div>
              <div
                className={`relative rounded-xl border p-3.5 overflow-x-auto max-h-60 sm:max-h-72 font-mono text-[11px] select-all ${
                  isLight
                    ? 'bg-slate-900 border-slate-700 text-emerald-400'
                    : 'bg-slate-950 border-slate-800 text-emerald-400'
                }`}
              >
                <pre>
                  <code>{getActiveCode()}</code>
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className={`flex items-center justify-end px-4 sm:px-6 py-3 border-t shrink-0 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#1a2333] border-slate-700/80'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition active:scale-95 cursor-pointer"
          >
            {isId ? 'Selesai' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};
