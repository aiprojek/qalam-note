/**
 * Self-Recording Flight Recorder & Error Capture Service for Qalam Note
 *
 * Privacy-by-Design:
 * - Captures recent non-sensitive app actions (breadcrumbs) and runtime errors
 *   purely in memory (ring buffer).
 * - Never records note titles, note bodies, tags, passwords, passphrases, or tokens.
 * - Sanitizes URLs, tokens, ciphertexts, emails, and query strings before surfacing
 *   anything to the Error Report consent modal.
 */

import { MAX_FEEDBACK_MESSAGE_LENGTH } from './telemetryService';

export type BreadcrumbCategory =
  | 'ui'
  | 'navigation'
  | 'sync'
  | 'network'
  | 'console'
  | 'lifecycle'
  | 'error';

export interface BreadcrumbEntry {
  timestamp: number;
  timeLabel: string;
  category: BreadcrumbCategory;
  message: string;
}

export type ErrorSource =
  | 'window_error'
  | 'unhandled_rejection'
  | 'react_boundary'
  | 'app_capture';

export interface CapturedErrorReport {
  id: string;
  timestamp: number;
  source: ErrorSource;
  name: string;
  message: string;
  stack?: string;
  componentStack?: string;
  urlPath?: string;
  breadcrumbs: BreadcrumbEntry[];
  occurrences: number;
  isFatalRender?: boolean;
}

const MAX_BREADCRUMBS = 25;
const DEDUP_WINDOW_MS = 15000;

let breadcrumbBuffer: BreadcrumbEntry[] = [];
let pendingReport: CapturedErrorReport | null = null;
let listeners: Array<(report: CapturedErrorReport | null) => void> = [];
let lastSignature = '';
let lastSignatureTime = 0;

let isInstalled = false;
let cleanupFns: Array<() => void> = [];

function formatTimeLabel(ts: number): string {
  try {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  } catch {
    return '00:00:00';
  }
}

export function sanitizeDiagnosticText(input: unknown, maxLen: number = 800): string {
  let raw = '';
  if (input instanceof Error) {
    raw = input.message || input.name || 'Error';
  } else if (typeof input === 'string') {
    raw = input;
  } else if (input != null) {
    try {
      raw = JSON.stringify(input);
    } catch {
      raw = String(input);
    }
  }

  let cleaned = raw
    // Data URLs (images/audio/attachments)
    .replace(/data:[a-zA-Z0-9/+.-]+;base64,[A-Za-z0-9+/=]+/gi, '[REDACTED_DATA_URL]')
    // Pairing codes
    .replace(/QLMSYNC\d*_[A-Za-z0-9+/=_.-]+/g, '[REDACTED_PAIRING_CODE]')
    // Bearer / Basic auth headers
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [REDACTED]')
    // Sensitive URL query/hash params (?k=, #w=, token=, password=, etc.)
    .replace(
      /([?#&](?:k|w|token|access_token|refresh_token|secret|password|pwd|auth|key|code)=)[^&\s#]+/gi,
      '$1[REDACTED]'
    )
    // Key-value secrets in strings/JSON
    .replace(
      /((?:password|passphrase|secret|token|ciphertext|cipher|privateKey|apiKey)["':\s=]+)(?:"[^"]*"|'[^']*'|[^\s"',}]+)/gi,
      '$1[REDACTED]'
    )
    // Email addresses
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED_EMAIL]')
    // Collapse whitespace
    .replace(/\s+\n/g, '\n')
    .trim();

  if (cleaned.length > maxLen) {
    cleaned = `${cleaned.slice(0, Math.max(0, maxLen - 3))}...`;
  }
  return cleaned;
}

function sanitizeStack(stack: unknown, maxLines: number = 8): string | undefined {
  if (typeof stack !== 'string' || !stack.trim()) return undefined;
  const lines = stack
    .split('\n')
    .map((line) => sanitizeDiagnosticText(line, 220))
    .filter(Boolean)
    .slice(0, maxLines);
  return lines.length > 0 ? lines.join('\n') : undefined;
}

function sanitizeSafePathname(): string {
  if (typeof window === 'undefined' || !window.location) return '/';
  return window.location.pathname || '/';
}

