/**
 * Anonymous Telemetry & Feedback Service for Qalam Note
 *
 * Privacy-by-Design:
 * - Zero personal data, zero note contents, zero GPS/location data.
 * - Uses a randomly generated local UUID (`qalam_device_id`).
 * - Sends at most 1 ping per app open session (`hasPingedThisSession` in memory)
 *   and resets only if the local date changes while the session stays open.
 * - Never blocks offline usage or throws unhandled errors to the UI.
 */

import { APP_BUILD_DATE } from '../constants/version';

export type FeedbackCategory = 'Bug' | 'Saran Fitur' | 'Pesan';

export interface FeedbackSubmission {
  category: FeedbackCategory;
  subject?: string;
  message: string;
  contact?: string;
}

export interface FeedbackResult {
  ok: boolean;
  errorCode?: string;
}

const DEVICE_ID_STORAGE_KEY = 'qalam_device_id';
const ENDPOINT_OVERRIDE_STORAGE_KEY = 'qalam_cf_endpoint';
export const MAX_FEEDBACK_MESSAGE_LENGTH = 1500;

// In-memory session state (never locked in localStorage so each app reopen sends 1 valid ping)
let hasPingedThisSession = false;
let lastPingDateInSession = '';
let isPingInFlight = false;

export function getAppReleaseVersion(): string {
  const digits = (APP_BUILD_DATE || '').replace(/[^0-9]/g, '');
  return digits.length >= 8 ? digits.slice(0, 8) : '20261213';
}

export function getLocalDateYYYYMMDD(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function generateFallbackUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return generateFallbackUuid();
  }
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim()) {
      return existing.trim();
    }
    const created = generateFallbackUuid();
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return generateFallbackUuid();
  }
}

export function detectRuntimeEnvironment(): {
  isNative: boolean;
  runtimeLabel: string;
} {
  if (typeof window === 'undefined') {
    return { isNative: false, runtimeLabel: 'Browser' };
  }

  const win = window as any;

  // Capacitor Native (Android APK / iOS App)
  const cap = win.Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
    const platform = typeof cap.getPlatform === 'function' ? String(cap.getPlatform()).toLowerCase() : '';
    if (platform === 'ios') {
      return { isNative: true, runtimeLabel: 'iOS App' };
    }
    return { isNative: true, runtimeLabel: 'Android App (APK)' };
  }

  // Electron Desktop
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (ua.includes('Electron') || win.process?.versions?.electron || window.location?.protocol === 'file:') {
    return { isNative: true, runtimeLabel: 'Desktop (Electron)' };
  }

  // Tauri Desktop
  if ('__TAURI__' in win || '__TAURI_INTERNALS__' in win || window.location?.hostname === 'tauri.localhost' || window.location?.protocol === 'tauri:') {
    return { isNative: true, runtimeLabel: 'Desktop (Tauri)' };
  }

  // Installed PWA
  const isStandalone =
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    Boolean((navigator as any)?.standalone === true);
  if (isStandalone) {
    return { isNative: false, runtimeLabel: 'PWA' };
  }

  return { isNative: false, runtimeLabel: 'Browser' };
}

export function detectDeviceType(): string {
  const { runtimeLabel } = detectRuntimeEnvironment();

  if (typeof navigator === 'undefined') {
    return `Unknown Device · ${runtimeLabel}`;
  }

  const ua = navigator.userAgent || '';
  const uaData = (navigator as any).userAgentData;
  let osOrModel = '';

  if (/Android/i.test(ua)) {
    const androidVer = ua.match(/Android\s+([0-9.]+)/i)?.[1];
    const modelMatch = ua.match(/Android[^;]*;\s*([^;)]+?)(?:\s+Build\/|[;)])/i)?.[1]?.trim();
    if (modelMatch && !/^wv$|^Linux$/i.test(modelMatch)) {
      osOrModel = androidVer ? `${modelMatch} (Android ${androidVer})` : `${modelMatch} (Android)`;
    } else {
      osOrModel = androidVer ? `Android ${androidVer}` : 'Android';
    }
  } else if (/iPhone|iPad|iPod/i.test(ua)) {
    const device = /iPad/i.test(ua) ? 'iPad' : 'iPhone';
    const iosVer = ua.match(/OS\s+([0-9_]+)/i)?.[1]?.replace(/_/g, '.');
    osOrModel = iosVer ? `${device} (iOS ${iosVer})` : device;
  } else if (/Windows/i.test(ua) || uaData?.platform === 'Windows') {
    osOrModel = 'Windows';
  } else if (/Macintosh|Mac OS X/i.test(ua) || uaData?.platform === 'macOS') {
    osOrModel = 'macOS';
  } else if (/CrOS/i.test(ua)) {
    osOrModel = 'ChromeOS';
  } else if (/Linux/i.test(ua) || uaData?.platform === 'Linux') {
    osOrModel = 'Linux';
  } else {
    osOrModel = 'Unknown Device';
  }

  return `${osOrModel} · ${runtimeLabel}`;
}

