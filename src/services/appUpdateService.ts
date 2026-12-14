import { useSyncExternalStore } from 'react';

export interface RegisterSWCallbacks {
  immediate?: boolean;
  onNeedRefresh?: () => void;
  onOfflineReady?: () => void;
  onRegisteredSW?: (swUrl: string, registration: ServiceWorkerRegistration | undefined) => void;
  onRegisterError?: (error: unknown) => void;
}

export type RegisterSWFunction = (
  options?: RegisterSWCallbacks
) => (reloadPage?: boolean) => Promise<void>;

export interface AppUpdateState {
  updateAvailable: boolean;
  isUpdating: boolean;
  dismissed: boolean;
}

export interface AppUpdateWatcherOptions {
  /** Minimum interval between visibility/online triggered SW update checks (default: 3 minutes). */
  minCheckIntervalMs?: number;
  /** Background periodic SW update check interval (default: 15 minutes). */
  pollIntervalMs?: number;
  /** Optional custom reload callback (used in tests). */
  reloadPage?: () => void;
}

const DEFAULT_MIN_CHECK_INTERVAL_MS = 3 * 60 * 1000;
const DEFAULT_POLL_INTERVAL_MS = 15 * 60 * 1000;
const RELOAD_FALLBACK_TIMEOUT_MS = 2500;

let state: AppUpdateState = {
  updateAvailable: false,
  isUpdating: false,
  dismissed: false,
};

const listeners = new Set<() => void>();

let initialized = false;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let swRegistration: ServiceWorkerRegistration | null = null;
let lastWaitingScriptUrl: string | null = null;
let lastCheckAt = 0;
let pollTimerId: ReturnType<typeof setInterval> | null = null;
let reloadFallbackTimerId: ReturnType<typeof setTimeout> | null = null;
let customReloadPage: (() => void) | null = null;
let cleanupEvents: (() => void) | null = null;

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

function setState(partial: Partial<AppUpdateState>): void {
  const next: AppUpdateState = {
    ...state,
    ...partial,
  };
  if (
    next.updateAvailable === state.updateAvailable &&
    next.isUpdating === state.isUpdating &&
    next.dismissed === state.dismissed
  ) {
    return;
  }
  state = next;
  emitChange();
}

function getWaitingScriptUrl(registration: ServiceWorkerRegistration | null | undefined): string | null {
  return registration?.waiting?.scriptURL || null;
}

function markUpdateAvailable(registration?: ServiceWorkerRegistration | null): void {
  const waitingUrl = getWaitingScriptUrl(registration);
  const isNewWaitingWorker = Boolean(waitingUrl && waitingUrl !== lastWaitingScriptUrl);

  if (waitingUrl) {
    lastWaitingScriptUrl = waitingUrl;
  }

  setState({
    updateAvailable: true,
    isUpdating: false,
    dismissed: isNewWaitingWorker ? false : state.updateAvailable ? state.dismissed : false,
  });
}

function defaultReloadPage(): void {
  if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
    window.location.reload();
  }
}

/**
 * Triggers a Service Worker update check safely when online.
 */
