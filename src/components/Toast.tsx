import React, { useEffect } from 'react';
import { CheckCircle2, Copy, AlertCircle, X } from 'lucide-react';
import type { AppLanguage } from '../types';
import { getT } from '../utils/i18n';

export interface ToastProps {
  message: string;
  type?: 'success' | 'info' | 'warning';
  isOpen: boolean;
  onClose: () => void;
  duration?: number;
  actionLabel?: string;
  onAction?: () => void;
  language?: AppLanguage;
}

export const Toast: React.FC<ToastProps> = ({
  message,
  type = 'success',
  isOpen,
  onClose,
  duration = 3000,
  actionLabel,
  onAction,
  language = 'id',
}) => {
  const t = getT(language);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      onClose();
    }, duration);
    return () => clearTimeout(timer);
  }, [isOpen, message, duration, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role={type === 'warning' ? 'alert' : 'status'}
      aria-live={type === 'warning' ? 'assertive' : 'polite'}
      aria-atomic="true"
      aria-label={t.notifications_region}
      className="fixed bottom-14 right-4 sm:right-6 z-50 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#141d2c]/95 border border-cyan-500/40 text-slate-100 shadow-2xl backdrop-blur-md transition-all animate-in fade-in slide-in-from-bottom-3 duration-200 max-w-[92vw] sm:max-w-md pointer-events-auto"
    >
      <div className="shrink-0" aria-hidden="true">
        {type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
        ) : type === 'warning' ? (
          <AlertCircle className="w-4 h-4 text-amber-400" />
        ) : (
          <Copy className="w-4 h-4 text-cyan-400" />
        )}
      </div>

      <div className="flex-1 text-xs font-medium leading-relaxed select-text">
        {message}
      </div>

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={() => {
            onAction();
            onClose();
          }}
          className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 border border-amber-500/40 text-[11px] font-semibold shrink-0 transition"
        >
          {actionLabel}
        </button>
      )}

      <button
        type="button"
        onClick={onClose}
        aria-label={t.dismiss_notification}
        className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700/60 transition shrink-0"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};
