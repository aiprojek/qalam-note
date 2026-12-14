import React from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import {
  applyAppUpdate,
  dismissAppUpdate,
  useAppUpdate,
} from '../services/appUpdateService';
import type { AppLanguage, AppSettings } from '../types';
import { getT } from '../utils/i18n';

export interface AppUpdateBannerProps {
  language?: AppLanguage;
  theme?: AppSettings['theme'];
  /** Optional prop override for unit/a11y testing */
  forceVisible?: boolean;
  onReload?: () => void;
  onDismiss?: () => void;
}

export const AppUpdateBanner: React.FC<AppUpdateBannerProps> = ({
  language = 'id',
  theme = 'qalam-dark',
  forceVisible = false,
  onReload,
  onDismiss,
}) => {
  const { updateAvailable, isUpdating, dismissed } = useAppUpdate();
  const t = getT(language);
  const isLight = theme === 'qalam-light';

  const visible = forceVisible || (updateAvailable && !dismissed);
  if (!visible) {
    return null;
  }

  const handleReload = () => {
    if (onReload) {
      onReload();
      return;
    }
    void applyAppUpdate();
  };

  const handleDismiss = () => {
    if (onDismiss) {
      onDismiss();
      return;
    }
    dismissAppUpdate();
  };

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-label={t.pwa_update_available_title}
      className={`fixed bottom-16 inset-x-3 sm:inset-x-auto sm:bottom-10 sm:right-5 z-50 flex items-center gap-3 rounded-xl px-3.5 py-2.5 shadow-2xl backdrop-blur-md border transition-all animate-in fade-in slide-in-from-bottom-2 duration-200 sm:max-w-md pointer-events-auto ${
        isLight
          ? 'bg-white/95 text-slate-900 border-emerald-700/30'
          : 'bg-[#141d2c]/95 text-slate-100 border-emerald-500/40'
      }`}
    >
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
          isLight
            ? 'bg-emerald-50 text-emerald-700'
            : 'bg-emerald-500/15 text-emerald-300'
        }`}
        aria-hidden="true"
      >
        <Sparkles className="w-4 h-4" />
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold leading-snug">
          {t.pwa_update_available_title}
        </p>
        <p
          className={`text-[11px] leading-snug mt-0.5 ${
            isLight ? 'text-slate-600' : 'text-slate-300'
          }`}
        >
          {t.pwa_update_available_desc}
        </p>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={handleReload}
          disabled={isUpdating}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white px-3 py-1.5 min-h-[36px] text-xs font-semibold shadow-sm transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isUpdating ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>
            {isUpdating ? t.pwa_update_reloading : t.pwa_update_reload_btn}
          </span>
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          disabled={isUpdating}
          aria-label={t.pwa_update_dismiss_aria}
          title={t.pwa_update_later_btn}
          className={`p-1.5 rounded-lg min-h-[36px] min-w-[36px] inline-flex items-center justify-center transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ${
            isLight
              ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
          }`}
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
