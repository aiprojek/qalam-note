import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  CheckSquare,
  RefreshCw,
  PanelLeftClose,
  PanelLeftOpen,
  Wifi,
  WifiOff,
  Lock,
  ShieldCheck,
  Globe,
  Share2,
  BookOpen,
  Calculator,
  Search,
  Calendar,
  Sparkles,
  FileDown,
  Columns2,
  ScanText,
  GraduationCap,
  CalendarDays,
  Copy,
  Kanban,
  MessageSquarePlus,
} from 'lucide-react';

import type { AppLanguage } from '../types';
import { getT } from '../utils/i18n';

interface TopMenuBarProps {
  onNewNote: () => void;
  onNewTodo: () => void;
  onNewKanban?: () => void;
  onNewFolder: () => void;
  onSync: () => void;
  isSyncing: boolean;
  onOpenSettings: (tab?: string) => void;
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  isNoteListOpen: boolean;
  onToggleNoteList: () => void;
  editorMode: 'wysiwyg' | 'markdown';
  markdownViewMode: 'raw' | 'split';
  onMarkdownViewModeChange: (view: 'raw' | 'split') => void;
  isE2EEEnabled: boolean;
  isVaultUnlocked: boolean;
  onToggleVaultLock: () => void;
  onExportBackup: () => void;
  onImportBackup: () => void;
  onOpenGASHelp: () => void;
  onOpenCheatSheet?: (mathOnly?: boolean) => void;
  onOpenCommandPalette?: () => void;
  onOpenDailyNote?: () => void;
  onOpenGraphView?: () => void;
  onOpenTemplates?: () => void;
  onOpenExportModal?: () => void;
  onToggleSplitScreen?: () => void;
  isSplitScreen?: boolean;
  onOpenOCR?: () => void;
  onOpenSRS?: () => void;
  onOpenDailyCalendar?: () => void;
  onOpenKanban?: () => void;
  onCopyMarkdown?: () => void;
  onOpenFeedback?: () => void;
  language?: AppLanguage;
  theme?: string;
}

