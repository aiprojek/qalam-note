import React, { useState } from 'react';
import {
  X,
  FileText,
  FileCode,
  Globe,
  Printer,
  FileDown,
  Check,
  Loader2,
  File,
  AlertCircle,
  Lock,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { Note, AppLanguage } from '../../types';
import type { ExportDocumentOptions } from '../../utils/export';
import { isVaultUnlocked } from '../../services/crypto';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { getT } from '../../utils/i18n';

interface ExportNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  note: Note | null;
  folderTitle?: string;
  language?: AppLanguage;
  theme?: string;
  onExportPdfDirect: (note: Note, folderTitle: string, options: ExportDocumentOptions) => Promise<void> | void;
  onExportDocx: (note: Note, folderTitle: string, options: ExportDocumentOptions) => Promise<void> | void;
  onExportMarkdown: (note: Note) => void;
  onExportHtml: (note: Note, folderTitle: string, options: ExportDocumentOptions) => void;
  onExportPrint: (note: Note, folderTitle: string, options: ExportDocumentOptions) => void;
}

export const ExportNoteModal: React.FC<ExportNoteModalProps> = ({
  isOpen,
  onClose,
  note,
  folderTitle = 'Qalam Note',
  language = 'id',
  theme = 'qalam-dark',
  onExportPdfDirect,
  onExportDocx,
  onExportMarkdown,
  onExportHtml,
  onExportPrint,
}) => {
  const isId = language === 'id';
  const isLight =
    theme === 'qalam-light' ||
    theme === 'light' ||
    theme === 'joplin-light' ||
    (typeof document !== 'undefined' && document.documentElement.classList.contains('light'));

  const [loadingFormat, setLoadingFormat] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Advanced Export Options state
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [pageSize, setPageSize] = useState<'a4' | 'letter' | 'legal' | 'a5'>('a4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [fontSize, setFontSize] = useState<'small' | 'normal' | 'large' | 'xlarge'>('normal');

  const t = getT(language);
  const modalRef = useFocusTrap<HTMLDivElement>(Boolean(isOpen && note), onClose);

  if (!isOpen || !note) return null;

  const isLocked = Boolean(note.is_encrypted && !isVaultUnlocked());
  const exportOpts: ExportDocumentOptions = { pageSize, orientation, fontSize };

  const handleAction = async (format: string, action: () => Promise<void> | void) => {
    if (isLocked) return;
    try {
      setErrorMessage(null);
      setLoadingFormat(format);
      await action();
      setTimeout(() => {
        setLoadingFormat(null);
        onClose();
      }, 400);
    } catch (err: any) {
      console.error('Export error', err);
      setLoadingFormat(null);
      setErrorMessage(
        err?.message || (isId ? 'Gagal mengunduh berkas. Silakan coba lagi.' : 'Failed to export file. Please try again.')
      );
    }
  };

  const exportOptions = [
    {
      id: 'pdf',
      title: isId ? 'Dokumen PDF (.pdf)' : 'PDF Document (.pdf)',
      badge: isId ? 'Unduh Langsung' : 'Direct Download',
      badgeColor: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
      desc: isId
        ? 'Unduh berkas PDF rapi langsung ke perangkat tanpa membuka jendela printer'
        : 'Download formatted PDF directly without opening print dialog',
      icon: FileText,
      iconColor: 'text-rose-500 bg-rose-50 dark:bg-rose-500/10',
      action: () => handleAction('pdf', () => onExportPdfDirect(note, folderTitle, exportOpts)),
    },
    {
      id: 'docx',
      title: isId ? 'Microsoft Word (.docx)' : 'Microsoft Word (.docx)',
      badge: 'Word / Office',
      badgeColor: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
      desc: isId
        ? 'Dokumen Word standar (.docx) lengkap dengan judul, format teks, dan daftar'
        : 'Standard Office Word (.docx) with headings, lists, and formatted text',
      icon: File,
      iconColor: 'text-blue-500 bg-blue-50 dark:bg-blue-500/10',
      action: () => handleAction('docx', () => onExportDocx(note, folderTitle, exportOpts)),
    },
    {
      id: 'markdown',
      title: isId ? 'Berkas Markdown (.md)' : 'Markdown File (.md)',
      badge: isId ? 'Standar Universal' : 'Universal Standard',
      badgeColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
      desc: isId
        ? 'Teks Markdown murni standar yang portabel dan kompatibel dengan berbagai aplikasi catatan'
        : 'Pure standard Markdown format compatible with any Markdown editor',
      icon: FileCode,
      iconColor: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-500/10',
      action: () => handleAction('markdown', () => onExportMarkdown(note)),
    },
    {
      id: 'html',
      title: isId ? 'Halaman Web Mandiri (.html)' : 'Standalone HTML (.html)',
      badge: 'Web',
      badgeColor: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20',
      desc: isId
        ? 'Berkas HTML mandiri lengkap dengan gaya visual yang dapat dibuka di peramban mana pun'
        : 'Self-contained HTML file with embedded styling playable in any browser',
      icon: Globe,
      iconColor: 'text-purple-500 bg-purple-50 dark:bg-purple-500/10',
      action: () => handleAction('html', () => onExportHtml(note, folderTitle, exportOpts)),
    },
    {
      id: 'print',
      title: isId ? 'Dialog Pencetak / Printer' : 'Printer Dialog (Print)',
      badge: isId ? 'Cetak Kertas' : 'Paper Print',
      badgeColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
      desc: isId
        ? 'Buka jendela pencetak sistem browser untuk mencetak fisik atau simpan via print driver'
        : 'Open browser print window to physically print or save via printer driver',
      icon: Printer,
      iconColor: 'text-amber-500 bg-amber-50 dark:bg-amber-500/10',
      action: () => handleAction('print', () => onExportPrint(note, folderTitle, exportOpts)),
    },
  ];

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs select-none animate-in fade-in duration-150 ${
        isLight ? 'bg-slate-900/50' : 'bg-black/75'
      }`}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-note-modal-title"
        className={`border rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] transition-colors ${
          isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-[#1e293b] border-slate-700/80 text-slate-100'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-5 py-3.5 border-b shrink-0 ${
            isLight ? 'bg-slate-100 border-slate-300 text-slate-900' : 'bg-[#162032] border-slate-700/80 text-slate-100'
          }`}
        >
          <div className="flex items-center gap-2.5 font-bold text-sm">
            <div className={`p-1.5 rounded-lg ${isLight ? 'bg-blue-100 text-blue-700' : 'bg-blue-500/10 text-blue-400'}`}>
              <FileDown className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="export-note-modal-title" className="block leading-tight text-sm font-bold">
                {isId ? 'Ekspor Catatan' : 'Export Note'}
              </h2>
              <span className={`text-[11px] font-medium truncate max-w-[280px] block ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                {note.title || (isId ? 'Catatan Tanpa Judul' : 'Untitled Note')}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className={`p-1.5 rounded-lg transition ${
              isLight ? 'hover:bg-slate-200 text-slate-600 hover:text-slate-900' : 'hover:bg-slate-700 text-slate-400 hover:text-white'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Locked E2EE Vault Notice Banner */}
        {isLocked && (
          <div className="mx-4 mt-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-2.5 animate-in fade-in duration-150">
            <Lock className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold mb-0.5">
                {isId ? 'Catatan Terenkripsi (Brankas Terkunci)' : 'Encrypted Note (Vault Locked)'}
              </p>
              <p className="text-[11px] leading-relaxed opacity-90">
                {isId
                  ? 'Catatan ini dienkripsi (E2EE) dan brankas saat ini terkunci. Harap buka brankas di Pengaturan terlebih dahulu untuk mengekspor dokumen lengkap.'
                  : 'This note is end-to-end encrypted and your vault is currently locked. Please unlock the vault in Settings before exporting.'}
              </p>
            </div>
          </div>
        )}

        {/* Error Notification Banner if export failed */}
        {errorMessage && (
          <div role="alert" className="mx-4 mt-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs flex items-center justify-between gap-2 animate-in fade-in duration-150">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-500" aria-hidden="true" />
              <span className="truncate">{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label={t.dismiss_notification}
              className="text-red-500 hover:text-red-700 dark:hover:text-red-300 shrink-0 font-medium px-1.5 py-0.5 rounded"
            >
              ✕
            </button>
          </div>
        )}

        {/* Advanced Export Options Toggle & Panel */}
        <div className={`mx-4 mt-3 rounded-xl border transition ${isLight ? 'bg-slate-50 border-slate-300' : 'bg-slate-800/40 border-slate-700/60'}`}>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
            className={`w-full px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between transition rounded-xl ${
              isLight ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-300 hover:bg-slate-800/80'
            }`}
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-500" aria-hidden="true" />
              <span>{isId ? 'Opsi Lanjutan Dokumen (Ukuran, Orientasi, Font)' : 'Advanced Options (Size, Orientation, Font)'}</span>
            </span>
            {showAdvanced ? <ChevronUp className="w-4 h-4 text-slate-400" aria-hidden="true" /> : <ChevronDown className="w-4 h-4 text-slate-400" aria-hidden="true" />}
          </button>

          {showAdvanced && (
            <div className={`px-4 pb-3.5 pt-1 border-t space-y-3 text-xs ${isLight ? 'border-slate-200' : 'border-slate-700/60'}`}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                {/* Paper Size */}
                <div>
                  <label htmlFor="export-page-size" className={`block text-[11px] font-medium mb-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    {isId ? 'Ukuran Kertas' : 'Paper Size'}
                  </label>
                  <select
                    id="export-page-size"
                    value={pageSize}
                    onChange={(e) => setPageSize(e.target.value as any)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none transition ${
                      isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-slate-100'
                    }`}
                  >
                    <option value="a4">A4 (Standar)</option>
                    <option value="letter">Letter</option>
                    <option value="legal">Legal</option>
                    <option value="a5">A5</option>
                  </select>
                </div>

                {/* Paper Orientation */}
                <div>
                  <label htmlFor="export-orientation" className={`block text-[11px] font-medium mb-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    {isId ? 'Orientasi' : 'Orientation'}
                  </label>
                  <select
                    id="export-orientation"
                    value={orientation}
                    onChange={(e) => setOrientation(e.target.value as any)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none transition ${
                      isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-slate-100'
                    }`}
                  >
                    <option value="portrait">{isId ? 'Potret (Vertical)' : 'Portrait'}</option>
                    <option value="landscape">{isId ? 'Lanskap (Horizontal)' : 'Landscape'}</option>
                  </select>
                </div>

                {/* Font Size */}
                <div>
                  <label htmlFor="export-font-size" className={`block text-[11px] font-medium mb-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    {isId ? 'Ukuran Font' : 'Font Size'}
                  </label>
                  <select
                    id="export-font-size"
                    value={fontSize}
                    onChange={(e) => setFontSize(e.target.value as any)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none transition ${
                      isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-slate-100'
                    }`}
                  >
                    <option value="small">{isId ? 'Kecil (11px)' : 'Small'}</option>
                    <option value="normal">{isId ? 'Normal (14px)' : 'Normal'}</option>
                    <option value="large">{isId ? 'Besar (18px)' : 'Large'}</option>
                    <option value="xlarge">{isId ? 'Ekstra Besar (22px)' : 'Extra Large'}</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Export Options List */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-2.5 flex-1">
          {exportOptions.map((opt) => {
            const Icon = opt.icon;
            const isLoading = loadingFormat === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={!!loadingFormat || isLocked}
                onClick={opt.action}
                className={`w-full p-3.5 rounded-xl border text-left flex items-start gap-3.5 transition group ${
                  isLocked
                    ? 'opacity-50 cursor-not-allowed bg-slate-800/30 border-slate-700/40'
                    : isLight
                    ? 'bg-white hover:bg-slate-50 border-slate-300 hover:border-blue-600 hover:shadow-xs'
                    : 'bg-slate-800/60 hover:bg-slate-800 border-slate-700/80 hover:border-slate-500'
                }`}
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-black/5 dark:border-white/5 ${opt.iconColor}`}>
                  {isLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className={`font-bold text-xs ${isLight ? 'text-slate-900 group-hover:text-blue-600' : 'text-slate-100 group-hover:text-blue-400'}`}>
                      {opt.title}
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${opt.badgeColor}`}>
                      {opt.badge}
                    </span>
                  </div>
                  <p className={`text-[11px] leading-relaxed line-clamp-2 ${isLight ? 'text-slate-600 font-medium' : 'text-slate-400'}`}>
                    {opt.desc}
                  </p>
                </div>

                <div className="shrink-0 self-center">
                  <span className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition ${
                    isLocked
                      ? 'border-slate-700 bg-slate-800/50 text-slate-400 cursor-not-allowed'
                      : isLight
                      ? 'border-slate-300 bg-slate-100 group-hover:bg-blue-600 group-hover:text-white group-hover:border-blue-600 text-slate-800'
                      : 'border-slate-700 bg-slate-800 group-hover:bg-blue-600 group-hover:text-white group-hover:border-blue-600 text-slate-300'
                  }`}>
                    {isLoading
                      ? (isId ? 'Memproses...' : 'Processing...')
                      : isLocked
                      ? (isId ? 'Terkunci' : 'Locked')
                      : (isId ? 'Unduh' : 'Download')}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className={`px-5 py-3 border-t flex items-center justify-between text-xs shrink-0 ${isLight ? 'border-slate-300 bg-slate-100' : 'border-slate-700/80 bg-[#162032]'}`}>
          <span className={`text-[11px] ${isLight ? 'text-slate-600 font-medium' : 'text-slate-400'}`}>
            {isId ? 'Berkas otomatis tersimpan di folder unduhan perangkat' : 'Files are automatically saved to your downloads folder'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className={`px-3.5 py-1.5 rounded-lg border text-xs font-bold transition ${
              isLight ? 'border-slate-300 bg-white hover:bg-slate-200 text-slate-800' : 'border-slate-600 hover:bg-slate-700 text-slate-300'
            }`}
          >
            {isId ? 'Tutup' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
