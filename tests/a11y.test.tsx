// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { render, cleanup, within } from '@testing-library/react';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { NoteList } from '../src/components/NoteList';
import { Sidebar } from '../src/components/Sidebar';
import { SettingsModal } from '../src/components/Modals/SettingsModal';
import { UnlockVaultModal } from '../src/components/Modals/UnlockVaultModal';
import { FeedbackModal } from '../src/components/Modals/FeedbackModal';
import { ErrorReportModal } from '../src/components/Modals/ErrorReportModal';
import { AppUpdateBanner } from '../src/components/AppUpdateBanner';
import { EditorToolbar } from '../src/components/Editor/EditorToolbar';
import { DEFAULT_SETTINGS } from '../src/db';
import type { E2EEConfig, Folder, Note, Tag } from '../src/types';

expect.extend(axeMatchers);

declare module 'vitest' {
  interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> {
    toHaveNoViolations(): R;
  }
}

beforeAll(() => {
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }

  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }

  // Give virtualized scroll containers a non-zero height in jsdom so list items render
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    value: 600,
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    value: 400,
  });
  HTMLElement.prototype.getBoundingClientRect = function () {
    return {
      width: 400,
      height: 600,
      top: 0,
      left: 0,
      bottom: 600,
      right: 400,
      x: 0,
      y: 0,
      toJSON: () => {},
    } as DOMRect;
  };
});

afterEach(() => {
  cleanup();
});

const now = Date.now();

const sampleFolders: Folder[] = [
  {
    id: 'folder-1',
    title: 'Catatan Pribadi',
    parent_id: '',
    created_time: now - 10000,
    updated_time: now - 5000,
    is_deleted: false,
    order: 0,
  },
  {
    id: 'folder-2',
    title: 'Sub Proyek',
    parent_id: 'folder-1',
    created_time: now - 8000,
    updated_time: now - 3000,
    is_deleted: false,
    order: 1,
  },
];

const sampleTags: Tag[] = [
  { id: 'tag-1', title: 'kerja', created_time: now - 10000, updated_time: now - 5000 },
  { id: 'tag-2', title: 'kerja/penting', created_time: now - 9000, updated_time: now - 4000 },
];

const sampleNotes: Note[] = [
  {
    id: 'note-1',
    folder_id: 'folder-1',
    title: 'Ringkasan Rapat Mingguan',
    body: 'Membahas target rilis berikutnya.',
    is_todo: false,
    todo_completed: 0,
    todo_due: 0,
    tags: ['kerja'],
    is_favorite: true,
    is_pinned: true,
    is_deleted: false,
    is_encrypted: false,
    created_time: now - 6000,
    updated_time: now - 2000,
    sync_status: 'synced',
    order: 0,
  },
  {
    id: 'note-2',
    folder_id: 'folder-1',
    title: 'Daftar Belanja',
    body: '- [ ] Beras\n- [x] Teh',
    is_todo: true,
    todo_completed: 0,
    todo_due: now + 86400000,
    tags: ['konflik-sync'],
    is_favorite: false,
    is_pinned: false,
    is_deleted: false,
    is_encrypted: false,
    created_time: now - 4000,
    updated_time: now - 1000,
    sync_status: 'pending',
    order: 1,
  },
  {
    id: 'note-3',
    folder_id: 'folder-2',
    title: 'Catatan Rahasia',
    body: '',
    is_todo: false,
    todo_completed: 0,
    todo_due: 0,
    tags: [],
    is_favorite: false,
    is_pinned: false,
    is_deleted: false,
    is_encrypted: true,
    created_time: now - 3000,
    updated_time: now - 500,
    sync_status: 'synced',
    order: 2,
  },
];

const sampleE2EE: E2EEConfig = {
  enabled: true,
  is_unlocked: false,
  salt: 'sample-salt-hex',
  kdf: { alg: 'PBKDF2-SHA256', iterations: 600000 },
  auto_lock_minutes: 15,
};

