/**
 * Qalam Note - Main Application
 * Local-First with Dexie.js, PWA, WebDAV/Dropbox Sync, WYSIWYG Editor,
 * End-to-End Encryption (E2EE), and Google Apps Script (GAS) Publishing.
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  db,
  initDatabase,
  getSettings,
  saveSettings,
  updatePresetNotesLanguage,
  DEFAULT_SETTINGS,
  cleanNoteForDb,
  cleanFolderForDb,
  cleanTagForDb,
  addDeletedSyncId,
  addDeletedSyncIds,
  stripEncryptedNotePlaintext,
} from './db';
import type {
  Note,
  Folder,
  Tag,
  Attachment,
  AppSettings,
  NoteSortField,
  NoteSortOrder,
  ViewFilter,
  SyncConfig,
  KanbanStatus,
  E2EEConfig,
} from './types';
import { Sidebar } from './components/Sidebar';
import { NoteList } from './components/NoteList';
import { NoteEditor } from './components/Editor/NoteEditor';
import { TopMenuBar } from './components/TopMenuBar';
import { StatusBar } from './components/StatusBar';
import { MobileTopBar } from './components/MobileTopBar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { SettingsModal } from './components/Modals/SettingsModal';
import { PublishModal } from './components/Modals/PublishModal';
import { NewFolderModal } from './components/Modals/NewFolderModal';
import { NoteInfoModal } from './components/Modals/NoteInfoModal';
import { UnlockVaultModal } from './components/Modals/UnlockVaultModal';
import { GASSetupHelpModal } from './components/Modals/GASSetupHelpModal';
import { ConfirmDialogModal } from './components/Modals/ConfirmDialogModal';
import { NewTagModal } from './components/Modals/NewTagModal';
import { MarkdownCheatSheetModal } from './components/Modals/MarkdownCheatSheetModal';
import { CommandPaletteModal } from './components/Modals/CommandPaletteModal';
import { GraphViewModal } from './components/Modals/GraphViewModal';
import { TemplatesModal } from './components/Modals/TemplatesModal';
import { RevisionHistoryModal } from './components/Modals/RevisionHistoryModal';
import { AudioRecordModal } from './components/Modals/AudioRecordModal';
import { DrawingModal } from './components/Modals/DrawingModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { PublicReaderView } from './components/PublicReaderView';
import type { RemotePublishedNote } from './components/PublicReaderView';
import { PublicWikiReaderView } from './components/PublicWikiReaderView';
import { PublishWikiModal } from './components/Modals/PublishWikiModal';
import type { WikiBundle, WikiNoteItem } from './types/wiki';
import { decodePublishLink } from './services/publishLinkCodec';
import {
  fetchPublishedNoteFromGAS,
  publishNoteToGAS,
  unpublishNoteFromGAS,
  fetchPublishedWikiFromGAS,
  unpublishWikiFromGAS,
  resolvePublishToken,
} from './services/gas';
import { executeSync, exportAllData, importData, isSyncBlockedByKdfUpgrade } from './services/sync';
import {
  isVaultUnlocked,
  lockVault,
  getSessionMasterKey,
  encryptNotePayloadForSync,
  decryptAllEncryptedNotesInDb,
} from './services/crypto';
import { saveAttachment, dataUrlToBlob, migrateAllNotesInlineAttachments } from './utils/attachments';
import {
  exportNoteToMarkdown,
  exportNoteToPdf,
  exportNoteToPdfDirect,
  exportNoteToDocx,
  exportNoteToHtml,
  exportNoteToPrint,
  exportFolderToZip,
  type ExportDocumentOptions,
} from './utils/export';
import { ExportNoteModal } from './components/Modals/ExportNoteModal';
import { ExportFolderModal } from './components/Modals/ExportFolderModal';
import { markdownToHtml, sanitizeHtml } from './utils/markdown';
import { normalizeTitle } from './utils/wikilinks';
import { getTemplates, renderTemplateContent } from './services/templates';
import { QalamIcon } from './components/icons/QalamIcon';
import { DualNoteEditor } from './components/Editor/DualNoteEditor';
import { DailyNotesCalendarModal } from './components/Modals/DailyNotesCalendarModal';
import { SRSModal } from './components/Modals/SRSModal';
import { OCRModal } from './components/Modals/OCRModal';
import { KanbanModal } from './components/Modals/KanbanModal';
import { matchesAdvancedSearch } from './utils/searchFilter';
import { copyNoteAsMarkdown } from './utils/clipboard';
import { createInitialKanbanData, kanbanDataToMarkdown } from './utils/kanbanSerializer';
import { Toast } from './components/Toast';
import { isTagOrSubtag } from './utils/tagHierarchy';
import { globalSearchEngine, type SearchResultItem } from './utils/searchEngine';
import { exportToObsidianVaultZip, importVaultZip } from './utils/vaultBackup';
import { ConflictCompareModal } from './components/Modals/ConflictCompareModal';
import { FeedbackModal } from './components/Modals/FeedbackModal';
import { ErrorReportModal } from './components/Modals/ErrorReportModal';
import { sendAppOpenPing } from './services/telemetryService';
import {
  subscribeToCapturedErrors,
  dismissCapturedError,
  recordBreadcrumb,
  type CapturedErrorReport,
} from './services/errorRecorder';
import { getT } from './utils/i18n';


export default function App() {
  const [isLoading, setIsLoading] = useState(true);
  const [notes, setNotes] = useState<Note[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  // Selection & Navigation
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [selectedSpecialView, setSelectedSpecialView] = useState<'all' | 'starred' | 'trash' | null>('all');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);

  // Search & Filtering
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<NoteSortField>('updated_time');
  const [sortOrder, setSortOrder] = useState<NoteSortOrder>('desc');
  const [filter, setFilter] = useState<ViewFilter>('all');

  // UI Panels & Responsive Layout
  const [viewportWidth, setViewportWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 1200
  );
  useEffect(() => {
    const handleResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isMobile = viewportWidth < 768;
  const isTablet = viewportWidth >= 768 && viewportWidth < 1024;
  const isDesktop = viewportWidth >= 1024;

  const [mobileActiveView, setMobileActiveView] = useState<'sidebar' | 'notes' | 'editor'>('notes');
  const [mobileReadingMode, setMobileReadingMode] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isNoteListOpen, setIsNoteListOpen] = useState(true);
  const [editorMode, setEditorMode] = useState<'wysiwyg' | 'markdown'>('wysiwyg');
  const [markdownViewMode, setMarkdownViewMode] = useState<'raw' | 'split'>('split');
  const [isCheatSheetOpen, setIsCheatSheetOpen] = useState(false);
  const [isCheatSheetMathOnly, setIsCheatSheetMathOnly] = useState(false);

  // Synchronisation
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string>('');

  // E2EE
  const [vaultUnlocked, setVaultUnlocked] = useState(false);

  // Modals
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState('general');
  const [isPublishOpen, setIsPublishOpen] = useState(false);
  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [folderToEdit, setFolderToEdit] = useState<Folder | undefined>(undefined);
  const [folderParentId, setFolderParentId] = useState<string>('');
  const [isNoteInfoOpen, setIsNoteInfoOpen] = useState(false);
  const [isUnlockVaultOpen, setIsUnlockVaultOpen] = useState(false);
  const [isGASHelpOpen, setIsGASHelpOpen] = useState(false);
  const [isNewTagOpen, setIsNewTagOpen] = useState(false);

  // New Productivity & Knowledge Modals
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isGraphViewOpen, setIsGraphViewOpen] = useState(false);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [isRevisionHistoryOpen, setIsRevisionHistoryOpen] = useState(false);
  const [isAudioRecordOpen, setIsAudioRecordOpen] = useState(false);
  const [isDrawingModalOpen, setIsDrawingModalOpen] = useState(false);
  const [exportNoteModalTarget, setExportNoteModalTarget] = useState<Note | null>(null);
  const [exportFolderModalTarget, setExportFolderModalTarget] = useState<Folder | null>(null);
  const [isPublishWikiOpen, setIsPublishWikiOpen] = useState(false);
  const [publishWikiTargetFolder, setPublishWikiTargetFolder] = useState<Folder | null>(null);
  const [publishNoteTarget, setPublishNoteTarget] = useState<Note | null>(null);

  // Split Screen Dual Note State
  const [isDualEditorOpen, setIsDualEditorOpen] = useState(false);
  const [secondaryNoteId, setSecondaryNoteId] = useState<string | null>(null);

  // Daily Calendar, SRS, OCR, and Kanban Modals
  const [isDailyCalendarOpen, setIsDailyCalendarOpen] = useState(false);
  const [isSRSOpen, setIsSRSOpen] = useState(false);
  const [isOCROpen, setIsOCROpen] = useState(false);
  const [isKanbanOpen, setIsKanbanOpen] = useState(false);

  const [conflictCompareTarget, setConflictCompareTarget] = useState<Note | null>(null);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [capturedErrorReport, setCapturedErrorReport] = useState<CapturedErrorReport | null>(null);

  // Floating Toast Notification State
  const [toast, setToast] = useState<{
    isOpen: boolean;
    message: string;
    type?: 'success' | 'info' | 'warning';
    actionLabel?: string;
    onAction?: () => void;
    duration?: number;
  }>({
    isOpen: false,
    message: '',
    type: 'success',
  });

  // In-app Action & Delete Confirmation Dialog State
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    subMessage?: string;
    confirmLabel: string;
    cancelLabel: string;
    isDanger: boolean;
    onConfirm: () => Promise<void> | void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'Hapus',
    cancelLabel: 'Batal',
    isDanger: true,
    onConfirm: () => {},
  });

  // Public Reader Mode (via ?k=<cipher>, #k=<cipher>, or #public-preview-<id>)
  const [publicReaderState, setPublicReaderState] = useState<{
    active: boolean;
    noteId: string | null;
    gasUrl?: string;
    title?: string;
    author?: string;
    publishedAt?: number | string;
    isKanban?: boolean;
    disableCopy?: boolean;
    remoteNote: RemotePublishedNote | null;
    isLoadingRemote: boolean;
    errorMessage: string | null;
  }>({
    active: false,
    noteId: null,
    remoteNote: null,
    isLoadingRemote: false,
    errorMessage: null,
  });

  // Public Wiki Reader Mode (via ?w=<cipher>, #w=<cipher>, or ?k=<cipher> with isWiki: true)
  const [publicWikiState, setPublicWikiState] = useState<{
    active: boolean;
    wikiId: string | null;
    gasUrl?: string;
    bundle: WikiBundle | null;
    isLoading: boolean;
    errorMessage: string | null;
  }>({
    active: false,
    wikiId: null,
    bundle: null,
    isLoading: false,
    errorMessage: null,
  });

  // Check URL query parameters and hash for public reader mode (?k=<cipher> or ?w=<cipher>)
  const fetchedGasRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let isCancelled = false;

    const checkUrlForReader = async () => {
      let cipher: string | null = null;
      let isExplicitWiki = false;

      if (typeof window !== 'undefined') {
        const searchParams = new URLSearchParams(window.location.search);
        const wikiParam = searchParams.get('w');
        const noteParam = searchParams.get('k');

        if (wikiParam) {
          cipher = wikiParam;
          isExplicitWiki = true;
        } else if (noteParam) {
          cipher = noteParam;
        }

        if (!cipher && window.location.hash) {
          const hash = window.location.hash;
          if (hash.includes('w=')) {
            const match = hash.match(/w=([^&]+)/);
            if (match && match[1]) {
              cipher = match[1];
              isExplicitWiki = true;
            }
          } else if (hash.includes('k=')) {
            const match = hash.match(/k=([^&]+)/);
            if (match && match[1]) {
              cipher = match[1];
            }
          } else if (hash.startsWith('#public-preview-')) {
            const id = hash.replace('#public-preview-', '');
            setPublicReaderState({
              active: true,
              noteId: id,
              remoteNote: null,
              isLoadingRemote: false,
              errorMessage: null,
            });
            return;
          }
        }
      }

      if (cipher) {
        const decoded = decodePublishLink(cipher);
        if (decoded && decoded.id) {
          // 1. Interactive Wiki Reader Flow
          if (decoded.isWiki || isExplicitWiki) {
            if (!isCancelled) {
              setPublicWikiState({
                active: true,
                wikiId: decoded.id,
                gasUrl: decoded.gasUrl,
                bundle: null,
                isLoading: !!decoded.gasUrl,
                errorMessage: null,
              });
            }

            if (decoded.gasUrl) {
              const gasKey = `wiki:${decoded.id}:${decoded.gasUrl}`;
              if (fetchedGasRef.current.has(gasKey)) {
                return;
              }
              fetchedGasRef.current.add(gasKey);
              try {
                const remoteWiki = await fetchPublishedWikiFromGAS(decoded.gasUrl, decoded.id);
                if (isCancelled) return;
                if (remoteWiki) {
                  if (decoded.disableCopy) {
                    remoteWiki.disable_copy = true;
                  }
                  setPublicWikiState({
                    active: true,
                    wikiId: decoded.id,
                    gasUrl: decoded.gasUrl,
                    bundle: remoteWiki,
                    isLoading: false,
                    errorMessage: null,
                  });
                } else {
                  setPublicWikiState((prev) => ({
                    ...prev,
                    isLoading: false,
                    errorMessage:
                      settings.language === 'id'
                        ? 'Wiki tidak ditemukan di Google Sheets atau publikasi telah dicabut oleh penulis.'
                        : 'Wiki not found in Google Sheets or has been unpublished by the author.',
                  }));
                }
              } catch (err) {
                if (isCancelled) return;
                setPublicWikiState((prev) => ({
                  ...prev,
                  isLoading: false,
                  errorMessage:
                    settings.language === 'id'
                      ? 'Gagal memuat Wiki dari Google Apps Script. Periksa koneksi internet Anda.'
                      : 'Failed to fetch Wiki from Google Apps Script. Please check your internet connection.',
                }));
              }
            } else {
              // Local preview fallback
              const localFolder = folders.find((f) => f.id === decoded.id);
              const folderNotes = notes.filter(
                (n) => !n.is_deleted && !n.is_encrypted && (n.folder_id === decoded.id || localFolder?.id === n.folder_id)
              );
              const wikiNotes: WikiNoteItem[] = folderNotes.map((n) => ({
                id: n.id,
                folder_id: n.folder_id,
                title: n.title,
                slug: n.title.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-'),
                body: n.body,
                body_html: n.body_html,
                html: n.body_html ? sanitizeHtml(n.body_html) : markdownToHtml(n.body),
                tags: n.tags,
                created_time: n.created_time,
                updated_time: n.updated_time,
                is_kanban: n.is_kanban,
                kanban_data: n.kanban_data,
              }));
              const fallbackBundle: WikiBundle = {
                version: 1,
                id: decoded.id,
                title: decoded.title || localFolder?.title || 'Wiki',
                author: decoded.author || settings.gas.author_name || 'Anonymous',
                published_at: decoded.publishedAt || Date.now(),
                landing_note_id: decoded.landingNoteId || (wikiNotes[0]?.id || ''),
                folders: localFolder ? [{ id: localFolder.id, title: localFolder.title, parent_id: '', order: 0 }] : [],
                notes: wikiNotes,
                disable_copy: decoded.disableCopy || localFolder?.published_info?.disable_copy,
              };
              setPublicWikiState({
                active: true,
                wikiId: decoded.id,
                bundle: fallbackBundle,
                isLoading: false,
                errorMessage: null,
              });
            }
            return;
          }

          // 2. Single Note Reader Flow
          if (!isCancelled) {
            setPublicReaderState({
              active: true,
              noteId: decoded.id,
              gasUrl: decoded.gasUrl,
              title: decoded.title,
              author: decoded.author,
              publishedAt: decoded.publishedAt,
              isKanban: decoded.isKanban,
              disableCopy: decoded.disableCopy,
              remoteNote: null,
              isLoadingRemote: !!decoded.gasUrl,
              errorMessage: null,
            });
          }

          if (decoded.gasUrl) {
            const gasKey = `note:${decoded.id}:${decoded.gasUrl}`;
            if (fetchedGasRef.current.has(gasKey)) {
              return;
            }
            fetchedGasRef.current.add(gasKey);
            try {
              const remote = await fetchPublishedNoteFromGAS(decoded.gasUrl, decoded.id);
              if (isCancelled) return;
              if (remote) {
                setPublicReaderState((prev) => ({
                  ...prev,
                  isLoadingRemote: false,
                  isKanban: prev.isKanban || remote.is_kanban,
                  disableCopy: prev.disableCopy || remote.disable_copy,
                  publishedAt: prev.publishedAt || remote.published_at || remote.updated_at,
                  remoteNote: {
                    id: decoded.id,
                    title: remote.title,
                    html: remote.html,
                    author: remote.author || decoded.author,
                    tags: remote.tags,
                    gasUrl: decoded.gasUrl,
                    updated_at: remote.updated_at,
                    published_at: remote.published_at || remote.updated_at || decoded.publishedAt,
                    is_kanban: remote.is_kanban || decoded.isKanban,
                    kanban_data: remote.kanban_data,
                    disable_copy: remote.disable_copy || decoded.disableCopy,
                    is_encrypted: remote.is_encrypted,
                    salt: remote.salt,
                    encrypted_data: remote.encrypted_data,
                  },
                }));
              } else {
                setPublicReaderState((prev) => ({
                  ...prev,
                  isLoadingRemote: false,
                  errorMessage:
                    settings.language === 'id'
                      ? 'Catatan tidak ditemukan di Google Sheets atau publikasi telah dicabut oleh penulis.'
                      : 'Note not found in Google Sheets or has been unpublished by the author.',
                }));
              }
            } catch (err) {
              if (isCancelled) return;
              setPublicReaderState((prev) => ({
                ...prev,
                isLoadingRemote: false,
                errorMessage:
                  settings.language === 'id'
                    ? 'Gagal memuat catatan dari Google Apps Script. Periksa koneksi internet Anda.'
                    : 'Failed to fetch note from Google Apps Script. Please check your internet connection.',
              }));
            }
          }
          return;
        }
      }

      // No reader param present
      if (!isCancelled) {
        setPublicReaderState((prev) =>
          prev.active
            ? {
                active: false,
                noteId: null,
                remoteNote: null,
                isLoadingRemote: false,
                errorMessage: null,
              }
            : prev
        );
        setPublicWikiState((prev) =>
          prev.active
            ? {
                active: false,
                wikiId: null,
                bundle: null,
                isLoading: false,
                errorMessage: null,
              }
            : prev
        );
      }
    };

    checkUrlForReader();
    window.addEventListener('hashchange', checkUrlForReader);
    window.addEventListener('popstate', checkUrlForReader);
    return () => {
      isCancelled = true;
      window.removeEventListener('hashchange', checkUrlForReader);
      window.removeEventListener('popstate', checkUrlForReader);
    };
  }, [settings.language, folders, notes, settings.gas.author_name]);

  // Initial Load from Dexie.js
  const loadData = useCallback(async () => {
    try {
      await initDatabase();
      const loadedSettings = await getSettings();
      setSettings(loadedSettings);
      const rawMode = (loadedSettings.editor_mode as string) === 'split' ? 'markdown' : loadedSettings.editor_mode;
      setEditorMode(rawMode === 'markdown' ? 'markdown' : 'wysiwyg');
      if (loadedSettings.markdown_view_mode === 'raw') {
        setMarkdownViewMode('raw');
      } else {
        setMarkdownViewMode('split');
      }
      setVaultUnlocked(isVaultUnlocked());

      let allFolders = await db.folders.toArray();
      let loadedFolders = allFolders.filter((f) => !f.is_deleted);
      if (loadedFolders.length === 0) {
        await initDatabase();
        allFolders = await db.folders.toArray();
        loadedFolders = allFolders.filter((f) => !f.is_deleted);
      }
      const loadedNotes = await db.notes.toArray();
      const loadedTags = await db.tags.toArray();

      const initialUnlocked = isVaultUnlocked();
      const loadedStateNotes = initialUnlocked
        ? (await decryptAllEncryptedNotesInDb()).updatedNotes
        : loadedNotes.map((n) => stripEncryptedNotePlaintext(n));

      setFolders(loadedFolders);
      setNotes(loadedStateNotes);
      setTags(loadedTags);

      // Select first folder if none selected or if previous selectedFolderId was deleted
      setSelectedFolderId((prev) => {
        if (prev && loadedFolders.some((f) => f.id === prev)) {
          return prev;
        }
        return loadedFolders.length > 0 ? loadedFolders[0].id : null;
      });

      // Select first note if none selected or if previous selectedNoteId was deleted
      const activeNotes = loadedNotes.filter((n) => !n.is_deleted);
      setSelectedNoteId((prev) => {
        if (prev && activeNotes.some((n) => n.id === prev)) {
          return prev;
        }
        return activeNotes.length > 0 ? activeNotes[0].id : null;
      });

      // Background check for legacy inline base64 attachments to ensure lean IndexedDB scalability
      setTimeout(() => {
        migrateAllNotesInlineAttachments().then(async ({ migratedNotesCount, totalSavedBytes }) => {
          if (migratedNotesCount > 0) {
            const savedKb = Math.round(totalSavedBytes / 1024);
            console.log(`[Qalam] Migrated ${migratedNotesCount} notes with legacy inline media to native Blobs, saving ~${savedKb} KB.`);
            if (isVaultUnlocked()) {
              const decRes = await decryptAllEncryptedNotesInDb();
              setNotes(decRes.updatedNotes);
            } else {
              const refreshed = await db.notes.toArray();
              setNotes(refreshed.map((n) => stripEncryptedNotePlaintext(n)));
            }
          }
        }).catch(() => {});
      }, 2500);
    } catch (err) {
      console.error('Failed to initialize database:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Anonymous telemetry app-open pings (at most 1 per app open session / day rollover / reconnect)
  useEffect(() => {
    let isDisposed = false;
    const capAppPlugin = (window as any)?.Capacitor?.Plugins?.App;
    let capAppListenerHandle: { remove?: () => Promise<void> | void } | null = null;

    const initialTimer = setTimeout(() => {
      if (!isDisposed) {
        void sendAppOpenPing();
      }
    }, 2500);

    const handleOnline = () => {
      if (!isDisposed) {
        void sendAppOpenPing();
      }
    };

    const handleVisibilityChange = () => {
      if (!isDisposed && document.visibilityState === 'visible') {
        void sendAppOpenPing();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (capAppPlugin && typeof capAppPlugin.addListener === 'function') {
      try {
        const listenerRes = capAppPlugin.addListener('appStateChange', (state: { isActive?: boolean }) => {
          if (!isDisposed && state?.isActive) {
            void sendAppOpenPing();
          }
        });
        if (listenerRes && typeof listenerRes.then === 'function') {
          listenerRes
            .then((handle: { remove?: () => Promise<void> | void }) => {
              if (isDisposed) {
                void handle?.remove?.();
              } else {
                capAppListenerHandle = handle;
              }
            })
            .catch(() => {});
        } else if (listenerRes && typeof listenerRes.remove === 'function') {
          capAppListenerHandle = listenerRes;
        }
      } catch {
        // Ignore Capacitor plugin unavailability
      }
    }

    return () => {
      isDisposed = true;
      clearTimeout(initialTimer);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      try {
        void capAppListenerHandle?.remove?.();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  useEffect(() => {
    return subscribeToCapturedErrors((report) => {
      setCapturedErrorReport(report);
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('qalam_language', settings.language);
      localStorage.setItem('qalam_theme', settings.theme);
    } catch {
      // Ignore storage errors
    }
  }, [settings.language, settings.theme]);

  // Robust Inactivity Auto-Lock Timer for Encrypted E2EE Vault
  const lastUserActivityRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!settings.e2ee.enabled || !vaultUnlocked) {
      return;
    }

    const autoLockMinutes = settings.e2ee.auto_lock_minutes ?? 15;
    if (autoLockMinutes <= 0) {
      return; // 0 = Never / Disabled
    }

    lastUserActivityRef.current = Date.now();

    // Throttled activity recorder (prevents thrashing on high-frequency mousemove)
    const recordActivity = () => {
      const now = Date.now();
      if (now - lastUserActivityRef.current > 1000) {
        lastUserActivityRef.current = now;
      }
    };

    const performLockIfInactive = () => {
      const elapsed = Date.now() - lastUserActivityRef.current;
      const timeoutMs = autoLockMinutes * 60 * 1000;
      if (elapsed >= timeoutMs) {
        lockVault();
        globalSearchEngine.clear();
        setVaultUnlocked(false);
        setNotes((prev) => prev.map((n) => stripEncryptedNotePlaintext(n)));
        const lockNotice =
          settings.language === 'id'
            ? `🔒 Brankas dikunci otomatis karena tidak ada aktivitas (${autoLockMinutes} menit)`
            : `🔒 Vault automatically locked due to inactivity (${autoLockMinutes} min)`;
        setSyncMessage(lockNotice);
        setTimeout(() => setSyncMessage(''), 6000);
        return true;
      }
      return false;
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        const didLock = performLockIfInactive();
        if (!didLock) {
          lastUserActivityRef.current = Date.now();
        }
      }
    };

    window.addEventListener('mousemove', recordActivity, { passive: true });
    window.addEventListener('keydown', recordActivity, { passive: true });
    window.addEventListener('touchstart', recordActivity, { passive: true });
    window.addEventListener('click', recordActivity, { passive: true });
    window.addEventListener('scroll', recordActivity, { passive: true });
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const intervalId = setInterval(() => {
      performLockIfInactive();
    }, 5000); // Check every 5 seconds for responsive locking

    return () => {
      window.removeEventListener('mousemove', recordActivity);
      window.removeEventListener('keydown', recordActivity);
      window.removeEventListener('touchstart', recordActivity);
      window.removeEventListener('click', recordActivity);
      window.removeEventListener('scroll', recordActivity);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      clearInterval(intervalId);
    };
  }, [vaultUnlocked, settings.e2ee.enabled, settings.e2ee.auto_lock_minutes, settings.language]);

  // Synchronize document root theme, language, and light/dark mode classes for accessibility and Tailwind
  useEffect(() => {
    const root = document.documentElement;
    root.lang = settings.language || 'id';
    root.classList.remove('qalam-dark', 'qalam-light', 'qalam-nord', 'light', 'dark');
    root.classList.add(settings.theme);
    if (settings.theme === 'qalam-light') {
      root.classList.add('light');
    } else {
      root.classList.add('dark');
    }
  }, [settings.theme, settings.language]);

  // Ref to hold current handleSync function for background and event-triggered auto-sync
  const handleSyncRef = useRef<(cfg?: SyncConfig) => Promise<void>>(() => Promise.resolve());
  const autoSyncDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const requestAutoSync = useCallback((delayMs: number = 6000) => {
    if (settings.sync.target === 'disabled') return;
    if (autoSyncDebounceTimerRef.current) {
      clearTimeout(autoSyncDebounceTimerRef.current);
    }
    autoSyncDebounceTimerRef.current = setTimeout(() => {
      if (!isSyncing) {
        handleSyncRef.current();
      }
    }, delayMs);
  }, [settings.sync.target, isSyncing]);

  const autoPublishDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Debounced auto-update to Google Apps Script / Sheets for published notes
  const requestAutoPublishToGAS = useCallback(
    (targetNote: Note) => {
      if (!targetNote.published_info?.is_published) return;
      if (targetNote.published_info?.is_encrypted) return;
      if (settings.gas?.auto_update_on_edit === false) return;
      const targetGasUrl = targetNote.published_info?.gas_url || settings.gas?.web_app_url;
      if (!targetGasUrl || targetGasUrl.trim() === '') return;

      const token = resolvePublishToken(settings.gas, targetGasUrl, settings.sync);
      if (!token) return;

      if (autoPublishDebounceTimerRef.current) {
        clearTimeout(autoPublishDebounceTimerRef.current);
      }

      autoPublishDebounceTimerRef.current = setTimeout(async () => {
        try {
          const author = targetNote.published_info?.author_name || settings.gas?.author_name || (settings.language === 'id' ? 'Anonim' : 'Anonymous');
          const res = await publishNoteToGAS(targetNote, targetGasUrl, author, {
            token,
            disableCopy: targetNote.published_info?.disable_copy,
          });
          if (res.success) {
            const now = Date.now();
            await db.notes.update(targetNote.id, {
              'published_info.published_at': now,
            });
            setNotes((prev) =>
              prev.map((n) =>
                n.id === targetNote.id && n.published_info
                  ? { ...n, published_info: { ...n.published_info, published_at: now } }
                  : n
              )
            );
          }
        } catch (err) {
          console.warn('Auto-publish note to GAS error:', err);
        }
      }, 3500);
    },
    [settings.gas, settings.sync, settings.language]
  );

  // Persist a note update: keep plaintext only in state for encrypted notes, store stripped envelope in IndexedDB
  const persistUpdatedNote = async (currentNote: Note, updatedFields: Partial<Note>): Promise<Note> => {
    const isEncrypted = Boolean(currentNote.is_encrypted || updatedFields.is_encrypted);
    const vaultUnlocked = isVaultUnlocked() && Boolean(getSessionMasterKey()) && Boolean(settings.e2ee.salt);

    let nextUpdatedTime =
      typeof updatedFields.updated_time === 'number' ? updatedFields.updated_time : Date.now();

    if (isEncrypted && !vaultUnlocked) {
      // Content fields cannot be modified while vault is locked
      const touchesContent =
        updatedFields.body !== undefined ||
        updatedFields.title !== undefined ||
        updatedFields.body_html !== undefined ||
        updatedFields.kanban_data !== undefined ||
        updatedFields.tags !== undefined ||
        updatedFields.attachments !== undefined;

      if (touchesContent) {
        console.warn('Cannot update content of encrypted note while vault is locked.');
        setIsUnlockVaultOpen(true);
        return currentNote;
      }

      // Metadata-only update while locked (e.g. folder_id, order, is_favorite, is_pinned, is_deleted)
      // MUST preserve existing updated_time so AES-GCM v2 AAD `${note.id}|${updated_time}` remains intact!
      nextUpdatedTime = currentNote.updated_time;
    }

    const updatedNote: Note = cleanNoteForDb({
      ...currentNote,
      ...updatedFields,
      updated_time: nextUpdatedTime,
      sync_status: 'pending',
    });

    if (updatedNote.is_encrypted) {
      if (vaultUnlocked) {
        const masterKey = getSessionMasterKey();
        if (masterKey) {
          try {
            const enc = await encryptNotePayloadForSync(updatedNote, settings.e2ee.salt, masterKey);
            updatedNote.encrypted_data = enc;
          } catch (e) {
            console.error('Critical: Failed to encrypt note payload for sync:', e);
            throw e;
          }
        }
      }
      setNotes((prev) => prev.map((n) => (n.id === currentNote.id ? updatedNote : n)));
      await db.notes.put(stripEncryptedNotePlaintext(updatedNote));
    } else {
      setNotes((prev) => prev.map((n) => (n.id === currentNote.id ? updatedNote : n)));
      await db.notes.put(updatedNote);
    }

    return updatedNote;
  };

  // Handle Note Update in Dexie & State
  const handleUpdateNote = async (updatedFields: Partial<Note>) => {
    if (!selectedNoteId) return;

    const currentNote = notes.find((n) => n.id === selectedNoteId);
    if (!currentNote) return;

    const updatedNote = await persistUpdatedNote(currentNote, updatedFields);
    requestAutoSync(5000);

    // Auto-update to web if note is published
    if (updatedNote.published_info?.is_published) {
      requestAutoPublishToGAS(updatedNote);
    }
  };

  // Handle Note Update by ID in Dexie & State (used by Kanban, etc.)
  const handleUpdateNoteById = async (noteId: string, updatedFields: Partial<Note>) => {
    const currentNote = notes.find((n) => n.id === noteId);
    if (!currentNote) return;

    if (currentNote.is_encrypted && !isVaultUnlocked()) {
      setIsUnlockVaultOpen(true);
      return;
    }

    const updatedNote = await persistUpdatedNote(currentNote, updatedFields);
    requestAutoSync(5000);

    if (updatedNote.published_info?.is_published) {
      requestAutoPublishToGAS(updatedNote);
    }
  };

  // Create New Note directly inside a Kanban Column
  const handleCreateNoteInKanban = async (title: string, folderId: string, status: KanbanStatus) => {
    const targetFolderId =
      folderId || selectedFolderId || (folders.length > 0 ? folders[0].id : 'folder-welcome-01');
    const newNoteId = 'note-' + Date.now();
    const now = Date.now();
    const cleanTitle = title.trim() || (settings.language === 'id' ? 'Tugas Baru' : 'New Task');

    const newNote: Note = cleanNoteForDb({
      id: newNoteId,
      folder_id: targetFolderId,
      title: cleanTitle,
      body: `- [ ] ${cleanTitle}`,
      is_todo: true,
      todo_completed: status === 'done' ? now : 0,
      todo_due: now + 86400000,
      tags: selectedTagId ? [selectedTagId] : [],
      kanban_status: status,
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now,
      updated_time: now,
      sync_status: 'pending',
      order: notes.length + 1,
    });

    await db.notes.put(newNote);
    setNotes((prev) => [newNote, ...prev]);
    requestAutoSync(5000);
  };

  const handleShowToast = (
    message: string,
    type: 'success' | 'info' | 'warning' = 'success',
    options?: { actionLabel?: string; onAction?: () => void; duration?: number }
  ) => {
    setToast({
      isOpen: true,
      message,
      type,
      actionLabel: options?.actionLabel,
      onAction: options?.onAction,
      duration: options?.duration,
    });
  };

  // Create New Note
  const handleCreateNote = async (isTodo: boolean = false) => {
    const targetFolderId =
      selectedFolderId || (folders.length > 0 ? folders[0].id : 'folder-welcome-01');

    const newNoteId = 'note-' + Date.now();
    const now = Date.now();

    const newNote: Note = cleanNoteForDb({
      id: newNoteId,
      folder_id: targetFolderId,
      title: isTodo ? 'New To-do' : 'New Note',
      body: isTodo ? '- [ ] First task' : '',
      is_todo: isTodo,
      todo_completed: 0,
      todo_due: isTodo ? now + 86400000 : 0,
      tags: selectedTagId ? [selectedTagId] : [],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now,
      updated_time: now,
      sync_status: 'pending',
      order: notes.length + 1,
    });

    await db.notes.put(newNote);
    setNotes((prev) => [newNote, ...prev]);
    setSelectedNoteId(newNoteId);
    setSelectedSpecialView(null);
    requestAutoSync(5000);
  };

  // Create New Project Kanban Board (as a dedicated Note with is_kanban: true)
  const handleCreateKanbanNote = async (folderId?: string, title?: string) => {
    const targetFolderId =
      folderId || selectedFolderId || (folders.length > 0 ? folders[0].id : 'folder-welcome-01');

    const newNoteId = 'note-' + Date.now();
    const now = Date.now();
    const isId = settings.language === 'id';
    const boardTitle = title || (isId ? 'Papan Proyek Baru' : 'New Project Board');
    const initialKanbanData = createInitialKanbanData(boardTitle, isId);
    const initialMarkdown = kanbanDataToMarkdown(initialKanbanData, boardTitle);

    const newNote: Note = cleanNoteForDb({
      id: newNoteId,
      folder_id: targetFolderId,
      title: boardTitle,
      body: initialMarkdown,
      is_todo: false,
      is_kanban: true,
      kanban_data: initialKanbanData,
      todo_completed: 0,
      todo_due: 0,
      tags: ['kanban', 'proyek'],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now,
      updated_time: now,
      sync_status: 'pending',
      order: notes.length + 1,
    });

    await db.notes.put(newNote);
    setNotes((prev) => [newNote, ...prev]);
    setSelectedNoteId(newNoteId);
    setSelectedSpecialView(null);
    if (folderId) setSelectedFolderId(folderId);
    if (isMobile) setMobileActiveView('editor');
    requestAutoSync(5000);
  };

  // Create New Note directly inside a specific Notebook (e.g. from Sidebar context menu)
  const handleCreateNoteInFolder = async (folderId: string, isTodo: boolean = false) => {
    const newNoteId = 'note-' + Date.now();
    const now = Date.now();
    const isId = settings.language === 'id';

    const newNote: Note = cleanNoteForDb({
      id: newNoteId,
      folder_id: folderId,
      title: isTodo ? (isId ? 'To-do Baru' : 'New To-do') : (isId ? 'Catatan Baru' : 'New Note'),
      body: isTodo ? '- [ ] ' : '',
      is_todo: isTodo,
      todo_completed: 0,
      todo_due: isTodo ? now + 86400000 : 0,
      tags: [],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now,
      updated_time: now,
      sync_status: 'pending',
      order: notes.length + 1,
    });

    await db.notes.put(newNote);
    setNotes((prev) => [newNote, ...prev]);
    setSelectedFolderId(folderId);
    setSelectedSpecialView(null);
    setSelectedNoteId(newNoteId);
    if (isMobile) setMobileActiveView('editor');
    requestAutoSync(5000);
  };

  const updateNoteMetadataSafe = async (noteId: string, fields: Partial<Note>) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) {
      await db.notes.update(noteId, { ...fields, sync_status: 'pending' });
      return;
    }
    const canReencrypt =
      !target.is_encrypted || (isVaultUnlocked() && Boolean(getSessionMasterKey()) && Boolean(settings.e2ee.salt));
    const nextUpdatedTime = canReencrypt ? Date.now() : target.updated_time;
    await persistUpdatedNote(target, { ...fields, updated_time: nextUpdatedTime });
  };

  // Toggle To-do Completion
  const handleToggleTodo = async (noteId: string, currentCompleted: number) => {
    const nextCompleted = currentCompleted ? 0 : Date.now();
    await updateNoteMetadataSafe(noteId, { todo_completed: nextCompleted });
    requestAutoSync(1000);

    const currentNote = notes.find((n) => n.id === noteId);
    if (currentNote?.published_info?.is_published) {
      requestAutoPublishToGAS({ ...currentNote, todo_completed: nextCompleted });
    }
  };

  // Toggle Star / Favorite
  const handleToggleStar = async (noteId: string, currentStar: boolean) => {
    await updateNoteMetadataSafe(noteId, { is_favorite: !currentStar });
    requestAutoSync(1000);
  };

  // Toggle Pin
  const handleTogglePin = async (noteId: string, currentPin: boolean) => {
    await updateNoteMetadataSafe(noteId, { is_pinned: !currentPin });
    requestAutoSync(1000);
  };

  // Duplicate Note
  const handleDuplicateNote = async (note: Note) => {
    if (note.is_encrypted && !isVaultUnlocked()) {
      setIsUnlockVaultOpen(true);
      return;
    }
    const dupId = 'note-' + Date.now();
    const now = Date.now();
    let dupNote: Note = cleanNoteForDb({
      ...note,
      id: dupId,
      title: `${note.title} (Copy)`,
      created_time: now,
      updated_time: now,
      sync_status: 'pending',
    });
    if (dupNote.is_encrypted && settings.e2ee.salt && getSessionMasterKey()) {
      dupNote.encrypted_data = await encryptNotePayloadForSync(dupNote, settings.e2ee.salt, getSessionMasterKey()!);
    }
    await db.notes.add(dupNote.is_encrypted ? stripEncryptedNotePlaintext(dupNote) : dupNote);
    setNotes((prev) => [dupNote, ...prev]);
    setSelectedNoteId(dupId);
    requestAutoSync(800);
  };

  // Resolve Sync Conflict Copy helpers
  const findOriginalNoteForConflict = (conflictNote: Note): Note | null => {
    if (conflictNote.conflict_original_id) {
      const byId = notes.find((n) => n.id === conflictNote.conflict_original_id && !n.is_deleted);
      if (byId) return byId;
    }
    const strippedTitle = (conflictNote.title || '')
      .replace(/\s*\(konflik\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s+-\s+[^)]+\)$/i, '')
      .trim();
    if (!strippedTitle) return null;
    return (
      notes.find(
        (n) =>
          n.id !== conflictNote.id &&
          !n.is_deleted &&
          !(n.tags || []).includes('konflik-sync') &&
          n.title.trim() === strippedTitle
      ) || null
    );
  };

  const handleDeleteConflictCopy = async (copyNote: Note) => {
    await db.notes.delete(copyNote.id);
    await addDeletedSyncId(copyNote.id);
    setNotes((prev) => prev.filter((n) => n.id !== copyNote.id));
    if (selectedNoteId === copyNote.id) {
      const orig = findOriginalNoteForConflict(copyNote);
      if (orig) setSelectedNoteId(orig.id);
      else setSelectedNoteId(null);
    }
    setConflictCompareTarget(null);
    handleShowToast(getT(settings.language).conflict_deleted_toast, 'info');
    requestAutoSync(800);
  };

  const handleUseConflictCopy = async (copyNote: Note, originalNote: Note | null) => {
    if (!originalNote) return;
    const strippedTitle = (copyNote.title || '')
      .replace(/\s*\(konflik\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s+-\s+[^)]+\)$/i, '')
      .trim();
    const cleanedTags = (copyNote.tags || []).filter((tag) => tag !== 'konflik-sync');

    await persistUpdatedNote(originalNote, {
      title: strippedTitle || originalNote.title,
      body: copyNote.body,
      body_html: copyNote.body_html,
      tags: cleanedTags,
      attachments: copyNote.attachments,
      is_kanban: copyNote.is_kanban,
      kanban_data: copyNote.kanban_data,
      is_todo: copyNote.is_todo,
      todo_completed: copyNote.todo_completed,
      todo_due: copyNote.todo_due,
      is_rtl: copyNote.is_rtl,
      text_direction: copyNote.text_direction,
    });

    await db.notes.delete(copyNote.id);
    await addDeletedSyncId(copyNote.id);
    setNotes((prev) => prev.filter((n) => n.id !== copyNote.id));
    setSelectedNoteId(originalNote.id);
    setConflictCompareTarget(null);
    handleShowToast(getT(settings.language).conflict_resolved_toast, 'success');
    requestAutoSync(800);
  };

  // Copy Entire Note as Markdown (Formatted for Social Media)
  const handleCopyNoteMarkdown = async (targetNote?: Note) => {
    const noteToCopy = targetNote || activeNote;
    if (!noteToCopy) return;

    let liveHtml: string | undefined = undefined;
    if (noteToCopy.id === selectedNoteId && editorMode === 'wysiwyg') {
      const editorRoot = document.querySelector('[contenteditable="true"]') as HTMLElement | null;
      if (editorRoot) {
        liveHtml = editorRoot.innerHTML;
      }
    }

    const res = await copyNoteAsMarkdown(noteToCopy, liveHtml);
    if (res.success) {
      const isId = settings.language === 'id';
      const cleanTitle = (noteToCopy.title || '').trim() || (isId ? 'Catatan' : 'Note');
      setToast({
        isOpen: true,
        message: isId
          ? `Seluruh teks "${cleanTitle}" berhasil disalin dalam format Markdown!`
          : `Note "${cleanTitle}" copied in Markdown format!`,
        type: 'success',
      });
    }
  };

  // Soft Delete Note (Move to Trash) with Confirmation
  const requestDeleteNote = (noteId: string) => {
    const note = notes.find((n) => n.id === noteId);
    if (!note) return;

    const isId = settings.language === 'id';
    const noteTitle = note.title || (isId ? 'Catatan tanpa judul' : 'Untitled note');

    setConfirmState({
      isOpen: true,
      title: isId ? 'Pindahkan Catatan ke Sampah?' : 'Move Note to Trash?',
      message: isId
        ? `Apakah Anda yakin ingin memindahkan "${noteTitle}" ke Keranjang Sampah?`
        : `Are you sure you want to move "${noteTitle}" to the Trash?`,
      subMessage: isId
        ? 'Catatan dapat dipulihkan kapan saja dari menu Keranjang Sampah.'
        : 'Notes can be restored at any time from the Trash folder.',
      confirmLabel: isId ? 'Pindahkan ke Sampah' : 'Move to Trash',
      cancelLabel: isId ? 'Batal' : 'Cancel',
      isDanger: true,
      onConfirm: async () => {
        await updateNoteMetadataSafe(noteId, { is_deleted: true });
        requestAutoSync(800);

        // Pick next active note
        const remaining = notes.filter((n) => n.id !== noteId && !n.is_deleted);
        if (remaining.length > 0) {
          setSelectedNoteId(remaining[0].id);
        } else {
          setSelectedNoteId(null);
        }
      },
    });
  };

  // Restore Note from Trash
  const handleRestoreNote = async (noteId: string) => {
    await updateNoteMetadataSafe(noteId, { is_deleted: false });
    requestAutoSync(800);
  };

  // Permanent Delete Note with Confirmation
  const requestPermanentDeleteNote = (noteId: string) => {
    const note = notes.find((n) => n.id === noteId);
    if (!note) return;

    const isId = settings.language === 'id';
    const noteTitle = note.title || (isId ? 'Catatan tanpa judul' : 'Untitled note');

    setConfirmState({
      isOpen: true,
      title: isId ? 'Hapus Catatan Secara Permanen?' : 'Permanently Delete Note?',
      message: isId
        ? `Catatan "${noteTitle}" akan dihapus selamanya.`
        : `Note "${noteTitle}" will be permanently deleted.`,
      subMessage: isId
        ? 'Peringatan: Tindakan ini tidak dapat dibatalkan.'
        : 'Warning: This action cannot be undone.',
      confirmLabel: isId ? 'Hapus Permanen' : 'Delete Permanently',
      cancelLabel: isId ? 'Batal' : 'Cancel',
      isDanger: true,
      onConfirm: async () => {
        if (note.published_info?.is_published) {
          const targetUrl = note.published_info.gas_url || settings.gas.web_app_url;
          const token = resolvePublishToken(settings.gas, targetUrl, settings.sync);
          unpublishNoteFromGAS(noteId, targetUrl, token);
        }
        setNotes((prev) => prev.filter((n) => n.id !== noteId));
        await db.notes.delete(noteId);
        await addDeletedSyncId(noteId);

        if (selectedNoteId === noteId) {
          const remainingTrash = notes.filter((n) => n.id !== noteId && n.is_deleted);
          if (remainingTrash.length > 0) {
            setSelectedNoteId(remainingTrash[0].id);
          } else {
            setSelectedNoteId(null);
          }
        }
        requestAutoSync(4000);
      },
    });
  };

  // Empty Trash with Confirmation
  const requestEmptyTrash = () => {
    const trashed = notes.filter((n) => n.is_deleted);
    const isId = settings.language === 'id';

    if (trashed.length === 0) return;

    setConfirmState({
      isOpen: true,
      title: isId ? 'Kosongkan Keranjang Sampah?' : 'Empty Trash?',
      message: isId
        ? `Semua ${trashed.length} catatan di keranjang sampah akan dihapus secara permanen.`
        : `All ${trashed.length} note(s) in the trash will be permanently deleted.`,
      subMessage: isId
        ? 'Peringatan: Tindakan ini tidak dapat dibatalkan.'
        : 'Warning: This action cannot be undone.',
      confirmLabel: isId ? 'Kosongkan Sampah' : 'Empty Trash',
      cancelLabel: isId ? 'Batal' : 'Cancel',
      isDanger: true,
      onConfirm: async () => {
        for (const n of trashed) {
          if (n.published_info?.is_published) {
            const targetUrl = n.published_info.gas_url || settings.gas.web_app_url;
            const token = resolvePublishToken(settings.gas, targetUrl, settings.sync);
            unpublishNoteFromGAS(n.id, targetUrl, token);
          }
          await db.notes.delete(n.id);
          await addDeletedSyncId(n.id);
        }
        setNotes((prev) => prev.filter((n) => !n.is_deleted));
        if (selectedSpecialView === 'trash') {
          setSelectedNoteId(null);
        }
        requestAutoSync(4000);
      },
    });
  };

  // Folder Operations
  const handleSaveFolder = async (title: string, parentId: string) => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    const now = Date.now();
    const sanitizedParentId = parentId || '';

    try {
      if (folderToEdit) {
        // Rename or re-parent existing notebook
        const updated: Folder = cleanFolderForDb({
          ...folderToEdit,
          title: trimmedTitle,
          parent_id: sanitizedParentId,
          updated_time: now,
          sync_status: 'pending',
          is_deleted: false,
        });
        await db.folders.put(updated);
        setFolders((prev) => prev.map((f) => (f.id === folderToEdit.id ? updated : f)));
      } else {
        // Create new notebook
        const uniqueId = 'folder-' + now + '-' + Math.random().toString(36).substring(2, 8);
        const newFolder: Folder = cleanFolderForDb({
          id: uniqueId,
          title: trimmedTitle,
          parent_id: sanitizedParentId,
          created_time: now,
          updated_time: now,
          sync_status: 'pending',
          is_deleted: false,
          order: folders.length + 1,
        });
        await db.folders.put(newFolder);
        setFolders((prev) => [...prev, newFolder]);
        setSelectedFolderId(newFolder.id);
        setSelectedSpecialView(null);
        setSelectedTagId(null);
      }
      requestAutoSync(5000);
    } catch (err) {
      console.error('Failed to save notebook to database:', err);
      throw err;
    } finally {
      setFolderToEdit(undefined);
    }
  };

  // Delete Folder with Confirmation Dialog
  const requestDeleteFolder = (folderId: string) => {
    const targetFolder = folders.find((f) => f.id === folderId);
    if (!targetFolder) return;

    const isId = settings.language === 'id';

    // Collect all descendant folder IDs (recursive)
    const getDescendantFolderIds = (pId: string): string[] => {
      const children = folders.filter((f) => f.parent_id === pId);
      let ids: string[] = [];
      for (const c of children) {
        ids.push(c.id);
        ids = ids.concat(getDescendantFolderIds(c.id));
      }
      return ids;
    };

    const allFolderIdsToDelete = [folderId, ...getDescendantFolderIds(folderId)];
    const notesInside = notes.filter(
      (n) => allFolderIdsToDelete.includes(n.folder_id) && !n.is_deleted
    );
    const subCount = allFolderIdsToDelete.length - 1;

    setConfirmState({
      isOpen: true,
      title: isId
        ? `Hapus Buku Catatan "${targetFolder.title}"?`
        : `Delete Notebook "${targetFolder.title}"?`,
      message: isId
        ? `Buku catatan "${targetFolder.title}" akan dihapus.${
            subCount > 0 ? ` Termasuk ${subCount} sub-buku catatan di dalamnya.` : ''
          }`
        : `Notebook "${targetFolder.title}" will be deleted.${
            subCount > 0 ? ` Including ${subCount} nested sub-notebook(s).` : ''
          }`,
      subMessage: isId
        ? notesInside.length > 0
          ? `${notesInside.length} catatan di dalamnya akan dipindahkan ke Keranjang Sampah.`
          : 'Tidak ada catatan aktif di dalam buku catatan ini.'
        : notesInside.length > 0
        ? `${notesInside.length} note(s) inside will be moved to Trash.`
        : 'There are no active notes inside.',
      confirmLabel: isId ? 'Hapus Buku Catatan' : 'Delete Notebook',
      cancelLabel: isId ? 'Batal' : 'Cancel',
      isDanger: true,
      onConfirm: async () => {
        const now = Date.now();

        // Auto-unpublish Wiki from Google Sheets to clean up sheet tab
        if (targetFolder.published_info?.is_published) {
          const targetUrl = targetFolder.published_info.gas_url || settings.gas.web_app_url;
          const token = resolvePublishToken(settings.gas, targetUrl, settings.sync);
          unpublishWikiFromGAS(
            targetFolder.id,
            targetFolder.title,
            targetUrl,
            token
          );
        }
        for (const fId of allFolderIdsToDelete) {
          const fObj = folders.find((f) => f.id === fId);
          if (fObj?.published_info?.is_published && fId !== targetFolder.id) {
            const targetUrl = fObj.published_info.gas_url || settings.gas.web_app_url;
            const token = resolvePublishToken(settings.gas, targetUrl, settings.sync);
            unpublishWikiFromGAS(
              fId,
              fObj.title,
              targetUrl,
              token
            );
          }
        }

        // Auto-unpublish published notes inside to delete rows from Google Sheets
        for (const n of notesInside) {
          if (n.published_info?.is_published) {
            const targetUrl = n.published_info.gas_url || settings.gas.web_app_url;
            const token = resolvePublishToken(settings.gas, targetUrl, settings.sync);
            unpublishNoteFromGAS(n.id, targetUrl, token);
          }
        }

        // 1. Soft-delete folders in IndexedDB so sync can propagate deletion to cloud & record tombstones
        for (const fId of allFolderIdsToDelete) {
          const updatedCount = await db.folders.update(fId, { is_deleted: true, updated_time: now, sync_status: 'pending' });
          if (updatedCount === 0) {
            // Guarantee row exists with is_deleted: true
            await db.folders.put({
              id: fId,
              title: 'Deleted Notebook',
              parent_id: '',
              created_time: now,
              updated_time: now,
              sync_status: 'pending',
              is_deleted: true,
              order: 0,
            });
          }
        }
        await addDeletedSyncIds(allFolderIdsToDelete);
        setFolders((prev) => prev.filter((f) => !allFolderIdsToDelete.includes(f.id)));

        // 2. Soft delete associated notes with pending sync status & record tombstones
        for (const n of notesInside) {
          await db.notes.update(n.id, { is_deleted: true, updated_time: now, sync_status: 'pending' });
        }
        await addDeletedSyncIds(notesInside.map((n) => n.id));
        setNotes((prev) =>
          prev.map((n) =>
            allFolderIdsToDelete.includes(n.folder_id)
              ? { ...n, is_deleted: true, updated_time: now, sync_status: 'pending' }
              : n
          )
        );

        // 3. Switch selected folder if deleted
        if (selectedFolderId && allFolderIdsToDelete.includes(selectedFolderId)) {
          const remainingFolders = folders.filter((f) => !allFolderIdsToDelete.includes(f.id) && !f.is_deleted);
          if (remainingFolders.length > 0) {
            setSelectedFolderId(remainingFolders[0].id);
          } else {
            setSelectedFolderId(null);
            setSelectedSpecialView('all');
          }
        }
        requestAutoSync(3000);
      },
    });
  };

  // Move Note to Folder (Drag and drop)
  const handleMoveNoteToFolder = async (noteId: string, targetFolderId: string) => {
    const note = notes.find((n) => n.id === noteId);
    if (!note || note.folder_id === targetFolderId) return;

    // Preserve updated_time if locked+encrypted so v2 AAD stays valid; bump & re-encrypt when unlocked
    const canReencrypt = !note.is_encrypted || (isVaultUnlocked() && Boolean(getSessionMasterKey()) && Boolean(settings.e2ee.salt));
    const nextUpdatedTime = canReencrypt ? Date.now() : note.updated_time;
    await persistUpdatedNote(note, {
      folder_id: targetFolderId,
      updated_time: nextUpdatedTime,
    });
    requestAutoSync(5000);
  };

  // Move Folder / Sub-folder (Drag and drop or context menu)
  const handleMoveFolder = async (folderId: string, newParentId: string) => {
    if (folderId === newParentId) return;

    // Check if newParentId is descendant of folderId to prevent circular dependency
    const isDescendant = (parentId: string, targetId: string): boolean => {
      const children = folders.filter((f) => f.parent_id === parentId);
      for (const child of children) {
        if (child.id === targetId) return true;
        if (isDescendant(child.id, targetId)) return true;
      }
      return false;
    };

    const isId = settings.language === 'id';

    if (newParentId && isDescendant(folderId, newParentId)) {
      setConfirmState({
        isOpen: true,
        title: isId ? 'Peringatan Pemindahan Folder' : 'Folder Move Warning',
        message: isId
          ? 'Tidak dapat memindahkan buku catatan ke dalam sub-folder miliknya sendiri!'
          : 'Cannot move a notebook into its own sub-notebook!',
        confirmLabel: 'OK',
        cancelLabel: isId ? 'Tutup' : 'Close',
        isDanger: false,
        onConfirm: () => {},
      });
      return;
    }

    const updatedTime = Date.now();
    const sanitizedParentId = newParentId || '';

    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId ? { ...f, parent_id: sanitizedParentId, updated_time: updatedTime, sync_status: 'pending' } : f
      )
    );

    const folderToUpdate = folders.find((f) => f.id === folderId);
    if (folderToUpdate) {
      const updated = cleanFolderForDb({
        ...folderToUpdate,
        parent_id: sanitizedParentId,
        updated_time: updatedTime,
        sync_status: 'pending',
      });
      await db.folders.put(updated);
      requestAutoSync(5000);
    }
  };

  // Create Tag
  const handleSaveNewTag = async (cleanTitle: string) => {
    const exists = tags.find((t) => t.title === cleanTitle);
    if (!exists) {
      const newTag: Tag = {
        id: 'tag-' + Date.now(),
        title: cleanTitle,
        created_time: Date.now(),
        updated_time: Date.now(),
      };
      await db.tags.add(newTag);
      setTags((prev) => [...prev, newTag]);
    }
  };

  // Delete Tag with Confirmation Dialog
  const requestDeleteTag = (tagId: string, tagTitle: string) => {
    const isId = settings.language === 'id';

    setConfirmState({
      isOpen: true,
      title: isId ? `Hapus Tag "${tagTitle}"?` : `Delete Tag "${tagTitle}"?`,
      message: isId
        ? `Apakah Anda yakin ingin menghapus tag "${tagTitle}"?`
        : `Are you sure you want to delete tag "${tagTitle}"?`,
      subMessage: isId
        ? 'Tag ini akan dilepaskan dari semua catatan yang menggunakannya.'
        : 'This tag will be removed from all notes that use it.',
      confirmLabel: isId ? 'Hapus Tag' : 'Delete Tag',
      cancelLabel: isId ? 'Batal' : 'Cancel',
      isDanger: true,
      onConfirm: async () => {
        // Delete tag and any subtags from tags table
        const matchingTags = await db.tags.filter((t) => isTagOrSubtag(t.title, tagTitle)).toArray();
        for (const mt of matchingTags) {
          await db.tags.delete(mt.id);
        }
        await db.tags.delete(tagId);
        setTags((prev) => prev.filter((t) => !isTagOrSubtag(t.title, tagTitle)));

        const notesWithTag = notes.filter((n) => (n.tags || []).some((t) => isTagOrSubtag(t, tagTitle)));
        for (const n of notesWithTag) {
          const nextTags = (n.tags || []).filter((t) => !isTagOrSubtag(t, tagTitle));
          await updateNoteMetadataSafe(n.id, { tags: nextTags });
        }

        if (selectedTagId && isTagOrSubtag(selectedTagId, tagTitle)) {
          setSelectedTagId(null);
          setSelectedSpecialView('all');
        }
      },

    });
  };

  // Save Settings
  const handleSaveSettings = async (newSettings: Partial<AppSettings>) => {
    const prevLanguage = settings.language;
    const updated = await saveSettings(newSettings);
    setSettings(updated);
    const newEditorMode = (updated.editor_mode as string) === 'split' ? 'markdown' : updated.editor_mode;
    setEditorMode(newEditorMode === 'markdown' ? 'markdown' : 'wysiwyg');
    if (updated.markdown_view_mode) {
      setMarkdownViewMode(updated.markdown_view_mode);
    }
    const unlockedNow = isVaultUnlocked();
    setVaultUnlocked(unlockedNow);

    if (newSettings.language && newSettings.language !== prevLanguage) {
      await updatePresetNotesLanguage(newSettings.language);
    }
    await refreshNotesAndFolders();
  };

  const refreshNotesAndFolders = async () => {
    const refreshedNotes = await db.notes.toArray();
    const allFolders = await db.folders.toArray();
    const loadedTags = await db.tags.toArray();
    const activeFolders = allFolders.filter((f) => !f.is_deleted);
    const activeNotes = refreshedNotes.filter((n) => !n.is_deleted);

    const currentUnlocked = isVaultUnlocked();
    const stateNotes = currentUnlocked
      ? (await decryptAllEncryptedNotesInDb()).updatedNotes
      : refreshedNotes.map((n) => stripEncryptedNotePlaintext(n));

    setNotes(stateNotes);
    setFolders(activeFolders);
    setTags(loadedTags);

    setSelectedFolderId((prev) => {
      if (prev && activeFolders.some((f) => f.id === prev)) return prev;
      return activeFolders.length > 0 ? activeFolders[0].id : null;
    });

    setSelectedNoteId((prev) => {
      if (prev && activeNotes.some((n) => n.id === prev)) return prev;
      return activeNotes.length > 0 ? activeNotes[0].id : null;
    });
  };

  // Synchronisation
  const handleSync = async (customSyncConfig?: SyncConfig) => {
    if (isSyncBlockedByKdfUpgrade()) {
      handleShowToast(
        settings.language === 'id'
          ? 'Sinkronisasi dinonaktifkan sementara selama peningkatan keamanan kunci berlangsung.'
          : 'Sync is paused while key security upgrade is running.',
        'warning'
      );
      return;
    }
    if (isSyncing) return;
    recordBreadcrumb('sync', `Started sync (${settings.sync.target})`);
    setIsSyncing(true);
    setSyncMessage(settings.language === 'id' ? 'Menghubungkan sinkronisasi...' : 'Synchronising...');

    try {
      const currentLatestSettings = await getSettings();
      const activeSyncConfig = customSyncConfig || currentLatestSettings.sync;

      const status = await executeSync(
        activeSyncConfig,
        (s) => {
          setSyncMessage(s.message);
        },
        currentLatestSettings.language || settings.language
      );
      setSyncMessage(status.message);

      if ((status.decryptionFailedCount || 0) > 0) {
        const failCount = status.decryptionFailedCount!;
        handleShowToast(
          (currentLatestSettings.language || settings.language) === 'id'
            ? `${failCount} catatan gagal didekripsi.`
            : `${failCount} note(s) failed to decrypt.`,
          'warning'
        );
      }

      // Reload updated notes, folders, and tags from Dexie (plaintext only in memory when unlocked)
      const refreshedNotes = await db.notes.toArray();
      const currentUnlocked = isVaultUnlocked();
      const syncStateNotes = currentUnlocked
        ? (await decryptAllEncryptedNotesInDb()).updatedNotes
        : refreshedNotes.map((n) => stripEncryptedNotePlaintext(n));
      setNotes(syncStateNotes);
      const allFolders = await db.folders.toArray();
      setFolders(allFolders.filter((f) => !f.is_deleted));
      const allTags = await db.tags.toArray();
      setTags(allTags);

      // If no note was selected, or current selected note is gone, select the first valid note
      const currentSelected = refreshedNotes.find((n) => n.id === selectedNoteId && !n.is_deleted);
      if (!currentSelected && refreshedNotes.length > 0) {
        const firstValid = refreshedNotes.find((n) => !n.is_deleted);
        if (firstValid) {
          setSelectedNoteId(firstValid.id);
        }
      }

      // Update last sync time
      const updatedSettings = await saveSettings({
        sync: {
          ...activeSyncConfig,
          last_sync_time: status.lastSync,
        },
      });
      setSettings(updatedSettings);

      if ((status.conflictsCount || 0) > 0) {
        const lang = currentLatestSettings.language || settings.language || 'id';
        const tr = getT(lang);
        handleShowToast(
          `${status.conflictsCount} ${tr.sync_conflict_toast_prefix} 'konflik-sync'.`,
          'warning',
          {
            duration: 8000,
            actionLabel: tr.sync_conflict_view_btn,
            onAction: () => {
              setSelectedSpecialView(null);
              setSelectedFolderId(null);
              setSelectedTagId('konflik-sync');
              if (isMobile) setMobileActiveView('notes');
            },
          }
        );
      }
    } catch (e: any) {
      setSyncMessage(settings.language === 'id' ? `Sinkronisasi gagal: ${e.message}` : `Sync failed: ${e.message}`);
    } finally {
      setIsSyncing(false);
      setTimeout(() => setSyncMessage(''), 5000);
    }
  };
  handleSyncRef.current = handleSync;

  // Background Auto-Sync timer
  useEffect(() => {
    if (settings.sync.target === 'disabled') return;
    const intervalMinutes = settings.sync.auto_sync_interval || 15;
    if (intervalMinutes <= 0) return;

    const intervalMs = intervalMinutes * 60 * 1000;
    const timer = setInterval(() => {
      if (!isSyncing) {
        handleSync();
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [settings.sync.target, settings.sync.auto_sync_interval, isSyncing]);

  // Sync when app/tab becomes visible
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && settings.sync.target !== 'disabled' && !isSyncing) {
        requestAutoSync(400);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [settings.sync.target, isSyncing, requestAutoSync]);

  // Export JSON Backup
  const handleExportData = async () => {
    const jsonStr = await exportAllData();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qalam-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export Obsidian & Joplin Compatible Vault (.zip)
  const handleExportObsidianVault = async () => {
    try {
      const blob = await exportToObsidianVaultZip(notes, folders, tags);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `qalam-obsidian-vault-${new Date().toISOString().split('T')[0]}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setToast({
        isOpen: true,
        message:
          settings.language === 'id'
            ? 'Arsip Obsidian Vault (.zip) berhasil diunduh!'
            : 'Obsidian Vault (.zip) archive downloaded successfully!',
        type: 'success',
      });
    } catch (err: any) {
      console.error('Export Obsidian vault error:', err);
    }
  };

  // Import Data (Accepts both .json standard backup and .zip Obsidian/Joplin Vault)
  const handleImportData = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check if ZIP archive (Obsidian or Joplin Markdown Vault)
    if (file.name.toLowerCase().endsWith('.zip')) {
      try {
        const res = await importVaultZip(file);
        setConfirmState({
          isOpen: true,
          title: res.success
            ? (settings.language === 'id' ? 'Impor Vault Berhasil' : 'Vault Import Successful')
            : (settings.language === 'id' ? 'Gagal Mengimpor Vault' : 'Vault Import Failed'),
          message: res.message,
          confirmLabel: 'OK',
          cancelLabel: settings.language === 'id' ? 'Tutup' : 'Close',
          isDanger: !res.success,
          onConfirm: () => {},
        });
        if (res.success) {
          loadData();
        }
      } catch (err: any) {
        setConfirmState({
          isOpen: true,
          title: settings.language === 'id' ? 'Kesalahan Impor' : 'Import Error',
          message: `${err.message || 'Gagal membaca berkas zip'}`,
          confirmLabel: 'OK',
          cancelLabel: settings.language === 'id' ? 'Tutup' : 'Close',
          isDanger: true,
          onConfirm: () => {},
        });
      }
      return;
    }

    // Standard JSON backup import
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const content = event.target?.result as string;
        const res = await importData(content);
        setConfirmState({
          isOpen: true,
          title: settings.language === 'id' ? 'Impor Berhasil' : 'Import Successful',
          message: settings.language === 'id'
            ? `Berhasil mengimpor ${res.notesImported} catatan dan ${res.foldersImported} buku catatan!`
            : `Successfully imported ${res.notesImported} notes and ${res.foldersImported} notebooks!`,
          confirmLabel: 'OK',
          cancelLabel: settings.language === 'id' ? 'Tutup' : 'Close',
          isDanger: false,
          onConfirm: () => {},
        });
        loadData();
      } catch (err: any) {
        setConfirmState({
          isOpen: true,
          title: settings.language === 'id' ? 'Kesalahan Impor' : 'Import Error',
          message: `${err.message}`,
          confirmLabel: 'OK',
          cancelLabel: settings.language === 'id' ? 'Tutup' : 'Close',
          isDanger: true,
          onConfirm: () => {},
        });
      }
    };
    reader.readAsText(file);
  };


  // Toggle Vault Lock
  const handleToggleVaultLock = () => {
    if (vaultUnlocked) {
      lockVault();
      globalSearchEngine.clear();
      setVaultUnlocked(false);
      setNotes((prev) => prev.map((n) => stripEncryptedNotePlaintext(n)));
    } else {
      setIsUnlockVaultOpen(true);
    }
  };

  const handleVaultUnlockedSuccess = async (migratedConfig?: E2EEConfig) => {
    setVaultUnlocked(true);
    if (migratedConfig) {
      setSettings((prev) => ({ ...prev, e2ee: migratedConfig }));
    }
    const res = await decryptAllEncryptedNotesInDb();
    setNotes(res.updatedNotes);
    if (res.failedCount > 0) {
      handleShowToast(
        settings.language === 'id'
          ? `${res.failedCount} catatan gagal didekripsi.`
          : `${res.failedCount} note(s) failed to decrypt.`,
        'warning'
      );
    }
  };

  // Toggle encryption on active note
  const handleToggleEncryptNote = async () => {
    if (!settings.e2ee.enabled) {
      setIsSettingsOpen(true);
      setSettingsInitialTab('encryption');
      return;
    }
    if (!vaultUnlocked) {
      setIsUnlockVaultOpen(true);
      return;
    }
    const current = notes.find((n) => n.id === selectedNoteId);
    if (!current) return;
    const nextEncrypted = !current.is_encrypted;
    const now = Date.now();
    await handleUpdateNote({
      is_encrypted: nextEncrypted,
      encrypted_data: nextEncrypted ? current.encrypted_data : undefined,
      updated_time: now,
    });
  };

  // Open / Follow WikiLink: Search existing note or create a new note with target title!
  const handleOpenWikiLink = async (targetTitle: string) => {
    if (!targetTitle) return;
    const norm = normalizeTitle(targetTitle);
    const existing = notes.find((n) => !n.is_deleted && normalizeTitle(n.title) === norm);
    if (existing) {
      setSelectedNoteId(existing.id);
      if (isMobile) setMobileActiveView('editor');
    } else {
      // Create new note with this title (Obsidian / Zettelkasten style)
      const targetFolderId = selectedFolderId || (folders.length > 0 ? folders[0].id : 'folder-welcome-01');
      const newNoteId = 'note-' + Date.now();
      const now = Date.now();
      const newNote: Note = {
        id: newNoteId,
        folder_id: targetFolderId,
        title: targetTitle.trim(),
        body: '',
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: [],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now,
        updated_time: now,
        sync_status: 'pending',
        order: notes.length + 1,
      };
      await db.notes.add(newNote);
      setNotes((prev) => [newNote, ...prev]);
      setSelectedNoteId(newNoteId);
      if (isMobile) setMobileActiveView('editor');
    }
  };

  // Open or Create Today's (or target date's) Daily Note
  const handleOpenDailyNote = async (targetDateStr?: string | unknown) => {
    let dateStr = typeof targetDateStr === 'string' && targetDateStr.trim().length > 0 ? targetDateStr.trim() : undefined;
    if (!dateStr) {
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      const dd = String(today.getDate()).padStart(2, '0');
      dateStr = `${yyyy}-${mm}-${dd}`;
    }
    const dailyTitle = settings.language === 'id' ? `Catatan Harian ${dateStr}` : `Daily Note ${dateStr}`;

    const existing = notes.find(
      (n) =>
        !n.is_deleted &&
        (normalizeTitle(n.title).includes(dateStr!) ||
          normalizeTitle(n.title) === normalizeTitle(dailyTitle))
    );

    if (existing) {
      setSelectedNoteId(existing.id);
      if (isMobile) setMobileActiveView('editor');
    } else {
      const templates = getTemplates(settings.language);
      const dailyTemplate = templates.find((t) => t.id === 'daily_planner') || templates[0];
      const initialContent = dailyTemplate
        ? renderTemplateContent(dailyTemplate.content, dailyTitle)
        : `# 📅 ${dailyTitle}\n\n`;

      const targetFolderId = selectedFolderId || (folders.length > 0 ? folders[0].id : 'folder-welcome-01');
      const newNoteId = 'note-' + Date.now();
      const now = Date.now();
      const newNote: Note = {
        id: newNoteId,
        folder_id: targetFolderId,
        title: dailyTitle,
        body: initialContent,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: ['harian'],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now,
        updated_time: now,
        sync_status: 'pending',
        order: notes.length + 1,
      };
      await db.notes.add(newNote);
      setNotes((prev) => [newNote, ...prev]);
      setSelectedNoteId(newNoteId);
      if (isMobile) setMobileActiveView('editor');
    }
  };

  // Split Screen Multi-Catatan (Dual Note View) Handlers
  const handleToggleSplitScreen = () => {
    setIsDualEditorOpen((prev) => {
      const next = !prev;
      if (next && !secondaryNoteId) {
        // Automatically pick the first other non-deleted note
        const other = notes.find((n) => !n.is_deleted && n.id !== selectedNoteId);
        if (other) setSecondaryNoteId(other.id);
      }
      return next;
    });
  };

  const handleOpenInSplitScreen = (noteId: string) => {
    setSecondaryNoteId(noteId);
    setIsDualEditorOpen(true);
  };

  const handleSwapNotes = () => {
    if (!secondaryNoteId || !selectedNoteId) return;
    const oldPrimary = selectedNoteId;
    setSelectedNoteId(secondaryNoteId);
    setSecondaryNoteId(oldPrimary);
  };

  const handleCreateSecondaryNote = async () => {
    const targetFolderId = selectedFolderId || (folders.length > 0 ? folders[0].id : 'folder-welcome-01');
    const newNoteId = 'note-' + Date.now();
    const now = Date.now();
    const newNote: Note = {
      id: newNoteId,
      folder_id: targetFolderId,
      title: settings.language === 'id' ? 'Catatan Referensi Baru' : 'New Reference Note',
      body: '',
      is_todo: false,
      todo_completed: 0,
      todo_due: 0,
      tags: [],
      is_favorite: false,
      is_pinned: false,
      is_deleted: false,
      is_encrypted: false,
      created_time: now,
      updated_time: now,
      sync_status: 'pending',
      order: notes.length + 1,
    };
    await db.notes.add(newNote);
    setNotes((prev) => [newNote, ...prev]);
    setSecondaryNoteId(newNoteId);
  };

  const handleUpdateSecondaryNote = async (updatedFields: Partial<Note>) => {
    if (!secondaryNoteId) return;
    const current = notes.find((n) => n.id === secondaryNoteId);
    if (!current) return;

    const updatedNote = await persistUpdatedNote(current, updatedFields);
    requestAutoSync(5000);

    if (updatedNote.published_info?.is_published) {
      requestAutoPublishToGAS(updatedNote);
    }
  };

  // Local OCR Handler: Insert extracted text into active note
  const handleInsertOCRText = async (extractedText: string) => {
    if (!extractedText || !selectedNoteId) return;
    const currentNote = notes.find((n) => n.id === selectedNoteId);
    if (!currentNote) return;
    const isId = settings.language === 'id';
    const ocrSnippet = `\n\n> 📷 **${isId ? 'Hasil Pindai Teks (OCR Lokal)' : 'Extracted Text (Local OCR)'}:**\n\n${extractedText}\n`;
    const newBody = (currentNote.body || '') + ocrSnippet;
    await handleUpdateNote({ body: newBody });
    setIsOCROpen(false);
  };

  // Export Note to PDF (Direct download without print dialog)
  const handleExportPdf = () => {
    const note = notes.find((n) => n.id === selectedNoteId);
    if (!note) return;
    const folder = folders.find((f) => f.id === note.folder_id);
    exportNoteToPdfDirect(note, folder?.title || 'Qalam Note');
  };

  // Export Note to Markdown (.md)
  const handleExportMarkdown = () => {
    const note = notes.find((n) => n.id === selectedNoteId);
    if (!note) return;
    exportNoteToMarkdown(note);
  };

  // Open Publish as Interactive Wiki Modal for a folder
  const handleOpenPublishWikiModal = (folder: Folder) => {
    setPublishWikiTargetFolder(folder);
    setIsPublishWikiOpen(true);
  };

  // Open Publish Note Modal for a specific note from contextual menu or note list
  const handleOpenPublishNoteModal = useCallback((note: Note) => {
    setSelectedNoteId(note.id);
    setPublishNoteTarget(note);
    setIsPublishOpen(true);
  }, []);

  // Apply Template
  const handleApplyTemplate = async (
    content: string,
    mode: 'replace' | 'append' | 'new_note',
    templateTitle: string
  ) => {
    const current = notes.find((n) => n.id === selectedNoteId);
    if (mode === 'new_note') {
      const targetFolderId = selectedFolderId || (folders.length > 0 ? folders[0].id : 'folder-welcome-01');
      const newNoteId = 'note-' + Date.now();
      const now = Date.now();
      const newNote: Note = {
        id: newNoteId,
        folder_id: targetFolderId,
        title: templateTitle,
        body: content,
        is_todo: false,
        todo_completed: 0,
        todo_due: 0,
        tags: [],
        is_favorite: false,
        is_pinned: false,
        is_deleted: false,
        is_encrypted: false,
        created_time: now,
        updated_time: now,
        sync_status: 'pending',
        order: notes.length + 1,
      };
      await db.notes.add(newNote);
      setNotes((prev) => [newNote, ...prev]);
      setSelectedNoteId(newNoteId);
      if (isMobile) setMobileActiveView('editor');
    } else if (current) {
      if (mode === 'replace') {
        handleUpdateNote({ body: content });
      } else {
        handleUpdateNote({ body: (current.body ? current.body + '\n\n' : '') + content });
      }
    }
    setIsTemplatesOpen(false);
  };

  // Insert Voice Memo into Active Note (Stores native Blob in IndexedDB attachments table)
  const handleInsertAudioMemo = async (audioDataUrl: string, audioTitle?: string, audioBlob?: Blob) => {
    const current = notes.find((n) => n.id === selectedNoteId);
    if (!current) return;
    const title = audioTitle || (settings.language === 'id' ? 'Memo Suara' : 'Voice Memo');

    try {
      const blob = audioBlob || (audioDataUrl ? dataUrlToBlob(audioDataUrl) : new Blob([], { type: 'audio/webm' }));
      const newAtt = await saveAttachment(blob, `${title}.webm`, 'audio/webm', current.id);

      const snippet = `\n\n### 🎙️ ${title}\n<audio controls src="attachment:${newAtt.id}" class="w-full max-w-[420px] my-2 block"></audio>\n`;
      const newBody = current.body ? current.body + snippet : snippet.trimStart();
      const isLight = settings.theme === 'qalam-light';
      const newHtml = markdownToHtml(newBody, isLight ? 'light' : 'dark');

      handleUpdateNote({
        body: newBody,
        body_html: newHtml,
        attachments: [...(current.attachments || []), newAtt],
        updated_time: Date.now(),
      });
    } catch (err) {
      console.warn('Failed to save audio attachment blob:', err);
    }
    setIsAudioRecordOpen(false);
  };

  // Insert Handwriting / Drawing Canvas Image into Active Note
  const handleInsertDrawing = async (
    drawingDataUrl: string,
    options?: { displayWidth?: string; width?: number; height?: number }
  ) => {
    const current = notes.find((n) => n.id === selectedNoteId);
    if (!current) return;
    const label = settings.language === 'id' ? 'Sketsa Tangan' : 'Handwriting Sketch';

    try {
      const blob = dataUrlToBlob(drawingDataUrl);
      const newAtt = await saveAttachment(blob, `${label}.png`, 'image/png', current.id);

      let snippet = '';
      if (options?.displayWidth && options.displayWidth !== '100%') {
        const widthVal =
          options.displayWidth.endsWith('%') || options.displayWidth.endsWith('px')
            ? options.displayWidth
            : `${options.displayWidth}px`;
        snippet = `\n\n### ✍️ ${label}\n<img src="attachment:${newAtt.id}" alt="${label}" width="${widthVal}" class="max-w-full h-auto rounded-lg my-2 inline-block" />\n`;
      } else {
        snippet = `\n\n### ✍️ ${label}\n![${label}](attachment:${newAtt.id})\n`;
      }
      const newBody = current.body ? current.body + snippet : snippet.trimStart();
      const isLight = settings.theme === 'qalam-light';
      const newHtml = markdownToHtml(newBody, isLight ? 'light' : 'dark');

      handleUpdateNote({
        body: newBody,
        body_html: newHtml,
        attachments: [...(current.attachments || []), newAtt],
        updated_time: Date.now(),
      });
    } catch (err) {
      console.warn('Failed to save drawing attachment blob:', err);
    }
    setIsDrawingModalOpen(false);
  };

  // Restore Note Revision Snapshot
  const handleRestoreRevision = (body: string, title?: string) => {
    const current = notes.find((n) => n.id === selectedNoteId);
    if (!current) return;
    const isLight = settings.theme === 'qalam-light';
    const newHtml = markdownToHtml(body, isLight ? 'light' : 'dark');
    handleUpdateNote({
      body,
      body_html: newHtml,
      ...(title ? { title } : {}),
      updated_time: Date.now(),
    });
    setIsRevisionHistoryOpen(false);
  };

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Universal Command Palette (Ctrl+K / Cmd+K) - Prevent propagation to any child modal
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
        setIsCommandPaletteOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        // Knowledge Graph View (Ctrl+G / Cmd+G)
        e.preventDefault();
        setIsGraphViewOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
        // Kanban Board (Ctrl+Shift+K)
        e.preventDefault();
        setIsKanbanOpen((prev) => !prev);
      } else if (e.altKey && e.key.toLowerCase() === 'k') {
        // Kanban Board (Alt+K)
        e.preventDefault();
        setIsKanbanOpen((prev) => !prev);
      } else if (e.altKey && e.key.toLowerCase() === 'd') {
        // Daily Note (Alt+D)
        e.preventDefault();
        handleOpenDailyNote();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
        // Revision History (Ctrl+Shift+H)
        e.preventDefault();
        if (selectedNoteId) setIsRevisionHistoryOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 't') {
        // Templates Gallery (Ctrl+Shift+T)
        e.preventDefault();
        setIsTemplatesOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        // Export Modal (Ctrl+P)
        if (selectedNoteId) {
          e.preventDefault();
          const curNote = notes.find((n) => n.id === selectedNoteId);
          if (curNote) setExportNoteModalTarget(curNote);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleCreateNote(false);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleCreateNote(true);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        // Synchronise shortcut (Ctrl+S / Cmd+S)
        e.preventDefault();
        handleSyncRef.current();
      } else if (e.key === 'F10') {
        e.preventDefault();
        setIsSidebarOpen((prev) => !prev);
      } else if (e.key === 'F11') {
        e.preventDefault();
        setIsNoteListOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [notes, selectedNoteId, selectedFolderId, settings.language]);

  // Synchronize Full-Text Inverted Index and run search with ranking
  const searchResultsMap = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return null;
    globalSearchEngine.syncNotes(notes);
    const results = globalSearchEngine.search(q, folders);
    const map = new Map<string, SearchResultItem>();
    for (const item of results) {
      map.set(item.note.id, item);
    }
    return map;
  }, [searchQuery, notes, folders]);

  // Derived filtered & sorted notes
  const filteredNotes = useMemo(() => {
    return notes
      .filter((note) => {
        // Trash View Filter
        if (selectedSpecialView === 'trash') {
          return note.is_deleted;
        }
        if (note.is_deleted) return false;

        // Special Views
        if (selectedSpecialView === 'starred') {
          if (!note.is_favorite) return false;
        } else if (selectedSpecialView === 'all') {
          // all active notes
        } else if (selectedTagId) {
          // Supports nested hierarchical tags (e.g. 'proyek' matches 'proyek/riset/islam')
          if (!note.tags || !note.tags.some((t) => isTagOrSubtag(t, selectedTagId))) return false;
        } else if (selectedFolderId) {
          const isDefaultFolder = selectedFolderId === (folders[0]?.id || 'folder-welcome-01');
          if (note.folder_id !== selectedFolderId && (!isDefaultFolder || note.folder_id)) return false;
        }

        // View Type Filter (Notes / Todos / Kanban)
        if (filter === 'notes_only' && (note.is_todo || note.is_kanban)) return false;
        if (filter === 'todos_only' && !note.is_todo) return false;
        if (filter === 'todos_incomplete' && (!note.is_todo || note.todo_completed > 0)) return false;
        if (filter === 'kanban_only' && !note.is_kanban) return false;

        // Search Query with Full-Text Inverted Index & Advanced Operators
        if (searchResultsMap) {
          if (!searchResultsMap.has(note.id)) return false;
        } else if (searchQuery.trim()) {
          if (!matchesAdvancedSearch(note, searchQuery, folders)) return false;
        }

        return true;
      })
      .sort((a, b) => {
        // Pinned notes always on top (unless trash)
        if (selectedSpecialView !== 'trash') {
          if (a.is_pinned && !b.is_pinned) return -1;
          if (!a.is_pinned && b.is_pinned) return 1;
        }

        // If actively searching with text query, prioritize higher relevance search scores!
        if (searchResultsMap) {
          const scoreA = searchResultsMap.get(a.id)?.score || 0;
          const scoreB = searchResultsMap.get(b.id)?.score || 0;
          if (scoreB !== scoreA) {
            return scoreB - scoreA;
          }
        }

        let valA = a[sortField];
        let valB = b[sortField];

        if (sortField === 'title') {
          return sortOrder === 'asc'
            ? (valA as string).localeCompare(valB as string)
            : (valB as string).localeCompare(valA as string);
        }

        return sortOrder === 'asc' ? Number(valA) - Number(valB) : Number(valB) - Number(valA);
      });
  }, [
    notes,
    folders,
    selectedSpecialView,
    selectedTagId,
    selectedFolderId,
    filter,
    searchQuery,
    searchResultsMap,
    sortField,
    sortOrder,
  ]);


  // Selected Note Object
  const activeNote = useMemo(() => {
    return notes.find((n) => n.id === selectedNoteId) || null;
  }, [notes, selectedNoteId]);

  // Secondary Note Object for Side-by-Side Dual View
  const secondaryNote = useMemo(() => {
    if (!secondaryNoteId) return null;
    return notes.find((n) => n.id === secondaryNoteId && !n.is_deleted) || null;
  }, [notes, secondaryNoteId]);

  // Note counts
  const noteCountsByFolder = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of notes) {
      if (!n.is_deleted) {
        counts[n.folder_id] = (counts[n.folder_id] || 0) + 1;
      }
    }
    return counts;
  }, [notes]);

  const noteCountsByTag = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of notes) {
      if (!n.is_deleted && n.tags) {
        for (const t of n.tags) {
          counts[t] = (counts[t] || 0) + 1;
        }
      }
    }
    return counts;
  }, [notes]);

  const activeNotesCount = notes.filter((n) => !n.is_deleted).length;
  const starredNotesCount = notes.filter((n) => !n.is_deleted && n.is_favorite).length;
  const trashNotesCount = notes.filter((n) => n.is_deleted).length;

  // Selected folder and tag titles for note list header
  const currentFolderTitle = folders.find((f) => f.id === selectedFolderId)?.title;

  // If in public Zim-Style Interactive Wiki reader mode (?w=... or ?k=... with isWiki: true)
  if (publicWikiState.active) {
    const handleBackToAppFromWiki = () => {
      if (typeof window !== 'undefined') {
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
        window.location.hash = '';
      }
      setPublicWikiState({
        active: false,
        wikiId: null,
        bundle: null,
        isLoading: false,
        errorMessage: null,
      });
    };

    return (
      <PublicWikiReaderView
        wikiBundle={publicWikiState.bundle}
        isLoading={publicWikiState.isLoading}
        errorMessage={publicWikiState.errorMessage}
        onBackToApp={handleBackToAppFromWiki}
      />
    );
  }

  // If in public reader mode (?k=... or #public-preview-...)
  if (publicReaderState.active) {
    const localNote = publicReaderState.noteId
      ? notes.find((n) => n.id === publicReaderState.noteId)
      : null;

    const handleBackToApp = () => {
      if (typeof window !== 'undefined') {
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
        window.location.hash = '';
      }
      setPublicReaderState({
        active: false,
        noteId: null,
        remoteNote: null,
        isLoadingRemote: false,
        errorMessage: null,
      });
    };

    return (
      <PublicReaderView
        note={localNote}
        remoteNote={publicReaderState.remoteNote}
        authorName={publicReaderState.author || settings.gas.author_name || 'Anonymous'}
        gasUrl={publicReaderState.gasUrl}
        noteId={publicReaderState.noteId || undefined}
        isKanbanHint={publicReaderState.isKanban}
        disableCopyHint={publicReaderState.disableCopy || publicReaderState.remoteNote?.disable_copy}
        isLoadingRemote={publicReaderState.isLoadingRemote && !localNote}
        errorMessage={
          !localNote && !publicReaderState.remoteNote && !publicReaderState.isLoadingRemote
            ? publicReaderState.errorMessage
            : null
        }
        onBackToApp={handleBackToApp}
      />
    );
  }

  if (isLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex h-screen w-screen items-center justify-center bg-[#1d273b] text-slate-200"
      >
        <div className="flex flex-col items-center gap-3">
          <QalamIcon className="w-12 h-12 shadow-xl animate-pulse" aria-hidden="true" />
          <span className="text-xs font-medium text-slate-300">Memuat Qalam Note...</span>
        </div>
      </div>
    );
  }

  const t = getT(settings.language);
  const anyModalOpen =
    isSettingsOpen ||
    isPublishOpen ||
    isNewFolderOpen ||
    isNoteInfoOpen ||
    isUnlockVaultOpen ||
    isGASHelpOpen ||
    confirmState.isOpen ||
    isNewTagOpen ||
    isCheatSheetOpen ||
    isCommandPaletteOpen ||
    isGraphViewOpen ||
    isTemplatesOpen ||
    isRevisionHistoryOpen ||
    isAudioRecordOpen ||
    isDrawingModalOpen ||
    Boolean(exportNoteModalTarget) ||
    Boolean(exportFolderModalTarget) ||
    isPublishWikiOpen ||
    isDailyCalendarOpen ||
    isSRSOpen ||
    isOCROpen ||
    isKanbanOpen ||
    isFeedbackOpen ||
    Boolean(capturedErrorReport) ||
    Boolean(conflictCompareTarget);

  return (
    <div className={`flex flex-col h-screen w-screen overflow-hidden ${settings.theme}`}>
      <a href="#main-content" className="qalam-skip-link">
        {t.skip_to_content}
      </a>

      <div
        inert={anyModalOpen || undefined}
        aria-hidden={anyModalOpen ? true : undefined}
        className="flex flex-col flex-1 min-h-0 overflow-hidden"
      >
      {/* Qalam Top Menu & Quick Action Bar (Desktop / Tablet only) */}
      {!isMobile && (
        <TopMenuBar
          onNewNote={() => handleCreateNote(false)}
          onNewTodo={() => handleCreateNote(true)}
          onNewKanban={() => handleCreateKanbanNote()}
          onNewFolder={() => {
            setFolderToEdit(undefined);
            setFolderParentId('');
            setIsNewFolderOpen(true);
          }}
          onSync={handleSync}
          isSyncing={isSyncing}
          onOpenSettings={(tab?: string) => {
            setSettingsInitialTab(tab || 'general');
            setIsSettingsOpen(true);
          }}
          isSidebarOpen={isSidebarOpen}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          isNoteListOpen={isNoteListOpen}
          onToggleNoteList={() => setIsNoteListOpen(!isNoteListOpen)}
          editorMode={editorMode}
          markdownViewMode={markdownViewMode}
          onMarkdownViewModeChange={(v) => {
            setMarkdownViewMode(v);
            handleSaveSettings({ markdown_view_mode: v });
          }}
          onOpenCheatSheet={(mathOnly) => {
            setIsCheatSheetMathOnly(editorMode === 'wysiwyg' || !!mathOnly);
            setIsCheatSheetOpen(true);
          }}
          isE2EEEnabled={settings.e2ee.enabled}
          isVaultUnlocked={vaultUnlocked}
          onToggleVaultLock={handleToggleVaultLock}
          onExportBackup={handleExportData}
          onImportBackup={() => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.json';
            input.onchange = (e: any) => handleImportData(e);
            input.click();
          }}
          onOpenGASHelp={() => setIsGASHelpOpen(true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenDailyNote={handleOpenDailyNote}
          onOpenGraphView={() => setIsGraphViewOpen(true)}
          onOpenTemplates={() => setIsTemplatesOpen(true)}
          onOpenExportModal={() => activeNote && setExportNoteModalTarget(activeNote)}
          onCopyMarkdown={() => handleCopyNoteMarkdown()}
          onToggleSplitScreen={handleToggleSplitScreen}
          isSplitScreen={isDualEditorOpen}
          onOpenOCR={() => setIsOCROpen(true)}
          onOpenSRS={() => setIsSRSOpen(true)}
          onOpenDailyCalendar={() => setIsDailyCalendarOpen(true)}
          onOpenKanban={() => setIsKanbanOpen(true)}
          onOpenFeedback={() => setIsFeedbackOpen(true)}
          language={settings.language}
          theme={settings.theme}
        />
      )}

      {/* Mobile Top Bar (Phone only) */}
      {isMobile && (
        <MobileTopBar
          view={mobileActiveView}
          onNavigate={(v) => {
            if (v === 'editor' && !activeNote && filteredNotes.length > 0) {
              setSelectedNoteId(filteredNotes[0].id);
            }
            setMobileActiveView(v);
          }}
          folderTitle={currentFolderTitle}
          tagTitle={selectedTagId}
          isTrashView={selectedSpecialView === 'trash'}
          notesCount={filteredNotes.length}
          activeNote={activeNote}
          sortField={sortField}
          sortOrder={sortOrder}
          onSortChange={(field, order) => {
            setSortField(field);
            setSortOrder(order);
          }}
          onNewNote={() => handleCreateNote(false)}
          onNewTodo={() => handleCreateNote(true)}
          onNewKanban={() => handleCreateKanbanNote()}
          onCreateFolder={() => {
            setFolderToEdit(undefined);
            setFolderParentId('');
            setIsNewFolderOpen(true);
          }}
          onSync={handleSync}
          isSyncing={isSyncing}
          onOpenSettings={(tab?: string) => {
            setSettingsInitialTab(tab || 'general');
            setIsSettingsOpen(true);
          }}
          onOpenFeedback={() => setIsFeedbackOpen(true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenDailyNote={handleOpenDailyNote}
          onOpenGraphView={() => setIsGraphViewOpen(true)}
          onOpenTemplates={() => setIsTemplatesOpen(true)}
          onOpenVoiceRecorder={() => setIsAudioRecordOpen(true)}
          onOpenDrawingCanvas={() => setIsDrawingModalOpen(true)}
          onOpenRevisionHistory={() => setIsRevisionHistoryOpen(true)}
          onExportPdf={handleExportPdf}
          onExportMarkdown={handleExportMarkdown}
          onOpenExportModal={() => activeNote && setExportNoteModalTarget(activeNote)}
          onOpenKanban={() => setIsKanbanOpen(true)}
          onCopyMarkdown={() => handleCopyNoteMarkdown()}
          mobileReadingMode={mobileReadingMode}
          onToggleReadingMode={() => setMobileReadingMode((prev) => !prev)}
          isVaultUnlocked={vaultUnlocked}
          onToggleEncrypt={handleToggleEncryptNote}
          onOpenPublish={() => setIsPublishOpen(true)}
          onOpenInfo={() => setIsNoteInfoOpen(true)}
          onOpenCheatSheet={() => {
            setIsCheatSheetMathOnly(false);
            setIsCheatSheetOpen(true);
          }}
          onDuplicateNote={handleDuplicateNote}
          onDeleteNote={requestDeleteNote}
          language={settings.language}
          theme={settings.theme}
        />
      )}

      {/* Main 3-Column / Responsive Layout */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* On Mobile (< 768px): Show either Sidebar, NoteList, or NoteEditor depending on mobileActiveView */}
        {isMobile ? (
          <>
            {mobileActiveView === 'sidebar' && (
              <div className="w-full h-full flex-1 overflow-hidden">
                <Sidebar
                  folders={folders}
                  tags={tags}
                  noteCountsByFolder={noteCountsByFolder}
                  noteCountsByTag={noteCountsByTag}
                  totalNotesCount={activeNotesCount}
                  starredCount={starredNotesCount}
                  trashCount={trashNotesCount}
                  notes={notes}
                  selectedNoteId={selectedNoteId}
                  onSelectNote={(id) => {
                    setSelectedNoteId(id);
                    setMobileActiveView('editor');
                  }}
                  onDeleteNote={requestDeleteNote}
                  onToggleStar={handleToggleStar}
                  onTogglePin={handleTogglePin}
                  onToggleTodo={handleToggleTodo}
                  onDuplicateNote={handleDuplicateNote}
                  onOpenInSplitScreen={(noteId) => {
                    setSecondaryNoteId(noteId);
                    setIsDualEditorOpen(true);
                  }}
                  onOpenExportNoteModal={(note) => setExportNoteModalTarget(note)}
                  onOpenPublishModal={handleOpenPublishNoteModal}
                  onCopyNoteMarkdown={handleCopyNoteMarkdown}
                  selectedFolderId={selectedFolderId}
                  selectedTagId={selectedTagId}
                  selectedSpecialView={selectedSpecialView}
                  onSelectFolder={(id) => {
                    setSelectedFolderId(id);
                    setSelectedSpecialView(null);
                    setSelectedTagId(null);
                    const folderNotes = notes.filter((n) => n.folder_id === id && !n.is_deleted);
                    if (folderNotes.length > 0) {
                      if (!selectedNoteId || !folderNotes.some((n) => n.id === selectedNoteId)) {
                        setSelectedNoteId(folderNotes[0].id);
                      }
                    } else {
                      setSelectedNoteId(null);
                    }
                    setMobileActiveView('notes');
                  }}
                  onSelectTag={(tagTitle) => {
                    setSelectedTagId(tagTitle);
                    setSelectedSpecialView(null);
                    setSelectedFolderId(null);
                    setMobileActiveView('notes');
                  }}
                  onSelectSpecialView={(view) => {
                    setSelectedSpecialView(view);
                    setSelectedTagId(null);
                    setMobileActiveView('notes');
                  }}
                  onCreateFolder={(parentId) => {
                    setFolderToEdit(undefined);
                    setFolderParentId(parentId || '');
                    setIsNewFolderOpen(true);
                  }}
                  onRenameFolder={(folder) => {
                    setFolderToEdit(folder);
                    setIsNewFolderOpen(true);
                  }}
                  onDeleteFolder={requestDeleteFolder}
                  onCreateTag={() => setIsNewTagOpen(true)}
                  onDeleteTag={requestDeleteTag}
                  onOpenSettings={() => {
                    setSettingsInitialTab('general');
                    setIsSettingsOpen(true);
                  }}
                  onSync={handleSync}
                  isSyncing={isSyncing}
                  lastSyncTime={settings.sync.last_sync_time}
                  isE2EEEnabled={settings.e2ee.enabled}
                  isVaultUnlocked={vaultUnlocked}
                  onToggleVaultLock={handleToggleVaultLock}
                  onEmptyTrash={requestEmptyTrash}
                  onMoveFolder={handleMoveFolder}
                  onMoveNoteToFolder={handleMoveNoteToFolder}
                  onOpenGraphView={() => setIsGraphViewOpen(true)}
                  onOpenExportFolderModal={(folder) => setExportFolderModalTarget(folder)}
                  onOpenPublishWiki={handleOpenPublishWikiModal}
                  onOpenDailyNote={() => handleOpenDailyNote()}
                  onOpenDailyCalendar={() => setIsDailyCalendarOpen(true)}
                  onOpenKanban={() => setIsKanbanOpen(true)}
                  onCreateNoteInFolder={handleCreateNoteInFolder}
                  onCreateKanbanInFolder={handleCreateKanbanNote}
                  onOpenFeedback={() => setIsFeedbackOpen(true)}
                  language={settings.language}
                  theme={settings.theme}
                />
              </div>
            )}

            {mobileActiveView === 'notes' && (
              <div className="w-full h-full flex-1 overflow-hidden">
                <NoteList
                  notes={filteredNotes}
                  selectedNoteId={selectedNoteId}
                  onSelectNote={(id) => {
                    setSelectedNoteId(id);
                    setMobileReadingMode(false);
                    setMobileActiveView('editor');
                  }}
                  onToggleTodo={handleToggleTodo}
                  onToggleStar={handleToggleStar}
                  onTogglePin={handleTogglePin}
                  onDuplicateNote={handleDuplicateNote}
                  onDeleteNote={requestDeleteNote}
                  sortField={sortField}
                  sortOrder={sortOrder}
                  onSortChange={(field, order) => {
                    setSortField(field);
                    setSortOrder(order);
                  }}
                  filter={filter}
                  onFilterChange={setFilter}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  folderTitle={currentFolderTitle}
                  selectedFolderId={selectedFolderId}
                  onMoveNoteToFolder={handleMoveNoteToFolder}
                  tagTitle={selectedTagId || undefined}
                  isTrashView={selectedSpecialView === 'trash'}
                  onRestoreNote={handleRestoreNote}
                  onPermanentDeleteNote={requestPermanentDeleteNote}
                  dateFormat={settings.date_format}
                  timeFormat={settings.time_format}
                  language={settings.language}
                  theme={settings.theme}
                  onBackToSidebar={() => setMobileActiveView('sidebar')}
                  isMobile={true}
                  onNewNote={() => handleCreateNote(false)}
                  onNewTodo={() => handleCreateNote(true)}
                  onNewKanban={() => handleCreateKanbanNote()}
                  onOpenDailyNote={handleOpenDailyNote}
                  onOpenTemplates={() => setIsTemplatesOpen(true)}
                  onOpenExportNoteModal={(note) => setExportNoteModalTarget(note)}
                  onOpenPublishModal={handleOpenPublishNoteModal}
                  onOpenInSplitScreen={handleOpenInSplitScreen}
                  onCopyNoteMarkdown={handleCopyNoteMarkdown}
                  onCompareConflictNote={(note) => setConflictCompareTarget(note)}
                  folders={folders}
                  isVaultUnlocked={vaultUnlocked}
                />
              </div>
            )}

            {mobileActiveView === 'editor' && (
              <main id="main-content" tabIndex={-1} aria-label={t.main_editor} className="w-full h-full flex-1 min-w-0 overflow-hidden">
                {activeNote ? (
                  <NoteEditor
                    key={`mobile-${activeNote.id}`}
                    note={activeNote}
                    folders={folders}
                    availableTags={tags.map((t) => t.title)}
                    allNotes={notes}
                    settingsEditorMode={editorMode}
                    markdownViewMode={markdownViewMode}
                    isVaultUnlocked={vaultUnlocked}
                    onUpdateNote={handleUpdateNote}
                    onMarkdownViewModeChange={(v) => {
                      setMarkdownViewMode(v);
                      handleSaveSettings({ markdown_view_mode: v });
                    }}
                    onOpenPublish={() => setIsPublishOpen(true)}
                    onOpenInfo={() => setIsNoteInfoOpen(true)}
                    onToggleEncrypt={handleToggleEncryptNote}
                    onRequestUnlock={() => setIsUnlockVaultOpen(true)}
                    onBackToNotes={() => setMobileActiveView('notes')}
                    onOpenWikiLink={handleOpenWikiLink}
                    onOpenTemplates={() => setIsTemplatesOpen(true)}
                    onOpenGraphView={() => setIsGraphViewOpen(true)}
                    onOpenRevisionHistory={() => setIsRevisionHistoryOpen(true)}
                    onOpenVoiceRecorder={() => setIsAudioRecordOpen(true)}
                    onOpenDrawingCanvas={() => setIsDrawingModalOpen(true)}
                    onExportPdf={handleExportPdf}
                    onExportMarkdown={handleExportMarkdown}
                    onOpenExportModal={() => setExportNoteModalTarget(activeNote)}
                    onShowToast={(msg, type) => setToast({ isOpen: true, message: msg, type: type || 'success' })}
                    language={settings.language}
                    theme={settings.theme}
                    isMobile={true}
                    mobileReadingMode={mobileReadingMode}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center h-full bg-[#1b2434] text-slate-300 p-6 text-center">
                    <span className="text-sm">
                      {settings.language === 'id' ? 'Tidak ada catatan dipilih' : 'No note selected'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCreateNote(false)}
                      className="mt-3 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition shadow-md"
                    >
                      {settings.language === 'id' ? 'Buat Catatan Baru' : 'Create a Note'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileActiveView('notes')}
                      className="mt-2 text-xs text-blue-400 hover:underline"
                    >
                      {settings.language === 'id' ? '← Lihat Daftar Catatan' : '← View Notes List'}
                    </button>
                  </div>
                )}
              </main>
            )}
            {mobileActiveView !== 'editor' && (
              <div id="main-content" tabIndex={-1} className="sr-only" aria-hidden="true" />
            )}
          </>
        ) : (
          /* Desktop (>= 1024px) & Tablet (768px - 1023px) */
          <>
            {/* Tablet Mode: Sidebar as slide-over drawer with backdrop */}
            {isTablet ? (
              <>
                {isSidebarOpen && (
                  <>
                    <button
                      type="button"
                      aria-label={t.close_sidebar}
                      className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 transition-opacity border-0 cursor-default"
                      onClick={() => setIsSidebarOpen(false)}
                    />
                    <div className="fixed inset-y-0 left-0 z-50 w-72 h-full bg-[#18202e] shadow-2xl animate-in slide-in-from-left duration-200">
                      <Sidebar
                        folders={folders}
                        tags={tags}
                        noteCountsByFolder={noteCountsByFolder}
                        noteCountsByTag={noteCountsByTag}
                        totalNotesCount={activeNotesCount}
                        starredCount={starredNotesCount}
                        trashCount={trashNotesCount}
                        notes={notes}
                        selectedNoteId={selectedNoteId}
                        onSelectNote={(id) => {
                          setSelectedNoteId(id);
                          setIsSidebarOpen(false);
                        }}
                        onDeleteNote={requestDeleteNote}
                        onToggleStar={handleToggleStar}
                        onTogglePin={handleTogglePin}
                        onToggleTodo={handleToggleTodo}
                        onDuplicateNote={handleDuplicateNote}
                        onOpenInSplitScreen={(noteId) => {
                          setSecondaryNoteId(noteId);
                          setIsDualEditorOpen(true);
                        }}
                        onOpenExportNoteModal={(note) => setExportNoteModalTarget(note)}
                        onOpenPublishModal={handleOpenPublishNoteModal}
                        onCopyNoteMarkdown={handleCopyNoteMarkdown}
                        selectedFolderId={selectedFolderId}
                        selectedTagId={selectedTagId}
                        selectedSpecialView={selectedSpecialView}
                        onSelectFolder={(id) => {
                          setSelectedFolderId(id);
                          setSelectedSpecialView(null);
                          setSelectedTagId(null);
                          const folderNotes = notes.filter((n) => n.folder_id === id && !n.is_deleted);
                          if (folderNotes.length > 0) {
                            if (!selectedNoteId || !folderNotes.some((n) => n.id === selectedNoteId)) {
                              setSelectedNoteId(folderNotes[0].id);
                            }
                          } else {
                            setSelectedNoteId(null);
                          }
                          setIsSidebarOpen(false);
                        }}
                        onSelectTag={(tagTitle) => {
                          setSelectedTagId(tagTitle);
                          setSelectedSpecialView(null);
                          setSelectedFolderId(null);
                          setIsSidebarOpen(false);
                        }}
                        onSelectSpecialView={(view) => {
                          setSelectedSpecialView(view);
                          setSelectedTagId(null);
                          setIsSidebarOpen(false);
                        }}
                        onCreateFolder={(parentId) => {
                          setFolderToEdit(undefined);
                          setFolderParentId(parentId || '');
                          setIsNewFolderOpen(true);
                        }}
                        onRenameFolder={(folder) => {
                          setFolderToEdit(folder);
                          setIsNewFolderOpen(true);
                        }}
                        onDeleteFolder={requestDeleteFolder}
                        onCreateTag={() => setIsNewTagOpen(true)}
                        onDeleteTag={requestDeleteTag}
                        onOpenSettings={() => {
                          setSettingsInitialTab('general');
                          setIsSettingsOpen(true);
                        }}
                        onSync={handleSync}
                        isSyncing={isSyncing}
                        lastSyncTime={settings.sync.last_sync_time}
                        isE2EEEnabled={settings.e2ee.enabled}
                        isVaultUnlocked={vaultUnlocked}
                        onToggleVaultLock={handleToggleVaultLock}
                        onEmptyTrash={requestEmptyTrash}
                        onMoveFolder={handleMoveFolder}
                        onMoveNoteToFolder={handleMoveNoteToFolder}
                        onOpenExportFolderModal={(folder) => setExportFolderModalTarget(folder)}
                        onOpenPublishWiki={handleOpenPublishWikiModal}
                        onOpenDailyNote={() => handleOpenDailyNote()}
                        onOpenDailyCalendar={() => setIsDailyCalendarOpen(true)}
                        onOpenKanban={() => setIsKanbanOpen(true)}
                        onCreateNoteInFolder={handleCreateNoteInFolder}
                        onCreateKanbanInFolder={handleCreateKanbanNote}
                        onOpenFeedback={() => setIsFeedbackOpen(true)}
                        language={settings.language}
                        theme={settings.theme}
                      />
                    </div>
                  </>
                )}

                {/* Column 2 on Tablet: Note List */}
                {isNoteListOpen && (
                  <div className="w-72 md:w-80 shrink-0 h-full border-r border-slate-700/80">
                    <NoteList
                      notes={filteredNotes}
                      selectedNoteId={selectedNoteId}
                      onSelectNote={(id) => setSelectedNoteId(id)}
                      onToggleTodo={handleToggleTodo}
                      onToggleStar={handleToggleStar}
                      onTogglePin={handleTogglePin}
                      onDuplicateNote={handleDuplicateNote}
                      onDeleteNote={requestDeleteNote}
                      sortField={sortField}
                      sortOrder={sortOrder}
                      onSortChange={(field, order) => {
                        setSortField(field);
                        setSortOrder(order);
                      }}
                      filter={filter}
                      onFilterChange={setFilter}
                      searchQuery={searchQuery}
                      onSearchChange={setSearchQuery}
                      folderTitle={currentFolderTitle}
                      selectedFolderId={selectedFolderId}
                      onMoveNoteToFolder={handleMoveNoteToFolder}
                      tagTitle={selectedTagId || undefined}
                      isTrashView={selectedSpecialView === 'trash'}
                      onRestoreNote={handleRestoreNote}
                      onPermanentDeleteNote={requestPermanentDeleteNote}
                      dateFormat={settings.date_format}
                      timeFormat={settings.time_format}
                      language={settings.language}
                      theme={settings.theme}
                      onBackToSidebar={() => setIsSidebarOpen(true)}
                      onNewNote={() => handleCreateNote(false)}
                      onNewTodo={() => handleCreateNote(true)}
                      onNewKanban={() => handleCreateKanbanNote()}
                      onOpenExportNoteModal={(note) => setExportNoteModalTarget(note)}
                      onOpenPublishModal={handleOpenPublishNoteModal}
                      onOpenInSplitScreen={handleOpenInSplitScreen}
                      onCopyNoteMarkdown={handleCopyNoteMarkdown}
                      onCompareConflictNote={(note) => setConflictCompareTarget(note)}
                      folders={folders}
                      isVaultUnlocked={vaultUnlocked}
                    />
                  </div>
                )}

                {/* Column 3 on Tablet: Note Editor or Dual Note Split */}
                <main id="main-content" tabIndex={-1} aria-label={t.main_editor} className="flex-1 h-full min-w-0">
                  {isDualEditorOpen && activeNote ? (
                    <DualNoteEditor
                      primaryNote={activeNote}
                      secondaryNote={secondaryNote}
                      allNotes={notes}
                      folders={folders}
                      availableTags={tags.map((t) => t.title)}
                      settingsEditorMode={editorMode}
                      markdownViewMode={markdownViewMode}
                      isVaultUnlocked={vaultUnlocked}
                      onUpdatePrimaryNote={handleUpdateNote}
                      onUpdateSecondaryNote={handleUpdateSecondaryNote}
                      onSelectSecondaryNote={setSecondaryNoteId}
                      onCreateSecondaryNote={handleCreateSecondaryNote}
                      onSwapNotes={handleSwapNotes}
                      onCloseDualView={() => setIsDualEditorOpen(false)}
                      onMarkdownViewModeChange={(v) => {
                        setMarkdownViewMode(v);
                        handleSaveSettings({ markdown_view_mode: v });
                      }}
                      onOpenPublish={() => setIsPublishOpen(true)}
                      onOpenInfo={() => setIsNoteInfoOpen(true)}
                      onToggleEncrypt={handleToggleEncryptNote}
                      onRequestUnlock={() => setIsUnlockVaultOpen(true)}
                      onOpenWikiLink={handleOpenWikiLink}
                      onOpenTemplates={() => setIsTemplatesOpen(true)}
                      onOpenGraphView={() => setIsGraphViewOpen(true)}
                      onOpenRevisionHistory={() => setIsRevisionHistoryOpen(true)}
                      onOpenVoiceRecorder={() => setIsAudioRecordOpen(true)}
                      onOpenDrawingCanvas={() => setIsDrawingModalOpen(true)}
                      onExportPdf={handleExportPdf}
                      onExportMarkdown={handleExportMarkdown}
                      onOpenExportModal={(n) => setExportNoteModalTarget(n)}
                      onOpenOCR={() => setIsOCROpen(true)}
                      onOpenSRS={() => setIsSRSOpen(true)}
                      onShowToast={(msg, type) => setToast({ isOpen: true, message: msg, type: type || 'success' })}
                      language={settings.language}
                      theme={settings.theme}
                    />
                  ) : activeNote ? (
                    <NoteEditor
                      key={`tablet-${activeNote.id}`}
                      note={activeNote}
                      folders={folders}
                      availableTags={tags.map((t) => t.title)}
                      allNotes={notes}
                      settingsEditorMode={editorMode}
                      markdownViewMode={markdownViewMode}
                      isVaultUnlocked={vaultUnlocked}
                      onUpdateNote={handleUpdateNote}
                      onMarkdownViewModeChange={(v) => {
                        setMarkdownViewMode(v);
                        handleSaveSettings({ markdown_view_mode: v });
                      }}
                      onOpenPublish={() => setIsPublishOpen(true)}
                      onOpenInfo={() => setIsNoteInfoOpen(true)}
                      onToggleEncrypt={handleToggleEncryptNote}
                      onRequestUnlock={() => setIsUnlockVaultOpen(true)}
                      onOpenWikiLink={handleOpenWikiLink}
                      onOpenTemplates={() => setIsTemplatesOpen(true)}
                      onOpenGraphView={() => setIsGraphViewOpen(true)}
                      onOpenRevisionHistory={() => setIsRevisionHistoryOpen(true)}
                      onOpenVoiceRecorder={() => setIsAudioRecordOpen(true)}
                      onOpenDrawingCanvas={() => setIsDrawingModalOpen(true)}
                      onExportPdf={handleExportPdf}
                      onExportMarkdown={handleExportMarkdown}
                      onOpenExportModal={() => setExportNoteModalTarget(activeNote)}
                      onShowToast={(msg, type) => setToast({ isOpen: true, message: msg, type: type || 'success' })}
                      onOpenOCR={() => setIsOCROpen(true)}
                      onOpenSRS={() => setIsSRSOpen(true)}
                      onToggleSplitScreen={handleToggleSplitScreen}
                      isSplitScreen={isDualEditorOpen}
                      language={settings.language}
                      theme={settings.theme}
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full bg-[#1b2434] text-slate-400">
                      <span className="text-sm">
                        {settings.language === 'id' ? 'Tidak ada catatan dipilih' : 'No note selected'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCreateNote(false)}
                        className="mt-3 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition"
                      >
                        {settings.language === 'id' ? 'Buat Catatan Baru' : 'Create a Note'}
                      </button>
                    </div>
                  )}
                </main>
              </>
            ) : (
              /* Desktop Mode: Standard 3 columns side-by-side */
              <>
                {/* Column 1: Sidebar (Notebooks, Tags, Views) */}
                {isSidebarOpen && (
                  <div className="w-56 lg:w-64 shrink-0 h-full">
                    <Sidebar
                      folders={folders}
                      tags={tags}
                      noteCountsByFolder={noteCountsByFolder}
                      noteCountsByTag={noteCountsByTag}
                      totalNotesCount={activeNotesCount}
                      starredCount={starredNotesCount}
                      trashCount={trashNotesCount}
                      notes={notes}
                      selectedNoteId={selectedNoteId}
                      onSelectNote={(id) => setSelectedNoteId(id)}
                      onDeleteNote={requestDeleteNote}
                      onToggleStar={handleToggleStar}
                      onTogglePin={handleTogglePin}
                      onToggleTodo={handleToggleTodo}
                      onDuplicateNote={handleDuplicateNote}
                      onOpenInSplitScreen={(noteId) => {
                        setSecondaryNoteId(noteId);
                        setIsDualEditorOpen(true);
                      }}
                      onOpenExportNoteModal={(note) => setExportNoteModalTarget(note)}
                      onOpenPublishModal={handleOpenPublishNoteModal}
                      onCopyNoteMarkdown={handleCopyNoteMarkdown}
                      selectedFolderId={selectedFolderId}
                      selectedTagId={selectedTagId}
                      selectedSpecialView={selectedSpecialView}
                      onSelectFolder={(id) => {
                        setSelectedFolderId(id);
                        setSelectedSpecialView(null);
                        setSelectedTagId(null);
                        const folderNotes = notes.filter((n) => n.folder_id === id && !n.is_deleted);
                        if (folderNotes.length > 0) {
                          if (!selectedNoteId || !folderNotes.some((n) => n.id === selectedNoteId)) {
                            setSelectedNoteId(folderNotes[0].id);
                          }
                        } else {
                          setSelectedNoteId(null);
                        }
                      }}
                      onSelectTag={(tagTitle) => {
                        setSelectedTagId(tagTitle);
                        setSelectedSpecialView(null);
                        setSelectedFolderId(null);
                      }}
                      onSelectSpecialView={(view) => {
                        setSelectedSpecialView(view);
                        setSelectedTagId(null);
                      }}
                      onCreateFolder={(parentId) => {
                        setFolderToEdit(undefined);
                        setFolderParentId(parentId || '');
                        setIsNewFolderOpen(true);
                      }}
                      onRenameFolder={(folder) => {
                        setFolderToEdit(folder);
                        setIsNewFolderOpen(true);
                      }}
                      onDeleteFolder={requestDeleteFolder}
                      onCreateTag={() => setIsNewTagOpen(true)}
                      onDeleteTag={requestDeleteTag}
                      onOpenSettings={() => {
                        setSettingsInitialTab('general');
                        setIsSettingsOpen(true);
                      }}
                      onSync={handleSync}
                      isSyncing={isSyncing}
                      lastSyncTime={settings.sync.last_sync_time}
                      isE2EEEnabled={settings.e2ee.enabled}
                      isVaultUnlocked={vaultUnlocked}
                      onToggleVaultLock={handleToggleVaultLock}
                      onEmptyTrash={requestEmptyTrash}
                      onMoveFolder={handleMoveFolder}
                      onMoveNoteToFolder={handleMoveNoteToFolder}
                      onOpenGraphView={() => setIsGraphViewOpen(true)}
                      onOpenExportFolderModal={(folder) => setExportFolderModalTarget(folder)}
                      onOpenPublishWiki={handleOpenPublishWikiModal}
                      onOpenDailyNote={() => handleOpenDailyNote()}
                      onOpenDailyCalendar={() => setIsDailyCalendarOpen(true)}
                      onOpenKanban={() => setIsKanbanOpen(true)}
                      onCreateNoteInFolder={handleCreateNoteInFolder}
                      onCreateKanbanInFolder={handleCreateKanbanNote}
                      onOpenFeedback={() => setIsFeedbackOpen(true)}
                      language={settings.language}
                      theme={settings.theme}
                    />
                  </div>
                )}

                {/* Column 2: Note List */}
                {isNoteListOpen && (
                  <div className="w-72 lg:w-80 shrink-0 h-full">
                    <NoteList
                      notes={filteredNotes}
                      selectedNoteId={selectedNoteId}
                      onSelectNote={(id) => setSelectedNoteId(id)}
                      onToggleTodo={handleToggleTodo}
                      onToggleStar={handleToggleStar}
                      onTogglePin={handleTogglePin}
                      onDuplicateNote={handleDuplicateNote}
                      onDeleteNote={requestDeleteNote}
                      sortField={sortField}
                      sortOrder={sortOrder}
                      onSortChange={(field, order) => {
                        setSortField(field);
                        setSortOrder(order);
                      }}
                      filter={filter}
                      onFilterChange={setFilter}
                      searchQuery={searchQuery}
                      onSearchChange={setSearchQuery}
                      folderTitle={currentFolderTitle}
                      selectedFolderId={selectedFolderId}
                      onMoveNoteToFolder={handleMoveNoteToFolder}
                      tagTitle={selectedTagId || undefined}
                      isTrashView={selectedSpecialView === 'trash'}
                      onRestoreNote={handleRestoreNote}
                      onPermanentDeleteNote={requestPermanentDeleteNote}
                      dateFormat={settings.date_format}
                      timeFormat={settings.time_format}
                      language={settings.language}
                      theme={settings.theme}
                      onNewNote={() => handleCreateNote(false)}
                      onNewTodo={() => handleCreateNote(true)}
                      onNewKanban={() => handleCreateKanbanNote()}
                      onOpenExportNoteModal={(note) => setExportNoteModalTarget(note)}
                      onOpenPublishModal={handleOpenPublishNoteModal}
                      onOpenInSplitScreen={handleOpenInSplitScreen}
                      onCopyNoteMarkdown={handleCopyNoteMarkdown}
                      onCompareConflictNote={(note) => setConflictCompareTarget(note)}
                      folders={folders}
                      isVaultUnlocked={vaultUnlocked}
                    />
                  </div>
                )}

                {/* Column 3: Note Editor or Dual Note Split */}
                <main id="main-content" tabIndex={-1} aria-label={t.main_editor} className="flex-1 h-full min-w-0">
                  {isDualEditorOpen && activeNote ? (
                    <DualNoteEditor
                      primaryNote={activeNote}
                      secondaryNote={secondaryNote}
                      allNotes={notes}
                      folders={folders}
                      availableTags={tags.map((t) => t.title)}
                      settingsEditorMode={editorMode}
                      markdownViewMode={markdownViewMode}
                      isVaultUnlocked={vaultUnlocked}
                      onUpdatePrimaryNote={handleUpdateNote}
                      onUpdateSecondaryNote={handleUpdateSecondaryNote}
                      onSelectSecondaryNote={setSecondaryNoteId}
                      onCreateSecondaryNote={handleCreateSecondaryNote}
                      onSwapNotes={handleSwapNotes}
                      onCloseDualView={() => setIsDualEditorOpen(false)}
                      onMarkdownViewModeChange={(v) => {
                        setMarkdownViewMode(v);
                        handleSaveSettings({ markdown_view_mode: v });
                      }}
                      onOpenPublish={() => setIsPublishOpen(true)}
                      onOpenInfo={() => setIsNoteInfoOpen(true)}
                      onToggleEncrypt={handleToggleEncryptNote}
                      onRequestUnlock={() => setIsUnlockVaultOpen(true)}
                      onOpenWikiLink={handleOpenWikiLink}
                      onOpenTemplates={() => setIsTemplatesOpen(true)}
                      onOpenGraphView={() => setIsGraphViewOpen(true)}
                      onOpenRevisionHistory={() => setIsRevisionHistoryOpen(true)}
                      onOpenVoiceRecorder={() => setIsAudioRecordOpen(true)}
                      onOpenDrawingCanvas={() => setIsDrawingModalOpen(true)}
                      onExportPdf={handleExportPdf}
                      onExportMarkdown={handleExportMarkdown}
                      onOpenExportModal={(n) => setExportNoteModalTarget(n)}
                      onOpenOCR={() => setIsOCROpen(true)}
                      onOpenSRS={() => setIsSRSOpen(true)}
                      onShowToast={(msg, type) => setToast({ isOpen: true, message: msg, type: type || 'success' })}
                      language={settings.language}
                      theme={settings.theme}
                    />
                  ) : activeNote ? (
                    <NoteEditor
                      key={`desktop-${activeNote.id}`}
                      note={activeNote}
                      folders={folders}
                      availableTags={tags.map((t) => t.title)}
                      allNotes={notes}
                      settingsEditorMode={editorMode}
                      markdownViewMode={markdownViewMode}
                      isVaultUnlocked={vaultUnlocked}
                      onUpdateNote={handleUpdateNote}
                      onMarkdownViewModeChange={(v) => {
                        setMarkdownViewMode(v);
                        handleSaveSettings({ markdown_view_mode: v });
                      }}
                      onOpenPublish={() => setIsPublishOpen(true)}
                      onOpenInfo={() => setIsNoteInfoOpen(true)}
                      onToggleEncrypt={handleToggleEncryptNote}
                      onRequestUnlock={() => setIsUnlockVaultOpen(true)}
                      onOpenWikiLink={handleOpenWikiLink}
                      onOpenTemplates={() => setIsTemplatesOpen(true)}
                      onOpenGraphView={() => setIsGraphViewOpen(true)}
                      onOpenRevisionHistory={() => setIsRevisionHistoryOpen(true)}
                      onOpenVoiceRecorder={() => setIsAudioRecordOpen(true)}
                      onOpenDrawingCanvas={() => setIsDrawingModalOpen(true)}
                      onExportPdf={handleExportPdf}
                      onExportMarkdown={handleExportMarkdown}
                      onOpenExportModal={() => setExportNoteModalTarget(activeNote)}
                      onShowToast={(msg, type) => setToast({ isOpen: true, message: msg, type: type || 'success' })}
                      onOpenOCR={() => setIsOCROpen(true)}
                      onOpenSRS={() => setIsSRSOpen(true)}
                      onToggleSplitScreen={handleToggleSplitScreen}
                      isSplitScreen={isDualEditorOpen}
                      language={settings.language}
                      theme={settings.theme}
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full bg-[#1b2434] text-slate-400">
                      <span className="text-sm">
                        {settings.language === 'id' ? 'Tidak ada catatan dipilih' : 'No note selected'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCreateNote(false)}
                        className="mt-3 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition"
                      >
                        {settings.language === 'id' ? 'Buat Catatan Baru' : 'Create a Note'}
                      </button>
                    </div>
                  )}
                </main>
              </>
            )}
          </>
        )}
      </div>

      {/* Mobile Bottom Navigation Bar (Phone only) */}
      {isMobile && (
        <MobileBottomNav
          activeView={mobileActiveView}
          onSelectView={(view) => {
            if (view === 'editor' && !activeNote && filteredNotes.length > 0) {
              setSelectedNoteId(filteredNotes[0].id);
            }
            setMobileActiveView(view);
          }}
          notesCount={filteredNotes.length}
          onOpenSettings={() => {
            setSettingsInitialTab('general');
            setIsSettingsOpen(true);
          }}
          language={settings.language}
        />
      )}

      {/* Bottom Status Bar (Desktop/Tablet only) */}
      {!isMobile && (
        <StatusBar
          note={activeNote}
          isSyncing={isSyncing}
          syncMessage={syncMessage}
          isVaultUnlocked={vaultUnlocked}
          isE2EEEnabled={settings.e2ee.enabled}
          autoLockMinutes={settings.e2ee.auto_lock_minutes ?? 15}
          onToggleVaultLock={handleToggleVaultLock}
          language={settings.language}
        />
      )}
      </div>

      {/* Modals */}
      {isSettingsOpen && (
        <SettingsModal
          initialTab={settingsInitialTab}
          settings={settings}
          isVaultUnlocked={vaultUnlocked}
          onSaveSettings={handleSaveSettings}
          onExportData={handleExportData}
          onImportData={handleImportData}
          onOpenGASHelp={() => {
            setIsSettingsOpen(false);
            setIsGASHelpOpen(true);
          }}
          onClose={() => setIsSettingsOpen(false)}
          onSync={handleSync}
          isSyncing={isSyncing}
          syncMessage={syncMessage}
          onRefreshData={refreshNotesAndFolders}
          onExportObsidianVault={handleExportObsidianVault}
          onKdfUpgradeComplete={(newE2EE, decryptedNotes) => {
            setSettings((prev) => ({ ...prev, e2ee: newE2EE }));
            setVaultUnlocked(true);
            setNotes(decryptedNotes);
          }}
          onSyncBackupRestored={async () => {
            await refreshNotesAndFolders();
            handleShowToast(getT(settings.language).sync_backup_restored_toast, 'success');
          }}
          onOpenFeedback={() => {
            setIsSettingsOpen(false);
            setIsFeedbackOpen(true);
          }}
        />
      )}

      {isPublishOpen && (publishNoteTarget || activeNote) && (
        <PublishModal
          note={publishNoteTarget || activeNote!}
          gasConfig={settings.gas}
          syncConfig={settings.sync}
          onUpdateNote={handleUpdateNote}
          onUpdateGASConfig={(cfg) => handleSaveSettings({ gas: { ...settings.gas, ...cfg } })}
          onOpenGASHelp={() => setIsGASHelpOpen(true)}
          onClose={() => {
            setIsPublishOpen(false);
            setPublishNoteTarget(null);
          }}
          language={settings.language}
          theme={settings.theme}
        />
      )}

      {/* Publish Notebook as Zim-Style Interactive Wiki Modal */}
      {isPublishWikiOpen && publishWikiTargetFolder && (
        <PublishWikiModal
          initialFolder={publishWikiTargetFolder}
          allFolders={folders}
          allNotes={notes}
          gasConfig={settings.gas}
          syncConfig={settings.sync}
          onUpdateFolder={async (updatedFolder) => {
            setFolders((prev) => prev.map((f) => (f.id === updatedFolder.id ? updatedFolder : f)));
            await db.folders.put(cleanFolderForDb(updatedFolder));
            requestAutoSync(4000);
          }}
          onUpdateGASConfig={(cfg) => handleSaveSettings({ gas: { ...settings.gas, ...cfg } })}
          onOpenGASHelp={() => setIsGASHelpOpen(true)}
          onOpenWikiReader={(wikiId, gasUrl) => {
            setIsPublishWikiOpen(false);
            const target = folders.find((f) => f.id === wikiId) || publishWikiTargetFolder;
            const targetNotes = notes.filter(
              (n) => !n.is_deleted && !n.is_encrypted && (n.folder_id === wikiId || target.id === n.folder_id)
            );
            const wikiNotes: WikiNoteItem[] = targetNotes.map((n) => ({
              id: n.id,
              folder_id: n.folder_id,
              title: n.title,
              slug: n.title.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-'),
              body: n.body,
              body_html: n.body_html,
              html: n.body_html ? sanitizeHtml(n.body_html) : markdownToHtml(n.body),
              tags: n.tags,
              created_time: n.created_time,
              updated_time: n.updated_time,
              is_kanban: n.is_kanban,
              kanban_data: n.kanban_data,
            }));
            const bundle: WikiBundle = {
              version: 1,
              id: target.id,
              title: target.published_info?.wiki_title || target.title,
              author: target.published_info?.author_name || settings.gas.author_name || 'Anonymous',
              published_at: target.published_info?.published_at || Date.now(),
              landing_note_id: target.published_info?.landing_note_id || (wikiNotes[0]?.id || ''),
              folders: [{ id: target.id, title: target.title, parent_id: '', order: 0 }],
              notes: wikiNotes,
            };
            setPublicWikiState({
              active: true,
              wikiId: target.id,
              gasUrl,
              bundle,
              isLoading: false,
              errorMessage: null,
            });
          }}
          onClose={() => {
            setIsPublishWikiOpen(false);
            setPublishWikiTargetFolder(null);
          }}
          language={settings.language}
          theme={settings.theme}
        />
      )}

      {isNewFolderOpen && (
        <NewFolderModal
          parentId={folderParentId}
          existingFolder={folderToEdit}
          folders={folders}
          onSave={handleSaveFolder}
          onClose={() => setIsNewFolderOpen(false)}
          language={settings.language}
        />
      )}

      {isNoteInfoOpen && activeNote && (
        <NoteInfoModal
          note={activeNote}
          folder={folders.find((f) => f.id === activeNote.folder_id)}
          allNotes={notes}
          onSelectNote={(targetId) => {
            setSelectedNoteId(targetId);
            if (isMobile) setMobileActiveView('editor');
          }}
          onClose={() => setIsNoteInfoOpen(false)}
          dateFormat={settings.date_format}
          timeFormat={settings.time_format}
          language={settings.language}
        />
      )}

      {isUnlockVaultOpen && (
        <UnlockVaultModal
          e2eeConfig={settings.e2ee}
          onSuccess={handleVaultUnlockedSuccess}
          onClose={() => setIsUnlockVaultOpen(false)}
          language={settings.language}
        />
      )}

      {isGASHelpOpen && (
        <GASSetupHelpModal
          onClose={() => setIsGASHelpOpen(false)}
          language={settings.language}
          theme={settings.theme}
          initialProvider={settings.gas?.provider || 'gas'}
        />
      )}

      {/* Reusable Action / Deletion Confirmation Modal */}
      <ConfirmDialogModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        subMessage={confirmState.subMessage}
        confirmLabel={confirmState.confirmLabel}
        cancelLabel={confirmState.cancelLabel}
        isDanger={confirmState.isDanger}
        language={settings.language}
        onConfirm={confirmState.onConfirm}
        onClose={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* In-app Tag Creation Modal */}
      <NewTagModal
        isOpen={isNewTagOpen}
        existingTags={tags.map((t) => t.title)}
        onSave={handleSaveNewTag}
        onClose={() => setIsNewTagOpen(false)}
        language={settings.language}
      />

      {/* Markdown Cheatsheet & Guide Modal */}
      <MarkdownCheatSheetModal
        isOpen={isCheatSheetOpen}
        onClose={() => setIsCheatSheetOpen(false)}
        onInsertSnippet={(snippet) => {
          if (activeNote) {
            handleUpdateNote({
              body: activeNote.body + '\n\n' + snippet,
              updated_time: Date.now(),
            });
          }
        }}
        language={settings.language}
        mathOnly={isCheatSheetMathOnly}
      />

      {/* Universal Command Palette Modal (Ctrl+K) */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        notes={notes}
        folders={folders}
        activeNote={activeNote}
        onSelectNote={(noteId) => {
          setSelectedNoteId(noteId);
          if (isMobile) setMobileActiveView('editor');
          setIsCommandPaletteOpen(false);
        }}
        onNewNote={() => {
          setIsCommandPaletteOpen(false);
          handleCreateNote(false);
        }}
        onNewTodo={() => {
          setIsCommandPaletteOpen(false);
          handleCreateNote(true);
        }}
        onNewKanban={() => {
          setIsCommandPaletteOpen(false);
          handleCreateKanbanNote();
        }}
        onOpenDailyNote={() => {
          setIsCommandPaletteOpen(false);
          handleOpenDailyNote();
        }}
        onOpenGraphView={() => {
          setIsCommandPaletteOpen(false);
          setIsGraphViewOpen(true);
        }}
        onOpenTemplates={() => {
          setIsCommandPaletteOpen(false);
          setIsTemplatesOpen(true);
        }}
        onExportPdf={() => {
          setIsCommandPaletteOpen(false);
          handleExportPdf();
        }}
        onExportMarkdown={() => {
          setIsCommandPaletteOpen(false);
          handleExportMarkdown();
        }}
        onOpenVoiceRecorder={() => {
          setIsCommandPaletteOpen(false);
          setIsAudioRecordOpen(true);
        }}
        onOpenDrawingCanvas={() => {
          setIsCommandPaletteOpen(false);
          setIsDrawingModalOpen(true);
        }}
        onOpenRevisionHistory={() => {
          setIsCommandPaletteOpen(false);
          setIsRevisionHistoryOpen(true);
        }}
        onToggleVaultLock={() => {
          setIsCommandPaletteOpen(false);
          handleToggleVaultLock();
        }}
        onSync={() => {
          setIsCommandPaletteOpen(false);
          handleSync();
        }}
        onToggleTheme={() => {
          const themes: AppSettings['theme'][] = [
            'qalam-dark',
            'qalam-nord',
            'qalam-light',
          ];
          const currIdx = themes.indexOf(settings.theme);
          const nextTheme = themes[(currIdx + 1) % themes.length];
          handleSaveSettings({ theme: nextTheme });
          setIsCommandPaletteOpen(false);
        }}
        onToggleReadingMode={() => {
          setMobileReadingMode((prev) => !prev);
          setIsCommandPaletteOpen(false);
        }}
        onOpenSettings={() => {
          setIsCommandPaletteOpen(false);
          setSettingsInitialTab('general');
          setIsSettingsOpen(true);
        }}
        onToggleSplitScreen={handleToggleSplitScreen}
        onOpenOCR={() => {
          setIsCommandPaletteOpen(false);
          setIsOCROpen(true);
        }}
        onOpenSRS={() => {
          setIsCommandPaletteOpen(false);
          setIsSRSOpen(true);
        }}
        onOpenDailyCalendar={() => {
          setIsCommandPaletteOpen(false);
          setIsDailyCalendarOpen(true);
        }}
        onOpenKanban={() => {
          setIsCommandPaletteOpen(false);
          setIsKanbanOpen(true);
        }}
        onOpenFeedback={() => {
          setIsCommandPaletteOpen(false);
          setIsFeedbackOpen(true);
        }}
        language={settings.language}
      />

      {/* 2D Knowledge Graph View Modal */}
      <GraphViewModal
        isOpen={isGraphViewOpen}
        onClose={() => setIsGraphViewOpen(false)}
        notes={notes}
        folders={folders}
        activeNoteId={selectedNoteId}
        onSelectNote={(noteId) => {
          setSelectedNoteId(noteId);
          if (isMobile) setMobileActiveView('editor');
          setIsGraphViewOpen(false);
        }}
        language={settings.language}
        theme={settings.theme}
      />

      {/* Note Templates Gallery Modal */}
      <TemplatesModal
        isOpen={isTemplatesOpen}
        onClose={() => setIsTemplatesOpen(false)}
        onApplyTemplate={handleApplyTemplate}
        language={settings.language}
        theme={settings.theme}
      />

      {/* Note Version / Revision History Time Machine Modal */}
      {activeNote && (
        <RevisionHistoryModal
          isOpen={isRevisionHistoryOpen}
          onClose={() => setIsRevisionHistoryOpen(false)}
          note={activeNote}
          onRestoreRevision={handleRestoreRevision}
          language={settings.language}
        />
      )}

      {/* Voice Memo Audio Recorder Modal */}
      <AudioRecordModal
        isOpen={isAudioRecordOpen}
        onClose={() => setIsAudioRecordOpen(false)}
        onInsertAudio={handleInsertAudioMemo}
        language={settings.language}
      />

      {/* Freehand Drawing & Handwriting Canvas Modal */}
      <DrawingModal
        isOpen={isDrawingModalOpen}
        onClose={() => setIsDrawingModalOpen(false)}
        onInsertDrawing={handleInsertDrawing}
        language={settings.language}
        theme={settings.theme}
      />

      {/* Export Note Modal (Direct PDF, Word DOCX, Markdown, HTML, Print) */}
      <ExportNoteModal
        isOpen={!!exportNoteModalTarget}
        onClose={() => setExportNoteModalTarget(null)}
        note={exportNoteModalTarget}
        folderTitle={folders.find((f) => f.id === exportNoteModalTarget?.folder_id)?.title || 'Qalam Note'}
        language={settings.language}
        theme={settings.theme}
        onExportPdfDirect={(note: Note, folderTitle: string, options: ExportDocumentOptions) => {
          return exportNoteToPdfDirect(note, folderTitle, options);
        }}
        onExportDocx={(note: Note, folderTitle: string, options: ExportDocumentOptions) => {
          return exportNoteToDocx(note, folderTitle, options);
        }}
        onExportMarkdown={(note: Note) => exportNoteToMarkdown(note)}
        onExportHtml={(note: Note, folderTitle: string, options: ExportDocumentOptions) => {
          exportNoteToHtml(note, folderTitle, options);
        }}
        onExportPrint={(note: Note, folderTitle: string, options: ExportDocumentOptions) => {
          exportNoteToPrint(note, folderTitle, options);
        }}
      />

      {/* Export Folder Modal (ZIP archive export: all, docx, markdown, html, pdf) */}
      <ExportFolderModal
        isOpen={!!exportFolderModalTarget}
        onClose={() => setExportFolderModalTarget(null)}
        folder={exportFolderModalTarget}
        notes={notes.filter((n) => n.folder_id === exportFolderModalTarget?.id && !n.is_deleted)}
        language={settings.language}
        theme={settings.theme}
        onExportZip={(format: 'all' | 'markdown' | 'docx' | 'html' | 'pdf') => {
          if (!exportFolderModalTarget) return;
          const folderNotes = notes.filter(
            (n) => n.folder_id === exportFolderModalTarget.id && !n.is_deleted
          );
          return exportFolderToZip(exportFolderModalTarget.title, folderNotes, format);
        }}
      />

      {/* Daily Notes Mini Calendar Modal */}
      <DailyNotesCalendarModal
        isOpen={isDailyCalendarOpen}
        onClose={() => setIsDailyCalendarOpen(false)}
        notes={notes}
        onOpenDailyNote={(dateStr) => {
          setIsDailyCalendarOpen(false);
          handleOpenDailyNote(dateStr);
        }}
        language={settings.language}
        theme={settings.theme}
      />

      {/* Spaced Repetition Flashcard (SRS SM-2) Modal */}
      <SRSModal
        isOpen={isSRSOpen}
        onClose={() => setIsSRSOpen(false)}
        activeNote={activeNote || undefined}
        allNotes={notes}
        language={settings.language}
        theme={settings.theme}
      />

      {/* Client-Side Optical Character Recognition (OCR via Tesseract.js) Modal */}
      <OCRModal
        isOpen={isOCROpen}
        onClose={() => setIsOCROpen(false)}
        onInsertText={handleInsertOCRText}
        language={settings.language}
        theme={settings.theme}
      />

      {/* Interactive Kanban Board Modal (Backlog, Todo, In Progress, Done) */}
      <KanbanModal
        isOpen={isKanbanOpen}
        onClose={() => setIsKanbanOpen(false)}
        notes={notes}
        folders={folders}
        tags={tags}
        activeFolderId={selectedFolderId}
        onSelectNote={(noteId) => {
          setSelectedNoteId(noteId);
          if (isMobile) setMobileActiveView('editor');
          setIsKanbanOpen(false);
        }}
        onUpdateNote={handleUpdateNoteById}
        onCreateNoteInKanban={handleCreateNoteInKanban}
        onDeleteNote={requestDeleteNote}
        onShowToast={handleShowToast}
        language={settings.language}
        theme={settings.theme}
      />

      {/* Sync Conflict Diff Comparison Modal */}
      <ConflictCompareModal
        isOpen={!!conflictCompareTarget}
        conflictNote={conflictCompareTarget}
        originalNote={conflictCompareTarget ? findOriginalNoteForConflict(conflictCompareTarget) : null}
        isVaultUnlocked={vaultUnlocked}
        language={settings.language}
        theme={settings.theme}
        dateFormat={settings.date_format}
        timeFormat={settings.time_format}
        onUseConflictCopy={handleUseConflictCopy}
        onDeleteConflictCopy={handleDeleteConflictCopy}
        onClose={() => setConflictCompareTarget(null)}
      />

      {/* Anonymous Telemetry Feedback / Bug Report Modal */}
      <FeedbackModal
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
        onSuccessToast={(msg) => handleShowToast(msg, 'success')}
        language={settings.language}
        theme={settings.theme}
      />

      {/* Automatic Error & Breadcrumb Consent Modal */}
      <ErrorReportModal
        report={capturedErrorReport}
        onClose={dismissCapturedError}
        onReloadApp={() => window.location.reload()}
        onSuccessToast={(msg) => handleShowToast(msg, 'success')}
        language={settings.language}
        theme={settings.theme}
      />

      {/* Real-time PWA Offline State Indicator */}
      <OfflineIndicator language={settings.language} />

      {/* New App Version Available Reload Notification */}
      <AppUpdateBanner language={settings.language} theme={settings.theme} />

      {/* Floating Action & Copy Feedback Toast Notification */}
      <Toast
        isOpen={toast.isOpen}
        message={toast.message}
        type={toast.type}
        duration={toast.duration}
        actionLabel={toast.actionLabel}
        onAction={toast.onAction}
        language={settings.language}
        onClose={() => setToast((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