export function recordBreadcrumb(category: BreadcrumbCategory, message: string): void {
  const cleanMsg = sanitizeDiagnosticText(message, 160);
  if (!cleanMsg) return;

  const ts = Date.now();
  const entry: BreadcrumbEntry = {
    timestamp: ts,
    timeLabel: formatTimeLabel(ts),
    category,
    message: cleanMsg,
  };

  breadcrumbBuffer.push(entry);
  if (breadcrumbBuffer.length > MAX_BREADCRUMBS) {
    breadcrumbBuffer = breadcrumbBuffer.slice(breadcrumbBuffer.length - MAX_BREADCRUMBS);
  }
}

export function getBreadcrumbs(): BreadcrumbEntry[] {
  return [...breadcrumbBuffer];
}

function isBenignError(message: string, source: ErrorSource): boolean {
  const lower = message.toLowerCase();
  if (
    lower.includes('resizeobserver loop limit exceeded') ||
    lower.includes('resizeobserver loop completed with undelivered notifications')
  ) {
    return true;
  }
  if (source === 'window_error' && lower === 'script error.') {
    return true;
  }
  if (lower.includes('aborterror') || lower.includes('the user aborted a request')) {
    return true;
  }
  return false;
}

function notifyListeners(): void {
  for (const cb of listeners) {
    try {
      cb(pendingReport);
    } catch {
      // Never throw from notification loop
    }
  }
}

