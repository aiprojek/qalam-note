import React, { useState, useEffect, useId, useMemo } from 'react';
import {
  AlertTriangle,
  X,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Mail,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { getT } from '../../utils/i18n';
import {
  buildErrorDiagnosticPayload,
  type CapturedErrorReport,
} from '../../services/errorRecorder';
import {
  submitFeedback,
  detectDeviceType,
  getAppReleaseVersion,
} from '../../services/telemetryService';
import { APP_VERSION, SUPPORT_EMAIL } from '../../constants/version';

interface ErrorReportModalProps {
  report: CapturedErrorReport | null;
  onClose: () => void;
  onReloadApp?: () => void;
  onSuccessToast?: (message: string) => void;
  language?: AppLanguage;
  theme?: string;
}

export const ErrorReportModal: React.FC<ErrorReportModalProps> = ({
  report,
  onClose,
  onReloadApp,
  onSuccessToast,
  language = 'id',
  theme = 'qalam-dark',
}) => {
  const isOpen = Boolean(report);
  const t = getT(language);
  const headingId = useId();
  const stackToggleId = useId();
  const noteInputId = useId();
  const contactInputId = useId();
  const includeStackId = useId();
  const includeBreadcrumbsId = useId();
  const consentCheckboxId = useId();

  const isLight =
    theme === 'qalam-light' ||
    theme === 'light' ||
    theme === 'joplin-light' ||
    (typeof document !== 'undefined' && document.documentElement.classList.contains('light'));

  const [showTrace, setShowTrace] = useState(false);
  const [includeStack, setIncludeStack] = useState(true);
  const [includeBreadcrumbs, setIncludeBreadcrumbs] = useState(true);
  const [userNote, setUserNote] = useState('');
  const [contact, setContact] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentWarning, setConsentWarning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const modalRef = useFocusTrap<HTMLDivElement>(isOpen, onClose);

  const deviceType = useMemo(() => detectDeviceType(), []);
  const releaseVersion = useMemo(() => getAppReleaseVersion(), []);

  useEffect(() => {
    if (report?.id) {
      setShowTrace(false);
      setIncludeStack(true);
      setIncludeBreadcrumbs(true);
      setUserNote('');
      setConsentChecked(false);
      setConsentWarning(false);
      setSuccessMsg(null);
      setErrorCode(null);
      setCopied(false);
    }
  }, [report?.id]);

  if (!report) return null;

  const diagnosticPayload = buildErrorDiagnosticPayload({
    report,
    includeStack,
    includeBreadcrumbs,
    userNote,
  });

  const formattedTime = new Date(report.timestamp).toLocaleTimeString(
    language === 'id' ? 'id-ID' : 'en-US',
    { hour: '2-digit', minute: '2-digit', second: '2-digit' }
  );

  const technicalTrace = report.componentStack || report.stack;

  const handleCopyDetails = async () => {
    try {
      const fullCopy = [
        `Qalam Note Error Report (v${APP_VERSION} / ${releaseVersion})`,
        `Device: ${deviceType}`,
        `Time: ${new Date(report.timestamp).toISOString()}`,
        '',
        diagnosticPayload,
      ].join('\n');
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullCopy);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const buildMailtoHref = () => {
    const subject = `[Qalam Note Error] ${report.name}: ${report.message.slice(0, 60)}`;
    const mailBody = [
      diagnosticPayload,
      '',
      '---',
      `Version: v${APP_VERSION} (${releaseVersion})`,
      `Device: ${deviceType}`,
      contact.trim() ? `Contact: ${contact.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    return `mailto:${encodeURIComponent(SUPPORT_EMAIL)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(mailBody)}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorCode(null);
    setSuccessMsg(null);

    if (!consentChecked) {
      setConsentWarning(true);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await submitFeedback({
        category: 'Bug',
        subject: `AutoError: ${report.name} (${report.source})`.slice(0, 100),
        message: diagnosticPayload,
        contact,
      });

      if (result.ok) {
        setSuccessMsg(t.error_report_success);
        if (onSuccessToast) {
          onSuccessToast(t.error_report_success);
        }
      } else {
        setErrorCode(result.errorCode || 'unknown_error');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const timelineEvents = report.breadcrumbs.slice(-12);

  return (
    <div
      className={`fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs select-none ${
        isLight ? 'bg-slate-900/55' : 'bg-black/80'
      }`}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className={`border rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] transition-colors ${
          isLight
            ? 'bg-white border-slate-300 text-slate-900'
            : 'bg-[#1e293b] border-slate-700/90 text-slate-100'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-5 py-3.5 border-b shrink-0 ${
            isLight
              ? 'bg-red-50/70 border-slate-200 text-slate-900'
              : 'bg-[#162032] border-slate-700/80 text-slate-100'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                isLight ? 'bg-red-100 text-red-700' : 'bg-red-500/15 text-red-400'
              }`}
            >
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id={headingId} className="text-sm font-bold leading-tight">
                {t.error_report_title}
              </h2>
              <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                {t.error_report_subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className={`p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg transition shrink-0 ${
              isLight
                ? 'hover:bg-slate-200 text-slate-700'
                : 'hover:bg-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Inspection & Consent Form */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {report.isFatalRender && (
            <div
              role="alert"
              className={`p-3 rounded-xl border text-xs leading-relaxed ${
                isLight
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-amber-950/30 border-amber-700/50 text-amber-200'
              }`}
            >
              {t.error_report_fatal_banner}
            </div>
          )}

          {/* Section 1: Captured Error Summary */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={`font-semibold ${isLight ? 'text-slate-800' : 'text-slate-100'}`}>
                {t.error_report_error_label}
              </span>
              <div className={`flex items-center gap-2 text-[11px] font-mono tabular-nums ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                <span>{t.error_report_source_label}: {report.source}</span>
                <span aria-hidden="true">·</span>
                <span>{t.error_report_time_label}: {formattedTime}</span>
                {report.occurrences > 1 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{report.occurrences}x {t.error_report_occurrences}</span>
                  </>
                )}
              </div>
            </div>

            <div
              className={`p-3 rounded-xl border font-mono text-xs break-words space-y-1.5 ${
                isLight
                  ? 'bg-slate-50 border-slate-300 text-red-800'
                  : 'bg-slate-900/90 border-slate-700 text-red-300'
              }`}
            >
              <div className="font-bold">
                {report.name}: {report.message}
              </div>

              {technicalTrace && (
                <div className={`pt-1.5 border-t ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
                  <button
                    id={stackToggleId}
                    type="button"
                    aria-expanded={showTrace}
                    onClick={() => setShowTrace((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 font-sans text-[11px] font-semibold transition ${
                      isLight ? 'text-slate-700 hover:text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {showTrace ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{t.error_report_trace_toggle}</span>
                  </button>
                  {showTrace && (
                    <pre
                      className={`mt-2 p-2.5 rounded-lg text-[11px] leading-relaxed overflow-x-auto max-h-40 whitespace-pre-wrap ${
                        isLight
                          ? 'bg-white border border-slate-200 text-slate-800'
                          : 'bg-black/35 border border-slate-800 text-slate-200'
                      }`}
                    >
                      {technicalTrace}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Previous Session Events (Breadcrumbs) */}
          <div className={`pt-3 border-t space-y-2 ${isLight ? 'border-slate-200' : 'border-slate-700/80'}`}>
            <div className="flex items-center gap-1.5 font-semibold">
              <Clock className="w-3.5 h-3.5 text-blue-500 shrink-0" aria-hidden="true" />
              <span>{t.error_report_breadcrumbs_label}</span>
            </div>

            {timelineEvents.length === 0 ? (
              <p className={`text-xs italic ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                {t.error_report_breadcrumbs_empty}
              </p>
            ) : (
              <ol
                className={`max-h-40 overflow-y-auto rounded-xl border divide-y text-[11px] ${
                  isLight
                    ? 'bg-slate-50 border-slate-200 divide-slate-200 text-slate-800'
                    : 'bg-slate-900/70 border-slate-700/80 divide-slate-800 text-slate-200'
                }`}
              >
                {timelineEvents.map((entry, idx) => (
                  <li key={`${entry.timestamp}-${idx}`} className="px-3 py-1.5 flex items-baseline gap-2.5">
                    <span className={`font-mono tabular-nums shrink-0 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      {entry.timeLabel}
                    </span>
                    <span className={`font-semibold uppercase text-[10px] shrink-0 ${
                      entry.category === 'error'
                        ? isLight ? 'text-red-700' : 'text-red-400'
                        : isLight ? 'text-blue-700' : 'text-blue-400'
                    }`}>
                      {entry.category}
                    </span>
                    <span className="break-words min-w-0 flex-1">{entry.message}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* Section 3: Data Inclusion Toggles & Optional Context */}
          <div className={`pt-3 border-t space-y-3 ${isLight ? 'border-slate-200' : 'border-slate-700/80'}`}>
            <div className="space-y-2">
              <label
                htmlFor={includeStackId}
                className="flex items-center gap-2.5 cursor-pointer select-none"
              >
                <input
                  id={includeStackId}
                  type="checkbox"
                  checked={includeStack}
                  onChange={(e) => setIncludeStack(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-500 text-blue-600 focus:ring-blue-500"
                />
                <span>{t.error_report_include_stack}</span>
              </label>

              <label
                htmlFor={includeBreadcrumbsId}
                className="flex items-center gap-2.5 cursor-pointer select-none"
              >
                <input
                  id={includeBreadcrumbsId}
                  type="checkbox"
                  checked={includeBreadcrumbs}
                  onChange={(e) => setIncludeBreadcrumbs(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-500 text-blue-600 focus:ring-blue-500"
                />
                <span>{t.error_report_include_breadcrumbs}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor={noteInputId}
                  className={`block font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}
                >
                  {t.error_report_note_label}
                </label>
                <textarea
                  id={noteInputId}
                  rows={2}
                  maxLength={260}
                  value={userNote}
                  onChange={(e) => setUserNote(e.target.value)}
                  placeholder={t.error_report_note_placeholder}
                  className={`w-full px-3 py-2 rounded-lg border text-xs outline-none transition resize-y ${
                    isLight
                      ? 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-500 focus:border-blue-600'
                      : 'bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-400 focus:border-blue-500'
                  }`}
                />
              </div>

              <div>
                <label
                  htmlFor={contactInputId}
                  className={`block font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}
                >
                  {t.error_report_contact_label}
                </label>
                <input
                  id={contactInputId}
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
                <p className={`mt-1.5 font-mono text-[10.5px] ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  v{APP_VERSION} ({releaseVersion}) · {deviceType}
                </p>
              </div>
            </div>
          </div>

          {/* Privacy Guarantee & Explicit User Consent */}
          <div
            className={`p-3 rounded-xl border space-y-2.5 text-xs ${
              isLight
                ? 'bg-slate-50 border-slate-200 text-slate-800'
                : 'bg-slate-900/60 border-slate-700/80 text-slate-200'
            }`}
          >
            <div className="flex items-start gap-2 text-[11px]">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{t.error_report_privacy_note}</span>
            </div>

            <label
              htmlFor={consentCheckboxId}
              className="flex items-start gap-2.5 cursor-pointer select-none font-medium"
            >
              <input
                id={consentCheckboxId}
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => {
                  setConsentChecked(e.target.checked);
                  if (e.target.checked) setConsentWarning(false);
                }}
                className="w-4 h-4 mt-0.5 rounded border-slate-500 text-blue-600 focus:ring-blue-500 shrink-0"
              />
              <span>{t.error_report_consent_checkbox}</span>
            </label>

            {consentWarning && !consentChecked && (
              <p role="alert" className={`text-[11px] font-medium ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>
                {t.error_report_consent_required}
              </p>
            )}
          </div>

          {/* Status Banners */}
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

          {/* Footer Actions */}
          <div className={`pt-3 border-t flex items-center justify-between gap-2 flex-wrap ${isLight ? 'border-slate-200' : 'border-slate-700/80'}`}>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyDetails}
                className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border text-xs font-medium transition ${
                  isLight
                    ? 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
                    : 'border-slate-600 hover:bg-slate-700 text-slate-200'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    <span>{t.error_report_copied}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.error_report_copy_btn}</span>
                  </>
                )}
              </button>

              {report.isFatalRender && onReloadApp && (
                <button
                  type="button"
                  onClick={onReloadApp}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border text-xs font-semibold transition ${
                    isLight
                      ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900'
                      : 'border-amber-600/50 bg-amber-950/40 hover:bg-amber-900/50 text-amber-200'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.error_report_reload_btn}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className={`px-3.5 py-2 min-h-[40px] rounded-lg border text-xs font-semibold transition ${
                  isLight
                    ? 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
                    : 'border-slate-600 hover:bg-slate-700 text-slate-200'
                }`}
              >
                {t.error_report_ignore_btn}
              </button>
              <button
                type="submit"
                disabled={isSubmitting || Boolean(successMsg)}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition shadow-xs disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>{t.error_report_sending}</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.error_report_send_btn}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
