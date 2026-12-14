// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getTelemetryEndpoint,
  detectDeviceType,
  detectRuntimeEnvironment,
  getOrCreateDeviceId,
  getLocalDateYYYYMMDD,
  sendAppOpenPing,
  submitFeedback,
  MAX_FEEDBACK_MESSAGE_LENGTH,
  _resetTelemetrySessionForTests,
} from '../src/services/telemetryService';

const originalFetch = globalThis.fetch;
const originalOnLineDescriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
const originalUserAgentDescriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'userAgent');
const originalMatchMedia = window.matchMedia;

describe('Telemetry & Feedback Service', () => {
  beforeEach(() => {
    _resetTelemetrySessionForTests();
    localStorage.clear();
    vi.restoreAllMocks();
    Object.defineProperty(Navigator.prototype, 'onLine', {
      configurable: true,
      get: () => true,
    });
    delete (window as any).Capacitor;
    delete (window as any).__TAURI__;
    delete (window as any).__TAURI_INTERNALS__;
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
    window.matchMedia = originalMatchMedia;
    if (originalOnLineDescriptor) {
      Object.defineProperty(Navigator.prototype, 'onLine', originalOnLineDescriptor);
    }
    if (originalUserAgentDescriptor) {
      Object.defineProperty(Navigator.prototype, 'userAgent', originalUserAgentDescriptor);
    }
    delete (window as any).Capacitor;
    delete (window as any).__TAURI__;
    delete (window as any).__TAURI_INTERNALS__;
  });

  it('reuses a stable anonymous UUID in localStorage', () => {
    const first = getOrCreateDeviceId();
    const second = getOrCreateDeviceId();
    expect(first).toBeTruthy();
    expect(first).toBe(second);
    expect(localStorage.getItem('qalam_device_id')).toBe(first);
  });

  it('resolves endpoint override from localStorage or falls back to /api/register on web', () => {
    expect(getTelemetryEndpoint()).toBe('/api/register');

    localStorage.setItem('qalam_cf_endpoint', 'https://custom.worker.dev/register');
    expect(getTelemetryEndpoint()).toBe('https://custom.worker.dev/register');
  });

  it('returns null endpoint for native runtime when no env/override endpoint is configured', () => {
    (window as any).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };
    const runtime = detectRuntimeEnvironment();
    expect(runtime).toEqual({ isNative: true, runtimeLabel: 'Android App (APK)' });
    expect(getTelemetryEndpoint()).toBeNull();
  });

  it('detects device types and runtimes (Browser, PWA, Tauri, Capacitor)', () => {
    Object.defineProperty(Navigator.prototype, 'userAgent', {
      configurable: true,
      get: () => 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A) AppleWebKit/537.36',
    });
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(display-mode: standalone)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    expect(detectDeviceType()).toBe('Pixel 8 (Android 14) · PWA');

    (window as any).__TAURI__ = {};
    expect(detectRuntimeEnvironment().runtimeLabel).toBe('Desktop (Tauri)');
  });

  it('sends at most 1 ping per app open session and retries if previous ping failed', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"status":"error"}', { status: 500 }))
      .mockResolvedValueOnce(new Response('{"status":"success"}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"status":"success"}', { status: 200 }));
    globalThis.fetch = fetchMock as any;

    const firstAttempt = await sendAppOpenPing();
    expect(firstAttempt).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Retry succeeds now that server returns success
    const secondAttempt = await sendAppOpenPing();
    expect(secondAttempt).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Subsequent call within same session & same date skips network fetch
    const thirdAttempt = await sendAppOpenPing();
    expect(thirdAttempt).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const payload = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(payload).toMatchObject({
      action: 'ping',
      device_id: getOrCreateDeviceId(),
      local_date: getLocalDateYYYYMMDD(),
    });
    expect(payload.app_version).toMatch(/^\d{8}$/);
  });

  it('sends another ping if local date rolls over past midnight', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 13, 23, 59, 0));

    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(new Response('{"status":"success"}', { status: 200 }))
    );
    globalThis.fetch = fetchMock as any;

    expect(await sendAppOpenPing()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Same day -> deduplicated
    expect(await sendAppOpenPing()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Advance past midnight -> new local date triggers new ping
    vi.setSystemTime(new Date(2026, 11, 14, 0, 1, 0));
    expect(await sendAppOpenPing()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondPayload = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(secondPayload.local_date).toBe('2026-12-14');
  });

  it('handles offline state, non-JSON error responses, HTTP errors, and valid feedback submission', async () => {
    expect(await submitFeedback({ category: 'Bug', message: '   ' })).toEqual({
      ok: false,
      errorCode: 'empty_message',
    });

    Object.defineProperty(Navigator.prototype, 'onLine', {
      configurable: true,
      get: () => false,
    });
    expect(await submitFeedback({ category: 'Bug', message: 'Offline test' })).toEqual({
      ok: false,
      errorCode: 'offline',
    });

    Object.defineProperty(Navigator.prototype, 'onLine', {
      configurable: true,
      get: () => true,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('<html>Login page</html>', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"status":"error","message":"Forbidden"}', { status: 403 }))
      .mockResolvedValue(new Response('{"status":"success"}', { status: 200 }));
    globalThis.fetch = fetchMock as any;

    expect(await submitFeedback({ category: 'Bug', message: 'HTML auth' })).toEqual({
      ok: false,
      errorCode: 'invalid_non_json_response',
    });

    expect(await submitFeedback({ category: 'Bug', message: 'Secret mismatch' })).toEqual({
      ok: false,
      errorCode: 'Forbidden',
    });

    const longMessage = 'A'.repeat(MAX_FEEDBACK_MESSAGE_LENGTH + 50);
    const okRes = await submitFeedback({
      category: 'Saran Fitur',
      subject: 'Ekspor',
      message: longMessage,
      contact: 'user@example.com',
    });
    expect(okRes).toEqual({ ok: true });

    const feedbackCall = fetchMock.mock.calls[2];
    const sent = JSON.parse(feedbackCall[1].body);
    expect(sent.action).toBe('feedback');
    expect(sent.category).toBe('Saran Fitur');
    expect(sent.message.startsWith('[Ekspor] ')).toBe(true);
    expect(sent.message.length).toBe(MAX_FEEDBACK_MESSAGE_LENGTH);
    expect(sent.contact).toBe('user@example.com');
  });
});
