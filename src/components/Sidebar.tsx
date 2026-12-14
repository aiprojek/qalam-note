import React, { useState, useMemo, useEffect } from 'react';
import {
  Folder as FolderIcon,
  ChevronRight,
  ChevronDown,
  Plus,
  Tag as TagIcon,
  Trash2,
  Settings,
  RefreshCw,
  FolderPlus,
  Star,
  FileText,
  Lock,
  ShieldCheck,
  Edit2,
  Trash,
  MoreHorizontal,
  MoreVertical,
  CornerDownRight,
  ArrowUp,
  FolderTree,
  FolderArchive,
  CheckCircle2,
  Circle,
  Pin,
  Share2,
  Calendar,
  CalendarDays,
  Kanban,
  Globe,
  MessageSquarePlus,
} from 'lucide-react';
import type { Folder, Tag, AppLanguage, Note } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { getT } from '../utils/i18n';
import { QalamIcon } from './icons/QalamIcon';
import { FolderContextMenu } from './ContextMenu/FolderContextMenu';
import { NoteContextMenu } from './ContextMenu/NoteContextMenu';
import { buildTagTree, TagTreeNode, isTagOrSubtag } from '../utils/tagHierarchy';


interface SidebarProps {
  folders: Folder[];
  tags: Tag[];
  notes?: Note[];
  selectedNoteId?: string | null;
  onSelectNote?: (noteId: string) => void;
  onDeleteNote?: (noteId: string) => void;
  onToggleStar?: (id: string, current: boolean) => void;
  onTogglePin?: (id: string, current: boolean) => void;
  onToggleTodo?: (id: string, completed: number) => void;
  onDuplicateNote?: (note: Note) => void;
  onRestoreNote?: (id: string) => void;
  onPermanentDeleteNote?: (id: string) => void;
  onOpenInSplitScreen?: (id: string) => void;
  onOpenExportNoteModal?: (note: Note) => void;
  onOpenPublishModal?: (note: Note) => void;
  onCopyNoteMarkdown?: (note: Note) => void;
  noteCountsByFolder: Record<string, number>;
  noteCountsByTag: Record<string, number>;
  totalNotesCount: number;
  starredCount: number;
  trashCount: number;
  selectedFolderId: string | null;
  selectedTagId: string | null;
  selectedSpecialView: 'all' | 'starred' | 'trash' | null;
  onSelectFolder: (folderId: string) => void;
  onSelectTag: (tagTitle: string) => void;
  onSelectSpecialView: (view: 'all' | 'starred' | 'trash') => void;
  onCreateFolder: (parentId?: string) => void;
  onRenameFolder: (folder: Folder) => void;
  onDeleteFolder: (folderId: string) => void;
  onMoveFolder: (folderId: string, newParentId: string) => void;
  onMoveNoteToFolder: (noteId: string, targetFolderId: string) => void;
  onCreateTag: () => void;
  onDeleteTag?: (tagId: string, tagTitle: string) => void;
  onOpenSettings: () => void;
  onSync: () => void;
  isSyncing: boolean;
  lastSyncTime: number;
  isE2EEEnabled: boolean;
  isVaultUnlocked: boolean;
  onToggleVaultLock: () => void;
  onEmptyTrash: () => void;
  onOpenGraphView?: () => void;
  onOpenExportFolderModal?: (folder: Folder) => void;
  onOpenPublishWiki?: (folder: Folder) => void;
  onOpenDailyNote?: () => void;
  onOpenDailyCalendar?: () => void;
  onOpenKanban?: () => void;
  onCreateNoteInFolder?: (folderId: string, isTodo?: boolean) => void;
  onCreateKanbanInFolder?: (folderId: string) => void;
  onOpenFeedback?: () => void;
  language?: AppLanguage;
  theme?: string;
}

interface FolderTreeItemProps {
  folder: Folder;
  level: number;
  folders: Folder[];
  notes: Note[];
  selectedNoteId: string | null;
  selectedFolderId: string | null;
  selectedSpecialView: 'all' | 'starred' | 'trash' | null;
  selectedTagId: string | null;
  noteCountsByFolder: Record<string, number>;
  collapsedFolders: Record<string, boolean>;
  toggleFolderCollapse: (id: string, e: React.MouseEvent) => void;
  expandFolder: (id: string) => void;
  onSelectFolder: (folderId: string) => void;
  onSelectNote?: (noteId: string) => void;
  onCreateFolder: (parentId?: string) => void;
  onRenameFolder: (folder: Folder) => void;
  onDeleteFolder: (folderId: string) => void;
  onDeleteNote?: (noteId: string) => void;
  onMoveFolder: (folderId: string, newParentId: string) => void;
  onMoveNoteToFolder: (noteId: string, targetFolderId: string) => void;
  onOpenExportFolderModal?: (folder: Folder) => void;
  onOpenPublishWiki?: (folder: Folder) => void;
  activeFolderMenuId: string | null;
  setActiveFolderMenuId: (id: string | null) => void;
  draggedFolderId: string | null;
  setDraggedFolderId: (id: string | null) => void;
  draggedNoteId: string | null;
  setDraggedNoteId: (id: string | null) => void;
  onContextMenuFolder?: (e: React.MouseEvent, folder: Folder) => void;
  onContextMenuNote?: (e: React.MouseEvent, note: Note) => void;
  t: any;
  language: AppLanguage;
}