export function subscribeToCapturedErrors(
  listener: (report: CapturedErrorReport | null) => void
): () => void {
  listeners.push(listener);
  if (pendingReport) {
    try {
      listener(pendingReport);
    } catch {
      // Ignore subscriber init error
    }
  }
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

export function dismissCapturedError(): void {
  pendingReport = null;
  notifyListeners();
}

export function getPendingErrorReport(): CapturedErrorReport | null {
  return pendingReport;
}

export function captureAppError(
  error: unknown,
  options?: {
    source?: ErrorSource;
    componentStack?: string;
    isFatalRender?: boolean;
  }
): CapturedErrorReport | null {
  const source: ErrorSource = options?.source || 'app_capture';
  let name = 'Error';
  let message = 'Unknown application error';
  let stack: string | undefined;

  if (error instanceof Error) {
    name = sanitizeDiagnosticText(error.name || 'Error', 60) || 'Error';
    message = sanitizeDiagnosticText(error.message || error.name || 'Unknown error', 400);
    stack = sanitizeStack(error.stack);
  } else if (typeof error === 'string') {
    message = sanitizeDiagnosticText(error, 400) || 'Unknown error';
  } else if (error && typeof error === 'object') {
    const anyErr = error as Record<string, unknown>;
    if (typeof anyErr.name === 'string') {
      name = sanitizeDiagnosticText(anyErr.name, 60) || 'Error';
    }
    if (typeof anyErr.message === 'string') {
      message = sanitizeDiagnosticText(anyErr.message, 400);
    } else {
      message = sanitizeDiagnosticText(anyErr, 400);
    }
    if (typeof anyErr.stack === 'string') {
      stack = sanitizeStack(anyErr.stack);
    }
  }

  if (isBenignError(message, source)) {
    return null;
  }

  const signature = `${source}:${name}:${message}`;
  const now = Date.now();

  if (
    pendingReport &&
    `${pendingReport.source}:${pendingReport.name}:${pendingReport.message}` === signature
  ) {
    pendingReport = {
      ...pendingReport,
      occurrences: pendingReport.occurrences + 1,
      timestamp: now,
    };
    notifyListeners();
    return pendingReport;
  }

  // Cooldown for repeated identical errors right after user closes modal
  if (signature === lastSignature && now - lastSignatureTime < DEDUP_WINDOW_MS) {
    return null;
  }

  lastSignature = signature;
  lastSignatureTime = now;

  recordBreadcrumb('error', `${name}: ${message}`);

  const report: CapturedErrorReport = {
    id: `err-${now}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now,
    source,
    name,
    message,
    stack,
    componentStack: sanitizeStack(options?.componentStack, 8),
    urlPath: sanitizeSafePathname(),
    breadcrumbs: getBreadcrumbs(),
    occurrences: 1,
    isFatalRender: Boolean(options?.isFatalRender),
  };

  pendingReport = report;
  notifyListeners();
  return report;
}

function describeSafeDomTarget(target: EventTarget | null): string | null {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) {
    return null;
  }

  // Strictly avoid reading text from editor surfaces or dynamic note/folder/tag items
  if (
    target.closest(
      '[role="textbox"], [contenteditable="true"], .ProseMirror, .qalam-editor-surface, textarea'
    )
  ) {
    return 'Interacted inside note editor';
  }

  if (target.closest('[role="listitem"], [role="treeitem"]')) {
    const roleEl = target.closest('[role="listitem"], [role="treeitem"]');
    const isTree = roleEl?.getAttribute('role') === 'treeitem';
    return isTree ? 'Selected item in sidebar tree' : 'Selected note in list';
  }

  const control = target.closest('button, a, [role="menuitem"], [role="tab"], select, input');
  if (!control) return null;

  const tag = control.tagName.toLowerCase();
  if (tag === 'input') {
    const inputEl = control as HTMLInputElement;
    if (inputEl.type === 'checkbox' || inputEl.type === 'radio') {
      return `Toggled ${inputEl.type}`;
    }
    return `Focused ${inputEl.type || 'text'} input`;
  }

  const dataAction = control.getAttribute('data-action') || control.getAttribute('data-command');
  if (dataAction) {
    return `Clicked ${tag} (${sanitizeDiagnosticText(dataAction, 40)})`;
  }

  const rawLabel =
    control.getAttribute('aria-label') ||
    control.getAttribute('title') ||
    control.textContent ||
    '';
  // Strip any dynamic suffix after ": " just in case a menu item includes entity context
  const baseLabel = rawLabel.split(':')[0].trim();
  const safeLabel = sanitizeDiagnosticText(baseLabel, 48);
  return safeLabel ? `Clicked ${tag}: ${safeLabel}` : `Clicked ${tag}`;
}

export function installGlobalErrorRecorder(): void {
  if (isInstalled || typeof window === 'undefined') return;
  isInstalled = true;

  recordBreadcrumb('lifecycle', 'App session recorder initialized');

  const handleWindowError = (event: ErrorEvent) => {
    const err = event.error || new Error(event.message || 'Uncaught window error');
    captureAppError(err, { source: 'window_error' });
  };

  const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    captureAppError(event.reason ?? 'Unhandled promise rejection', {
      source: 'unhandled_rejection',
    });
  };

  const handleDocumentClick = (event: MouseEvent) => {
    try {
      const desc = describeSafeDomTarget(event.target);
      if (desc) {
        recordBreadcrumb('ui', desc);
      }
    } catch {
      // Ignore DOM inspection edge cases
    }
  };

  const handleOnline = () => recordBreadcrumb('lifecycle', 'Network became online');
  const handleOffline = () => recordBreadcrumb('lifecycle', 'Network went offline');
  const handleVisibility = () => {
    if (typeof document !== 'undefined') {
      recordBreadcrumb('lifecycle', `Visibility: ${document.visibilityState}`);
    }
  };

  window.addEventListener('error', handleWindowError);
  window.addEventListener('unhandledrejection', handleUnhandledRejection);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  document.addEventListener('click', handleDocumentClick, true);
  document.addEventListener('visibilitychange', handleVisibility);

  // Safe fetch wrapper (logs only method + pathname + HTTP status, skips telemetry endpoint)
  let fetchPatched = false;
  let ownFetchDescriptor: PropertyDescriptor | undefined;
  let wrappedFetch: typeof window.fetch | null = null;
  if (typeof window.fetch === 'function') {
    try {
      ownFetchDescriptor = Object.getOwnPropertyDescriptor(window, 'fetch');
      const canPatchFetch = !ownFetchDescriptor || ownFetchDescriptor.configurable || ownFetchDescriptor.writable;
      if (canPatchFetch) {
        const originalFetch = window.fetch.bind(window);
        wrappedFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
          const started = Date.now();
          let method = (init?.method || 'GET').toUpperCase();
          let urlStr = '';
          if (typeof input === 'string') {
            urlStr = input;
          } else if (input instanceof URL) {
            urlStr = input.toString();
          } else if (input && typeof input === 'object' && 'url' in input) {
            urlStr = String(input.url);
            if (!init?.method && input.method) {
              method = String(input.method).toUpperCase();
            }
          }

          let safePath = '/';
          try {
            const parsed = new URL(urlStr, window.location.origin);
            safePath = `${parsed.host === window.location.host ? '' : parsed.host}${parsed.pathname}`;
          } catch {
            safePath = sanitizeDiagnosticText(urlStr.split('?')[0], 64);
          }

          const skipBreadcrumb = safePath.includes('/api/register');

          try {
            const res = await originalFetch(input, init);
            if (!skipBreadcrumb) {
              recordBreadcrumb(
                'network',
                `${method} ${safePath} -> ${res.status} (${Date.now() - started}ms)`
              );
            }
            return res;
          } catch (err) {
            if (!skipBreadcrumb) {
              recordBreadcrumb(
                'network',
                `${method} ${safePath} -> FAILED (${Date.now() - started}ms)`
              );
            }
            throw err;
          }
        };

        if (ownFetchDescriptor && !ownFetchDescriptor.configurable && ownFetchDescriptor.writable) {
          window.fetch = wrappedFetch;
        } else {
          Object.defineProperty(window, 'fetch', {
            value: wrappedFetch,
            writable: true,
            configurable: true,
            enumerable: ownFetchDescriptor ? Boolean(ownFetchDescriptor.enumerable) : true,
          });
        }
        fetchPatched = true;
      }
    } catch {
      fetchPatched = false;
    }
  }

  // Safe console.error breadcrumb capture (never triggers modal automatically)
  const originalConsoleError = console.error;
  let consolePatched = false;
  try {
    console.error = (...args: unknown[]) => {
      try {
        const summary = args
          .map((arg) => sanitizeDiagnosticText(arg, 100))
          .filter(Boolean)
          .join(' ');
        if (summary) {
          recordBreadcrumb('console', `console.error: ${sanitizeDiagnosticText(summary, 140)}`);
        }
      } catch {
        // Ignore
      }
      originalConsoleError.apply(console, args);
    };
    consolePatched = true;
  } catch {
    consolePatched = false;
  }

  cleanupFns = [
    () => window.removeEventListener('error', handleWindowError),
    () => window.removeEventListener('unhandledrejection', handleUnhandledRejection),
    () => window.removeEventListener('online', handleOnline),
    () => window.removeEventListener('offline', handleOffline),
    () => document.removeEventListener('click', handleDocumentClick, true),
    () => document.removeEventListener('visibilitychange', handleVisibility),
    () => {
      if (!fetchPatched) return;
      try {
        if (!ownFetchDescriptor) {
          delete (window as any).fetch;
        } else if (ownFetchDescriptor.configurable) {
          Object.defineProperty(window, 'fetch', ownFetchDescriptor);
        } else if (ownFetchDescriptor.writable && 'value' in ownFetchDescriptor) {
          window.fetch = ownFetchDescriptor.value;
        }
      } catch {
        // Ignore non-restorable descriptor
      }
    },
    () => {
      if (!consolePatched) return;
      try {
        console.error = originalConsoleError;
      } catch {
        // Ignore
      }
    },
  ];
}

export function buildErrorDiagnosticPayload(params: {
  report: CapturedErrorReport;
  includeStack: boolean;
  includeBreadcrumbs: boolean;
  userNote?: string;
}): string {
  const { report, includeStack, includeBreadcrumbs, userNote } = params;
  const parts: string[] = [];

  parts.push(`[${report.source}] ${report.name}: ${report.message}`);
  if (report.occurrences > 1) {
    parts.push(`Occurrences: ${report.occurrences}`);
  }
  if (userNote && userNote.trim()) {
    parts.push(`User Note: ${sanitizeDiagnosticText(userNote, 260)}`);
  }

  if (includeBreadcrumbs && report.breadcrumbs.length > 0) {
    const recent = report.breadcrumbs
      .slice(-10)
      .map((b) => `${b.timeLabel} [${b.category}] ${b.message}`)
      .join('\n');
    parts.push(`--- Recent Events ---\n${recent}`);
  }

  if (includeStack) {
    const trace = report.componentStack || report.stack;
    if (trace) {
      parts.push(`--- Trace ---\n${trace}`);
    }
  }

  const combined = parts.join('\n\n');
  if (combined.length <= MAX_FEEDBACK_MESSAGE_LENGTH) {
    return combined;
  }

  // Reserve room cleanly so total fits within MAX_FEEDBACK_MESSAGE_LENGTH
  return `${combined.slice(0, MAX_FEEDBACK_MESSAGE_LENGTH - 18)}\n...[truncated]`;
}

export function _resetErrorRecorderForTests(): void {
  for (const fn of cleanupFns) {
    try {
      fn();
    } catch {
      // Ignore cleanup errors
    }
  }
  cleanupFns = [];
  isInstalled = false;
  breadcrumbBuffer = [];
  pendingReport = null;
  listeners = [];
  lastSignature = '';
  lastSignatureTime = 0;
}