export const TopMenuBar: React.FC<TopMenuBarProps> = ({
  onNewNote,
  onNewTodo,
  onNewKanban,
  onNewFolder,
  onSync,
  isSyncing,
  onOpenSettings,
  isSidebarOpen,
  onToggleSidebar,
  isNoteListOpen: _isNoteListOpen,
  onToggleNoteList,
  editorMode,
  markdownViewMode,
  onMarkdownViewModeChange,
  isE2EEEnabled,
  isVaultUnlocked,
  onToggleVaultLock,
  onExportBackup,
  onImportBackup,
  onOpenGASHelp,
  onOpenCheatSheet,
  onOpenCommandPalette,
  onOpenDailyNote,
  onOpenGraphView,
  onOpenTemplates,
  onOpenExportModal,
  onCopyMarkdown,
  onToggleSplitScreen,
  isSplitScreen = false,
  onOpenOCR,
  onOpenSRS,
  onOpenDailyCalendar,
  onOpenKanban,
  onOpenFeedback,
  language = 'id',
  theme = 'qalam-dark',
}) => {
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const t = getT(language);
  const isLight =
    theme === 'qalam-light' ||
    theme === 'light' ||
    (typeof document !== 'undefined' && document.documentElement.classList.contains('light'));

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Close menus on click outside or Escape key
  useEffect(() => {
    if (!activeMenu) return;
    const handleClickOutside = () => setActiveMenu(null);
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveMenu(null);
      }
    };
    window.addEventListener('click', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [activeMenu]);

  const handleMenuKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setActiveMenu(null);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const items = Array.from(
        e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
      );
      if (items.length === 0) return;
      const idx = items.indexOf(document.activeElement as HTMLButtonElement);
      const nextIdx =
        e.key === 'ArrowDown'
          ? (idx + 1) % items.length
          : (idx - 1 + items.length) % items.length;
      items[nextIdx].focus();
    }
  }, []);

  return (
    <header
      className={`flex flex-col border-b text-xs select-none transition-colors ${
        isLight ? 'bg-slate-100 border-slate-300 text-slate-800' : 'bg-[#141b27] border-slate-800 text-slate-300'
      }`}
    >
      {/* Row 1: Qalam Desktop Menu (File, View, Tools, Help) */}
      <div
        className={`flex items-center justify-between px-3 py-1 border-b text-[11px] transition-colors ${
          isLight ? 'bg-slate-200/70 border-slate-300 text-slate-700' : 'border-slate-800/60 bg-[#121722] text-slate-300'
        }`}
      >
        <nav aria-label={t.nav_menubar} className="flex items-center gap-1">
          {/* File Menu */}
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={activeMenu === 'file'}
              onClick={(e) => {
                e.stopPropagation();
                setActiveMenu(activeMenu === 'file' ? null : 'file');
              }}
              className={`qalam-compact-touch px-2 py-0.5 rounded hover:bg-slate-700/60 transition ${
                activeMenu === 'file' ? 'bg-blue-600 text-white' : ''
              }`}
            >
              {t.menu_file}
            </button>
            {activeMenu === 'file' && (
              <div
                role="menu"
                aria-label={t.menu_file}
                tabIndex={-1}
                onKeyDown={handleMenuKeyDown}
                onClick={(e) => e.stopPropagation()}
                className="absolute left-0 top-6 z-50 w-52 rounded bg-[#1e2739] border border-slate-700 py-1 shadow-2xl text-slate-200"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onNewNote();
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between"
                >
                  <span>{t.new_note}</span>
                  <span className="text-[10px] text-slate-400">Ctrl+N</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onNewTodo();
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between"
                >
                  <span>{t.new_todo}</span>
                  <span className="text-[10px] text-slate-400">Ctrl+T</span>
                </button>
                {onNewKanban && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onNewKanban();
                      setActiveMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between text-indigo-300"
                  >
                    <div className="flex items-center gap-2">
                      <Kanban className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
                      <span>{language === 'id' ? 'Papan Kanban Baru' : 'New Kanban Board'}</span>
                    </div>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onNewFolder();
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white"
                >
                  {t.new_notebook}
                </button>
                {onOpenExportModal && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onOpenExportModal();
                      setActiveMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between text-blue-300"
                  >
                    <div className="flex items-center gap-2">
                      <FileDown className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                      <span>{language === 'id' ? 'Ekspor Catatan...' : 'Export Note...'}</span>
                    </div>
                    <span className="text-[10px] text-slate-400">Ctrl+P</span>
                  </button>
                )}
                {onCopyMarkdown && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onCopyMarkdown();
                      setActiveMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between text-cyan-300"
                  >
                    <div className="flex items-center gap-2">
                      <Copy className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                      <span>{language === 'id' ? 'Salin Catatan (Markdown)' : 'Copy Note (Markdown)'}</span>
                    </div>
                  </button>
                )}
                <div className="border-t border-slate-700 my-1" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportBackup();
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white"
                >
                  {t.export_backup}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onImportBackup();
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white"
                >
                  {t.import_backup}
                </button>
              </div>
            )}
          </div>

          {/* View Menu */}
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={activeMenu === 'view'}
              onClick={(e) => {
                e.stopPropagation();
                setActiveMenu(activeMenu === 'view' ? null : 'view');
              }}
              className={`qalam-compact-touch px-2 py-0.5 rounded hover:bg-slate-700/60 transition ${
                activeMenu === 'view' ? 'bg-blue-600 text-white' : ''
              }`}
            >
              {t.menu_view}
            </button>
            {activeMenu === 'view' && (
              <div
                role="menu"
                aria-label={t.menu_view}
                tabIndex={-1}
                onKeyDown={handleMenuKeyDown}
                onClick={(e) => e.stopPropagation()}
                className="absolute left-0 top-6 z-50 w-52 rounded bg-[#1e2739] border border-slate-700 py-1 shadow-2xl text-slate-200"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onToggleSidebar();
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between"
                >
                  <span>{t.toggle_sidebar}</span>
                  <span className="text-[10px] text-slate-400">F10</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onToggleNoteList();
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between"
                >
                  <span>{t.toggle_note_list}</span>
                  <span className="text-[10px] text-slate-400">F11</span>
                </button>
                <div className="border-t border-slate-700 my-1" role="separator" />
                {editorMode === 'wysiwyg' ? (
                  <div className="px-3 py-1.5 text-xs text-slate-300 flex items-center justify-between">
                    <span className="text-white font-medium">{t.wysiwyg_editor}</span>
                    <span className="text-blue-400 font-semibold text-[11px]">✓ Aktif</span>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={markdownViewMode === 'split'}
                      onClick={() => {
                        onMarkdownViewModeChange('split');
                        setActiveMenu(null);
                      }}
                      className={`w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between ${
                        markdownViewMode === 'split' ? 'text-blue-400 font-semibold' : ''
                      }`}
                    >
                      <span>{t.split_view}</span>
                      {markdownViewMode === 'split' && <span aria-hidden="true">✓</span>}
                    </button>
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={markdownViewMode === 'raw'}
                      onClick={() => {
                        onMarkdownViewModeChange('raw');
                        setActiveMenu(null);
                      }}
                      className={`w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between ${
                        markdownViewMode === 'raw' ? 'text-blue-400 font-semibold' : ''
                      }`}
                    >
                      <span>{t.markdown_view}</span>
                      {markdownViewMode === 'raw' && <span aria-hidden="true">✓</span>}
                    </button>
                  </>
                )}
                {onOpenGraphView && (
                  <>
                    <div className="border-t border-slate-700 my-1" role="separator" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onOpenGraphView();
                        setActiveMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between text-emerald-400"
                    >
                      <div className="flex items-center gap-2">
                        <Share2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span>{language === 'id' ? 'Grafik Pengetahuan' : 'Knowledge Graph'}</span>
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono">Ctrl+G</span>
                    </button>
                  </>
                )}
                {onToggleSplitScreen && (
                  <>
                    <div className="border-t border-slate-700 my-1" role="separator" />
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={isSplitScreen}
                      onClick={() => {
                        onToggleSplitScreen();
                        setActiveMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left hover:bg-purple-600 hover:text-white flex items-center justify-between text-purple-300"
                    >
                      <div className="flex items-center gap-2">
                        <Columns2 className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
                        <span>{language === 'id' ? 'Layar Ganda Multi-Catatan' : 'Dual Note Split View'}</span>
                      </div>
                      {isSplitScreen && <span className="text-purple-400 font-bold" aria-hidden="true">✓</span>}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Tools Menu */}
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={activeMenu === 'tools'}
              onClick={(e) => {
                e.stopPropagation();
                setActiveMenu(activeMenu === 'tools' ? null : 'tools');
              }}
              className={`qalam-compact-touch px-2 py-0.5 rounded hover:bg-slate-700/60 transition ${
                activeMenu === 'tools' ? 'bg-blue-600 text-white' : ''
              }`}
            >
              {t.menu_tools}
            </button>
            {activeMenu === 'tools' && (
              <div
                role="menu"
                aria-label={t.menu_tools}
                tabIndex={-1}
                onKeyDown={handleMenuKeyDown}
                onClick={(e) => e.stopPropagation()}
                className="absolute left-0 top-6 z-50 w-56 rounded bg-[#1e2739] border border-slate-700 py-1 shadow-2xl text-slate-200"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSync();
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between"
                >
                  <span>{t.synchronise}</span>
                  <span className="text-[10px] text-slate-400">Ctrl+S</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenSettings('encryption');
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white"
                >
                  {t.encryption_config}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenSettings('gas');
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white"
                >
                  {t.gas_publishing}
                </button>
                {onOpenGraphView && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onOpenGraphView();
                      setActiveMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between text-emerald-400"
                  >
                    <div className="flex items-center gap-1.5">
                      <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{language === 'id' ? 'Grafik Pengetahuan' : 'Knowledge Graph'}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">Ctrl+G</span>
                  </button>
                )}
                {onOpenOCR && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onOpenOCR();
                      setActiveMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center gap-2 text-cyan-300"
                  >
                    <ScanText className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                    <span>{language === 'id' ? 'Pindai Teks Gambar (OCR Lokal)' : 'Scan Image Text (Local OCR)'}</span>
                  </button>
                )}
                {onOpenSRS && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onOpenSRS();
                      setActiveMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center gap-2 text-emerald-300"
                  >
                    <GraduationCap className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span>{language === 'id' ? 'Latihan Flashcard (SRS)' : 'Review Flashcards (SRS)'}</span>
                  </button>
                )}
                {onOpenDailyCalendar && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onOpenDailyCalendar();
                      setActiveMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center gap-2 text-blue-300"
                  >
                    <CalendarDays className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                    <span>{language === 'id' ? 'Kalender Jurnal Harian' : 'Daily Notes Calendar'}</span>
                  </button>
                )}
                {onOpenKanban && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onOpenKanban();
                      setActiveMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center justify-between text-indigo-300"
                  >
                    <div className="flex items-center gap-2">
                      <Kanban className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
                      <span>{language === 'id' ? 'Papan Kanban (Alur Kerja)' : 'Kanban Board'}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">Ctrl+Shift+K</span>
                  </button>
                )}
                <div className="border-t border-slate-700 my-1" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenSettings();
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white"
                >
                  {t.options}
                </button>
              </div>
            )}
          </div>

          {/* Help Menu */}
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={activeMenu === 'help'}
              onClick={(e) => {
                e.stopPropagation();
                setActiveMenu(activeMenu === 'help' ? null : 'help');
              }}
              className={`qalam-compact-touch px-2 py-0.5 rounded hover:bg-slate-700/60 transition ${
                activeMenu === 'help' ? 'bg-blue-600 text-white' : ''
              }`}
            >
              {t.menu_help}
            </button>
            {activeMenu === 'help' && (
              <div
                role="menu"
                aria-label={t.menu_help}
                tabIndex={-1}
                onKeyDown={handleMenuKeyDown}
                onClick={(e) => e.stopPropagation()}
                className="absolute left-0 top-6 z-50 w-64 rounded bg-[#1e2739] border border-slate-700 py-1 shadow-2xl text-slate-200"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenGASHelp();
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center gap-2"
                >
                  <Globe className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                  <span>{t.gas_setup_guide}</span>
                </button>
                {onOpenCheatSheet && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onOpenCheatSheet(editorMode === 'wysiwyg');
                      setActiveMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center gap-2"
                  >
                    {editorMode === 'wysiwyg' ? (
                      <>
                        <Calculator className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                        <span>{language === 'id' ? 'Panduan Rumus Matematika (KaTeX / LaTeX)' : 'Math Formula & LaTeX Guide'}</span>
                      </>
                    ) : (
                      <>
                        <BookOpen className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                        <span>{language === 'id' ? 'Panduan & Cheatsheet Markdown' : 'Markdown Cheatsheet & Guide'}</span>
                      </>
                    )}
                  </button>
                )}

                {onOpenFeedback && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onOpenFeedback();
                        setActiveMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center gap-2 text-blue-300"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                      <span>{t.feedback_modal_title}</span>
                    </button>
                    <div className="border-t border-slate-700 my-1" role="separator" />
                  </>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenSettings('about');
                    setActiveMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white"
                >
                  {t.about_qalam}
                </button>
              </div>
            )}
          </div>
        </nav>

        {/* Status Indicators: Online / Offline, E2EE status */}
        <div className="flex items-center gap-2.5 text-[10px]">
          {isE2EEEnabled ? (
            <button
              type="button"
              onClick={onToggleVaultLock}
              aria-pressed={isVaultUnlocked}
              aria-label={isVaultUnlocked ? t.vault_unlocked_btn_aria : t.vault_locked_btn_aria}
              className={`qalam-compact-touch flex items-center gap-1 cursor-pointer px-1.5 py-0.5 rounded ${
                isVaultUnlocked
                  ? 'text-emerald-400 bg-emerald-950/40 border border-emerald-800/40'
                  : 'text-amber-400 bg-amber-950/40 border border-amber-800/40'
              }`}
            >
              {isVaultUnlocked ? (
                <>
                  <ShieldCheck className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>{t.e2ee_unlocked}</span>
                </>
              ) : (
                <>
                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>{t.e2ee_locked}</span>
                </>
              )}
            </button>
          ) : (
            <span className="text-slate-400">{t.e2ee_disabled}</span>
          )}

          <div
            role="status"
            aria-live="polite"
            className={`flex items-center gap-1 ${
              isOnline ? 'text-slate-400' : 'text-amber-400'
            }`}
          >
            {isOnline ? (
              <Wifi className="w-3 h-3 text-emerald-400" aria-hidden="true" />
            ) : (
              <WifiOff className="w-3 h-3 text-amber-400" aria-hidden="true" />
            )}
            <span>{isOnline ? t.online_status : t.offline_status}</span>
          </div>
        </div>
      </div>

      {/* Row 2: Qalam Quick Action Bar (+ Note, + To-do, Panel toggles, Sync) - Compact & Non-wrapping */}
      <div
        className={`flex items-center justify-between px-2.5 sm:px-3 py-1 transition-colors flex-nowrap overflow-x-auto custom-scrollbar gap-2 ${
          isLight ? 'bg-slate-50 border-b border-slate-200 text-slate-800' : 'bg-[#171f2d] text-slate-200'
        }`}
      >
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 flex-nowrap">
          <button
            type="button"
            onClick={onNewNote}
            title={`${t.new_note} (Ctrl+N)`}
            className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium shadow-xs transition text-xs shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.new_note}</span>
          </button>

          <button
            type="button"
            onClick={onNewTodo}
            title={`${t.new_todo} (Ctrl+T)`}
            className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded border font-medium transition text-xs shrink-0 whitespace-nowrap ${
              isLight
                ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5 text-blue-500" aria-hidden="true" />
            <span>{t.new_todo}</span>
          </button>

          {onNewKanban && (
            <button
              type="button"
              onClick={onNewKanban}
              title={language === 'id' ? 'Buat Papan Proyek Kanban Baru' : 'New Project Kanban Board'}
              className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded border font-medium transition text-xs shrink-0 whitespace-nowrap ${
                isLight
                  ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-300 shadow-xs'
                  : 'bg-slate-800 hover:bg-slate-700 text-indigo-300 border-slate-700'
              }`}
            >
              <Kanban className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
              <span>+ Kanban</span>
            </button>
          )}

          {onOpenDailyNote && (
            <button
              type="button"
              onClick={onOpenDailyNote}
              aria-label={language === 'id' ? 'Catatan Harian Hari Ini' : "Today's Daily Note"}
              title={language === 'id' ? 'Catatan Harian Hari Ini (Alt+D)' : "Today's Daily Note (Alt+D)"}
              className={`flex items-center gap-1 px-2 py-1 rounded border font-medium transition text-xs shrink-0 whitespace-nowrap ${
                isLight
                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                  : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
              <span className="hidden sm:inline">{language === 'id' ? 'Harian' : 'Daily'}</span>
            </button>
          )}

          {onOpenGraphView && (
            <button
              type="button"
              onClick={onOpenGraphView}
              aria-label={t.open_graph_view}
              title={language === 'id' ? 'Grafik Pengetahuan (Ctrl+G)' : 'Knowledge Graph (Ctrl+G)'}
              className={`flex items-center gap-1 px-2 py-1 rounded border font-medium transition text-xs shrink-0 whitespace-nowrap ${
                isLight
                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 shadow-xs'
                  : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border-slate-700'
              }`}
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{language === 'id' ? 'Grafik' : 'Graph'}</span>
            </button>
          )}

          {onOpenTemplates && (
            <button
              type="button"
              onClick={onOpenTemplates}
              aria-label={t.open_templates_modal}
              title={language === 'id' ? 'Galeri Templat Catatan' : 'Note Templates'}
              className={`flex items-center gap-1 px-2 py-1 rounded border transition text-xs shrink-0 whitespace-nowrap ${
                isLight
                  ? 'bg-purple-50 hover:bg-purple-100 text-purple-800 border-purple-300'
                  : 'hover:bg-slate-800 text-purple-300 border-transparent hover:border-slate-700'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-500" aria-hidden="true" />
              <span className="hidden md:inline">{language === 'id' ? 'Templat' : 'Templates'}</span>
            </button>
          )}

          <span aria-hidden="true" className={`w-px h-4 mx-0.5 sm:mx-1 shrink-0 ${isLight ? 'bg-slate-300' : 'bg-slate-800'}`} />

          {/* Toggle Panels */}
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={t.toggle_sidebar_panel}
            aria-expanded={isSidebarOpen}
            title={`${t.toggle_sidebar} (F10)`}
            className={`p-1 rounded transition shrink-0 ${
              isLight
                ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                : isSidebarOpen
                  ? 'text-slate-300 hover:bg-slate-800'
                  : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            {isSidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-nowrap">
          {/* Spotlight / Command Palette trigger */}
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label={t.shortcut_cmd_palette}
              title="Command Palette (Ctrl+K)"
              className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs transition shrink-0 whitespace-nowrap border ${
                isLight
                  ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300 shadow-2xs'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-slate-700/80'
              }`}
            >
              <Search className="w-3.5 h-3.5 text-blue-500" aria-hidden="true" />
              <span className="hidden md:inline">{language === 'id' ? 'Cari...' : 'Search...'}</span>
              <span
                className={`text-[10px] font-mono px-1 py-0.2 rounded border ${
                  isLight ? 'bg-slate-100 text-slate-600 border-slate-300' : 'bg-slate-900 text-slate-400 border-slate-700'
                }`}
              >
                Ctrl K
              </span>
            </button>
          )}

          {/* Synchronise button */}
          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing}
            aria-label={isSyncing ? t.sync_status_syncing : t.synchronise}
            title={`${t.synchronise} (Ctrl+S)`}
            className={`flex items-center gap-1.5 px-2 py-1 rounded transition text-xs border whitespace-nowrap shrink-0 select-none ${
              isLight
                ? 'hover:bg-slate-200/70 text-slate-700 border-slate-300/80 bg-white shadow-2xs'
                : 'hover:bg-slate-800 text-slate-300 border-slate-700/70 bg-slate-800/60'
            }`}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin text-blue-500' : ''}`}
              aria-hidden="true"
            />
            <span className="whitespace-nowrap font-medium hidden sm:inline">
              {isSyncing ? (t.syncing || (language === 'id' ? 'Sinkron...' : 'Syncing...')) : t.synchronise}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
