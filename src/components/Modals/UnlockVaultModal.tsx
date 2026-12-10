import React, { useId, useRef, useState } from 'react';
import { Lock, X, Key, AlertCircle } from 'lucide-react';
import { unlockVault } from '../../services/crypto';
import type { E2EEConfig, AppLanguage } from '../../types';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { getT } from '../../utils/i18n';

interface UnlockVaultModalProps {
  e2eeConfig: E2EEConfig;
  onSuccess: (migratedConfig?: E2EEConfig) => void;
  onClose: () => void;
  language?: AppLanguage;
}

export const UnlockVaultModal: React.FC<UnlockVaultModalProps> = ({
  e2eeConfig,
  onSuccess,
  onClose,
  language = 'id',
}) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  const isId = language === 'id';
  const t = getT(language);
  const headingId = useId();
  const passwordId = useId();
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const modalRef = useFocusTrap<HTMLDivElement>(true, onClose, { initialFocusRef: passwordInputRef });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setIsVerifying(true);
    setError(null);

    try {
      const res = await unlockVault(password, e2eeConfig);
      if (res.ok) {
        onSuccess(res.migratedConfig);
        onClose();
      } else {
        setError(
          isId
            ? 'Kata sandi utama salah. Silakan periksa dan coba lagi.'
            : 'Incorrect master password. Please verify and try again.'
        );
      }
    } catch (err: any) {
      setError(err.message || (isId ? 'Gagal membuka brankas' : 'Error unlocking vault'));
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 select-none">
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="w-full max-w-sm rounded-xl bg-[#202b3e] border border-slate-700 shadow-2xl text-slate-100 overflow-hidden text-xs"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/80 bg-[#1a2333]">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-400" aria-hidden="true" />
            <h3 id={headingId} className="font-semibold text-white">
              {isId ? 'Buka Brankas Utama E2EE' : 'Unlock E2EE Master Vault'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="p-1 rounded text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-slate-300 leading-relaxed">
            {isId
              ? 'Masukkan kata sandi utama untuk mendekripsi dan membaca catatan yang dilindungi pada sesi ini.'
              : 'Enter your master password to decrypt and view protected notes in this session.'}
          </p>

          <div>
            <label htmlFor={passwordId} className="block text-slate-300 font-medium mb-1">
              {isId ? 'Kata Sandi Utama:' : 'Master Password:'}
            </label>
            <input
              id={passwordId}
              ref={passwordInputRef}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full bg-slate-900 text-xs text-slate-100 placeholder:text-slate-400 px-3 py-2 rounded border border-slate-700 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="p-2 rounded bg-red-950/40 text-red-300 border border-red-800 text-[11px] flex items-center gap-1.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-700/60">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
            >
              {isId ? 'Batal' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isVerifying || !password}
              className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <Key className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isVerifying ? (isId ? 'Memeriksa...' : 'Checking...') : (isId ? 'Buka Kunci' : 'Unlock')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
