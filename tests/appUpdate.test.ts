// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, act } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import {
  _resetAppUpdateForTests,
  _triggerUpdateAvailableForTests,
  applyAppUpdate,
  dismissAppUpdate,
  getAppUpdateState,
  initAppUpdateWatcher,
  type RegisterSWCallbacks,
} from '../src/services/appUpdateService';
import { AppUpdateBanner } from '../src/components/AppUpdateBanner';

describe('App Update Notification & Service Worker Prompt Watcher', () => {
  beforeEach(() => {
    _resetAppUpdateForTests();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    _resetAppUpdateForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('uses registerType: "prompt" in vite.config.ts so new versions wait for user reload', () => {
    const viteConfig = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(viteConfig).toContain("registerType: 'prompt'");
    expect(viteConfig).not.toContain("registerType: 'autoUpdate'");
  });

  it('notifies subscribers when onNeedRefresh fires and applies update on reload', async () => {
    let capturedCallbacks: RegisterSWCallbacks | undefined;
    const updateSWMock = vi.fn(async () => {});
    const reloadFallbackMock = vi.fn();

    initAppUpdateWatcher(
      (callbacks) => {
        capturedCallbacks = callbacks;
        return updateSWMock;
      },
      { reloadPage: reloadFallbackMock }
    );

    expect(getAppUpdateState().updateAvailable).toBe(false);

    capturedCallbacks?.onNeedRefresh?.();
    expect(getAppUpdateState()).toEqual({
      updateAvailable: true,
      isUpdating: false,
      dismissed: false,
    });

    await applyAppUpdate();
    expect(updateSWMock).toHaveBeenCalledWith(true);
    expect(getAppUpdateState().isUpdating).toBe(true);
  });

  it('detects pre-existing waiting service worker on registration when controller exists', () => {
    const originalServiceWorker = navigator.serviceWorker;
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: {} },
    });

    let capturedCallbacks: RegisterSWCallbacks | undefined;
    initAppUpdateWatcher((callbacks) => {
      capturedCallbacks = callbacks;
      return async () => {};
    });

    const mockReg = {
      waiting: { scriptURL: 'https://qalam-note.aiprojek01.my.id/sw.js?v=2' },
      update: vi.fn(async () => {}),
    } as unknown as ServiceWorkerRegistration;

    capturedCallbacks?.onRegisteredSW?.('/sw.js', mockReg);

    expect(getAppUpdateState().updateAvailable).toBe(true);
    expect(getAppUpdateState().dismissed).toBe(false);

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: originalServiceWorker,
    });
  });

  it('checks for service worker updates periodically, on visibility resume, and on reconnect', async () => {
    const updateMock = vi.fn(async () => {});
    let capturedCallbacks: RegisterSWCallbacks | undefined;

    initAppUpdateWatcher(
      (callbacks) => {
        capturedCallbacks = callbacks;
        return async () => {};
      },
      { minCheckIntervalMs: 60_000, pollIntervalMs: 300_000 }
    );

    const mockReg = {
      waiting: null,
      update: updateMock,
    } as unknown as ServiceWorkerRegistration;

    capturedCallbacks?.onRegisteredSW?.('/sw.js', mockReg);

    // Advance past minCheckIntervalMs and trigger visibilitychange
    vi.setSystemTime(new Date(Date.now() + 120_000));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(updateMock).toHaveBeenCalledTimes(1);

    // Rapid subsequent visibilitychange is throttled
    document.dispatchEvent(new Event('visibilitychange'));
    expect(updateMock).toHaveBeenCalledTimes(1);

    // Online reconnect forces a check
    window.dispatchEvent(new Event('online'));
    expect(updateMock).toHaveBeenCalledTimes(2);

    // Background polling triggers after pollIntervalMs
    vi.advanceTimersByTime(300_000);
    expect(updateMock).toHaveBeenCalledTimes(3);
  });

  it('re-shows banner when a newer waiting service worker arrives after dismissal', () => {
    let capturedCallbacks: RegisterSWCallbacks | undefined;
    initAppUpdateWatcher((callbacks) => {
      capturedCallbacks = callbacks;
      return async () => {};
    });

    const regV1 = {
      waiting: { scriptURL: 'https://app.test/sw.js?v=1' },
      update: vi.fn(async () => {}),
    } as unknown as ServiceWorkerRegistration;
    capturedCallbacks?.onRegisteredSW?.('/sw.js', regV1);
    capturedCallbacks?.onNeedRefresh?.();

    dismissAppUpdate();
    expect(getAppUpdateState().dismissed).toBe(true);

    // Newer deployment replaces waiting worker URL
    (regV1 as { waiting: { scriptURL: string } }).waiting = {
      scriptURL: 'https://app.test/sw.js?v=2',
    };
    capturedCallbacks?.onNeedRefresh?.();
    expect(getAppUpdateState().dismissed).toBe(false);
  });

  it('renders AppUpdateBanner when an update is available and triggers reload/dismiss actions', async () => {
    vi.useRealTimers();
    const updateSWMock = vi.fn(async () => {});
    initAppUpdateWatcher(() => updateSWMock);

    render(React.createElement(AppUpdateBanner, { language: 'id', theme: 'qalam-dark' }));
    expect(screen.queryByRole('status')).toBeNull();

    act(() => {
      _triggerUpdateAvailableForTests('sw-v2.js');
    });

    const status = screen.getByRole('status');
    expect(status.textContent).toContain('Versi baru aplikasi tersedia!');

    const reloadBtn = screen.getByRole('button', { name: /Muat Ulang/i });
    fireEvent.click(reloadBtn);
    expect(updateSWMock).toHaveBeenCalledWith(true);

    act(() => {
      _triggerUpdateAvailableForTests('sw-v3.js');
    });
    const dismissBtn = screen.getByRole('button', {
      name: /Tutup notifikasi pembaruan aplikasi/i,
    });
    fireEvent.click(dismissBtn);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
