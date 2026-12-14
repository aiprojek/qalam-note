import React, { useState, useMemo } from 'react';
import {
  X,
  MessageSquarePlus,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Mail,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { getT } from '../../utils/i18n';
import {
  submitFeedback,
  detectDeviceType,
  getAppReleaseVersion,
  MAX_FEEDBACK_MESSAGE_LENGTH,
  type FeedbackCategory,
} from '../../services/telemetryService';
import { SUPPORT_EMAIL, APP_VERSION } from '../../constants/version';

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccessToast?: (message: string) => void;
  language?: AppLanguage;
  theme?: string;
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  isOpen,
  onClose,
  onSuccessToast,
  language = 'id',
  theme = 'qalam-dark',
}) => {
  const t = getT(language);
  const isLight =
    theme === 'qalam-light' ||
    theme === 'light' ||
    theme === 'joplin-light' ||
    (typeof document !== 'undefined' && document.documentElement.classList.contains('light'));

  const [category, setCategory] = useState<FeedbackCategory>('Bug');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const modalRef = useFocusTrap<HTMLDivElement>(isOpen, onClose);

  const deviceType = useMemo(() => detectDeviceType(), []);
  const releaseVersion = useMemo(() => getAppReleaseVersion(), []);

  if (!isOpen) return null;

  const buildMailtoHref = () => {
    const mailSubject = `[Qalam Note ${category}] ${subject.trim() || 'Feedback'}`;
    const mailBody = [
      message.trim(),
      '',
      '---',
      `Kategori: ${category}`,
      `Versi: v${APP_VERSION} (${releaseVersion})`,
      `Perangkat: ${deviceType}`,
      contact.trim() ? `Kontak: ${contact.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    return `mailto:${encodeURIComponent(SUPPORT_EMAIL)}?subject=${encodeURIComponent(mailSubject)}&body=${encodeURIComponent(mailBody)}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(null);
    setErrorCode(null);

    if (!message.trim()) {
      setErrorCode(t.feedback_empty_validation);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await submitFeedback({
        category,
        subject,
        message,
        contact,
      });

      if (result.ok) {
        setSuccessMsg(t.feedback_success_msg);
        setSubject('');
        setMessage('');
        setContact('');
        if (onSuccessToast) {
          onSuccessToast(t.feedback_success_msg);
        }
      } else {
        setErrorCode(result.errorCode || 'unknown_error');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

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
        aria-labelledby="feedback-modal-title"
        className={`border rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] transition-colors ${
          isLight
            ? 'bg-white border-slate-300 text-slate-900'
            : 'bg-[#1e293b] border-slate-700/80 text-slate-100'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-5 py-3.5 border-b shrink-0 ${
            isLight
              ? 'bg-slate-100 border-slate-300 text-slate-900'
              : 'bg-[#162032] border-slate-700/80 text-slate-100'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`p-1.5 rounded-lg shrink-0 ${
                isLight ? 'bg-blue-100 text-blue-700' : 'bg-blue-500/15 text-blue-400'
              }`}
            >
              <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="feedback-modal-title" className="text-sm font-bold leading-tight truncate">
                {t.feedback_modal_title}
              </h2>
              <p className={`text-[11px] truncate ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                {t.feedback_modal_subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className={`p-1.5 rounded-lg transition shrink-0 ${
              isLight
                ? 'hover:bg-slate-200 text-slate-600 hover:text-slate-900'
                : 'hover:bg-slate-700 text-slate-400 hover:text-white'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-3.5 text-xs flex-1">
          {/* Category & Subject */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="feedback-category"
                className={`block font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}
              >
                {t.feedback_category_label}
              </label>
              <select
                id="feedback-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
                className={`w-full px-3 py-2 rounded-lg border text-xs outline-none transition ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-900 focus:border-blue-600'
                    : 'bg-slate-900 border-slate-700 text-slate-100 focus:border-blue-500'
                }`}
              >
                <option value="Bug">{t.feedback_cat_bug}</option>
                <option value="Saran Fitur">{t.feedback_cat_feature}</option>
                <option value="Pesan">{t.feedback_cat_message}</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="feedback-subject"
                className={`block font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}
              >
                {t.feedback_subject_label}
              </label>
              <input
                id="feedback-subject"
                type="text"
                maxLength={120}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t.feedback_subject_placeholder}
                className={`w-full px-3 py-2 rounded-lg border text-xs outline-none transition ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-500 focus:border-blue-600'
                    : 'bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-400 focus:border-blue-500'
                }`}
              />
            </div>
          </div>

          {/* Message Body */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="feedback-message"
                className={`font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}
              >
                {t.feedback_message_label} <span className="text-red-500" aria-hidden="true">*</span>
              </label>
              <span className={`text-[11px] font-mono ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                {message.length} / {MAX_FEEDBACK_MESSAGE_LENGTH}
              </span>
            </div>
            <textarea
              id="feedback-message"
              required
              rows={5}
              maxLength={MAX_FEEDBACK_MESSAGE_LENGTH}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t.feedback_message_placeholder}
              className={`w-full px-3 py-2.5 rounded-xl border text-xs outline-none transition resize-y min-h-[110px] ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-500 focus:border-blue-600'
                  : 'bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-400 focus:border-blue-500'
              }`}
            />
          </div>

          {/* Optional Return Contact */}
          <div>
            <label
              htmlFor="feedback-contact"
              className={`block font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}
            >
              {t.feedback_contact_label}
            </label>
            <input
              id="feedback-contact"
              type="text"
              maxLength={160}
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder={t.feedback_contact_placeholder}
              className={`w-full px-3 py-2 rounded-lg border text-xs outline-none transition ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-500 focus:border-blue-600'
                  : 'bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-400 focus:border-blue-500'
              }`}
            />
          </div>

          {/* App Version & Device Metadata */}
          <div className={`font-mono text-[11px] pt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
            v{APP_VERSION} ({releaseVersion}) · {deviceType}
          </div>

          {/* Success Banner */}
          {successMsg && (
            <div
              role="status"
              aria-live="polite"
              className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center gap-2 text-xs"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Error Banner with Optional Mailto Fallback */}
          {errorCode && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 space-y-2 text-xs"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <span className="font-semibold">{t.feedback_error_prefix} </span>
                  <code className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-red-500/15">
                    {errorCode}
                  </code>
                </div>
              </div>
              <div>
                <a
                  href={buildMailtoHref()}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold text-[11px] transition ${
                    isLight
                      ? 'bg-white border-red-300 text-red-700 hover:bg-red-50'
                      : 'bg-slate-900 border-red-500/40 text-red-300 hover:bg-red-950/50'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.feedback_open_email_btn}</span>
                </a>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition ${
                isLight
                  ? 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
                  : 'border-slate-600 hover:bg-slate-700 text-slate-300'
              }`}
            >
              {t.close}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition shadow-xs disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>{t.feedback_submitting}</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.feedback_submit_btn}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
