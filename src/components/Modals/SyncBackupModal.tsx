import React, { useEffect, useId, useState } from 'react';
import { History, Lock, RotateCcw, X, Loader2 } from 'lucide-react';
import type { AppLanguage, DateFormatOption, SyncBackup, TimeFormatOption } from '../../types';
import { getSyncBackups, restoreSyncBackup } from '../../db';
import { formatDateTime, getT } from '../../utils/i18n';
import { useFocusTrap } from '../../hooks/useFocusTrap';

interface SyncBackupModalProps {
  isOpen: boolean;
  language?: AppLanguage;
  theme?: string;
  dateFormat?: DateFormatOption;
  timeFormat?: TimeFormatOption;
  onRestored: (noteTitle: string) => Promise<void> | void;
  onClose: () => void;
}

export const SyncBackupModal: React.FC<SyncBackupModalProps> = ({
  isOpen,
  language = 'id',
  theme = 'qalam-dark',
  dateFormat = 'DD/MM/YYYY',
  timeFormat = '24h',
  onRestored,
  onClose,
}) => {
  const [backups, setBackups] = useState<SyncBackup[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const t = getT(language);
  const isLight = theme === 'qalam-light' || theme === 'light';
  const headingId = useId();
  const modalRef = useFocusTrap<HTMLDivElement>(isOpen, onClose, { closeOnEscape: !restoringId });

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setIsLoading(true);
    getSyncBackups()
      .then((rows) => {
        if (active) setBackups(rows);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const getReasonLabel = (reason: SyncBackup['reason']) => {
    if (reason === 'conflict_remote_overwrite') return t.sync_backup_reason_overwrite;
    if (reason === 'conflict_remote_delete') return t.sync_backup_reason_delete;
    return t.sync_backup_reason_remote;
  };

  const handleRestore = async (backup: SyncBackup) => {
    if (restoringId) return;
    setRestoringId(backup.id);
    try {
      const restored = await restoreSyncBackup(backup.id);
      if (restored) {
        await onRestored(backup.note_title || restored.title);
        onClose();
      }
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className={`w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 ${
          isLight
            ? 'bg-white border-slate-200 text-slate-800'
            : 'bg-[#1b2434] border-slate-700 text-slate-100'
        }`}
      >
        <div
          className={`flex items-center justify-between px-4 sm:px-5 py-3.5 border-b shrink-0 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#161e2c] border-slate-700/80'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-blue-500/20 border border-blue-500/40 flex items-center justify-center shrink-0" aria-hidden="true">
              <History className="w-4 h-4 text-blue-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 id={headingId} className="text-sm font-semibold truncate">{t.sync_backup_modal_title}</h3>
              <p className={`text-[11px] truncate ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                {t.sync_backup_modal_desc}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={!!restoringId}
            className={`p-1.5 rounded-lg transition disabled:opacity-50 ${
              isLight ? 'text-slate-600 hover:bg-slate-200' : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
            }`}
            aria-label={t.close}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-2.5">
          {isLoading ? (
            <div role="status" aria-live="polite" className="py-12 flex items-center justify-center gap-2 text-xs text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>{t.processing}</span>
            </div>
          ) : backups.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              {t.sync_backup_empty}
            </div>
          ) : (
            backups.map((b) => {
              const isEncrypted = Boolean(b.snapshot?.is_encrypted);
              const rawPreview = isEncrypted
                ? (language === 'id' ? 'Catatan terenkripsi E2EE' : 'E2EE encrypted note')
                : (b.snapshot?.body || '').replace(/\s+/g, ' ').trim().slice(0, 140);

              return (
                <div
                  key={b.id}
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isLight
                      ? 'bg-slate-50 border-slate-200'
                      : 'bg-slate-900/60 border-slate-800'
                  }`}
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold truncate max-w-full">
                        {isEncrypted ? (
                          <span className="inline-flex items-center gap-1">
                            <Lock className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />
                            <span>{b.note_title || b.note_id}</span>
                          </span>
                        ) : (
                          b.note_title || (language === 'id' ? 'Tanpa Judul' : 'Untitled')
                        )}
                      </span>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30">
                        {getReasonLabel(b.reason)}
                      </span>
                    </div>
                    <div className={`text-[11px] font-mono ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                      {formatDateTime(b.timestamp, dateFormat, timeFormat, language)}
                    </div>
                    {rawPreview && (
                      <p className={`text-[11px] truncate ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                        {rawPreview}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRestore(b)}
                    disabled={!!restoringId}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 transition disabled:opacity-50"
                  >
                    {restoringId === b.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{t.sync_backup_restore_btn}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div
          className={`flex justify-end px-4 sm:px-5 py-3 border-t shrink-0 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#161e2c] border-slate-700/80'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={!!restoringId}
            className={`px-4 py-1.5 rounded-lg text-xs font-medium transition ${
              isLight
                ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
            }`}
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
};