const FolderTreeItem: React.FC<FolderTreeItemProps> = ({
  folder,
  level,
  folders,
  notes,
  selectedNoteId,
  selectedFolderId,
  selectedSpecialView,
  selectedTagId,
  noteCountsByFolder,
  collapsedFolders,
  toggleFolderCollapse,
  expandFolder,
  onSelectFolder,
  onSelectNote,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onDeleteNote,
  onMoveFolder,
  onMoveNoteToFolder,
  onOpenExportFolderModal,
  onOpenPublishWiki,
  activeFolderMenuId,
  setActiveFolderMenuId,
  draggedFolderId,
  setDraggedFolderId,
  draggedNoteId,
  setDraggedNoteId,
  onContextMenuFolder,
  onContextMenuNote,
  t,
  language,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [dragItemType, setDragItemType] = useState<'note' | 'folder' | null>(null);

  const childFolders = folders.filter((f) => f.parent_id === folder.id);
  const folderNotes = notes.filter((n) => n.folder_id === folder.id && !n.is_deleted);
  const isCollapsed = collapsedFolders[folder.id];
  const isSelected = selectedFolderId === folder.id && !selectedSpecialView && !selectedTagId;
  const count = noteCountsByFolder[folder.id] ?? folderNotes.length;
  const isBeingDragged = draggedFolderId === folder.id;
  const hasChildren = childFolders.length > 0 || folderNotes.length > 0;

  const handleDragStart = (e: React.DragEvent) => {
    e.stopPropagation();
    setDraggedFolderId(folder.id);
    e.dataTransfer.setData(
      'application/json',
      JSON.stringify({ type: 'qalam-folder', folderId: folder.id, title: folder.title })
    );
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', folder.title);
  };

  const handleDragEnd = (e: React.DragEvent) => {
    e.stopPropagation();
    setDraggedFolderId(null);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (!isDragOver) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    setDragItemType(null);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    setDragItemType(null);

    try {
      const dataStr = e.dataTransfer.getData('application/json');
      if (!dataStr) return;
      const data = JSON.parse(dataStr);

      if (data.type === 'qalam-note') {
        if (data.noteId) {
          onMoveNoteToFolder(data.noteId, folder.id);
          expandFolder(folder.id);
        }
      } else if (data.type === 'qalam-folder') {
        if (data.folderId && data.folderId !== folder.id) {
          onMoveFolder(data.folderId, folder.id);
          expandFolder(folder.id);
        }
      }
    } catch (err) {
      console.error('Drop parsing error:', err);
    }
  };

  const handleFolderKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const tree = e.currentTarget.closest('[role="tree"]');
    const items = tree ? (Array.from(tree.querySelectorAll('[role="treeitem"]')) as HTMLElement[]) : [];
    const idx = items.indexOf(e.currentTarget);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (idx !== -1 && idx + 1 < items.length) items[idx + 1].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (idx > 0) items[idx - 1].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      if (items[0]) items[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      if (items.length > 0) items[items.length - 1].focus();
    } else if (e.key === 'ArrowRight') {
      if (hasChildren) {
        e.preventDefault();
        if (isCollapsed) {
          expandFolder(folder.id);
        } else if (idx !== -1 && idx + 1 < items.length) {
          items[idx + 1].focus();
        }
      }
    } else if (e.key === 'ArrowLeft') {
      if (hasChildren && !isCollapsed) {
        e.preventDefault();
        toggleFolderCollapse(folder.id, e as unknown as React.MouseEvent);
      } else {
        const parentGroup = e.currentTarget.parentElement?.closest('[role="group"]')?.previousElementSibling as HTMLElement | null;
        if (parentGroup && parentGroup.getAttribute('role') === 'treeitem') {
          e.preventDefault();
          parentGroup.focus();
        }
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectFolder(folder.id);
      if (isCollapsed) expandFolder(folder.id);
    }
  };

  return (
    <div className="relative" role="none">
      <div
        role="treeitem"
        tabIndex={0}
        aria-level={level + 1}
        aria-expanded={hasChildren ? !isCollapsed : undefined}
        aria-selected={isSelected}
        aria-label={`${folder.title} (${count})`}
        draggable={true}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onKeyDown={handleFolderKeyDown}
        onClick={() => {
          onSelectFolder(folder.id);
          if (isCollapsed) {
            expandFolder(folder.id);
          }
        }}
        onContextMenu={(e) => {
          if (e.shiftKey) return;
          e.preventDefault();
          e.stopPropagation();
          onSelectFolder(folder.id);
          if (onContextMenuFolder) {
            onContextMenuFolder(e, folder);
          }
        }}
        style={{ paddingLeft: `${Math.max(6, 6 + level * 14)}px` }}
        title={
          language === 'id'
            ? 'Klik untuk memilih. Tarik (drag) untuk mengatur folder atau jatuhkan catatan ke sini.'
            : 'Click to select. Drag to organize, or drop notes here.'
        }
        className={`group flex items-center justify-between pr-2 py-1.5 rounded transition select-none cursor-pointer ${
          isBeingDragged ? 'opacity-40 border border-slate-700 bg-slate-900/60' : ''
        } ${
          isDragOver
            ? 'bg-blue-600/30 border-2 border-dashed border-blue-400 text-white ring-1 ring-blue-500 shadow-md'
            : isSelected
            ? 'bg-blue-600/30 text-white font-medium border-l-2 border-blue-500'
            : 'text-slate-300 hover:bg-slate-800/60'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {/* Chevron expand/collapse toggle */}
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => toggleFolderCollapse(folder.id, e)}
              aria-expanded={!isCollapsed}
              aria-label={`${isCollapsed ? t.expand_folder : t.collapse_folder}: ${folder.title}`}
              className="p-0.5 text-slate-400 hover:text-slate-100 rounded transition shrink-0"
              title={
                isCollapsed
                  ? language === 'id'
                    ? 'Buka hierarki folder'
                    : 'Expand'
                  : language === 'id'
                  ? 'Tutup hierarki folder'
                  : 'Collapse'
              }
            >
              {isCollapsed ? (
                <ChevronRight className="w-3 h-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3 h-3" aria-hidden="true" />
              )}
            </button>
          ) : (
            <span className="w-3 h-3 shrink-0" aria-hidden="true" />
          )}

          {/* Folder Icon */}
          <FolderIcon
            aria-hidden="true"
            className={`w-3.5 h-3.5 shrink-0 transition ${
              isDragOver ? 'text-blue-300 scale-110' : level > 0 ? 'text-blue-400/80' : 'text-blue-400'
            }`}
          />

          {/* Folder Title */}
          <span className="truncate text-xs">{folder.title}</span>

          {/* Wiki published badge */}
          {folder.published_info?.is_published && (
            <span
              title={language === 'id' ? 'Dipublikasikan sebagai Wiki Interaktif' : 'Published as Interactive Wiki'}
              aria-label={language === 'id' ? 'Dipublikasikan sebagai Wiki Interaktif' : 'Published as Interactive Wiki'}
              className="inline-flex items-center shrink-0"
            >
              <Globe className="w-2.5 h-2.5 text-emerald-400" aria-hidden="true" />
            </span>
          )}

          {/* Drop helper tag */}
          {isDragOver && (
            <span className="text-[10px] text-blue-300 font-normal shrink-0 bg-blue-900/60 px-1 py-0.2 rounded">
              ↳ {language === 'id' ? 'Jatuhkan ke sini' : 'Drop here'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Quick Create Sub-Folder "+" Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCreateFolder(folder.id);
            }}
            title={t.new_sub_notebook}
            aria-label={`${t.new_sub_notebook}: ${folder.title}`}
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 group-focus-within:opacity-100 p-0.5 text-slate-400 hover:text-white hover:bg-slate-700/60 rounded transition"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
          </button>

          {/* Context Menu Button */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveFolderMenuId(activeFolderMenuId === folder.id ? null : folder.id);
              }}
              title={t.folder_actions}
              aria-label={`${t.folder_actions}: ${folder.title}`}
              aria-haspopup="menu"
              aria-expanded={activeFolderMenuId === folder.id}
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 group-focus-within:opacity-100 p-0.5 text-slate-400 hover:text-white rounded hover:bg-slate-700/60 transition"
            >
              <MoreHorizontal className="w-3 h-3" aria-hidden="true" />
            </button>

            {/* Folder Context Dropdown Menu */}
            {activeFolderMenuId === folder.id && (
              <div
                role="menu"
                aria-label={`${t.folder_actions}: ${folder.title}`}
                tabIndex={-1}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setActiveFolderMenuId(null);
                  }
                }}
                className="absolute right-0 top-6 z-50 w-48 rounded bg-[#202b3e] border border-slate-700 py-1 shadow-2xl text-xs text-slate-200"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCreateFolder(folder.id);
                    setActiveFolderMenuId(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center gap-2"
                >
                  <FolderPlus className="w-3 h-3 text-blue-400" aria-hidden="true" />
                  <span>{t.new_sub_notebook}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onRenameFolder(folder);
                    setActiveFolderMenuId(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center gap-2"
                >
                  <Edit2 className="w-3 h-3 text-slate-300" aria-hidden="true" />
                  <span>{t.rename}</span>
                </button>
                {folder.parent_id && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onMoveFolder(folder.id, '');
                      setActiveFolderMenuId(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center gap-2 text-blue-300"
                  >
                    <ArrowUp className="w-3 h-3 text-blue-400" aria-hidden="true" />
                    <span>{t.move_to_root}</span>
                  </button>
                )}
                {onOpenExportFolderModal && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onOpenExportFolderModal(folder);
                      setActiveFolderMenuId(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-blue-600 hover:text-white flex items-center gap-2 text-amber-300"
                  >
                    <FolderArchive className="w-3 h-3 text-amber-400" aria-hidden="true" />
                    <span>{language === 'id' ? 'Ekspor Folder (ZIP)...' : 'Export Notebook (ZIP)...'}</span>
                  </button>
                )}
                {onOpenPublishWiki && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onOpenPublishWiki(folder);
                      setActiveFolderMenuId(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-emerald-600 hover:text-white flex items-center gap-2 text-emerald-300"
                  >
                    <Globe className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="truncate text-left">
                      {language === 'id'
                        ? folder.published_info?.is_published
                          ? 'Pengaturan Publikasi Wiki'
                          : 'Publikasikan sebagai Wiki'
                        : folder.published_info?.is_published
                        ? 'Wiki Publishing Settings'
                        : 'Publish as Wiki'}
                    </span>
                  </button>
                )}
                <div className="border-t border-slate-700 my-1" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onDeleteFolder(folder.id);
                    setActiveFolderMenuId(null);
                  }}
                  className="w-full px-3 py-1.5 text-left text-red-400 hover:bg-red-600 hover:text-white flex items-center gap-2"
                >
                  <Trash className="w-3 h-3" aria-hidden="true" />
                  <span>{t.delete}</span>
                </button>
              </div>
            )}
          </div>

          {/* Note count */}
          <span className="text-[10px] text-slate-400 font-mono" aria-hidden="true">{count}</span>
        </div>
      </div>

      {/* Recursive rendering of nested items: Sub-notebooks and notes inside this folder */}
      {!isCollapsed && hasChildren && (
        <div role="group" className="space-y-0.5 mt-0.5 border-l border-slate-800/80 ml-2.5 pl-0.5">
          {/* 1. Sub-notebooks */}
          {childFolders.map((child) => (
            <FolderTreeItem
              key={child.id}
              folder={child}
              level={level + 1}
              folders={folders}
              notes={notes}
              selectedNoteId={selectedNoteId}
              selectedFolderId={selectedFolderId}
              selectedSpecialView={selectedSpecialView}
              selectedTagId={selectedTagId}
              noteCountsByFolder={noteCountsByFolder}
              collapsedFolders={collapsedFolders}
              toggleFolderCollapse={toggleFolderCollapse}
              expandFolder={expandFolder}
              onSelectFolder={onSelectFolder}
              onSelectNote={onSelectNote}
              onCreateFolder={onCreateFolder}
              onRenameFolder={onRenameFolder}
              onDeleteFolder={onDeleteFolder}
              onDeleteNote={onDeleteNote}
              onMoveFolder={onMoveFolder}
              onMoveNoteToFolder={onMoveNoteToFolder}
              onOpenExportFolderModal={onOpenExportFolderModal}
              onOpenPublishWiki={onOpenPublishWiki}
              activeFolderMenuId={activeFolderMenuId}
              setActiveFolderMenuId={setActiveFolderMenuId}
              draggedFolderId={draggedFolderId}
              setDraggedFolderId={setDraggedFolderId}
              draggedNoteId={draggedNoteId}
              setDraggedNoteId={setDraggedNoteId}
              onContextMenuFolder={onContextMenuFolder}
              onContextMenuNote={onContextMenuNote}
              t={t}
              language={language}
            />
          ))}

          {/* 2. Notes inside this notebook (tree view) */}
          {folderNotes.map((note) => {
            const isNoteSelected = selectedNoteId === note.id && !selectedSpecialView;
            const isNoteDragged = draggedNoteId === note.id;

            const noteLabel = note.title || t.untitled_note;
            return (
              <div
                key={note.id}
                role="treeitem"
                tabIndex={0}
                aria-level={level + 2}
                aria-selected={isNoteSelected}
                aria-label={noteLabel}
                draggable={true}
                onDragStart={(e) => {
                  e.stopPropagation();
                  setDraggedNoteId(note.id);
                  e.dataTransfer.setData(
                    'application/json',
                    JSON.stringify({ type: 'qalam-note', noteId: note.id, title: note.title, folderId: folder.id })
                  );
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', note.title || 'Note');
                }}
                onDragEnd={(e) => {
                  e.stopPropagation();
                  setDraggedNoteId(null);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  try {
                    const dataStr = e.dataTransfer.getData('application/json');
                    if (!dataStr) return;
                    const data = JSON.parse(dataStr);
                    if (data.type === 'qalam-note' && data.noteId && data.noteId !== note.id) {
                      onMoveNoteToFolder(data.noteId, folder.id);
                      expandFolder(folder.id);
                    }
                  } catch (err) {
                    console.error('Drop error on note in tree:', err);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const tree = e.currentTarget.closest('[role="tree"]');
                  const items = tree ? (Array.from(tree.querySelectorAll('[role="treeitem"]')) as HTMLElement[]) : [];
                  const idx = items.indexOf(e.currentTarget);
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (idx !== -1 && idx + 1 < items.length) items[idx + 1].focus();
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (idx > 0) items[idx - 1].focus();
                  } else if (e.key === 'ArrowLeft') {
                    const parentItem = e.currentTarget.parentElement?.previousElementSibling as HTMLElement | null;
                    if (parentItem && parentItem.getAttribute('role') === 'treeitem') {
                      e.preventDefault();
                      parentItem.focus();
                    }
                  } else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectFolder(folder.id);
                    if (onSelectNote) onSelectNote(note.id);
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectFolder(folder.id);
                  if (onSelectNote) {
                    onSelectNote(note.id);
                  }
                }}
                onContextMenu={(e) => {
                  if (e.shiftKey) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectFolder(folder.id);
                  if (onSelectNote) {
                    onSelectNote(note.id);
                  }
                  if (onContextMenuNote) {
                    onContextMenuNote(e, note);
                  }
                }}
                style={{ paddingLeft: `${Math.max(6, 6 + (level + 1) * 10)}px` }}
                title={
                  language === 'id'
                    ? `${note.title || 'Catatan tanpa judul'} (Klik kanan / titik tiga untuk opsi, tarik/drag untuk memindahkan)`
                    : `${note.title || 'Untitled note'} (Right-click / 3-dots for options, drag to move)`
                }
                className={`group flex items-center justify-between pr-2 py-1 rounded transition select-none cursor-pointer text-xs ${
                  isNoteDragged ? 'opacity-40 bg-slate-900/60' : ''
                } ${
                  isNoteSelected
                    ? 'bg-blue-600/30 text-white font-medium border-l-2 border-blue-400'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  {note.is_todo ? (
                    note.todo_completed ? (
                      <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <Circle className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                    )
                  ) : (
                    <FileText className="w-3 h-3 text-slate-400 shrink-0 group-hover:text-blue-400 transition" aria-hidden="true" />
                  )}

                  {note.is_pinned && <Pin className="w-2.5 h-2.5 text-blue-400 shrink-0 fill-blue-400" aria-hidden="true" />}
                  {note.is_favorite && <Star className="w-2.5 h-2.5 text-amber-400 shrink-0 fill-amber-400" aria-hidden="true" />}

                  <span className={`truncate ${note.todo_completed ? 'line-through text-slate-400' : ''}`}>
                    {noteLabel}
                  </span>
                </div>

                {/* Note Action Buttons: Kebab menu for context menu & Trash */}
                <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition">
                  {onContextMenuNote && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectFolder(folder.id);
                        if (onSelectNote) {
                          onSelectNote(note.id);
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        onContextMenuNote(
                          {
                            clientX: rect.left,
                            clientY: rect.bottom + 4,
                            preventDefault: () => {},
                            stopPropagation: () => {},
                          } as any,
                          note
                        );
                      }}
                      title={t.note_actions}
                      aria-label={`${t.note_actions}: ${noteLabel}`}
                      className="p-0.5 text-slate-400 hover:text-white rounded hover:bg-slate-700/60 transition"
                    >
                      <MoreVertical className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                  {onDeleteNote && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteNote(note.id);
                      }}
                      title={t.move_to_trash}
                      aria-label={`${t.move_to_trash}: ${noteLabel}`}
                      className="p-0.5 text-slate-400 hover:text-red-400 rounded hover:bg-slate-700/60 transition"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* If expanded and empty */}
      {!isCollapsed && childFolders.length === 0 && folderNotes.length === 0 && isSelected && (
        <div
          className="text-[10px] text-slate-500 italic py-1 border-l border-slate-800/80 ml-2.5"
          style={{ paddingLeft: `${Math.max(8, 8 + (level + 1) * 10)}px` }}
        >
          {language === 'id' ? '↳ (Belum ada catatan)' : '↳ (No notes yet)'}
        </div>
      )}
    </div>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({
  folders,
  tags,
  notes = [],
  selectedNoteId = null,
  onSelectNote,
  onDeleteNote,
  onToggleStar,
  onTogglePin,
  onToggleTodo,
  onDuplicateNote,
  onRestoreNote,
  onPermanentDeleteNote,
  onOpenInSplitScreen,
  onOpenExportNoteModal,
  onOpenPublishModal,
  onCopyNoteMarkdown,
  noteCountsByFolder,
  noteCountsByTag,
  totalNotesCount,
  starredCount,
  trashCount,
  selectedFolderId,
  selectedTagId,
  selectedSpecialView,
  onSelectFolder,
  onSelectTag,
  onSelectSpecialView,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveFolder,
  onMoveNoteToFolder,
  onCreateTag,
  onDeleteTag,
  onOpenSettings,
  onSync,
  isSyncing,
  lastSyncTime,
  isE2EEEnabled,
  isVaultUnlocked,
  onToggleVaultLock,
  onEmptyTrash,
  onOpenGraphView,
  onOpenExportFolderModal,
  onOpenPublishWiki,
  onOpenDailyNote,
  onOpenDailyCalendar,
  onOpenKanban,
  onCreateNoteInFolder,
  onCreateKanbanInFolder,
  onOpenFeedback,
  language = 'id',
  theme,
}) => {
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [activeFolderMenuId, setActiveFolderMenuId] = useState<string | null>(null);
  const [contextMenuFolder, setContextMenuFolder] = useState<{
    isOpen: boolean;
    x: number;
    y: number;
    folder: Folder | null;
  }>({
    isOpen: false,
    x: 0,
    y: 0,
    folder: null,
  });
  const [contextMenuNote, setContextMenuNote] = useState<{
    isOpen: boolean;
    x: number;
    y: number;
    note: Note | null;
  }>({
    isOpen: false,
    x: 0,
    y: 0,
    note: null,
  });
  const [draggedFolderId, setDraggedFolderId] = useState<string | null>(null);
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [isRootDragOver, setIsRootDragOver] = useState(false);
  const [collapsedTags, setCollapsedTags] = useState<Set<string>>(new Set());
  const t = getT(language);

  const tagTree = useMemo(() => buildTagTree(tags, noteCountsByTag, notes), [tags, noteCountsByTag, notes]);


  const toggleCollapseTag = (path: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedTags((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };


  const handleContextMenuFolder = (e: React.MouseEvent, folder: Folder) => {
    setActiveFolderMenuId(null);
    setContextMenuNote((prev) => ({ ...prev, isOpen: false, note: null }));
    setContextMenuFolder({
      isOpen: true,
      x: e.clientX,
      y: e.clientY,
      folder,
    });
  };

  const handleContextMenuNote = (e: React.MouseEvent, note: Note) => {
    setActiveFolderMenuId(null);
    setContextMenuFolder((prev) => ({ ...prev, isOpen: false, folder: null }));
    setContextMenuNote({
      isOpen: true,
      x: e.clientX,
      y: e.clientY,
      note,
    });
  };

  const toggleFolderCollapse = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedFolders((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandFolder = (id: string) => {
    setCollapsedFolders((prev) => ({ ...prev, [id]: false }));
  };

  // Root level folders (parent_id is empty or nonexistent)
  const rootFolders = folders.filter((f) => !f.parent_id);

  const formatLastSync = (time: number) => {
    if (!time) return t.never;
    const mins = Math.floor((Date.now() - time) / 60000);
    if (mins < 1) return t.just_now;
    if (mins < 60) return `${mins}m ${language === 'id' ? 'lalu' : 'ago'}`;
    const hours = Math.floor(mins / 60);
    return `${hours}h ${language === 'id' ? 'lalu' : 'ago'}`;
  };

  useEffect(() => {
    if (!activeFolderMenuId) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveFolderMenuId(null);
    };
    const handleDocClick = () => setActiveFolderMenuId(null);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('click', handleDocClick);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('click', handleDocClick);
    };
  }, [activeFolderMenuId]);

  return (
    <aside
      aria-label={t.nav_sidebar}
      className="flex flex-col h-full w-full bg-[#18202e] text-slate-300 border-r border-slate-800 select-none text-xs"
    >
      {/* App Branding Header (Desktop & Tablet only - on Mobile, MobileTopBar handles brand header) */}
      <div className="hidden md:flex p-3 border-b border-slate-800/80 items-center justify-between bg-[#151c28]">
        <div className="flex items-center gap-2.5">
          <QalamIcon className="w-6 h-6 shadow-sm" aria-hidden="true" />
          <div className="flex items-baseline gap-1">
            <span className="font-bold text-slate-100 tracking-tight text-[14px]">Qalam</span>
            <span className="text-[12px] font-semibold text-blue-400">Note</span>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {/* E2EE Vault Status Indicator */}
          {isE2EEEnabled && (
            <button
              type="button"
              onClick={onToggleVaultLock}
              title={isVaultUnlocked ? t.e2ee_unlocked : t.e2ee_locked}
              aria-label={isVaultUnlocked ? t.vault_unlocked_btn_aria : t.vault_locked_btn_aria}
              aria-pressed={isVaultUnlocked}
              className={`p-1 rounded transition ${
                isVaultUnlocked ? 'text-emerald-400 hover:bg-emerald-950/30' : 'text-amber-400 hover:bg-amber-950/30'
              }`}
            >
              {isVaultUnlocked ? <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" /> : <Lock className="w-3.5 h-3.5" aria-hidden="true" />}
            </button>
          )}
          {onOpenFeedback && (
            <button
              type="button"
              onClick={onOpenFeedback}
              title={t.about_feedback_label}
              aria-label={t.about_feedback_label}
              className="p-1 rounded text-slate-400 hover:text-blue-400 hover:bg-slate-700/50 transition"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            title={t.options}
            aria-label={t.options}
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700/50 transition"
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Navigation Scrollable Body */}
      <nav aria-label={t.nav_sidebar} className="flex-1 overflow-y-auto px-2 py-3 space-y-4 custom-scrollbar">
        {/* Quick Views: All Notes, Starred */}
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => onSelectSpecialView('all')}
            aria-current={selectedSpecialView === 'all' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded transition ${
              selectedSpecialView === 'all'
                ? 'bg-blue-600/30 text-white font-medium border-l-2 border-blue-500'
                : 'text-slate-300 hover:bg-slate-800/60'
            }`}
          >
            <div className="flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
              <span>{t.all_notes}</span>
            </div>
            <span className="text-xs text-slate-400 font-mono">
              {totalNotesCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectSpecialView('starred')}
            aria-current={selectedSpecialView === 'starred' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded transition ${
              selectedSpecialView === 'starred'
                ? 'bg-blue-600/30 text-white font-medium border-l-2 border-blue-500'
                : 'text-slate-300 hover:bg-slate-800/60'
            }`}
          >
            <div className="flex items-center gap-2">
              <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" aria-hidden="true" />
              <span>{t.starred}</span>
            </div>
            <span className="text-xs text-slate-400 font-mono">
              {starredCount}
            </span>
          </button>

          {onOpenDailyNote && (
            <div className="w-full flex items-center justify-between px-2.5 py-1.5 rounded transition text-blue-300 hover:bg-slate-800/60 group">
              <button
                type="button"
                onClick={onOpenDailyNote}
                title={language === 'id' ? 'Buka atau Buat Catatan Hari Ini (Alt+D)' : "Open or Create Today's Note (Alt+D)"}
                className="flex items-center gap-2 flex-1 text-left min-w-0"
              >
                <Calendar className="w-3.5 h-3.5 text-blue-400 group-hover:scale-110 transition-transform shrink-0" aria-hidden="true" />
                <span className="font-medium text-xs truncate">{language === 'id' ? 'Jurnal Harian' : 'Daily Notes'}</span>
              </button>
              {onOpenDailyCalendar && (
                <button
                  type="button"
                  onClick={onOpenDailyCalendar}
                  title={t.open_calendar_view}
                  aria-label={t.open_calendar_view}
                  className="p-1 rounded hover:bg-slate-700/80 text-slate-400 hover:text-white transition shrink-0"
                >
                  <CalendarDays className="w-3.5 h-3.5 text-slate-400 hover:text-blue-400" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {onOpenGraphView && (
            <button
              type="button"
              onClick={onOpenGraphView}
              title={language === 'id' ? 'Buka Grafik Pengetahuan (Ctrl+G)' : 'Open Knowledge Graph (Ctrl+G)'}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded transition text-emerald-400 hover:bg-slate-800/60 group"
            >
              <div className="flex items-center gap-2">
                <Share2 className="w-3.5 h-3.5 text-emerald-400 group-hover:scale-110 transition-transform" aria-hidden="true" />
                <span className="font-medium">{language === 'id' ? 'Grafik Pengetahuan' : 'Knowledge Graph'}</span>
              </div>
              <span className="hidden md:inline-block text-[10px] font-mono text-emerald-400" aria-hidden="true">
                Ctrl+G
              </span>
            </button>
          )}

          {onOpenKanban && (
            <button
              type="button"
              onClick={onOpenKanban}
              title={language === 'id' ? 'Buka Papan Kanban (Ctrl+Shift+K)' : 'Open Kanban Board (Ctrl+Shift+K)'}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded transition text-indigo-400 hover:bg-slate-800/60 group"
            >
              <div className="flex items-center gap-2">
                <Kanban className="w-3.5 h-3.5 text-indigo-400 group-hover:scale-110 transition-transform" aria-hidden="true" />
                <span className="font-medium">{language === 'id' ? 'Papan Kanban' : 'Kanban Board'}</span>
              </div>
            </button>
          )}
        </div>

        {/* Notebooks Section (Hierarchical & Drag-Drop Target) */}
        <div>
          <div className="flex items-center justify-between px-2 py-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
            <div className="flex items-center gap-1.5">
              <FolderTree className="w-3 h-3 text-slate-400" aria-hidden="true" />
              <span id="sidebar-notebooks-heading">{t.notebooks}</span>
            </div>
            <button
              type="button"
              onClick={() => onCreateFolder()}
              title={t.new_notebook}
              aria-label={t.new_notebook}
              className="p-0.5 hover:text-white hover:bg-slate-700/60 rounded transition"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Root Level Dropzone when moving a subfolder to root */}
          {draggedFolderId && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsRootDragOver(true);
              }}
              onDragLeave={() => setIsRootDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsRootDragOver(false);
                if (draggedFolderId) {
                  onMoveFolder(draggedFolderId, '');
                  setDraggedFolderId(null);
                }
              }}
              className={`my-1 mx-1 px-2.5 py-1.5 rounded-lg border-2 border-dashed text-center text-[10px] font-medium transition ${
                isRootDragOver
                  ? 'bg-blue-600/30 border-blue-400 text-white ring-2 ring-blue-500/50 scale-[1.02]'
                  : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              📂 {t.drop_here_for_root}
            </div>
          )}

          {/* Notebook Tree */}
          <div role="tree" aria-labelledby="sidebar-notebooks-heading" className="space-y-0.5 mt-1">
            {rootFolders.length === 0 ? (
              <div className="px-2 py-1 text-[11px] text-slate-400 italic">
                {language === 'id' ? 'Belum ada buku catatan' : 'No notebooks'}
              </div>
            ) : (
              rootFolders.map((folder) => (
                <FolderTreeItem
                  key={folder.id}
                  folder={folder}
                  level={0}
                  folders={folders}
                  notes={notes}
                  selectedNoteId={selectedNoteId}
                  selectedFolderId={selectedFolderId}
                  selectedSpecialView={selectedSpecialView}
                  selectedTagId={selectedTagId}
                  noteCountsByFolder={noteCountsByFolder}
                  collapsedFolders={collapsedFolders}
                  toggleFolderCollapse={toggleFolderCollapse}
                  expandFolder={expandFolder}
                  onSelectFolder={onSelectFolder}
                  onSelectNote={onSelectNote}
                  onCreateFolder={onCreateFolder}
                  onRenameFolder={onRenameFolder}
                  onDeleteFolder={onDeleteFolder}
                  onDeleteNote={onDeleteNote}
                  onMoveFolder={onMoveFolder}
                  onMoveNoteToFolder={onMoveNoteToFolder}
                  onOpenExportFolderModal={onOpenExportFolderModal}
                  onOpenPublishWiki={onOpenPublishWiki}
                  activeFolderMenuId={activeFolderMenuId}
                  setActiveFolderMenuId={setActiveFolderMenuId}
                  draggedFolderId={draggedFolderId}
                  setDraggedFolderId={setDraggedFolderId}
                  draggedNoteId={draggedNoteId}
                  setDraggedNoteId={setDraggedNoteId}
                  onContextMenuFolder={handleContextMenuFolder}
                  onContextMenuNote={handleContextMenuNote}
                  t={t}
                  language={language}
                />
              ))
            )}
          </div>
        </div>

        {/* Tags Section */}
        <div>
          <div className="flex items-center justify-between px-2 py-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
            <span id="sidebar-tags-heading">{t.tags}</span>
            <button
              type="button"
              onClick={onCreateTag}
              title={t.add_tag}
              aria-label={t.add_tag}
              className="p-0.5 hover:text-white hover:bg-slate-700/60 rounded transition"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div role="tree" aria-labelledby="sidebar-tags-heading" className="space-y-0.5 mt-1">
            {tagTree.length === 0 ? (
              <div className="px-2 py-1 text-[11px] text-slate-400 italic">{t.no_tags}</div>
            ) : (
              (() => {
                const renderNode = (node: TagTreeNode): React.ReactNode => {
                  const isSelected = selectedTagId === node.fullPath;
                  const isParentOfSelected =
                    !isSelected && selectedTagId ? isTagOrSubtag(selectedTagId, node.fullPath) : false;
                  const hasChildren = node.children && node.children.length > 0;
                  const isCollapsed = collapsedTags.has(node.fullPath);
                  const count = node.cumulativeCount;

                  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
                    if (e.target !== e.currentTarget) return;
                    const tree = e.currentTarget.closest('[role="tree"]');
                    const items = tree ? (Array.from(tree.querySelectorAll('[role="treeitem"]')) as HTMLElement[]) : [];
                    const idx = items.indexOf(e.currentTarget);
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (idx !== -1 && idx + 1 < items.length) items[idx + 1].focus();
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      if (idx > 0) items[idx - 1].focus();
                    } else if (e.key === 'ArrowRight' && hasChildren && isCollapsed) {
                      e.preventDefault();
                      toggleCollapseTag(node.fullPath, e as unknown as React.MouseEvent);
                    } else if (e.key === 'ArrowLeft' && hasChildren && !isCollapsed) {
                      e.preventDefault();
                      toggleCollapseTag(node.fullPath, e as unknown as React.MouseEvent);
                    } else if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectTag(node.fullPath);
                    }
                  };

                  return (
                    <div key={node.fullPath} role="none" className="space-y-0.5">
                      <div
                        role="treeitem"
                        tabIndex={0}
                        aria-level={node.depth + 1}
                        aria-expanded={hasChildren ? !isCollapsed : undefined}
                        aria-selected={isSelected}
                        aria-label={`#${node.name} (${count})`}
                        onKeyDown={handleTagKeyDown}
                        onClick={() => onSelectTag(node.fullPath)}
                        style={{ paddingLeft: `${4 + node.depth * 12}px` }}
                        className={`group w-full flex items-center justify-between pr-2 py-1 rounded transition cursor-pointer select-none ${
                          isSelected
                            ? 'bg-blue-600/30 text-white font-medium border-l-2 border-blue-500'
                            : isParentOfSelected
                            ? 'bg-blue-950/40 text-blue-300'
                            : 'text-slate-300 hover:bg-slate-800/60'
                        }`}
                        title={node.fullPath}
                      >
                        <div className="flex items-center gap-1 truncate flex-1 min-w-0">
                          {hasChildren ? (
                            <button
                              type="button"
                              aria-expanded={!isCollapsed}
                              aria-label={`${isCollapsed ? t.expand_folder : t.collapse_folder}: ${node.name}`}
                              onClick={(e) => toggleCollapseTag(node.fullPath, e)}
                              className="p-0.5 hover:text-white rounded hover:bg-slate-700/60 transition text-slate-400 shrink-0"
                            >
                              {isCollapsed ? (
                                <ChevronRight className="w-3 h-3" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-3 h-3" aria-hidden="true" />
                              )}
                            </button>
                          ) : (
                            <TagIcon className="w-3 h-3 text-slate-400 shrink-0 ml-1" aria-hidden="true" />
                          )}
                          <span className="truncate text-xs">{node.name}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {onDeleteTag && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteTag(node.tagId || `tag_${node.fullPath}`, node.fullPath);
                              }}
                              title={t.delete_tag_title}
                              aria-label={`${t.delete_tag_title}: ${node.fullPath}`}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 group-focus-within:opacity-100 p-0.5 text-slate-400 hover:text-red-400 rounded hover:bg-slate-700/60 transition"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}

                          <span className="text-[10px] text-slate-400 font-mono px-1 py-0.2 rounded bg-slate-800/50" aria-hidden="true">
                            {count}
                          </span>
                        </div>
                      </div>

                      {hasChildren && !isCollapsed && (
                        <div role="group" className="space-y-0.5">
                          {node.children.map((child) => renderNode(child))}
                        </div>
                      )}
                    </div>
                  );
                };

                return tagTree.map((rootNode) => renderNode(rootNode));
              })()
            )}
          </div>
        </div>

        {/* Trash */}
        <div className="pt-2 border-t border-slate-800/80">
          <div className="flex items-center justify-between gap-1 w-full min-w-0">
            <button
              type="button"
              onClick={() => onSelectSpecialView('trash')}
              aria-current={selectedSpecialView === 'trash' ? 'page' : undefined}
              title={t.trash}
              className={`flex-1 min-w-0 flex items-center justify-between px-2 py-1 rounded transition whitespace-nowrap overflow-hidden ${
                selectedSpecialView === 'trash'
                  ? 'bg-red-950/40 text-red-300 font-medium border-l-2 border-red-500'
                  : 'text-slate-300 hover:bg-slate-800/60'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0 truncate">
                <Trash2 className="w-3.5 h-3.5 text-red-400 shrink-0" aria-hidden="true" />
                <span className="truncate text-xs font-medium">{t.trash}</span>
              </div>
              <span className="text-[10px] text-slate-400 font-mono shrink-0 ml-1.5">{trashCount}</span>
            </button>
            {trashCount > 0 && (
              <button
                type="button"
                onClick={onEmptyTrash}
                title={language === 'id' ? 'Kosongkan Keranjang Sampah' : 'Empty Trash'}
                aria-label={language === 'id' ? 'Kosongkan Keranjang Sampah' : 'Empty Trash'}
                className="px-1.5 py-0.5 text-[10px] font-medium text-red-400 hover:text-red-300 hover:bg-red-950/50 rounded transition shrink-0 whitespace-nowrap border border-red-900/40 active:scale-95"
              >
                {t.empty_trash}
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Sidebar Footer: Synchronise button, Last sync time, PWA Install */}
      <div className="p-3 border-t border-slate-800/90 bg-[#151c28] space-y-2">
        <button
          type="button"
          onClick={onSync}
          disabled={isSyncing}
          title={`${t.synchronise} (Ctrl+S)`}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-xs transition disabled:opacity-50 whitespace-nowrap overflow-hidden select-none active:scale-[0.99]"
        >
          <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span className="whitespace-nowrap truncate font-semibold">
            {isSyncing ? (t.syncing || t.sync_status_syncing) : t.synchronise}
          </span>
          {!isSyncing && (
            <span className="text-[10px] opacity-80 font-mono ml-0.5 hidden sm:inline shrink-0 whitespace-nowrap" aria-hidden="true">(Ctrl+S)</span>
          )}
        </button>

        <div className="flex items-center justify-between text-[10px] text-slate-400 px-1">
          <span>{t.last_sync}</span>
          <span className="text-slate-300">{formatLastSync(lastSyncTime)}</span>
        </div>

        {/* PWA Install Button */}
        <PWAInstallButton language={language} />
      </div>

      {/* Folder Contextual Right-Click Menu */}
      {contextMenuFolder.isOpen && contextMenuFolder.folder && (
        <FolderContextMenu
          folder={contextMenuFolder.folder}
          isOpen={contextMenuFolder.isOpen}
          position={{ x: contextMenuFolder.x, y: contextMenuFolder.y }}
          onClose={() => setContextMenuFolder((prev) => ({ ...prev, isOpen: false, folder: null }))}
          onSelectFolder={onSelectFolder}
          onCreateNoteInFolder={onCreateNoteInFolder}
          onCreateKanbanInFolder={onCreateKanbanInFolder}
          onCreateSubFolder={onCreateFolder}
          onRenameFolder={onRenameFolder}
          onDeleteFolder={onDeleteFolder}
          onMoveToRoot={(folderId) => onMoveFolder(folderId, '')}
          onOpenExportFolderModal={onOpenExportFolderModal}
          onOpenPublishWiki={onOpenPublishWiki}
          language={language}
          theme={theme}
        />
      )}

      {/* Note Contextual Right-Click & Kebab Menu for notes under folders */}
      {contextMenuNote.isOpen && contextMenuNote.note && (
        <NoteContextMenu
          note={contextMenuNote.note}
          isOpen={contextMenuNote.isOpen}
          position={{ x: contextMenuNote.x, y: contextMenuNote.y }}
          onClose={() => setContextMenuNote((prev) => ({ ...prev, isOpen: false, note: null }))}
          onSelectNote={(noteId) => {
            if (onSelectNote) onSelectNote(noteId);
          }}
          onToggleStar={onToggleStar || (() => {})}
          onTogglePin={onTogglePin || (() => {})}
          onToggleTodo={onToggleTodo}
          onDuplicateNote={onDuplicateNote || (() => {})}
          onDeleteNote={(noteId) => {
            if (onDeleteNote) onDeleteNote(noteId);
          }}
          onRestoreNote={onRestoreNote}
          onPermanentDeleteNote={onPermanentDeleteNote}
          onOpenInSplitScreen={onOpenInSplitScreen}
          onOpenExportNoteModal={onOpenExportNoteModal}
          onOpenPublishModal={onOpenPublishModal}
          onCopyNoteMarkdown={onCopyNoteMarkdown}
          onMoveNoteToFolder={onMoveNoteToFolder}
          folders={folders}
          isTrashView={false}
          language={language}
          theme={theme}
        />
      )}
    </aside>
  );
};