export async function checkForAppUpdate(force = false, minIntervalMs = DEFAULT_MIN_CHECK_INTERVAL_MS): Promise<boolean> {
  if (!swRegistration) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const now = Date.now();
  if (!force && now - lastCheckAt < minIntervalMs) {
    return false;
  }
  lastCheckAt = now;

  try {
    await swRegistration.update();
    if (swRegistration.waiting) {
      markUpdateAvailable(swRegistration);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Initializes PWA Service Worker update detection and proactive update checks
 * (on startup, tab visibility resume, online reconnect, and background polling).
 */
export function initAppUpdateWatcher(
  registerSW: RegisterSWFunction,
  options: AppUpdateWatcherOptions = {}
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  if (initialized) {
    return () => {};
  }

  initialized = true;
  customReloadPage = options.reloadPage || null;

  const minCheckIntervalMs = options.minCheckIntervalMs ?? DEFAULT_MIN_CHECK_INTERVAL_MS;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;

  updateSWFn = registerSW({
    immediate: true,
    onNeedRefresh() {
      markUpdateAvailable(swRegistration);
    },
    onRegisteredSW(_swUrl, registration) {
      swRegistration = registration ?? null;

      // If a waiting worker was already downloaded before this session mounted,
      // notify immediately only when an active controller already owns the page.
      if (
        registration?.waiting &&
        typeof navigator !== 'undefined' &&
        navigator.serviceWorker?.controller
      ) {
        markUpdateAvailable(registration);
      }
    },
    onRegisterError() {
      // Service worker registration failures are non-fatal; app remains functional.
    },
  });

  const handleVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void checkForAppUpdate(false, minCheckIntervalMs);
    }
  };

  const handleOnline = () => {
    void checkForAppUpdate(true, minCheckIntervalMs);
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }
  window.addEventListener('online', handleOnline);

  if (pollIntervalMs > 0) {
    pollTimerId = setInterval(() => {
      void checkForAppUpdate(false, minCheckIntervalMs);
    }, pollIntervalMs);
  }

  cleanupEvents = () => {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    window.removeEventListener('online', handleOnline);
    if (pollTimerId !== null) {
      clearInterval(pollTimerId);
      pollTimerId = null;
    }
    if (reloadFallbackTimerId !== null) {
      clearTimeout(reloadFallbackTimerId);
      reloadFallbackTimerId = null;
    }
  };

  return cleanupEvents;
}

/**
 * Applies the waiting Service Worker update and reloads the application so
 * the user immediately receives the newly deployed version.
 */
export async function applyAppUpdate(): Promise<void> {
  if (state.isUpdating) return;

  setState({ isUpdating: true });
  const reload = customReloadPage || defaultReloadPage;

  if (reloadFallbackTimerId !== null) {
    clearTimeout(reloadFallbackTimerId);
    reloadFallbackTimerId = null;
  }

  if (typeof window !== 'undefined') {
    reloadFallbackTimerId = setTimeout(() => {
      reloadFallbackTimerId = null;
      reload();
    }, RELOAD_FALLBACK_TIMEOUT_MS);
  }

  try {
    if (updateSWFn) {
      await updateSWFn(true);
    } else {
      if (reloadFallbackTimerId !== null) {
        clearTimeout(reloadFallbackTimerId);
        reloadFallbackTimerId = null;
      }
      reload();
    }
  } catch {
    if (reloadFallbackTimerId !== null) {
      clearTimeout(reloadFallbackTimerId);
      reloadFallbackTimerId = null;
    }
    reload();
  }
}

/**
 * Hides the update notification for the current waiting version until the user
 * reloads or a newer deployment arrives.
 */
export function dismissAppUpdate(): void {
  setState({ dismissed: true });
}

export function getAppUpdateState(): AppUpdateState {
  return state;
}

export function subscribeToAppUpdates(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppUpdate(): AppUpdateState {
  return useSyncExternalStore(subscribeToAppUpdates, getAppUpdateState, getAppUpdateState);
}

/** Test-only helpers */
export function _triggerUpdateAvailableForTests(waitingScriptUrl = 'sw-v2.js'): void {
  if (waitingScriptUrl !== lastWaitingScriptUrl) {
    lastWaitingScriptUrl = waitingScriptUrl;
    setState({ updateAvailable: true, isUpdating: false, dismissed: false });
    return;
  }
  setState({ updateAvailable: true, isUpdating: false, dismissed: false });
}

export function _resetAppUpdateForTests(): void {
  if (cleanupEvents) {
    cleanupEvents();
    cleanupEvents = null;
  }
  initialized = false;
  updateSWFn = null;
  swRegistration = null;
  lastWaitingScriptUrl = null;
  lastCheckAt = 0;
  customReloadPage = null;
  state = {
    updateAvailable: false,
    isUpdating: false,
    dismissed: false,
  };
  emitChange();
}
