// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  sanitizeDiagnosticText,
  recordBreadcrumb,
  getBreadcrumbs,
  captureAppError,
  subscribeToCapturedErrors,
  dismissCapturedError,
  installGlobalErrorRecorder,
  buildErrorDiagnosticPayload,
  _resetErrorRecorderForTests,
} from '../src/services/errorRecorder';
import { MAX_FEEDBACK_MESSAGE_LENGTH } from '../src/services/telemetryService';

describe('Self-Recording Error & Breadcrumb Recorder', () => {
  beforeEach(() => {
    _resetErrorRecorderForTests();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    _resetErrorRecorderForTests();
  });

  it('redacts sensitive tokens, pairing codes, emails, and data URLs', () => {
    const raw =
      'Failed fetch https://example.com/?k=secret123#w=xyz with Bearer eyJhbGciOi.Token123 contact admin@example.com QLMSYNC2_ABCDEF123 data:image/png;base64,AAAA1111==';
    const sanitized = sanitizeDiagnosticText(raw);

    expect(sanitized).not.toContain('secret123');
    expect(sanitized).not.toContain('eyJhbGciOi.Token123');
    expect(sanitized).not.toContain('admin@example.com');
    expect(sanitized).not.toContain('QLMSYNC2_ABCDEF123');
    expect(sanitized).not.toContain('AAAA1111==');
    expect(sanitized).toContain('[REDACTED]');
    expect(sanitized).toContain('[REDACTED_EMAIL]');
    expect(sanitized).toContain('[REDACTED_PAIRING_CODE]');
    expect(sanitized).toContain('[REDACTED_DATA_URL]');
  });

  it('records bounded ring buffer of prior breadcrumbs and attaches them to captured errors', () => {
    for (let i = 1; i <= 30; i++) {
      recordBreadcrumb('ui', `Action ${i}`);
    }

    const crumbs = getBreadcrumbs();
    expect(crumbs.length).toBe(25);
    expect(crumbs[0].message).toBe('Action 6');
    expect(crumbs[crumbs.length - 1].message).toBe('Action 30');

    const listener = vi.fn();
    const unsubscribe = subscribeToCapturedErrors(listener);

    const report = captureAppError(new TypeError('Cannot read x of undefined'), {
      source: 'window_error',
    });

    expect(report).not.toBeNull();
    expect(report!.name).toBe('TypeError');
    expect(report!.breadcrumbs.length).toBe(25);
    expect(report!.breadcrumbs[report!.breadcrumbs.length - 1].category).toBe('error');
    expect(listener).toHaveBeenCalledWith(report);

    dismissCapturedError();
    expect(listener).toHaveBeenLastCalledWith(null);
    unsubscribe();
  });

  it('ignores benign ResizeObserver warnings and deduplicates repeated active errors', () => {
    expect(
      captureAppError(new Error('ResizeObserver loop completed with undelivered notifications.'), {
        source: 'window_error',
      })
    ).toBeNull();

    const first = captureAppError(new Error('Boom!'), { source: 'app_capture' });
    const second = captureAppError(new Error('Boom!'), { source: 'app_capture' });
    expect(first?.occurrences).toBe(1);
    expect(second?.occurrences).toBe(2);
  });

  it('captures global DOM click breadcrumbs without exposing editor or note item text', () => {
    installGlobalErrorRecorder();

    const editor = document.createElement('div');
    editor.setAttribute('role', 'textbox');
    editor.textContent = 'Super secret diary entry';
    document.body.appendChild(editor);
    editor.click();

    const listItem = document.createElement('div');
    listItem.setAttribute('role', 'listitem');
    listItem.textContent = 'Private Password List';
    document.body.appendChild(listItem);
    listItem.click();

    const safeButton = document.createElement('button');
    safeButton.setAttribute('aria-label', 'Export PDF');
    document.body.appendChild(safeButton);
    safeButton.click();

    const messages = getBreadcrumbs().map((b) => b.message);
    expect(messages.some((m) => m.includes('Super secret diary entry'))).toBe(false);
    expect(messages.some((m) => m.includes('Private Password List'))).toBe(false);
    expect(messages).toContain('Interacted inside note editor');
    expect(messages).toContain('Selected note in list');
    expect(messages).toContain('Clicked button: Export PDF');

    editor.remove();
    listItem.remove();
    safeButton.remove();
  });

  it('builds compact diagnostic payload within backend message size limits', () => {
    for (let i = 0; i < 15; i++) {
      recordBreadcrumb('navigation', `Step ${i} `.repeat(10));
    }
    const report = captureAppError(new Error('Unexpected failure'), {
      source: 'unhandled_rejection',
    })!;

    const fullPayload = buildErrorDiagnosticPayload({
      report,
      includeStack: true,
      includeBreadcrumbs: true,
      userNote: 'Clicked export right before this',
    });
    expect(fullPayload.length).toBeLessThanOrEqual(MAX_FEEDBACK_MESSAGE_LENGTH);
    expect(fullPayload).toContain('Unexpected failure');
    expect(fullPayload).toContain('Clicked export right before this');

    const minimalPayload = buildErrorDiagnosticPayload({
      report,
      includeStack: false,
      includeBreadcrumbs: false,
    });
    expect(minimalPayload).not.toContain('Recent Events');
  });

  it('handles getter-only window.fetch descriptors gracefully without throwing', () => {
    const origDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
    const mockFetch = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      get: () => mockFetch,
    });

    try {
      expect(() => installGlobalErrorRecorder()).not.toThrow();
      expect(() => _resetErrorRecorderForTests()).not.toThrow();
    } finally {
      if (origDesc) {
        Object.defineProperty(window, 'fetch', origDesc);
      } else {
        delete (window as any).fetch;
      }
    }
  });
});