describe('WCAG 2.1 AA Automated Accessibility Audit (vitest-axe)', () => {
  it('NoteList has no axe accessibility violations', async () => {
    const { container } = render(
      <NoteList
        notes={sampleNotes}
        selectedNoteId="note-1"
        onSelectNote={vi.fn()}
        onToggleTodo={vi.fn()}
        onToggleStar={vi.fn()}
        onTogglePin={vi.fn()}
        onDuplicateNote={vi.fn()}
        onDeleteNote={vi.fn()}
        sortField="updated_time"
        sortOrder="desc"
        onSortChange={vi.fn()}
        filter="all"
        onFilterChange={vi.fn()}
        searchQuery=""
        onSearchChange={vi.fn()}
        folderTitle="Catatan Pribadi"
        selectedFolderId="folder-1"
        folders={sampleFolders}
        language="id"
        theme="qalam-dark"
        onNewNote={vi.fn()}
        onNewTodo={vi.fn()}
        onNewKanban={vi.fn()}
        onOpenDailyNote={vi.fn()}
        onOpenTemplates={vi.fn()}
      />
    );

    const items = within(container).getAllByRole('listitem');
    expect(items.length).toBeGreaterThan(0);

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('Sidebar has no axe accessibility violations', async () => {
    const { container } = render(
      <Sidebar
        folders={sampleFolders}
        tags={sampleTags}
        notes={sampleNotes}
        selectedNoteId="note-1"
        onSelectNote={vi.fn()}
        noteCountsByFolder={{ 'folder-1': 2, 'folder-2': 1 }}
        noteCountsByTag={{ kerja: 1, 'kerja/penting': 1 }}
        totalNotesCount={3}
        starredCount={1}
        trashCount={0}
        selectedFolderId="folder-1"
        selectedTagId={null}
        selectedSpecialView={null}
        onSelectFolder={vi.fn()}
        onSelectTag={vi.fn()}
        onSelectSpecialView={vi.fn()}
        onCreateFolder={vi.fn()}
        onRenameFolder={vi.fn()}
        onDeleteFolder={vi.fn()}
        onMoveFolder={vi.fn()}
        onMoveNoteToFolder={vi.fn()}
        onCreateTag={vi.fn()}
        onDeleteTag={vi.fn()}
        onOpenSettings={vi.fn()}
        onSync={vi.fn()}
        isSyncing={false}
        lastSyncTime={now - 60000}
        isE2EEEnabled={true}
        isVaultUnlocked={false}
        onToggleVaultLock={vi.fn()}
        onEmptyTrash={vi.fn()}
        onOpenGraphView={vi.fn()}
        onOpenDailyNote={vi.fn()}
        onOpenDailyCalendar={vi.fn()}
        onOpenKanban={vi.fn()}
        language="id"
        theme="qalam-dark"
      />
    );

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('SettingsModal has no axe accessibility violations', async () => {
    const { container } = render(
      <SettingsModal
        initialTab="general"
        settings={DEFAULT_SETTINGS}
        isVaultUnlocked={false}
        onSaveSettings={vi.fn()}
        onExportData={vi.fn()}
        onImportData={vi.fn()}
        onOpenGASHelp={vi.fn()}
        onClose={vi.fn()}
        onSync={vi.fn()}
      />
    );

    const dialog = within(container).getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('UnlockVaultModal has no axe accessibility violations', async () => {
    const { container } = render(
      <UnlockVaultModal
        e2eeConfig={sampleE2EE}
        onSuccess={vi.fn()}
        onClose={vi.fn()}
        language="id"
      />
    );

    const dialog = within(container).getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('EditorToolbar has no axe accessibility violations in WYSIWYG and Markdown modes', async () => {
    const { container, rerender } = render(
      <EditorToolbar
        settingsEditorMode="wysiwyg"
        markdownViewMode="split"
        onMarkdownViewModeChange={vi.fn()}
        onCommand={vi.fn()}
        note={sampleNotes[0]}
        isEncrypted={false}
        isUnlocked={true}
        onToggleEncrypt={vi.fn()}
        onOpenPublish={vi.fn()}
        onOpenInfo={vi.fn()}
        onCopyMarkdown={vi.fn()}
        onOpenCheatSheet={vi.fn()}
        onInsertImage={vi.fn()}
        onOpenImageModal={vi.fn()}
        onOpenAttachmentModal={vi.fn()}
        onOpenTemplates={vi.fn()}
        onOpenRevisionHistory={vi.fn()}
        onOpenVoiceRecorder={vi.fn()}
        onOpenDrawingCanvas={vi.fn()}
        onExportMarkdown={vi.fn()}
        onOpenExportModal={vi.fn()}
        onOpenOCR={vi.fn()}
        onOpenSRS={vi.fn()}
        onToggleSplitScreen={vi.fn()}
        onToggleSourceInspector={vi.fn()}
        language="id"
      />
    );

    expect(within(container).getByRole('toolbar')).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <EditorToolbar
        settingsEditorMode="markdown"
        markdownViewMode="split"
        onMarkdownViewModeChange={vi.fn()}
        onCommand={vi.fn()}
        note={sampleNotes[0]}
        isEncrypted={false}
        isUnlocked={true}
        onToggleEncrypt={vi.fn()}
        onOpenPublish={vi.fn()}
        onOpenInfo={vi.fn()}
        onCopyMarkdown={vi.fn()}
        onOpenCheatSheet={vi.fn()}
        onInsertImage={vi.fn()}
        onOpenImageModal={vi.fn()}
        onOpenAttachmentModal={vi.fn()}
        onOpenTemplates={vi.fn()}
        onOpenRevisionHistory={vi.fn()}
        onOpenVoiceRecorder={vi.fn()}
        onOpenDrawingCanvas={vi.fn()}
        onExportMarkdown={vi.fn()}
        onOpenExportModal={vi.fn()}
        onOpenOCR={vi.fn()}
        onOpenSRS={vi.fn()}
        onToggleSplitScreen={vi.fn()}
        onToggleSourceInspector={vi.fn()}
        language="id"
      />
    );

    expect(await axe(container)).toHaveNoViolations();
  });

  it('FeedbackModal has no axe accessibility violations in dark and light themes', async () => {
    const { container, rerender } = render(
      <FeedbackModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccessToast={vi.fn()}
        language="id"
        theme="qalam-dark"
      />
    );

    const dialog = within(container).getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <FeedbackModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccessToast={vi.fn()}
        language="en"
        theme="qalam-light"
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('ErrorReportModal has no axe accessibility violations in dark and light themes', async () => {
    const sampleReport = {
      id: 'err-sample-1',
      timestamp: now,
      source: 'window_error' as const,
      name: 'TypeError',
      message: 'Cannot read properties of null',
      stack: 'TypeError: Cannot read properties of null\n  at renderNote (App.tsx:100)',
      breadcrumbs: [
        {
          timestamp: now - 3000,
          timeLabel: '07:30:01',
          category: 'ui' as const,
          message: 'Clicked button: Export PDF',
        },
        {
          timestamp: now - 1000,
          timeLabel: '07:30:03',
          category: 'error' as const,
          message: 'TypeError: Cannot read properties of null',
        },
      ],
      occurrences: 1,
      isFatalRender: true,
    };

    const { container, rerender } = render(
      <ErrorReportModal
        report={sampleReport}
        onClose={vi.fn()}
        onReloadApp={vi.fn()}
        onSuccessToast={vi.fn()}
        language="id"
        theme="qalam-dark"
      />
    );

    const dialog = within(container).getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <ErrorReportModal
        report={sampleReport}
        onClose={vi.fn()}
        onReloadApp={vi.fn()}
        onSuccessToast={vi.fn()}
        language="en"
        theme="qalam-light"
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('AppUpdateBanner has no axe accessibility violations in dark and light themes', async () => {
    const { container, rerender } = render(
      <AppUpdateBanner
        forceVisible={true}
        onReload={vi.fn()}
        onDismiss={vi.fn()}
        language="id"
        theme="qalam-dark"
      />
    );

    expect(within(container).getByRole('status')).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <AppUpdateBanner
        forceVisible={true}
        onReload={vi.fn()}
        onDismiss={vi.fn()}
        language="en"
        theme="qalam-light"
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
