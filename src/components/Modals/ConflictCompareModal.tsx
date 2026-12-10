import React, { useId, useMemo, useState } from 'react';
import { diffLines } from 'diff';
import { X, AlertTriangle, Check, Trash2, Lock, FileText } from 'lucide-react';
import type { AppLanguage, DateFormatOption, Note, TimeFormatOption } from '../../types';
import { formatDateTime, getT } from '../../utils/i18n';
import { useFocusTrap } from '../../hooks/useFocusTrap';

interface ConflictCompareModalProps {
  isOpen: boolean;
  conflictNote: Note | null;
  originalNote: Note | null;
  isVaultUnlocked: boolean;
  language?: AppLanguage;
  theme?: string;
  dateFormat?: DateFormatOption;
  timeFormat?: TimeFormatOption;
  onUseConflictCopy: (conflictNote: Note, originalNote: Note | null) => Promise<void> | void;
  onDeleteConflictCopy: (conflictNote: Note) => Promise<void> | void;
  onClose: () => void;
}

export const ConflictCompareModal: React.FC<ConflictCompareModalProps> = ({
  isOpen,
  conflictNote,
  originalNote,
  isVaultUnlocked,
  language = 'id',
  theme = 'qalam-dark',
  dateFormat = 'DD/MM/YYYY',
  timeFormat = '24h',
  onUseConflictCopy,
  onDeleteConflictCopy,
  onClose,
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const t = getT(language);
  const isLight = theme === 'qalam-light' || theme === 'light';
  const headingId = useId();
  const modalRef = useFocusTrap<HTMLDivElement>(Boolean(isOpen && conflictNote), onClose, {
    closeOnEscape: !isProcessing,
  });

  const diffChunks = useMemo(() => {
    if (!conflictNote) return [];
    const origText = (originalNote?.body || '').replace(/\r\n/g, '\n');
    const copyText = (conflictNote.body || '').replace(/\r\n/g, '\n');
    return diffLines(origText, copyText);
  }, [conflictNote, originalNote]);

  if (!isOpen || !conflictNote) return null;

  const isLockedEncrypted = Boolean(
    (conflictNote.is_encrypted || originalNote?.is_encrypted) && !isVaultUnlocked
  );

  const hasTextDiff = diffChunks.some((part) => part.added || part.removed);

  const handleUseCopy = async () => {
    if (isProcessing || isLockedEncrypted) return;
    setIsProcessing(true);
    try {
      await onUseConflictCopy(conflictNote, originalNote);
      onClose();
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDeleteCopy = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    try {
      await onDeleteConflictCopy(conflictNote);
      onClose();
    } finally {
      setIsProcessing(false);
    }
  };

  const renderLines = (side: 'left' | 'right') => {
    if (isLockedEncrypted) {
      return (
        <div className="flex flex-col items-center justify-center py-12 px-4 text-center gap-2 text-amber-400">
          <Lock className="w-6 h-6" aria-hidden="true" />
          <p className="text-xs leading-relaxed max-w-xs">{t.conflict_vault_locked}</p>
        </div>
      );
    }

    if (side === 'left' && !originalNote) {
      return (
        <div className="flex flex-col items-center justify-center py-12 px-4 text-center gap-2 text-slate-400">
          <FileText className="w-6 h-6 opacity-60" aria-hidden="true" />
          <p className="text-xs leading-relaxed max-w-xs">{t.conflict_original_missing}</p>
        </div>
      );
    }

    const lines: Array<{ text: string; kind: 'added' | 'removed' | 'same' }> = [];
    for (const part of diffChunks) {
      if (side === 'left' && part.added) continue;
      if (side === 'right' && part.removed) continue;

      const split = part.value.split('\n');
      if (split.length > 1 && split[split.length - 1] === '') {
        split.pop();
      }
      const kind: 'added' | 'removed' | 'same' = part.added
        ? 'added'
        : part.removed
        ? 'removed'
        : 'same';

      for (const line of split) {
        lines.push({ text: line, kind });
      }
    }

    if (lines.length === 0) {
      return (
        <div className="py-8 px-4 text-center text-xs text-slate-500 italic">
          {language === 'id' ? '(Kosong)' : '(Empty)'}
        </div>
      );
    }

    return (
      <div className="font-mono text-[11px] leading-relaxed">
        {lines.map((item, idx) => {
          const rowClass =
            item.kind === 'removed'
              ? isLight
                ? 'bg-rose-100/90 text-rose-900 border-l-2 border-rose-500'
                : 'bg-rose-950/55 text-rose-200 border-l-2 border-rose-500'
              : item.kind === 'added'
              ? isLight
                ? 'bg-emerald-100/90 text-emerald-900 border-l-2 border-emerald-500'
                : 'bg-emerald-950/55 text-emerald-200 border-l-2 border-emerald-500'
              : isLight
              ? 'text-slate-700 border-l-2 border-transparent'
              : 'text-slate-300 border-l-2 border-transparent';

          const prefix = item.kind === 'removed' ? '- ' : item.kind === 'added' ? '+ ' : '  ';

          return (
            <div
              key={idx}
              className={`px-3 py-0.5 whitespace-pre-wrap break-words ${rowClass}`}
            >
              <span className="select-none opacity-60 mr-1">{prefix}</span>
              <span>{item.text || ' '}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-5">
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className={`w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 ${
          isLight
            ? 'bg-white border-slate-200 text-slate-800'
            : 'bg-[#1b2434] border-slate-700 text-slate-100'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-4 sm:px-5 py-3.5 border-b shrink-0 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#161e2c] border-slate-700/80'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0" aria-hidden="true">
              <AlertTriangle className="w-4 h-4 text-amber-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 id={headingId} className="text-sm font-semibold truncate">{t.conflict_compare_title}</h3>
              <p className={`text-[11px] truncate ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                {conflictNote.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className={`p-1.5 rounded-lg transition disabled:opacity-50 ${
              isLight ? 'text-slate-600 hover:bg-slate-200' : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
            }`}
            aria-label={t.close}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Metadata Notice if text body has no diff */}
        {!isLockedEncrypted && originalNote && !hasTextDiff && (
          <div
            className={`px-4 py-2 text-xs border-b flex items-center gap-2 shrink-0 ${
              isLight
                ? 'bg-blue-50 border-blue-200 text-blue-800'
                : 'bg-blue-950/40 border-blue-900/60 text-blue-300'
            }`}
          >
            <span>{t.conflict_no_text_diff}</span>
          </div>
        )}

        {/* Two-column diff grid */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-700/40 overflow-hidden">
          {/* Left Column: Original (Remote) */}
          <div className="flex flex-col min-h-0 overflow-hidden">
            <div
              className={`px-4 py-2.5 border-b shrink-0 space-y-1 ${
                isLight ? 'bg-slate-50/90 border-slate-200' : 'bg-slate-900/50 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-400">
                  {t.conflict_original_col}
                </span>
                {originalNote && (
                  <span className="text-[10px] font-mono text-slate-400">
                    {formatDateTime(originalNote.updated_time, dateFormat, timeFormat, language)}
                  </span>
                )}
              </div>
              <div className="text-xs font-semibold truncate">
                {originalNote ? originalNote.title : '—'}
              </div>
              {originalNote && originalNote.tags.length > 0 && (
                <div className="text-[10px] font-mono text-slate-400 truncate">
                  {originalNote.tags.map((tag) => `#${tag}`).join(' ')}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar py-2">
              {renderLines('left')}
            </div>
          </div>

          {/* Right Column: Conflict Copy (Local) */}
          <div className="flex flex-col min-h-0 overflow-hidden">
            <div
              className={`px-4 py-2.5 border-b shrink-0 space-y-1 ${
                isLight ? 'bg-amber-50/70 border-slate-200' : 'bg-amber-950/20 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  {t.conflict_copy_col}
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {formatDateTime(conflictNote.updated_time, dateFormat, timeFormat, language)}
                </span>
              </div>
              <div className="text-xs font-semibold truncate">{conflictNote.title}</div>
              {conflictNote.tags.length > 0 && (
                <div className="text-[10px] font-mono text-slate-400 truncate">
                  {conflictNote.tags.map((tag) => `#${tag}`).join(' ')}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar py-2">
              {renderLines('right')}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t shrink-0 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#161e2c] border-slate-700/80'
          }`}
        >
          <button
            type="button"
            onClick={handleDeleteCopy}
            disabled={isProcessing}
            className="px-3.5 py-2 rounded-lg bg-rose-600/15 hover:bg-rose-600 text-rose-400 hover:text-white border border-rose-500/30 text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.conflict_delete_copy}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition disabled:opacity-50 ${
                isLight
                  ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
            >
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={handleUseCopy}
              disabled={isProcessing || isLockedEncrypted || !originalNote}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md transition disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.conflict_use_this_version}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
