import React, { useId, useState, useMemo } from 'react';
import {
  Globe,
  X,
  Copy,
  ExternalLink,
  Check,
  RefreshCw,
  Trash2,
  FileCode,
  Eye,
  AlertCircle,
  Share2,
  AlertTriangle,
  Calendar,
  Kanban,
  CopySlash,
  Lock,
  ShieldCheck,
  KeyRound,
  EyeOff,
} from 'lucide-react';
import type { Note, GASConfig, SyncConfig, AppLanguage, KanbanBoardData } from '../../types';
import { publishNoteToGAS, unpublishNoteFromGAS, resolvePublishToken } from '../../services/gas';
import { encodePublishLink as encodePublishCipher } from '../../services/publishLinkCodec';
import { encryptWithPassword } from '../../services/crypto';
import { markdownToHtml, wrapTablesWithScrollContainer, sanitizeHtml } from '../../utils/markdown';
import { getNoteDirection } from '../../utils/rtl';
import { calculateKanbanStats, markdownToKanbanData, kanbanDataToHtml } from '../../utils/kanbanSerializer';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { getT } from '../../utils/i18n';

interface PublishModalProps {
  note: Note;
  gasConfig: GASConfig;
  syncConfig?: SyncConfig;
  onUpdateNote: (updated: Partial<Note>) => void;
  onUpdateGASConfig: (config: Partial<GASConfig>) => void;
  onOpenGASHelp: () => void;
  onClose: () => void;
  language?: AppLanguage;
  theme?: string;
}

