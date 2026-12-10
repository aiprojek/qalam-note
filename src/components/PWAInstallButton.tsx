import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useFocusTrap } from '../hooks/useFocusTrap';
import type { AppLanguage } from '../types';
import { getT } from '../utils/i18n';

export const PWAInstallButton: React.FC<{ compact?: boolean; language?: AppLanguage }> = ({
  compact = false,
  language = 'id',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);
  const t = getT(language);
  const isId = language === 'id';

  const dialogRef = useFocusTrap<HTMLDivElement>(showIOSGuide, () => setShowIOSGuide(false));

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    const success = await install();
    if (success) {
      setInstallSuccess(true);
      setTimeout(() => setInstallSuccess(false), 3000);
    }
  };

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={handleInstallClick}
        title={
          isId
            ? 'Pasang Qalam Note ke perangkat Anda untuk penggunaan offline'
            : 'Install Qalam Note to your device for offline use'
        }
        className={`flex items-center justify-center gap-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium transition shadow-sm ${
          compact ? 'px-2 py-1 text-xs' : 'w-full px-3 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>
          {installSuccess
            ? isId
              ? 'Terpasang!'
              : 'Installed!'
            : t.pwa_install_app}
        </span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center justify-center gap-1.5 rounded border border-slate-600 hover:bg-slate-700 text-slate-200 text-xs font-medium transition ${
            compact ? 'px-2 py-1' : 'w-full px-3 py-1.5'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
          <span>{t.pwa_install_ios}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="pwa-ios-guide-title"
              className="w-full max-w-sm rounded-lg bg-[#243048] border border-slate-700 p-5 shadow-2xl text-slate-100"
            >
              <div className="flex items-center justify-between border-b border-slate-700/70 pb-3">
                <h3 id="pwa-ios-guide-title" className="text-sm font-semibold flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-blue-400" aria-hidden="true" />
                  {t.pwa_ios_title}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={t.close}
                  className="p-1 text-slate-300 hover:text-white rounded"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-3 space-y-2.5 text-xs text-slate-200">
                <p>{t.pwa_ios_step1}</p>
                <p>{t.pwa_ios_step2}</p>
                <p>{t.pwa_ios_step3}</p>
                <div className="rounded bg-slate-900/60 p-2.5 text-slate-300 border border-slate-800">
                  {t.pwa_ios_footer}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded bg-blue-600 hover:bg-blue-500 py-1.5 text-xs font-medium text-white transition"
              >
                {t.pwa_got_it}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