export function getTelemetryEndpoint(): string | null {
  try {
    if (typeof localStorage !== 'undefined') {
      const override = localStorage.getItem(ENDPOINT_OVERRIDE_STORAGE_KEY);
      if (override && override.trim()) {
        return override.trim();
      }
    }
  } catch {
    // Ignore storage access failures
  }

  const envEndpoint =
    (import.meta as any).env?.VITE_TELEMETRY_ENDPOINT ||
    (import.meta as any).env?.VITE_TELEMETRY_WORKER_URL ||
    '';
  if (typeof envEndpoint === 'string' && envEndpoint.trim()) {
    return envEndpoint.trim();
  }

  const { isNative } = detectRuntimeEnvironment();
  if (isNative) {
    return null;
  }

  if (typeof window !== 'undefined') {
    const proto = window.location?.protocol;
    if (proto === 'http:' || proto === 'https:') {
      return '/api/register';
    }
  }

  return null;
}

function isOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export async function sendAppOpenPing(forceIfDateChanged: boolean = true): Promise<boolean> {
  const today = getLocalDateYYYYMMDD();

  if (hasPingedThisSession) {
    if (!forceIfDateChanged || lastPingDateInSession === today) {
      return true;
    }
  }

  if (isPingInFlight) {
    return false;
  }

  if (!isOnline()) {
    return false;
  }

  const endpoint = getTelemetryEndpoint();
  if (!endpoint) {
    return false;
  }

  isPingInFlight = true;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'ping',
        device_id: getOrCreateDeviceId(),
        device_type: detectDeviceType(),
        app_version: getAppReleaseVersion(),
        local_date: today,
      }),
    });

    const rawText = await response.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return false;
    }

    if (response.ok && parsed?.status === 'success') {
      hasPingedThisSession = true;
      lastPingDateInSession = today;
      return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    isPingInFlight = false;
  }
}

export async function submitFeedback(input: FeedbackSubmission): Promise<FeedbackResult> {
  const rawMessage = (input.message || '').trim();
  if (!rawMessage) {
    return { ok: false, errorCode: 'empty_message' };
  }

  if (!isOnline()) {
    return { ok: false, errorCode: 'offline' };
  }

  const endpoint = getTelemetryEndpoint();
  if (!endpoint) {
    return { ok: false, errorCode: 'telemetry_endpoint_not_configured' };
  }

  const subject = (input.subject || '').trim();
  const combinedMessage = (subject ? `[${subject}] ${rawMessage}` : rawMessage).slice(
    0,
    MAX_FEEDBACK_MESSAGE_LENGTH
  );

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'feedback',
        device_id: getOrCreateDeviceId(),
        device_type: detectDeviceType(),
        app_version: getAppReleaseVersion(),
        category: input.category || 'Pesan',
        message: combinedMessage,
        contact: (input.contact || '').trim().slice(0, 160),
      }),
    });

    const rawText = await response.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return { ok: false, errorCode: 'invalid_non_json_response' };
    }

    if (response.ok && parsed?.status === 'success') {
      // Automatically send session ping if not yet completed
      void sendAppOpenPing();
      return { ok: true };
    }

    const serverMsg = typeof parsed?.message === 'string' ? parsed.message.trim() : '';
    return {
      ok: false,
      errorCode: serverMsg || `http_${response.status}`,
    };
  } catch {
    return { ok: false, errorCode: 'network_error' };
  }
}

export function _resetTelemetrySessionForTests(): void {
  hasPingedThisSession = false;
  lastPingDateInSession = '';
  isPingInFlight = false;
}