export const PublishModal: React.FC<PublishModalProps> = ({
  note,
  gasConfig,
  syncConfig,
  onUpdateNote,
  onUpdateGASConfig,
  onOpenGASHelp,
  onClose,
  language = 'id',
  theme = 'qalam-dark',
}) => {
  const initialGasUrl = gasConfig.web_app_url || '';
  const [gasUrl, setGasUrl] = useState(initialGasUrl);
  const [publishToken, setPublishToken] = useState(() =>
    resolvePublishToken(gasConfig, initialGasUrl, syncConfig)
  );
  const [showPublishToken, setShowPublishToken] = useState(false);
  const [authorName, setAuthorName] = useState(
    note.published_info?.author_name || gasConfig.author_name || (language === 'id' ? 'Anonim' : 'Anonymous')
  );
  const [saveAsDefaultAuthor, setSaveAsDefaultAuthor] = useState(false);
  const [disableCopy, setDisableCopy] = useState(Boolean(note.published_info?.disable_copy));

  // Password Protection (AES-GCM 256)
  const [enablePassword, setEnablePassword] = useState(Boolean(note.published_info?.is_encrypted));
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [autoUpdateOnEdit, setAutoUpdateOnEdit] = useState(gasConfig.auto_update_on_edit !== false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isUnpublishing, setIsUnpublishing] = useState(false);
  const [showUnpublishConfirm, setShowUnpublishConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'details' | 'preview'>('details');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusIsError, setStatusIsError] = useState(false);

  const isId = language === 'id';
  const t = getT(language);
  const headingId = useId();
  const endpointUrlId = useId();
  const publishTokenId = useId();
  const authorId = useId();
  const pwdId = useId();
  const confirmPwdId = useId();
  const modalRef = useFocusTrap<HTMLDivElement>(true, onClose);
  const isLight =
    theme === 'qalam-light' ||
    theme === 'light' ||
    theme === 'joplin-light' ||
    (typeof document !== 'undefined' && document.documentElement.classList.contains('light'));

  const isPublished = !!note.published_info?.is_published;
  const isKanban = Boolean(note.is_kanban);

  const kanbanData: KanbanBoardData | null = useMemo(() => {
    if (!isKanban) return null;
    return note.kanban_data || markdownToKanbanData(note.body || '');
  }, [isKanban, note.kanban_data, note.body]);

  const kanbanStats = useMemo(() => calculateKanbanStats(kanbanData), [kanbanData]);

  const publicUrl = useMemo(() => {
    if (!isPublished) return '';
    const baseUrl = typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname.replace(/\/$/, '')}`
      : '';
    // Encode compact URL-safe cipher with isKanban & disableCopy flags
    const cipher = encodePublishCipher({
      id: note.id,
      gasUrl: note.published_info?.gas_url || gasUrl || undefined,
      title: note.title,
      author: authorName,
      publishedAt: note.published_info?.published_at,
      isKanban,
      disableCopy,
    });
    return `${baseUrl}/?k=${cipher}`;
  }, [isPublished, note.published_info, note.id, note.title, authorName, gasUrl, isKanban, disableCopy]);

  // Automatic natural text direction (RTL if note contains Arabic/Hebrew, otherwise LTR)
  const noteDirection = getNoteDirection(note);
  const isRtl = noteDirection === 'rtl';

  const handlePublish = async () => {
    setPasswordError(null);
    setStatusMessage(null);
    setStatusIsError(false);

    const cleanGasUrl = gasUrl.trim();
    const cleanToken = publishToken.trim();

    if (cleanGasUrl !== '' && !cleanToken) {
      setStatusIsError(true);
      setStatusMessage(
        isId
          ? 'Peringatan: Token Publikasi belum diisi! Isi Token Publikasi di bawah atau di Pengaturan agar backend tidak menolak permintaan (401 Unauthorized).'
          : 'Warning: Publishing Token is empty! Please enter your Publishing Token below or in Settings so the backend does not reject the request (401 Unauthorized).'
      );
      return;
    }

    if (enablePassword && !password && !note.published_info?.is_encrypted) {
      setPasswordError(isId ? 'Silakan masukkan kata sandi pembuka.' : 'Please enter an access password.');
      return;
    }
    if (enablePassword && password && password.length < 4) {
      setPasswordError(isId ? 'Kata sandi minimal 4 karakter.' : 'Password must be at least 4 characters.');
      return;
    }
    if (enablePassword && password && password !== confirmPassword && !note.published_info?.is_encrypted) {
      setPasswordError(isId ? 'Konfirmasi kata sandi tidak cocok.' : 'Password confirmation does not match.');
      return;
    }

    setIsPublishing(true);

    try {
      // Save configured GAS URL, publish token & auto-update preference to local settings
      const isCf = cleanGasUrl.includes('workers.dev');
      const isGas = cleanGasUrl.includes('script.google.com') || cleanGasUrl.includes('script.googleusercontent.com');
      const updatedGAS: Partial<typeof gasConfig> = {
        web_app_url: cleanGasUrl,
        publish_token: cleanToken,
        auto_update_on_edit: autoUpdateOnEdit,
        ...(isGas ? { gas_token: cleanToken } : {}),
        ...(isCf ? { cloudflare_token: cleanToken } : {}),
        ...(!isGas && !isCf && cleanGasUrl ? { custom_token: cleanToken } : {}),
      };
      if (saveAsDefaultAuthor) {
        updatedGAS.author_name = authorName.trim();
      }
      onUpdateGASConfig(updatedGAS);

      // Prepare encrypted payload if password enabled
      let encResult: { ciphertext: string; iv: string; salt: string } | undefined = note.published_info?.encrypted_data;
      if (enablePassword && password) {
        const plainJson = JSON.stringify({
          body: note.body || '',
          body_html: note.body_html || '',
          is_kanban: isKanban,
          kanban_data: note.kanban_data,
        });
        encResult = await encryptWithPassword(plainJson, password);
      }

      const result = await publishNoteToGAS(note, cleanGasUrl, authorName.trim(), {
        disableCopy,
        isEncrypted: enablePassword,
        salt: encResult?.salt,
        encryptedData: encResult,
        token: cleanToken,
      });

      if (result.success) {
        onUpdateNote({
          published_info: {
            is_published: true,
            published_at: result.published_at,
            public_url: result.public_url,
            gas_url: cleanGasUrl,
            author_name: authorName.trim(),
            disable_copy: disableCopy,
            is_encrypted: enablePassword,
            salt: encResult?.salt,
            encrypted_data: encResult,
          },
          updated_time: Date.now(),
        });
        setStatusIsError(false);
        setStatusMessage(result.message || (isId ? 'Catatan berhasil dipublikasikan!' : 'Note published successfully!'));
      } else {
        setStatusIsError(true);
        setStatusMessage(result.message || (isId ? 'Gagal mempublikasikan catatan.' : 'Could not publish note.'));
      }
    } catch (err: any) {
      console.error('Error publishing note:', err);
      setStatusIsError(true);
      setStatusMessage(err?.message || (isId ? 'Terjadi kesalahan saat mempublikasikan catatan.' : 'An error occurred while publishing note.'));
    } finally {
      setIsPublishing(false);
    }
  };

  const executeUnpublish = async () => {
    const cleanGasUrl = gasUrl.trim();
    const cleanToken = publishToken.trim();
    if (cleanGasUrl !== '' && !cleanToken) {
      setShowUnpublishConfirm(false);
      setStatusIsError(true);
      setStatusMessage(
        isId
          ? 'Peringatan: Token Publikasi belum diisi. Isi Token Publikasi agar backend dapat mencabut catatan ini.'
          : 'Warning: Publishing Token is required to unpublish this note from the backend.'
      );
      return;
    }

    setShowUnpublishConfirm(false);
    setIsUnpublishing(true);
    const ok = await unpublishNoteFromGAS(note.id, cleanGasUrl, cleanToken);

    if (!ok) {
      setIsUnpublishing(false);
      setStatusIsError(true);
      setStatusMessage(
        isId
          ? 'Gagal mencabut publikasi di backend (401 Unauthorized / koneksi gagal). Periksa Token Publikasi Anda.'
          : 'Failed to unpublish from backend (401 Unauthorized / network error). Check your Publishing Token.'
      );
      return;
    }

    onUpdateNote({
      published_info: {
        is_published: false,
        published_at: 0,
        public_url: '',
        gas_url: cleanGasUrl,
      },
      updated_time: Date.now(),
    });

    setIsUnpublishing(false);
    setStatusIsError(false);
    setStatusMessage(isId ? 'Publikasi catatan telah dicabut.' : 'Note unpublished.');
  };

  const handleCopy = () => {
    if (publicUrl) {
      navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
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
        aria-labelledby={headingId}
        className={`w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[94vh] sm:max-h-[90vh] transition-colors ${
          isLight
            ? 'bg-white border-slate-300 text-slate-800'
            : 'bg-[#1e293b] border-slate-700/80 text-slate-100'
        }`}
      >
        {/* Modal Header */}
        <div
          className={`flex items-center justify-between px-4 sm:px-6 py-3.5 border-b shrink-0 ${
            isLight
              ? 'bg-slate-50/95 border-slate-200 text-slate-900'
              : 'bg-[#162032] border-slate-700/80 text-slate-100'
          }`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div
              aria-hidden="true"
              className={`p-2 rounded-xl shrink-0 ${
                isLight ? 'bg-blue-100 text-blue-600' : 'bg-blue-500/15 text-blue-400'
              }`}
            >
              <Globe className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 id={headingId} className={`text-sm sm:text-base font-bold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {isId ? 'Publikasikan Catatan ke Web' : 'Publish Note to Web'}
              </h3>
              <p className={`text-[11px] sm:text-xs truncate ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                {isId
                  ? 'Publikasi Web Mandiri • Google Sheets, Cloudflare, atau Server Mandiri'
                  : 'Multi-Backend Web Publishing • Google Sheets, Cloudflare, or Custom Server'}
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
                : 'text-slate-300 hover:text-white hover:bg-slate-700/80'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs: Details / Web Preview */}
        <div
          role="tablist"
          aria-label={isId ? 'Bagian publikasi' : 'Publish sections'}
          className={`flex items-center border-b px-4 sm:px-6 shrink-0 text-xs sm:text-sm font-medium gap-2 sm:gap-4 overflow-x-auto custom-scrollbar ${
            isLight ? 'bg-slate-100/70 border-slate-200' : 'bg-[#182234] border-slate-700/80'
          }`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'details'}
            onClick={() => setActiveTab('details')}
            className={`py-2.5 sm:py-3 border-b-2 font-semibold transition shrink-0 ${
              activeTab === 'details'
                ? isLight
                  ? 'border-blue-600 text-blue-600'
                  : 'border-blue-500 text-blue-400'
                : isLight
                ? 'border-transparent text-slate-600 hover:text-slate-900'
                : 'border-transparent text-slate-300 hover:text-slate-100'
            }`}
          >
            {isId ? 'Pengaturan Publikasi' : 'Publish Settings'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'preview'}
            onClick={() => setActiveTab('preview')}
            className={`py-2.5 sm:py-3 border-b-2 font-semibold transition flex items-center gap-1.5 shrink-0 ${
              activeTab === 'preview'
                ? isLight
                  ? 'border-blue-600 text-blue-600'
                  : 'border-blue-500 text-blue-400'
                : isLight
                ? 'border-transparent text-slate-600 hover:text-slate-900'
                : 'border-transparent text-slate-300 hover:text-slate-100'
            }`}
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isId ? 'Pratinjau Pembaca' : 'Reader Preview'}</span>
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 custom-scrollbar text-xs sm:text-sm flex-1 min-h-0">
          {activeTab === 'details' ? (
            <>
              {/* Note Details summary card */}
              <div
                className={`rounded-xl border p-3.5 sm:p-4 transition-colors ${
                  isLight
                    ? 'bg-slate-50 border-slate-200 text-slate-800'
                    : 'bg-slate-900/60 border-slate-800 text-slate-200'
                }`}
              >
                <div className={`text-[11px] sm:text-xs font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {isId ? 'Catatan yang akan dipublikasikan:' : 'Note to publish:'}
                </div>
                <div
                  className={`font-bold text-sm sm:text-base mt-1 truncate ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {note.title || (isId ? 'Catatan Tanpa Judul' : 'Untitled Note')}
                </div>
                <div
                  className={`text-[11px] sm:text-xs mt-1.5 flex items-center gap-3 sm:gap-4 flex-wrap ${
                    isLight ? 'text-slate-500' : 'text-slate-400'
                  }`}
                >
                  <span>
                    <strong>{isId ? 'Tag' : 'Tags'}:</strong>{' '}
                    {note.tags.length > 0 ? note.tags.map((t) => `#${t}`).join(', ') : isId ? 'Tidak ada' : 'None'}
                  </span>
                  <span>•</span>
                  <span>
                    <strong>{isId ? 'Panjang' : 'Length'}:</strong> {note.body.length} {isId ? 'karakter' : 'chars'}
                  </span>
                </div>

                {isKanban && (
                  <div className="mt-3 flex items-center gap-2 p-2 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-indigo-700 dark:text-indigo-400 text-xs font-semibold">
                    <Kanban className="w-4 h-4 shrink-0 text-indigo-500" />
                    <span>
                      {isId
                        ? `Papan Proyek Interaktif Klien (${kanbanStats.totalCards} Tugas • Selesai: ${kanbanStats.doneCount} • Progres: ${kanbanStats.percentage}%)`
                        : `Client Live Project Board (${kanbanStats.totalCards} Tasks • Done: ${kanbanStats.doneCount} • Progress: ${kanbanStats.percentage}%)`}
                    </span>
                  </div>
                )}
              </div>

              {/* Status Banner */}
              {isPublished ? (
                <div
                  className={`rounded-xl border p-3.5 sm:p-4 space-y-2.5 transition-colors ${
                    isLight
                      ? 'bg-emerald-50/90 border-emerald-300 text-emerald-900'
                      : 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                  }`}
                >
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <span
                      className={`flex items-center gap-1.5 font-bold text-xs sm:text-sm ${
                        isLight ? 'text-emerald-800' : 'text-emerald-400'
                      }`}
                    >
                      <Share2 className="w-4 h-4 shrink-0" />
                      {isId ? 'Catatan ini aktif di web publik!' : 'This note is live on the web!'}
                    </span>
                    <span className={`text-[11px] ${isLight ? 'text-emerald-700' : 'text-slate-400'}`}>
                      {isId ? 'Dipublikasikan' : 'Published'}{' '}
                      {new Date(note.published_info!.published_at).toLocaleString(isId ? 'id-ID' : 'en-US')}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mt-1">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type="text"
                        readOnly
                        value={publicUrl}
                        aria-label={isId ? 'Tautan publik catatan' : 'Note public URL'}
                        className={`w-full text-xs font-mono px-3 py-2 rounded-lg border outline-none select-all truncate ${
                          isLight
                            ? 'bg-white text-slate-900 border-emerald-300 focus:border-emerald-500'
                            : 'bg-slate-900/90 text-slate-200 border-slate-700 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="flex-1 sm:flex-none px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-xs transition active:scale-95 min-h-[38px] whitespace-nowrap shrink-0 border border-blue-700/40"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 shrink-0 text-emerald-200" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                        <span className="whitespace-nowrap">{copied ? (isId ? 'Tersalin' : 'Copied') : isId ? 'Salin URL' : 'Copy URL'}</span>
                      </button>
                      <a
                        href={publicUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={isId ? 'Buka tautan publik' : 'Open public link'}
                        className={`p-2 rounded-lg transition active:scale-95 flex items-center justify-center min-h-[38px] min-w-[38px] shrink-0 ${
                          isLight
                            ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                        }`}
                        title={isId ? 'Buka tautan publik' : 'Open public link'}
                      >
                        <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </a>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-1 text-slate-400 flex-wrap gap-1">
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                      ✓ {isId ? 'Tautan siap dibagikan ke pembaca' : 'Public link is live and ready to share'}
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  className={`rounded-xl border p-3.5 sm:p-4 flex items-start gap-3 transition-colors ${
                    isLight
                      ? 'bg-blue-50/90 border-blue-200 text-blue-900'
                      : 'bg-blue-950/30 border-blue-800/40 text-slate-300'
                  }`}
                >
                  <div
                    className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                      isLight ? 'bg-blue-100 text-blue-600' : 'bg-blue-500/20 text-blue-400'
                    }`}
                  >
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <div className={`font-bold text-xs sm:text-sm ${isLight ? 'text-blue-950' : 'text-blue-300'}`}>
                      {isId ? 'Siap dipublikasikan ke web' : 'Ready to publish to the web'}
                    </div>
                    <div
                      className={`text-[11px] sm:text-xs mt-1 leading-relaxed ${
                        isLight ? 'text-blue-900/80' : 'text-slate-400'
                      }`}
                    >
                      {isId
                        ? 'Publikasi membuat salinan snapshot catatan yang dapat dibaca siapa saja melalui tautan publik. Konten disimpan ke backend pilihan Anda (Google Sheets, Cloudflare, atau Server Mandiri).'
                        : 'Publishing makes a read-only snapshot accessible via a public shareable URL. Content is stored into your chosen backend (Google Sheets, Cloudflare, or Custom Server).'}
                    </div>
                  </div>
                </div>
              )}

              {/* Publishing Backend Configuration */}
              <div className="space-y-3.5 pt-1">
                <div>
                  {(() => {
                    const isCloudflare = gasUrl.includes('workers.dev');
                    const isCustom = !gasUrl.includes('script.google.com') && !isCloudflare && gasUrl.trim() !== '';
                    const providerName = isCloudflare ? 'Cloudflare Worker' : isCustom ? 'Server Mandiri' : 'Google Sheets';

                    return (
                      <>
                        <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                          <div className="flex items-center gap-1.5">
                            <label htmlFor={endpointUrlId} className={`font-semibold text-xs sm:text-sm ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                              {isId ? 'URL Endpoint Publikasi:' : 'Publishing Endpoint URL:'}
                            </label>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 font-medium">
                              {providerName}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={onOpenGASHelp}
                            className={`text-xs flex items-center gap-1 transition font-medium cursor-pointer ${
                              isLight ? 'text-blue-600 hover:text-blue-700' : 'text-blue-400 hover:text-blue-300'
                            }`}
                          >
                            <FileCode className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{isId ? 'Panduan Setup & Skrip' : 'Setup Guide & Script'}</span>
                          </button>
                        </div>
                        <input
                          id={endpointUrlId}
                          type="url"
                          value={gasUrl}
                          onChange={(e) => {
                            const nextUrl = e.target.value;
                            setGasUrl(nextUrl);
                            if (!publishToken.trim()) {
                              const resolved = resolvePublishToken(gasConfig, nextUrl, syncConfig);
                              if (resolved) setPublishToken(resolved);
                            }
                          }}
                          placeholder={
                            isId
                              ? 'URL Google Apps Script, Cloudflare Worker, atau Server (Kosongkan untuk pratinjau)'
                              : 'GAS URL, Cloudflare Worker, or Custom Server (Leave blank for preview)'
                          }
                          className={`w-full text-xs sm:text-sm px-3 py-2 rounded-lg border font-mono outline-none transition ${
                            isLight
                              ? 'bg-white text-slate-900 border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 placeholder-slate-500'
                              : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500 placeholder-slate-400'
                          }`}
                        />
                        <p className={`text-[11px] mt-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                          {isId
                            ? 'Mendukung Google Apps Script, Cloudflare Worker (KV), atau Server Mandiri. Kosongkan untuk mode pratinjau lokal.'
                            : 'Supports Google Apps Script, Cloudflare Worker (KV), or Self-Hosted Server. Leave blank for local preview.'}
                        </p>
                      </>
                    );
                  })()}
                </div>

                {/* Token Publikasi (Disimpan lokal, tidak pernah masuk tautan publik) */}
                {gasUrl.trim() !== '' && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                      <label htmlFor={publishTokenId} className={`font-semibold text-xs sm:text-sm flex items-center gap-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                        <KeyRound className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                        <span>{isId ? 'Token Publikasi (Rahasia Tulis/Hapus):' : 'Publishing Token (Write/Delete Secret):'}</span>
                      </label>
                      <span className={`text-[10px] font-mono ${publishToken.trim() ? 'text-emerald-500' : 'text-amber-500 font-semibold'}`}>
                        {gasUrl.includes('script.google.com') ? 'PUBLISH_TOKEN' : 'SYNC_TOKEN'}
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        id={publishTokenId}
                        type={showPublishToken ? 'text' : 'password'}
                        value={publishToken}
                        onChange={(e) => {
                          setPublishToken(e.target.value);
                          if (statusIsError) setStatusMessage(null);
                        }}
                        placeholder={isId ? 'Masukkan token acak (min 32 karakter)...' : 'Enter secret token (min 32 chars)...'}
                        className={`w-full text-xs sm:text-sm pl-3 pr-9 py-2 rounded-lg border font-mono outline-none transition ${
                          !publishToken.trim()
                            ? isLight
                              ? 'bg-amber-50/70 text-slate-900 border-amber-400 focus:border-amber-500'
                              : 'bg-amber-950/20 text-slate-100 border-amber-600/70 focus:border-amber-500'
                            : isLight
                            ? 'bg-white text-slate-900 border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500'
                            : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPublishToken((v) => !v)}
                        aria-pressed={showPublishToken}
                        aria-label={showPublishToken ? (isId ? 'Sembunyikan token' : 'Hide token') : (isId ? 'Tampilkan token' : 'Show token')}
                        className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded ${
                          isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {showPublishToken ? <EyeOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                      </button>
                    </div>
                    {!publishToken.trim() ? (
                      <div className={`mt-2 p-2.5 rounded-lg border text-[11px] flex items-start gap-2 ${
                        isLight
                          ? 'bg-amber-50 border-amber-300 text-amber-900'
                          : 'bg-amber-950/40 border-amber-700/60 text-amber-300'
                      }`}>
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" aria-hidden="true" />
                        <span>
                          {isId
                            ? 'Peringatan: Token Publikasi belum diisi. Silakan isi token di atas (atau di Pengaturan) sebelum menerbitkan agar tidak ditolak backend (401 Unauthorized). Token tidak dimasukkan ke link publik.'
                            : 'Warning: Publishing Token is empty. Please fill in the token above (or in Settings) before publishing to avoid 401 Unauthorized rejection. The token is never embedded in public links.'}
                        </span>
                      </div>
                    ) : (
                      <p className={`text-[11px] mt-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                        {isId
                          ? 'Disimpan hanya di pengaturan lokal dan tidak pernah dimasukkan ke link publik (?k=...).'
                          : 'Stored locally only and never included in public links (?k=...).'}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label htmlFor={authorId} className={`block font-semibold text-xs sm:text-sm mb-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                    {isId ? 'Nama Penulis / Pembuat:' : 'Author Name:'}
                  </label>
                  <input
                    id={authorId}
                    type="text"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder={isId ? 'Contoh: Nama Anda atau Pengguna Qalam Note' : 'e.g. Your Name or Qalam User'}
                    className={`w-full text-xs sm:text-sm px-3 py-2 rounded-lg border outline-none transition ${
                      isLight
                        ? 'bg-white text-slate-900 border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 placeholder-slate-500'
                        : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500 placeholder-slate-400'
                    }`}
                  />
                  <label className="flex items-center gap-1.5 mt-1.5 cursor-pointer select-none text-[11px] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">
                    <input
                      type="checkbox"
                      checked={saveAsDefaultAuthor}
                      onChange={(e) => setSaveAsDefaultAuthor(e.target.checked)}
                      className="rounded border-slate-400 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
                    />
                    <span>{isId ? 'Jadikan sebagai nama penulis bawaan di pengaturan' : 'Set as default author in settings'}</span>
                  </label>
                </div>

                {/* Auto Update to Web toggle */}
                <div className="pt-1">
                  <div className="flex items-start gap-2.5">
                    <input
                      id={`${endpointUrlId}-auto-update`}
                      type="checkbox"
                      checked={autoUpdateOnEdit}
                      aria-describedby={`${endpointUrlId}-auto-update-desc`}
                      onChange={(e) => {
                        const newVal = e.target.checked;
                        setAutoUpdateOnEdit(newVal);
                        onUpdateGASConfig({ auto_update_on_edit: newVal });
                      }}
                      className="mt-0.5 w-4 h-4 rounded border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                    />
                    <div className="text-xs">
                      <label
                        htmlFor={`${endpointUrlId}-auto-update`}
                        className={`font-semibold cursor-pointer select-none ${isLight ? 'text-slate-800' : 'text-slate-200'}`}
                      >
                        {isId ? 'Perbarui Otomatis saat Catatan Diedit' : 'Auto-update to web when edited'}
                      </label>
                      <p
                        id={`${endpointUrlId}-auto-update-desc`}
                        className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-300'}`}
                      >
                        {isId
                          ? 'Perubahan teks atau daftar tugas langsung dikirim ke web secara otomatis di latar belakang.'
                          : 'Edits to text and tasks automatically sync to the public web in the background.'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Anti Copy-Paste Protection Card */}
                <div
                  className={`p-3.5 rounded-xl border space-y-2 transition ${
                    disableCopy
                      ? isLight
                        ? 'bg-amber-50/70 border-amber-300'
                        : 'bg-amber-950/20 border-amber-700/50'
                      : isLight
                      ? 'bg-slate-50 border-slate-200'
                      : 'bg-slate-900 border-slate-700/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-xs select-none">
                      <input
                        type="checkbox"
                        checked={disableCopy}
                        onChange={(e) => setDisableCopy(e.target.checked)}
                        className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                      />
                      <span className="flex items-center gap-1.5">
                        <CopySlash className={`w-3.5 h-3.5 ${disableCopy ? 'text-amber-500' : 'text-slate-400'}`} />
                        <span>{isId ? 'Proteksi Anti Salin-Tempel (Anti Copy-Paste)' : 'Anti Copy-Paste Protection'}</span>
                      </span>
                    </label>

                    {disableCopy && (
                      <span className="text-[10px] text-amber-500 font-medium px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20">
                        {isId ? 'Teks Terlindungi' : 'Protected'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] leading-relaxed opacity-75 pl-6">
                    {isId
                      ? 'Mencegah pembaca melakukan seleksi teks, klik kanan, dan shortcut salin (Ctrl+C / Cmd+C) pada halaman pembaca publik tanpa izin.'
                      : 'Disables text selection, right-click context menu, and copy shortcuts (Ctrl+C / Cmd+C) on reader view to prevent unauthorized copying.'}
                  </p>
                </div>

                {/* Password Protection Card (Client AES-GCM 256) */}
                <div
                  className={`p-3.5 rounded-xl border space-y-3 transition ${
                    enablePassword
                      ? isLight
                        ? 'bg-blue-50/70 border-blue-300'
                        : 'bg-blue-950/20 border-blue-700/50'
                      : isLight
                      ? 'bg-slate-50 border-slate-200'
                      : 'bg-slate-900 border-slate-700/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-xs select-none">
                      <input
                        type="checkbox"
                        checked={enablePassword}
                        onChange={(e) => {
                          setEnablePassword(e.target.checked);
                          setPasswordError(null);
                        }}
                        className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                      />
                      <span className="flex items-center gap-1.5">
                        <Lock className={`w-3.5 h-3.5 ${enablePassword ? 'text-blue-500' : 'text-slate-400'}`} />
                        <span>{isId ? 'Proteksi Kata Sandi (Enkripsi Klien AES-GCM 256)' : 'Password Protection (Client AES-GCM 256)'}</span>
                      </span>
                    </label>

                    {enablePassword && (
                      <span className="text-[11px] text-blue-500 font-medium flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Zero-Knowledge</span>
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] leading-relaxed opacity-75 pl-6">
                    {isId
                      ? 'Data catatan di backend tersimpan 100% terenkripsi AES-256. Pembaca wajib memasukkan kata sandi untuk mendekripsi dan membaca isinya.'
                      : 'Note data in backend is stored 100% encrypted with AES-256. Visitors must enter password to decrypt and view.'}
                  </p>

                  {enablePassword && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 pl-6">
                      <div>
                        <label htmlFor={pwdId} className={`block text-[11px] font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          {isId ? 'Kata Sandi Pembuka:' : 'Access Password:'}
                        </label>
                        <input
                          id={pwdId}
                          type="password"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            setPasswordError(null);
                          }}
                          placeholder="••••••••"
                          className={`w-full px-3 py-1.5 rounded-lg border text-xs focus:outline-hidden ${
                            isLight
                              ? 'bg-white border-slate-300 text-slate-900'
                              : 'bg-[#1a2333] border-slate-700 text-slate-100'
                          }`}
                        />
                      </div>
                      <div>
                        <label htmlFor={confirmPwdId} className={`block text-[11px] font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          {isId ? 'Konfirmasi Kata Sandi:' : 'Confirm Password:'}
                        </label>
                        <input
                          id={confirmPwdId}
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            setPasswordError(null);
                          }}
                          placeholder="••••••••"
                          className={`w-full px-3 py-1.5 rounded-lg border text-xs focus:outline-hidden ${
                            isLight
                              ? 'bg-white border-slate-300 text-slate-900'
                              : 'bg-[#1a2333] border-slate-700 text-slate-100'
                          }`}
                        />
                      </div>
                      {passwordError && (
                        <div role="alert" className="sm:col-span-2 text-rose-500 text-[11px] font-medium flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{passwordError}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Inline Confirmation for Unpublish */}
              {showUnpublishConfirm && (
                <div
                  className={`p-3.5 sm:p-4 rounded-xl border space-y-2 transition-colors ${
                    isLight
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-amber-950/50 border-amber-500/60 text-amber-200'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                    <AlertTriangle className={`w-4 h-4 ${isLight ? 'text-amber-600' : 'text-amber-400'}`} aria-hidden="true" />
                    <span>{isId ? 'Cabut publikasi catatan ini?' : 'Unpublish this note?'}</span>
                  </div>
                  <p className={`text-[11px] sm:text-xs leading-relaxed ${isLight ? 'text-amber-900/90' : 'text-amber-300/90'}`}>
                    {isId
                      ? 'Tautan publik tidak akan dapat diakses lagi oleh pembaca Anda. Anda dapat menerbitkannya kembali kapan saja.'
                      : 'The public link will become inaccessible to readers. You can republish it at any time.'}
                  </p>
                  <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setShowUnpublishConfirm(false)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition active:scale-95 ${
                        isLight
                          ? 'bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700'
                      }`}
                    >
                      {isId ? 'Batal' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={executeUnpublish}
                      className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 active:bg-red-800 text-white font-semibold text-xs whitespace-nowrap transition shadow-xs active:scale-95 border border-red-700/40"
                    >
                      {isId ? 'Ya, Cabut Publikasi' : 'Yes, Unpublish'}
                    </button>
                  </div>
                </div>
              )}

              {statusMessage && (
                <div
                  role={statusIsError ? 'alert' : 'status'}
                  className={`p-3 rounded-xl border text-xs sm:text-sm flex items-center gap-2.5 transition-colors ${
                    statusIsError
                      ? isLight
                        ? 'bg-rose-50 border-rose-300 text-rose-900'
                        : 'bg-rose-950/40 text-rose-300 border-rose-800/70'
                      : isLight
                      ? 'bg-blue-50 border-blue-200 text-blue-900'
                      : 'bg-slate-900 text-blue-300 border-blue-900'
                  }`}
                >
                  {statusIsError ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 text-blue-500" aria-hidden="true" />
                  )}
                  <span>{statusMessage}</span>
                </div>
              )}
            </>
          ) : (
            /* Reader Preview: Default light theme only, responsive, no extra theme/direction toggles */
            <div className="space-y-3.5">
              {/* Clean Preview Header Indicator */}
              <div
                className={`flex items-center justify-between px-3.5 sm:px-4 py-2.5 rounded-xl border ${
                  isLight
                    ? 'bg-slate-100/90 border-slate-200 text-slate-700'
                    : 'bg-slate-900/90 border-slate-700/80 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Eye className="w-4 h-4 text-blue-500 shrink-0" />
                  <span className={`font-semibold text-xs sm:text-sm truncate ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                    {isId ? 'Pratinjau Tampilan Web Publik' : 'Public Web Reader Preview'}
                  </span>
                  <span
                    className={`hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider ${
                      isLight ? 'bg-slate-200/80 text-slate-700' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {isId ? 'Tema Terang' : 'Light Theme'}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isRtl ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-700 border border-blue-200">
                      RTL
                    </span>
                  ) : (
                    <span
                      className={`text-[10px] font-medium px-2 py-0.5 rounded border ${
                        isLight
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-emerald-950/60 text-emerald-400 border-emerald-800/60'
                      }`}
                    >
                      {isId ? 'Tampilan Bersih' : 'Clean View'}
                    </span>
                  )}
                </div>
              </div>

              {/* Reader Note Container: Crisp Light Theme by default */}
              <div
                dir={noteDirection}
                className="qalam-light rounded-2xl p-5 sm:p-8 transition-colors select-text border border-slate-200 bg-white text-slate-900 shadow-sm"
              >
                {/* Header */}
                <div className="border-b border-slate-200 pb-4 mb-6">
                  {isRtl && (
                    <div className="flex items-center gap-2 mb-2.5 justify-end">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/20 text-amber-700 border border-amber-500/30">
                        RTL
                      </span>
                    </div>
                  )}

                  <h1
                    className={`text-xl sm:text-2xl md:text-3xl font-black mt-2 mb-3 tracking-tight text-slate-950 ${
                      isRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {note.title || (isId ? 'Catatan Tanpa Judul' : 'Untitled Note')}
                  </h1>

                  <div
                    className={`flex items-center justify-between gap-3 text-xs flex-wrap text-slate-600 ${
                      isRtl ? 'flex-row-reverse text-right' : 'text-left'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span>{isId ? 'Oleh' : 'By'}:</span>
                      <strong className="text-slate-900 font-bold">{authorName}</strong>
                    </div>
                    <div className="flex items-center gap-1.5 font-medium ml-auto">
                      <Calendar className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      <span>
                        {isId ? 'Tanggal Publikasi' : 'Publication Date'}:{' '}
                        <strong className="text-slate-900 font-bold">
                          {new Date(note.published_info?.published_at || Date.now()).toLocaleDateString(
                            isId ? 'id-ID' : 'en-US',
                            { day: 'numeric', month: 'short', year: 'numeric' }
                          )}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Article Body: Rendered with Light Theme and rich typography / Kanban Board */}
                {isKanban && kanbanData ? (
                  <div
                    dangerouslySetInnerHTML={{
                      __html: sanitizeHtml(kanbanDataToHtml(kanbanData, note.title)),
                    }}
                  />
                ) : (
                  <div
                    className={`qalam-markdown-preview prose max-w-none text-slate-900 text-sm sm:text-[15px] leading-relaxed break-words ${
                      isRtl ? 'text-right' : 'text-left'
                    }`}
                    dangerouslySetInnerHTML={{
                      __html: wrapTablesWithScrollContainer(
                        (note.body_html && note.body_html.trim())
                          ? sanitizeHtml(note.body_html)
                          : markdownToHtml(note.body, {
                              theme: 'light',
                              direction: noteDirection,
                            })
                      ),
                    }}
                  />
                )}

                {/* Article Footer */}
                <div className="border-t border-slate-200 mt-8 pt-4 text-xs text-center text-slate-500 font-medium">
                  {isId ? 'Diterbitkan dari ' : 'Published from '}
                  <a
                    href="https://qalam-note.aiprojek01.my.id/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-500 hover:underline font-semibold"
                  >
                    Qalam Note
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Actions */}
        <div
          className={`flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between px-4 sm:px-6 py-3 sm:py-3.5 border-t gap-2.5 sm:gap-3 shrink-0 ${
            isLight
              ? 'bg-slate-50/95 border-slate-200'
              : 'bg-[#162032] border-slate-700/80'
          }`}
        >
          <div className="flex items-center justify-center sm:justify-start">
            {isPublished && !showUnpublishConfirm && (
              <button
                type="button"
                onClick={() => setShowUnpublishConfirm(true)}
                disabled={isUnpublishing}
                className={`w-full sm:w-auto px-3 py-1.5 sm:py-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 min-h-[36px] sm:min-h-[38px] whitespace-nowrap shrink-0 active:scale-95 ${
                  isLight
                    ? 'text-rose-700 hover:text-rose-800 hover:bg-rose-50 border border-rose-200/90'
                    : 'text-rose-300 hover:text-rose-200 hover:bg-rose-950/40 border border-rose-900/40'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-nowrap">
                  {isUnpublishing
                    ? isId
                      ? 'Mencabut...'
                      : 'Unpublishing...'
                    : isId
                    ? 'Cabut Publikasi'
                    : 'Unpublish'}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 justify-end w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className={`px-3.5 sm:px-4 py-2 min-h-[38px] rounded-lg text-xs sm:text-sm font-semibold transition active:scale-95 flex-1 sm:flex-initial text-center justify-center whitespace-nowrap shrink-0 ${
                isLight
                  ? 'bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-800 border border-slate-300 shadow-2xs'
                  : 'bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-100 border border-slate-700'
              }`}
            >
              {isId ? 'Tutup' : 'Close'}
            </button>
            <button
              type="button"
              onClick={handlePublish}
              disabled={isPublishing}
              className="px-3.5 sm:px-5 py-2 min-h-[38px] rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-semibold text-xs sm:text-sm shadow-xs transition active:scale-95 flex items-center justify-center gap-1.5 sm:gap-2 disabled:opacity-50 flex-1 sm:flex-initial whitespace-nowrap shrink-0 border border-blue-700/40 focus:ring-2 focus:ring-blue-500/40"
            >
              {isPublishing ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="whitespace-nowrap sm:hidden">{isId ? 'Memproses...' : 'Saving...'}</span>
                  <span className="whitespace-nowrap hidden sm:inline">{isId ? 'Mempublikasikan...' : 'Publishing...'}</span>
                </>
              ) : isPublished ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap sm:hidden">{isId ? 'Perbarui' : 'Update'}</span>
                  <span className="whitespace-nowrap hidden sm:inline">{isId ? 'Perbarui Publikasi' : 'Update Note'}</span>
                </>
              ) : (
                <>
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap sm:hidden">{isId ? 'Publikasi' : 'Publish'}</span>
                  <span className="whitespace-nowrap hidden sm:inline">{isId ? 'Publikasikan Catatan' : 'Publish Note'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
