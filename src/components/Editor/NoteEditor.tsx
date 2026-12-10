import React, { useState, useRef, useEffect } from 'react';
import {
  Folder as FolderIcon,
  Tag as TagIcon,
  Calendar,
  CheckCircle2,
  Circle,
  X,
  Plus,
  Lock,
  Paperclip,
  FileText,
  Trash2,
  ArrowLeft,
  Share2,
  ExternalLink,
  Download,
  Kanban,
  Eye,
} from 'lucide-react';
import type { Note, Folder, Attachment, AppLanguage } from '../../types';
import { EditorToolbar } from './EditorToolbar';
import { WYSIWYGEditor, ActiveBlockInfo } from './WYSIWYGEditor';
import { MarkdownEditor } from './MarkdownEditor';
import { SplitEditor } from './SplitEditor';
import { SourceInspector } from './SourceInspector';
import { MobileEditorRibbon } from './MobileEditorRibbon';
import { MarkdownCheatSheetModal } from '../Modals/MarkdownCheatSheetModal';
import { LinkModal } from '../Modals/LinkModal';
import { ImageModal } from '../Modals/ImageModal';
import { FileAttachmentModal } from '../Modals/FileAttachmentModal';
import { EditorContextMenu } from '../ContextMenu/EditorContextMenu';
import { ProjectKanbanEditor } from '../Kanban/ProjectKanbanEditor';
import { markdownToKanbanData } from '../../utils/kanbanSerializer';
import { getT } from '../../utils/i18n';
import { getNoteDirection } from '../../utils/rtl';
import { htmlToMarkdown, markdownToHtml, renderKatex, sanitizeHtml } from '../../utils/markdown';
import { saveAttachment, preloadNoteAttachments, downloadAttachment } from '../../utils/attachments';
import { toRoman, toAlpha } from '../../utils/listStyles';
import { copyNoteAsMarkdown } from '../../utils/clipboard';

interface NoteEditorProps {
  note: Note;
  folders: Folder[];
  availableTags: string[];
  allNotes?: Note[];
  settingsEditorMode: 'wysiwyg' | 'markdown';
  markdownViewMode: 'raw' | 'split';
  isVaultUnlocked: boolean;
  onUpdateNote: (updated: Partial<Note>) => void;
  onMarkdownViewModeChange: (view: 'raw' | 'split') => void;
  onOpenPublish: () => void;
  onOpenInfo: () => void;
  onToggleEncrypt: () => void;
  onRequestUnlock: () => void;
  onBackToNotes?: () => void;
  onOpenWikiLink?: (targetTitle: string) => void;
  onOpenTemplates?: () => void;
  onOpenGraphView?: () => void;
  onOpenRevisionHistory?: () => void;
  onOpenVoiceRecorder?: () => void;
  onOpenDrawingCanvas?: () => void;
  onExportPdf?: () => void;
  onExportMarkdown?: () => void;
  onOpenExportModal?: () => void;
  onOpenOCR?: () => void;
  onOpenSRS?: () => void;
  onToggleSplitScreen?: () => void;
  isSplitScreen?: boolean;
  onShowToast?: (message: string, type?: 'success' | 'info') => void;
  language?: AppLanguage;
  theme?: string;
  isMobile?: boolean;
  mobileReadingMode?: boolean;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  note,
  folders,
  availableTags,
  allNotes = [],
  settingsEditorMode,
  markdownViewMode,
  isVaultUnlocked,
  onUpdateNote,
  onMarkdownViewModeChange,
  onOpenPublish,
  onOpenInfo,
  onToggleEncrypt,
  onRequestUnlock,
  onBackToNotes,
  onOpenWikiLink,
  onOpenTemplates,
  onOpenGraphView,
  onOpenRevisionHistory,
  onOpenVoiceRecorder,
  onOpenDrawingCanvas,
  onExportPdf,
  onExportMarkdown,
  onOpenExportModal,
  onOpenOCR,
  onOpenSRS,
  onToggleSplitScreen,
  isSplitScreen = false,
  onShowToast,
  language = 'id',
  theme = 'qalam-dark',
  isMobile = false,
  mobileReadingMode = false,
}) => {
  const isLight = theme === 'qalam-light' || theme === 'light';
  const [newTagInput, setNewTagInput] = useState('');
  const [showTagInput, setShowTagInput] = useState(false);
  const [isCheatSheetOpen, setIsCheatSheetOpen] = useState(false);
  const [isCheatSheetMathOnly, setIsCheatSheetMathOnly] = useState(false);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [linkInitialText, setLinkInitialText] = useState('');
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [isFileAttachmentModalOpen, setIsFileAttachmentModalOpen] = useState(false);
  const [isSourceInspectorOpen, setIsSourceInspectorOpen] = useState(false);
  const [activeWysiwygBlock, setActiveWysiwygBlock] = useState<ActiveBlockInfo | null>(null);
  const [targetedWysiwygBlockIndex, setTargetedWysiwygBlockIndex] = useState<number | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const editorWrapperRef = useRef<HTMLDivElement>(null);
  const t = getT(language);

  const getEditorRoot = () => editorWrapperRef.current?.querySelector('[contenteditable="true"]') as HTMLElement | null;
  const getTextarea = () => editorWrapperRef.current?.querySelector('textarea') as HTMLTextAreaElement | null;

  const formatLocalDate = (ms: number): string => {
    if (!ms) return '';
    const d = new Date(ms);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  // Copy Note as clean Markdown for Social Media
  const handleCopyMarkdown = async () => {
    let liveHtml: string | undefined = undefined;
    if (settingsEditorMode === 'wysiwyg') {
      const editorRoot = getEditorRoot();
      if (editorRoot) {
        liveHtml = editorRoot.innerHTML;
      }
    }
    const res = await copyNoteAsMarkdown(note, liveHtml);
    if (res.success && onShowToast) {
      onShowToast(
        t.tb_copy_markdown_success ||
          (language === 'id'
            ? 'Seluruh teks catatan berhasil disalin dalam format Markdown!'
            : 'Entire note copied in Markdown format!'),
        'success'
      );
    }
  };

  // Undo & Redo History Management
  const historyRef = useRef<{ body: string; body_html?: string }[]>([]);
  const historyIndexRef = useRef<number>(-1);
  const isUndoRedoAction = useRef(false);
  const currentNoteIdRef = useRef<string>(note.id);
  const readingContainerRef = useRef<HTMLDivElement | null>(null);
  const tagInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (showTagInput) {
      setTimeout(() => tagInputRef.current?.focus(), 0);
    }
  }, [showTagInput]);

  // Delegated click handler for Mobile Reading Mode (avoids clickable-div JSX violation)
  const readingClickHandlerRef = useRef<(e: MouseEvent) => void>(() => {});
  readingClickHandlerRef.current = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    const wikiLinkEl = target.closest('a[data-wikilink]');
    if (wikiLinkEl) {
      e.preventDefault();
      const targetTitle = decodeURIComponent(wikiLinkEl.getAttribute('data-wikilink') || '');
      if (targetTitle && onOpenWikiLink) {
        onOpenWikiLink(targetTitle);
      }
      return;
    }
    const attLinkEl = target.closest('a[data-attachment-id], a[href^="attachment:"]');
    if (attLinkEl) {
      e.preventDefault();
      const attId =
        attLinkEl.getAttribute('data-attachment-id') ||
        (attLinkEl.getAttribute('href') || '').replace('attachment:', '').trim();
      if (attId) {
        downloadAttachment(attId);
      }
    }
  };

  useEffect(() => {
    const el = readingContainerRef.current;
    if (!el || !isMobile || !mobileReadingMode) return;
    const listener = (e: MouseEvent) => readingClickHandlerRef.current(e);
    el.addEventListener('click', listener);
    return () => el.removeEventListener('click', listener);
  }, [isMobile, mobileReadingMode, note.id]);

  // Initialize or reset history and scroll when switching note
  useEffect(() => {
    if (readingContainerRef.current) {
      readingContainerRef.current.scrollTop = 0;
    }
    if (currentNoteIdRef.current !== note.id) {
      currentNoteIdRef.current = note.id;
      historyRef.current = [{ body: note.body, body_html: note.body_html }];
      historyIndexRef.current = 0;
    } else if (historyRef.current.length === 0) {
      historyRef.current = [{ body: note.body, body_html: note.body_html }];
      historyIndexRef.current = 0;
    }
  }, [note.id]);

  // Determine active text direction for title/fallback
  const isRtl = getNoteDirection(note) === 'rtl';

  const currentFolder = folders.find((f) => f.id === note.folder_id) || folders[0];

  // Right-click contextual menu state
  const [contextMenu, setContextMenu] = useState<{
    isOpen: boolean;
    x: number;
    y: number;
    selectedText: string;
  }>({
    isOpen: false,
    x: 0,
    y: 0,
    selectedText: '',
  });

  const handleContextMenu = (e: React.MouseEvent) => {
    // If user holds Shift, allow browser native context menu
    if (e.shiftKey) return;

    e.preventDefault();
    e.stopPropagation();

    let selected = '';
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      selected = sel.toString();
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    } else {
      const activeEl = document.activeElement;
      if (activeEl instanceof HTMLTextAreaElement) {
        selected = activeEl.value.substring(activeEl.selectionStart, activeEl.selectionEnd);
      }
    }

    setContextMenu({
      isOpen: true,
      x: e.clientX,
      y: e.clientY,
      selectedText: selected,
    });
  };

  const handleInsertDateTime = () => {
    const now = new Date();
    const formatted = now.toLocaleString(language === 'id' ? 'id-ID' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    if (settingsEditorMode === 'wysiwyg') {
      document.execCommand('insertHTML', false, `<span>${formatted}</span>&nbsp;`);
    } else {
      const textarea = getTextarea();
      if (textarea) {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const updated = textarea.value.substring(0, start) + formatted + textarea.value.substring(end);
        handleBodyChange(updated);
        setTimeout(() => {
          textarea.focus();
          textarea.selectionStart = textarea.selectionEnd = start + formatted.length;
        }, 10);
      } else {
        handleBodyChange(note.body + '\n' + formatted);
      }
    }
  };

  const historyDebounceTimer = useRef<NodeJS.Timeout | null>(null);

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUpdateNote({ title: e.target.value, updated_time: Date.now() });
  };

  const handleBodyChange = (markdown: string, html?: string, immediateHistory = false) => {
    if (!isUndoRedoAction.current) {
      if (historyDebounceTimer.current) {
        clearTimeout(historyDebounceTimer.current);
        historyDebounceTimer.current = null;
      }

      const saveSnapshot = () => {
        const curIndex = historyIndexRef.current;
        const curItem = curIndex >= 0 ? historyRef.current[curIndex] : null;
        if (curItem && curItem.body === markdown && curItem.body_html === html) return;

        const newHist = historyRef.current.slice(0, curIndex + 1);
        newHist.push({ body: markdown, body_html: html });
        if (newHist.length > 50) newHist.shift();
        historyRef.current = newHist;
        historyIndexRef.current = newHist.length - 1;
      };

      if (immediateHistory) {
        saveSnapshot();
      } else {
        // Debounce continuous typing by 400ms so words are grouped rather than character by character
        historyDebounceTimer.current = setTimeout(saveSnapshot, 400);
      }
    }
    onUpdateNote({
      body: markdown,
      body_html: html,
      updated_time: Date.now(),
      sync_status: 'pending',
    });
  };

  const handleFolderChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    onUpdateNote({ folder_id: e.target.value, updated_time: Date.now() });
  };

  const handleToggleTodo = () => {
    onUpdateNote({
      todo_completed: note.todo_completed ? 0 : Date.now(),
      updated_time: Date.now(),
    });
  };

  const handleDueDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (!val) {
      onUpdateNote({ todo_due: 0, updated_time: Date.now() });
      return;
    }
    const [yyyy, mm, dd] = val.split('-').map(Number);
    const localMs = new Date(yyyy, mm - 1, dd, 12, 0, 0).getTime();
    onUpdateNote({
      todo_due: localMs,
      updated_time: Date.now(),
    });
  };

  const handleAddTag = (tagName: string) => {
    const clean = tagName.trim().toLowerCase().replace(/,/g, '');
    if (clean && !note.tags.includes(clean)) {
      onUpdateNote({
        tags: [...note.tags, clean],
        updated_time: Date.now(),
      });
    }
    setNewTagInput('');
    setShowTagInput(false);
  };

  const handleRemoveTag = (tagToRemove: string) => {
    onUpdateNote({
      tags: note.tags.filter((t) => t !== tagToRemove),
      updated_time: Date.now(),
    });
  };

  // Preload attachments into object URL cache
  useEffect(() => {
    if (note?.attachments && note.attachments.length > 0) {
      preloadNoteAttachments(note.attachments);
    }
  }, [note?.id, note?.attachments]);

  // Insert Image from Local File (compressed & saved as native Blob in attachments table)
  const handleInsertImageFile = async (file: File, altText?: string) => {
    try {
      const label = altText || file.name;
      const newAttachment = await saveAttachment(file, file.name, file.type, note.id);
      const updatedAttachments = [...(note.attachments || []), newAttachment];
      const imageMarkdown = `\n\n![${label}](attachment:${newAttachment.id})\n\n`;
      const nextBody = note.body + imageMarkdown;
      const nextHtml = markdownToHtml(nextBody, {
        theme: isLight ? 'light' : 'dark',
        direction: isRtl ? 'rtl' : 'ltr',
      });
      onUpdateNote({
        attachments: updatedAttachments,
        body: nextBody,
        body_html: nextHtml,
        updated_time: Date.now(),
      });
    } catch (err) {
      console.warn('Failed to compress and save image attachment:', err);
    }
  };

  // Insert Image from Web URL / Link
  const handleInsertImageUrl = (url: string, altText?: string) => {
    let cleanName = altText;
    if (!cleanName) {
      try {
        const parsed = new URL(url);
        const lastPart = parsed.pathname.split('/').filter(Boolean).pop();
        cleanName = lastPart ? decodeURIComponent(lastPart) : 'Gambar';
      } catch {
        cleanName = 'Gambar';
      }
    }
    const newAttachment: Attachment = {
      id: 'att-img-url-' + Date.now(),
      name: cleanName,
      mime: 'image/*',
      size: 0,
      dataUrl: url,
      created_time: Date.now(),
    };

    const updatedAttachments = [...(note.attachments || []), newAttachment];
    const imageMarkdown = `\n\n![${cleanName}](${url})\n\n`;
    const nextBody = note.body + imageMarkdown;
    const nextHtml = markdownToHtml(nextBody, {
      theme: isLight ? 'light' : 'dark',
      direction: isRtl ? 'rtl' : 'ltr',
    });
    onUpdateNote({
      attachments: updatedAttachments,
      body: nextBody,
      body_html: nextHtml,
      updated_time: Date.now(),
    });
  };

  // Insert File Attachment from Local File (saved as native Blob in attachments table)
  const handleInsertAttachmentFile = async (file: File, customName?: string) => {
    try {
      const finalName = customName || file.name;
      const isImg = file.type.startsWith('image/');
      const newAttachment = await saveAttachment(file, finalName, file.type, note.id);
      const updatedAttachments = [...(note.attachments || []), newAttachment];
      const fileMarkdown = isImg
        ? `\n\n![${finalName}](attachment:${newAttachment.id})\n\n`
        : `\n\n[📎 ${finalName}](attachment:${newAttachment.id})\n\n`;
      const nextBody = note.body + fileMarkdown;
      const nextHtml = markdownToHtml(nextBody, {
        theme: isLight ? 'light' : 'dark',
        direction: isRtl ? 'rtl' : 'ltr',
      });
      onUpdateNote({
        attachments: updatedAttachments,
        body: nextBody,
        body_html: nextHtml,
        updated_time: Date.now(),
      });
    } catch (err) {
      console.warn('Failed to save file attachment blob:', err);
    }
  };

  // Clipboard paste handler: automatically captures pasted screenshots & files into native Blobs
  const handleEditorPaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === 'file') {
        const file = items[i].getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      for (const file of files) {
        if (file.type.startsWith('image/')) {
          await handleInsertImageFile(file, file.name.replace(/\.[^/.]+$/, '') || 'Pasted Image');
        } else {
          await handleInsertAttachmentFile(file);
        }
      }
    }
  };

  // Drag and drop handler for media/files dropped directly into editor
  const handleEditorDrop = async (e: React.DragEvent) => {
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type.startsWith('image/')) {
          await handleInsertImageFile(file, file.name);
        } else {
          await handleInsertAttachmentFile(file);
        }
      }
    }
  };

  // Insert File Attachment from Web / Cloud URL
  const handleInsertAttachmentUrl = (url: string, fileName: string) => {
    const finalName = fileName.trim() || 'Lampiran Berkas';
    const newAttachment: Attachment = {
      id: 'att-file-url-' + Date.now(),
      name: finalName,
      mime: 'application/octet-stream',
      size: 0,
      dataUrl: url,
      created_time: Date.now(),
    };

    const updatedAttachments = [...(note.attachments || []), newAttachment];
    const fileMarkdown = `\n\n[📎 ${finalName}](${url})\n\n`;
    const nextBody = note.body + fileMarkdown;
    const nextHtml = markdownToHtml(nextBody, {
      theme: isLight ? 'light' : 'dark',
      direction: isRtl ? 'rtl' : 'ltr',
    });
    onUpdateNote({
      attachments: updatedAttachments,
      body: nextBody,
      body_html: nextHtml,
      updated_time: Date.now(),
    });
  };

  // Direct image fallback
  const handleInsertImage = (file: File) => {
    handleInsertImageFile(file);
  };

  // Open / Download Attachment safely without window.open
  const handleDownloadOrOpenAttachment = async (att: Attachment) => {
    if (att.id) {
      const ok = await downloadAttachment(att.id, att.name);
      if (ok) return;
    }
    if (att.dataUrl) {
      const a = document.createElement('a');
      a.href = att.dataUrl;
      if (att.dataUrl.startsWith('data:')) {
        a.download = att.name;
      } else {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const handleRemoveAttachment = (attId: string) => {
    const updated = (note.attachments || []).filter((a) => a.id !== attId);
    onUpdateNote({ attachments: updated, updated_time: Date.now() });
  };

  // Keyboard shortcuts for Undo, Redo, and Link
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;
      if (!isCtrlOrMeta) return;

      const key = e.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        const target = e.target as HTMLElement | null;
        const activeTag = target?.tagName?.toLowerCase();
        const isEditable =
          target?.getAttribute('contenteditable') === 'true' ||
          target?.closest('[contenteditable="true"]') !== null ||
          activeTag === 'textarea' ||
          activeTag === 'input';

        // When user is typing inside contenteditable or textarea, allow browser to perform native undo/redo!
        if (isEditable) {
          return;
        }

        e.preventDefault();
        if (key === 'z') {
          if (e.shiftKey) {
            handleCommand('redo');
          } else {
            handleCommand('undo');
          }
        } else if (key === 'y') {
          handleCommand('redo');
        }
      } else if (!e.shiftKey && !e.altKey && key === 'l') {
        e.preventDefault();
        handleCommand('link');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [settingsEditorMode]);

  // Insert link from LinkModal
  const handleInsertLink = (linkText: string, linkUrl: string, openInNewTab: boolean) => {
    if (settingsEditorMode === 'wysiwyg') {
      const editorRoot = getEditorRoot();
      if (editorRoot) {
        editorRoot.focus();
        const sel = window.getSelection();
        let range: Range | null = savedRangeRef.current;
        if (!range || !editorRoot.contains(range.commonAncestorContainer)) {
          range = document.createRange();
          range.selectNodeContents(editorRoot);
          range.collapse(false);
        }
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
        }
        const linkEl = document.createElement('a');
        linkEl.setAttribute('href', linkUrl);
        if (openInNewTab) {
          linkEl.setAttribute('target', '_blank');
          linkEl.setAttribute('rel', 'noopener noreferrer');
        }
        linkEl.className = 'text-blue-400 hover:text-blue-300 underline underline-offset-2 cursor-pointer font-medium';
        linkEl.textContent = linkText || linkUrl;
        const linkHtml = `${sanitizeHtml(linkEl.outerHTML)}&nbsp;`;
        let inserted = false;
        try {
          inserted = document.execCommand('insertHTML', false, linkHtml);
        } catch {
          inserted = false;
        }
        if (!inserted) {
          const temp = document.createElement('span');
          temp.innerHTML = linkHtml;
          range.deleteContents();
          range.insertNode(temp);
        }
        const newHtml = editorRoot.innerHTML;
        const newMd = htmlToMarkdown(newHtml, isRtl ? 'rtl' : 'ltr');
        handleBodyChange(newMd, newHtml);
      }
    } else {
      const textarea = getTextarea();
      if (textarea) {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const mdLink = `[${linkText || 'tautan'}](${linkUrl})`;
        const updated = textarea.value.substring(0, start) + mdLink + textarea.value.substring(end);
        handleBodyChange(updated);
        setTimeout(() => {
          textarea.focus();
          textarea.selectionStart = start + mdLink.length;
          textarea.selectionEnd = start + mdLink.length;
        }, 10);
      } else {
        const mdLink = `[${linkText || 'tautan'}](${linkUrl})`;
        handleBodyChange(note.body + '\n' + mdLink);
      }
    }
  };

  // Handle toolbar commands
  const handleCommand = (cmd: string, val?: string) => {
    if (settingsEditorMode === 'wysiwyg') {
      const editorRoot = getEditorRoot();

      // Handle Undo and Redo with priority to native browser engine and non-destructive fallback
      if (cmd === 'undo') {
        if (editorRoot) {
          editorRoot.focus();
          const prevHtml = editorRoot.innerHTML;
          const executed = document.execCommand('undo', false);
          if (executed && editorRoot.innerHTML !== prevHtml) {
            editorRoot.dispatchEvent(new Event('input', { bubbles: true }));
            return;
          }
        }
        if (historyIndexRef.current > 0) {
          historyIndexRef.current--;
          const prev = historyRef.current[historyIndexRef.current];
          isUndoRedoAction.current = true;
          onUpdateNote({
            body: prev.body,
            body_html: prev.body_html,
            updated_time: Date.now(),
            sync_status: 'pending',
          });
          if (editorRoot && prev.body_html !== undefined) {
            editorRoot.innerHTML = sanitizeHtml(prev.body_html);
          }
          setTimeout(() => {
            isUndoRedoAction.current = false;
          }, 60);
        }
        return;
      }

      if (cmd === 'redo') {
        if (editorRoot) {
          editorRoot.focus();
          const prevHtml = editorRoot.innerHTML;
          const executed = document.execCommand('redo', false);
          if (executed && editorRoot.innerHTML !== prevHtml) {
            editorRoot.dispatchEvent(new Event('input', { bubbles: true }));
            return;
          }
        }
        if (historyIndexRef.current < historyRef.current.length - 1) {
          historyIndexRef.current++;
          const next = historyRef.current[historyIndexRef.current];
          isUndoRedoAction.current = true;
          onUpdateNote({
            body: next.body,
            body_html: next.body_html,
            updated_time: Date.now(),
            sync_status: 'pending',
          });
          if (editorRoot && next.body_html !== undefined) {
            editorRoot.innerHTML = sanitizeHtml(next.body_html);
          }
          setTimeout(() => {
            isUndoRedoAction.current = false;
          }, 60);
        }
        return;
      }

      if (editorRoot) {
        const sel = window.getSelection();
        // If focus is not inside editorRoot or no selection exists, place caret inside editorRoot
        if (!sel || sel.rangeCount === 0 || !editorRoot.contains(sel.anchorNode)) {
          editorRoot.focus();
          const range = document.createRange();
          range.selectNodeContents(editorRoot);
          range.collapse(false);
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
      }

      switch (cmd) {
        case 'bold':
          document.execCommand('bold', false);
          break;
        case 'italic':
          document.execCommand('italic', false);
          break;
        case 'strikethrough':
          document.execCommand('strikeThrough', false);
          break;
        case 'underline':
          document.execCommand('underline', false);
          break;
        case 'highlight': {
          const selection = window.getSelection();
          if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
            const range = selection.getRangeAt(0);
            let container: Node | null = range.commonAncestorContainer;
            if (container.nodeType === Node.TEXT_NODE) {
              container = container.parentElement;
            }
            const existingMark = (container as HTMLElement | null)?.closest('mark');
            if (existingMark) {
              // Toggle off highlight
              const parent = existingMark.parentNode;
              while (existingMark.firstChild) {
                parent?.insertBefore(existingMark.firstChild, existingMark);
              }
              parent?.removeChild(existingMark);
            } else {
              const frag = range.extractContents();
              const mark = document.createElement('mark');
              mark.className = 'bg-amber-500/40 text-amber-200 px-1 py-0.5 rounded font-medium';
              mark.appendChild(frag);
              range.insertNode(mark);
            }
          } else {
            document.execCommand(
              'insertHTML',
              false,
              '<mark class="bg-amber-500/40 text-amber-200 px-1 py-0.5 rounded font-medium">sorot teks</mark>&nbsp;'
            );
          }
          break;
        }
        case 'h1':
        case 'h2':
        case 'h3': {
          const targetTag = cmd.toLowerCase();
          const sel = window.getSelection();
          let currentHeading: HTMLElement | null = null;
          if (sel && sel.rangeCount > 0) {
            let node: Node | null = sel.getRangeAt(0).commonAncestorContainer;
            if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
            currentHeading = (node as HTMLElement | null)?.closest('h1, h2, h3, h4, h5, h6') || null;
            if (!currentHeading && sel.anchorNode) {
              const aNode = sel.anchorNode.nodeType === Node.TEXT_NODE ? sel.anchorNode.parentElement : sel.anchorNode;
              currentHeading = (aNode as HTMLElement | null)?.closest('h1, h2, h3, h4, h5, h6') || null;
            }
          }

          if (currentHeading) {
            if (currentHeading.tagName.toLowerCase() === targetTag) {
              // TOGGLE OFF: convert heading to normal paragraph
              const p = document.createElement('p');
              p.className = 'my-2 leading-relaxed text-slate-200';
              p.innerHTML = currentHeading.innerHTML;
              currentHeading.replaceWith(p);
              if (sel) {
                const r = document.createRange();
                r.selectNodeContents(p);
                r.collapse(false);
                sel.removeAllRanges();
                sel.addRange(r);
              }
            } else {
              // Switch heading level (e.g. h2 to h1)
              const newHeading = document.createElement(targetTag);
              newHeading.className =
                targetTag === 'h1'
                  ? 'text-2xl font-bold my-3 text-white border-b border-slate-700/60 pb-1'
                  : targetTag === 'h2'
                  ? 'text-xl font-bold my-2.5 text-slate-100 border-b border-slate-800 pb-0.5'
                  : 'text-lg font-semibold my-2 text-slate-200';
              newHeading.innerHTML = currentHeading.innerHTML;
              currentHeading.replaceWith(newHeading);
              if (sel) {
                const r = document.createRange();
                r.selectNodeContents(newHeading);
                r.collapse(false);
                sel.removeAllRanges();
                sel.addRange(r);
              }
            }
          } else {
            // Apply heading to current paragraph / selection
            let formatted = false;
            try {
              formatted = document.execCommand('formatBlock', false, `<${targetTag.toUpperCase()}>`);
            } catch {
              formatted = false;
            }
            if (!formatted) {
              try {
                document.execCommand('formatBlock', false, targetTag.toUpperCase());
              } catch {
                // Ignore
              }
            }
          }
          break;
        }
        case 'bullet': {
          const executed = document.execCommand('insertUnorderedList', false);
          if (!executed) {
            document.execCommand('insertHTML', false, '<ul><li>Item</li></ul><p>&#8203;</p>');
          }
          break;
        }
        case 'numbered': {
          const executed = document.execCommand('insertOrderedList', false);
          if (!executed) {
            document.execCommand('insertHTML', false, '<ol><li>Item 1</li></ol><p>&#8203;</p>');
          }
          break;
        }
        case 'indent': {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            let node: Node | null = sel.getRangeAt(0).commonAncestorContainer;
            if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
            const todoItem = (node as HTMLElement | null)?.closest('.qalam-todo-item') as HTMLElement | null;
            if (todoItem) {
              const currentIndent = parseInt(todoItem.getAttribute('data-indent') || '0', 10);
              const nextIndent = Math.min(currentIndent + 1, 6);
              todoItem.setAttribute('data-indent', String(nextIndent));
              todoItem.style.marginLeft = `${nextIndent * 1.5}rem`;
              break;
            }
          }
          document.execCommand('indent', false);
          break;
        }
        case 'outdent': {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            let node: Node | null = sel.getRangeAt(0).commonAncestorContainer;
            if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
            const todoItem = (node as HTMLElement | null)?.closest('.qalam-todo-item') as HTMLElement | null;
            if (todoItem) {
              const currentIndent = parseInt(todoItem.getAttribute('data-indent') || '0', 10);
              const nextIndent = Math.max(currentIndent - 1, 0);
              todoItem.setAttribute('data-indent', String(nextIndent));
              todoItem.style.marginLeft = nextIndent > 0 ? `${nextIndent * 1.5}rem` : '';
              break;
            }
          }
          document.execCommand('outdent', false);
          break;
        }
        case 'apply-list-style': {
          if (!val) break;
          try {
            const payload = JSON.parse(val);
            const sel = window.getSelection();
            let parentList: HTMLElement | null = null;
            if (sel && sel.rangeCount > 0) {
              let node: Node | null = sel.getRangeAt(0).commonAncestorContainer;
              if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
              parentList = (node as HTMLElement | null)?.closest('ul, ol') || null;
            }

            if (payload.type === 'bullet') {
              if (!parentList || parentList.tagName.toLowerCase() !== 'ul') {
                document.execCommand('insertUnorderedList', false);
                const newSel = window.getSelection();
                if (newSel && newSel.rangeCount > 0) {
                  let n: Node | null = newSel.getRangeAt(0).commonAncestorContainer;
                  if (n.nodeType === Node.TEXT_NODE) n = n.parentElement;
                  parentList = (n as HTMLElement | null)?.closest('ul') || null;
                }
              }

              if (parentList) {
                const sym = payload.symbol || '•';
                if (sym === '•' || sym === '-') {
                  parentList.style.listStyleType = 'disc';
                } else if (sym === '○') {
                  parentList.style.listStyleType = 'circle';
                } else if (sym === '■') {
                  parentList.style.listStyleType = 'square';
                } else {
                  parentList.style.listStyleType = `'${sym} '`;
                }
              }
            } else if (payload.type === 'ordered') {
              if (!parentList || parentList.tagName.toLowerCase() !== 'ol') {
                document.execCommand('insertOrderedList', false);
                const newSel = window.getSelection();
                if (newSel && newSel.rangeCount > 0) {
                  let n: Node | null = newSel.getRangeAt(0).commonAncestorContainer;
                  if (n.nodeType === Node.TEXT_NODE) n = n.parentElement;
                  parentList = (n as HTMLElement | null)?.closest('ol') || null;
                }
              }

              if (parentList) {
                const typeMap: Record<string, string> = {
                  'upper-alpha': 'A',
                  'lower-alpha': 'a',
                  'lower-alpha-paren': 'a',
                  'upper-roman': 'I',
                  'lower-roman': 'i',
                  'decimal': '1',
                  'decimal-paren': '1',
                };
                const attrVal = typeMap[payload.styleId] || '1';
                parentList.setAttribute('type', attrVal);

                if (payload.start && payload.start > 1) {
                  parentList.setAttribute('start', String(payload.start));
                }
              }
            }
          } catch (e) {
            console.warn('Failed to apply list style in WYSIWYG:', e);
          }
          break;
        }
        case 'quote':
          try {
            document.execCommand('formatBlock', false, '<blockquote>');
          } catch {
            document.execCommand('formatBlock', false, 'BLOCKQUOTE');
          }
          break;
        case 'code': {
          const selection = window.getSelection();
          if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
            try {
              document.execCommand('formatBlock', false, '<pre>');
            } catch {
              document.execCommand('formatBlock', false, 'PRE');
            }
          } else {
            document.execCommand(
              'insertHTML',
              false,
              '<pre class="bg-slate-900 border border-slate-800 p-3 rounded font-mono text-sm text-emerald-400"><code>// Kode di sini...</code></pre><p>&#8203;</p>'
            );
          }
          break;
        }
        case 'code-inline': {
          const selection = window.getSelection();
          if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
            const range = selection.getRangeAt(0);
            const frag = range.extractContents();
            const codeEl = document.createElement('code');
            codeEl.appendChild(frag);
            range.insertNode(codeEl);
          } else {
            document.execCommand('insertHTML', false, '<code>kode</code>&nbsp;');
          }
          break;
        }
        case 'callout':
          document.execCommand(
            'insertHTML',
            false,
            '<div class="qalam-callout my-3 p-3 rounded-lg border-l-4 border-blue-500 bg-blue-950/30 text-blue-300"><div class="flex items-center gap-1.5 font-bold text-xs uppercase tracking-wide mb-1 text-blue-400"><span>ℹ️</span><span>Catatan Penting</span></div><p>Tuliskan catatan informasi atau panduan di sini...</p></div><p>&#8203;</p>'
          );
          break;
        case 'details':
          document.execCommand(
            'insertHTML',
            false,
            '<details class="my-3 p-3 bg-slate-900/60 rounded-lg border border-slate-800 text-slate-200 cursor-pointer"><summary class="font-semibold text-blue-400 cursor-pointer outline-none mb-2">Klik untuk membuka rincian</summary><p>Konten tersembunyi dapat ditulis di sini...</p></details><p>&#8203;</p>'
          );
          break;
        case 'footnote':
          document.execCommand(
            'insertHTML',
            false,
            '<sup class="qalam-footnote-ref font-mono text-[11px]"><a href="#fn-1" class="text-blue-400 hover:underline">[1]</a></sup>'
          );
          break;
        case 'wikilink': {
          const sel = window.getSelection();
          let text = 'Catatan Terkait';
          if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
            text = sel.toString().trim() || 'Catatan Terkait';
          }
          const linkEl = document.createElement('a');
          linkEl.setAttribute('href', `#wikilink-${encodeURIComponent(text)}`);
          linkEl.setAttribute('data-wikilink', encodeURIComponent(text));
          linkEl.className = 'qalam-wikilink font-semibold text-blue-400 underline decoration-blue-500/60 hover:text-blue-300';
          linkEl.textContent = `[[${text}]]`;
          document.execCommand('insertHTML', false, `${linkEl.outerHTML}&nbsp;`);
          break;
        }
        case 'link': {
          const sel = window.getSelection();
          let text = '';
          if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
            savedRangeRef.current = sel.getRangeAt(0).cloneRange();
            text = sel.toString().trim();
          } else if (sel && sel.rangeCount > 0) {
            savedRangeRef.current = sel.getRangeAt(0).cloneRange();
          } else {
            savedRangeRef.current = null;
          }
          setLinkInitialText(text);
          setIsLinkModalOpen(true);
          return;
        }
        case 'hr':
          document.execCommand('insertHorizontalRule', false);
          break;
        case 'todo':
          document.execCommand(
            'insertHTML',
            false,
            '<div class="qalam-todo-item flex items-center gap-2 my-1.5"><input type="checkbox" class="qalam-todo-checkbox accent-blue-500 cursor-pointer w-4 h-4 rounded" /> <span>Tugas baru</span></div><p>&#8203;</p>'
          );
          break;
        case 'table':
          document.execCommand(
            'insertHTML',
            false,
            '<table class="qalam-editor-table w-full my-3 border-collapse"><thead><tr><th class="p-2 text-left font-bold">Kolom 1</th><th class="p-2 text-left font-bold">Kolom 2</th><th class="p-2 text-left font-bold">Kolom 3</th></tr></thead><tbody><tr><td class="p-2">Nilai 1</td><td class="p-2">Nilai 2</td><td class="p-2">Nilai 3</td></tr><tr><td class="p-2">Data A</td><td class="p-2">Data B</td><td class="p-2">Data C</td></tr></tbody></table><p>&#8203;</p>'
          );
          break;
        case 'math':
          document.execCommand(
            'insertHTML',
            false,
            renderKatex('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', true, isLight) + '<p>&#8203;</p>'
          );
          break;
        case 'dir-ltr':
        case 'dir-rtl': {
          const targetDir = cmd === 'dir-rtl' ? 'rtl' : 'ltr';
          const selection = window.getSelection();
          if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            let node: Node | null = range.commonAncestorContainer;
            if (node.nodeType === Node.TEXT_NODE) {
              node = node.parentElement;
            }

            let block = node as HTMLElement | null;
            while (
              block &&
              block.parentElement &&
              !block.hasAttribute('contenteditable') &&
              !['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'TABLE'].includes(
                block.tagName
              )
            ) {
              block = block.parentElement;
            }

            if (block && !block.hasAttribute('contenteditable')) {
              block.setAttribute('dir', targetDir);
              block.style.textAlign = targetDir === 'rtl' ? 'right' : 'left';
              block.style.unicodeBidi = 'isolate';
            } else if (!range.collapsed) {
              const span = document.createElement('span');
              span.setAttribute('dir', targetDir);
              span.style.unicodeBidi = 'isolate';
              span.style.textAlign = targetDir === 'rtl' ? 'right' : 'left';
              try {
                range.surroundContents(span);
              } catch {
                const frag = range.cloneContents();
                span.appendChild(frag);
                range.deleteContents();
                range.insertNode(span);
              }
            } else {
              const p = document.createElement('p');
              p.setAttribute('dir', targetDir);
              p.style.textAlign = targetDir === 'rtl' ? 'right' : 'left';
              p.style.unicodeBidi = 'isolate';
              p.innerHTML = '&#8203;';
              range.insertNode(p);
              range.selectNodeContents(p);
              range.collapse(false);
            }
          }
          break;
        }
      }

      // Immediately sync formatted HTML and update Markdown in Dexie & state
      if (editorRoot) {
        const newHtml = editorRoot.innerHTML;
        const newMd = htmlToMarkdown(newHtml, isRtl ? 'rtl' : 'ltr');
        onUpdateNote({
          body: newMd,
          body_html: newHtml,
          updated_time: Date.now(),
          sync_status: 'pending',
        });
      }
    } else {
      // Markdown Mode: Insert snippet at cursor or append
      const textarea = getTextarea();
      let snippet = '';

      if (textarea) {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const selected = textarea.value.substring(start, end);

        switch (cmd) {
          case 'undo': {
            if (textarea) {
              textarea.focus();
              const prevVal = textarea.value;
              const executed = document.execCommand('undo');
              if (executed && textarea.value !== prevVal) {
                textarea.dispatchEvent(new Event('input', { bubbles: true }));
                return;
              }
            }
            if (historyIndexRef.current > 0) {
              historyIndexRef.current--;
              const prev = historyRef.current[historyIndexRef.current];
              isUndoRedoAction.current = true;
              onUpdateNote({
                body: prev.body,
                updated_time: Date.now(),
              });
              if (textarea) {
                textarea.value = prev.body;
              }
              setTimeout(() => {
                isUndoRedoAction.current = false;
              }, 60);
            }
            return;
          }
          case 'redo': {
            if (textarea) {
              textarea.focus();
              const prevVal = textarea.value;
              const executed = document.execCommand('redo');
              if (executed && textarea.value !== prevVal) {
                textarea.dispatchEvent(new Event('input', { bubbles: true }));
                return;
              }
            }
            if (historyIndexRef.current < historyRef.current.length - 1) {
              historyIndexRef.current++;
              const next = historyRef.current[historyIndexRef.current];
              isUndoRedoAction.current = true;
              onUpdateNote({
                body: next.body,
                updated_time: Date.now(),
              });
              if (textarea) {
                textarea.value = next.body;
              }
              setTimeout(() => {
                isUndoRedoAction.current = false;
              }, 60);
            }
            return;
          }
          case 'bold':
            snippet = `**${selected || 'bold text'}**`;
            break;
          case 'italic':
            snippet = `*${selected || 'italic text'}*`;
            break;
          case 'strikethrough':
            snippet = `~~${selected || 'strikethrough'}~~`;
            break;
          case 'underline':
            snippet = `<u>${selected || 'underlined text'}</u>`;
            break;
          case 'highlight':
            snippet = `==${selected || 'highlighted text'}==`;
            break;
          case 'h1':
          case 'h2':
          case 'h3': {
            const prefix = cmd === 'h1' ? '# ' : cmd === 'h2' ? '## ' : '### ';
            const fullText = textarea.value;
            // Find current line bounds around selection/caret
            const lineStart = fullText.lastIndexOf('\n', start - 1) + 1;
            let lineEnd = fullText.indexOf('\n', end);
            if (lineEnd === -1) lineEnd = fullText.length;
            const currentLine = fullText.substring(lineStart, lineEnd);

            let updatedLine = '';
            if (currentLine.startsWith(prefix)) {
              // TOGGLE OFF: remove heading prefix, returning to normal sentence
              updatedLine = currentLine.slice(prefix.length);
            } else if (/^#{1,6}\s+/.test(currentLine)) {
              // Replace other heading level
              updatedLine = prefix + currentLine.replace(/^#{1,6}\s+/, '');
            } else {
              // Add heading prefix to this line
              updatedLine = prefix + currentLine;
            }

            const updatedBody = fullText.substring(0, lineStart) + updatedLine + fullText.substring(lineEnd);
            handleBodyChange(updatedBody);
            setTimeout(() => {
              textarea.focus();
              const newPos = Math.min(start + (updatedLine.length - currentLine.length), updatedBody.length);
              textarea.selectionStart = newPos;
              textarea.selectionEnd = newPos;
            }, 10);
            return;
          }
          case 'bullet':
            snippet = `\n- ${selected || 'Item'}\n`;
            break;
          case 'numbered':
            snippet = `\n1. ${selected || 'Item'}\n`;
            break;
          case 'todo':
            snippet = `\n- [ ] ${selected || 'Task item'}\n`;
            break;
          case 'indent': {
            const fullText = textarea.value;
            const startLineIdx = fullText.lastIndexOf('\n', start - 1) + 1;
            let endLineIdx = fullText.indexOf('\n', end);
            if (endLineIdx === -1) endLineIdx = fullText.length;

            const selectedBlock = fullText.substring(startLineIdx, endLineIdx);
            const lines = selectedBlock.split('\n');
            const indentedLines = lines.map((l) => '  ' + l);
            const replaced = indentedLines.join('\n');

            const updatedBody = fullText.substring(0, startLineIdx) + replaced + fullText.substring(endLineIdx);
            handleBodyChange(updatedBody);
            setTimeout(() => {
              textarea.focus();
              const addedChars = 2 * lines.length;
              textarea.selectionStart = start + 2;
              textarea.selectionEnd = end + addedChars;
            }, 10);
            return;
          }
          case 'outdent': {
            const fullText = textarea.value;
            const startLineIdx = fullText.lastIndexOf('\n', start - 1) + 1;
            let endLineIdx = fullText.indexOf('\n', end);
            if (endLineIdx === -1) endLineIdx = fullText.length;

            const selectedBlock = fullText.substring(startLineIdx, endLineIdx);
            const lines = selectedBlock.split('\n');
            let removedCount = 0;
            let firstLineRemoved = 0;
            const outdentedLines = lines.map((l, idx) => {
              let removed = 0;
              let outLine = l;
              if (outLine.startsWith('  ')) {
                outLine = outLine.substring(2);
                removed = 2;
              } else if (outLine.startsWith(' ') || outLine.startsWith('\t')) {
                outLine = outLine.substring(1);
                removed = 1;
              }
              if (idx === 0) firstLineRemoved = removed;
              removedCount += removed;
              return outLine;
            });
            const replaced = outdentedLines.join('\n');

            const updatedBody = fullText.substring(0, startLineIdx) + replaced + fullText.substring(endLineIdx);
            handleBodyChange(updatedBody);
            setTimeout(() => {
              textarea.focus();
              textarea.selectionStart = Math.max(startLineIdx, start - firstLineRemoved);
              textarea.selectionEnd = Math.max(startLineIdx, end - removedCount);
            }, 10);
            return;
          }
          case 'apply-list-style': {
            if (!val) return;
            try {
              const payload = JSON.parse(val);
              const fullText = textarea.value;
              const startLineIdx = fullText.lastIndexOf('\n', start - 1) + 1;
              let endLineIdx = fullText.indexOf('\n', end);
              if (endLineIdx === -1) endLineIdx = fullText.length;

              const selectedBlock = fullText.substring(startLineIdx, endLineIdx);
              const lines = selectedBlock.split('\n');

              const startIndex = payload.start || 1;
              const prefix = payload.prefix || '';
              const suffix = payload.suffix || (payload.styleId === 'decimal-paren' || payload.styleId === 'lower-alpha-paren' ? ')' : '.');

              const formatMarker = (idx: number): string => {
                if (payload.type === 'bullet') {
                  return `${payload.symbol || '•'} `;
                }
                const actualNum = startIndex + idx;
                let valStr = String(actualNum);
                if (payload.styleId === 'upper-alpha') valStr = toAlpha(actualNum, true);
                else if (payload.styleId === 'lower-alpha' || payload.styleId === 'lower-alpha-paren') valStr = toAlpha(actualNum, false);
                else if (payload.styleId === 'upper-roman') valStr = toRoman(actualNum, true);
                else if (payload.styleId === 'lower-roman') valStr = toRoman(actualNum, false);
                return `${prefix}${valStr}${suffix} `;
              };

              // If block is completely empty / cursor on a single empty line
              if (lines.length === 1 && !lines[0].trim()) {
                const sampleLines = [
                  formatMarker(0) + (note ? 'Butir pertama' : 'First item'),
                  formatMarker(1) + (note ? 'Butir kedua' : 'Second item'),
                ].join('\n');
                const updated = fullText.substring(0, startLineIdx) + sampleLines + fullText.substring(endLineIdx);
                handleBodyChange(updated);
                setTimeout(() => {
                  textarea.focus();
                  textarea.selectionStart = startLineIdx + formatMarker(0).length;
                  textarea.selectionEnd = startLineIdx + sampleLines.indexOf('\n');
                }, 10);
                return;
              }

              // Apply or replace marker on each line
              const formattedLines = lines.map((l, i) => {
                const indentMatch = l.match(/^([ \t]*)/);
                const indent = indentMatch ? indentMatch[1] : '';
                // Strip existing list marker if present
                const cleanText = l.replace(/^([ \t]*)(?:(-\s*\[[ xX]\])|(\d+[\.\)])|([a-zA-Z][\.\)])|([IVXLCDMivxlcdm]+[\.\)])|([-*+•○■◆➔✔★—]|\p{Extended_Pictographic}))\s*/u, '');
                return `${indent}${formatMarker(i)}${cleanText.trim() || 'Item'}`;
              });

              const replaced = formattedLines.join('\n');
              const updatedBody = fullText.substring(0, startLineIdx) + replaced + fullText.substring(endLineIdx);
              handleBodyChange(updatedBody);
              setTimeout(() => {
                textarea.focus();
                textarea.selectionStart = startLineIdx;
                textarea.selectionEnd = startLineIdx + replaced.length;
              }, 10);
            } catch (e) {
              console.warn('Failed to parse list style in markdown:', e);
            }
            return;
          }
          case 'code':
            snippet = `\n\`\`\`typescript\n${selected || '// code here'}\n\`\`\`\n`;
            break;
          case 'quote':
            snippet = `\n> ${selected || 'Blockquote here'}\n`;
            break;
          case 'link':
            setLinkInitialText(selected);
            setIsLinkModalOpen(true);
            return;
          case 'wikilink':
            snippet = selected ? `[[${selected}]]` : `[[Catatan Terkait]]`;
            break;
          case 'table':
            snippet = '\n| Header 1 | Header 2 | Header 3 |\n|---|---|---|\n| Cell 1 | Cell 2 | Cell 3 |\n| Data A | Data B | Data C |\n';
            break;
          case 'hr':
            snippet = '\n---\n';
            break;
          case 'math':
            snippet = `\n$$\n${selected || 'e^{i\\pi} + 1 = 0'}\n$$\n`;
            break;
          case 'dir-ltr':
          case 'dir-rtl': {
            const targetDir = cmd === 'dir-rtl' ? 'rtl' : 'ltr';
            snippet = `\n\n<div dir="${targetDir}">\n\n${selected || (targetDir === 'rtl' ? 'نص من اليمين لليسار' : 'Left-to-right text')}\n\n</div>\n\n`;
            break;
          }
        }

        const updated = textarea.value.substring(0, start) + snippet + textarea.value.substring(end);
        onUpdateNote({ body: updated, updated_time: Date.now() });
        setTimeout(() => {
          textarea.focus();
          textarea.selectionStart = start + snippet.length;
          textarea.selectionEnd = start + snippet.length;
        }, 10);
      } else {
        onUpdateNote({ body: note.body + '\n' + snippet, updated_time: Date.now() });
      }
    }
  };

  const handleInsertCheatSheetSnippet = (snippet: string) => {
    const textarea = getTextarea();
    if (textarea) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const updated = textarea.value.substring(0, start) + snippet + textarea.value.substring(end);
      onUpdateNote({ body: updated, updated_time: Date.now() });
      setTimeout(() => {
        textarea.focus();
        textarea.selectionStart = textarea.selectionEnd = start + snippet.length;
      }, 10);
    } else {
      // Append to note body or insert into WYSIWYG
      const editorRoot = getEditorRoot();
      if (editorRoot) {
        editorRoot.focus();
        if (snippet.startsWith('$$')) {
          const innerFormula = snippet.replace(/^\$\$\n?/, '').replace(/\n?\$\$$/, '').trim();
          const mathHtml = renderKatex(innerFormula, true, isLight) + '<p>&#8203;</p>';
          document.execCommand('insertHTML', false, mathHtml);
        } else if (snippet.startsWith('$')) {
          const innerFormula = snippet.replace(/^\$/, '').replace(/\$$/, '').trim();
          const mathHtml = renderKatex(innerFormula, false, isLight) + '&nbsp;';
          document.execCommand('insertHTML', false, mathHtml);
        } else {
          document.execCommand('insertText', false, snippet);
        }
        const newHtml = editorRoot.innerHTML;
        const newMd = htmlToMarkdown(newHtml, isRtl ? 'rtl' : 'ltr');
        onUpdateNote({ body: newMd, body_html: newHtml, updated_time: Date.now() });
      } else {
        onUpdateNote({ body: note.body + '\n\n' + snippet, updated_time: Date.now() });
      }
    }
  };

  const isEncryptedAndLocked = note.is_encrypted && !isVaultUnlocked;
  const isReadOnlyMode = Boolean(isMobile && mobileReadingMode);

  // Convert note to project Kanban board
  const handleConvertToKanban = () => {
    const initialData = markdownToKanbanData(note.body, note.kanban_data);
    onUpdateNote({
      is_kanban: true,
      kanban_data: initialData,
      updated_time: Date.now(),
    });
  };

  // If note is marked as a project Kanban board, render dedicated ProjectKanbanEditor
  if (note.is_kanban) {
    return (
      <ProjectKanbanEditor
        key={`kanban-${note.id}`}
        note={note}
        onUpdateNote={onUpdateNote}
        onOpenPublish={onOpenPublish}
        onCopyMarkdown={handleCopyMarkdown}
        onExportPdf={onExportPdf}
        language={language}
        theme={theme}
        isMobile={isMobile}
        isReadOnly={isReadOnlyMode}
      />
    );
  }

  return (
    <div ref={editorWrapperRef} className={`flex flex-col h-full w-full select-none transition-colors ${isLight ? 'bg-white text-slate-900' : 'bg-[#1e2738] text-slate-100'}`}>
      {/* Top Note Meta Bar: Title, Notebook Selector, Tag Chips */}
      <div className={`px-3 sm:px-4 py-2 border-b transition-colors ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#202b3f] border-slate-700/70'}`}>
        {/* Row 1: Title input & completion checkbox */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          {/* If To-Do, display completion checkbox */}
          {note.is_todo && (
            <button
              type="button"
              onClick={isReadOnlyMode ? undefined : handleToggleTodo}
              disabled={isReadOnlyMode}
              aria-pressed={Boolean(note.todo_completed)}
              aria-label={
                isReadOnlyMode
                  ? language === 'id'
                    ? 'Mode Pratinjau (Hanya Lihat)'
                    : 'Preview Mode (Read Only)'
                  : `${note.todo_completed ? t.mark_incomplete : t.mark_complete}: ${note.title || t.untitled_note}`
              }
              title={isReadOnlyMode ? (language === 'id' ? 'Mode Pratinjau (Hanya Lihat)' : 'Preview Mode (Read Only)') : note.todo_completed ? t.mark_incomplete : t.mark_complete}
              className={`transition shrink-0 ${isReadOnlyMode ? 'opacity-80 cursor-default' : isLight ? 'text-slate-600 hover:text-blue-600' : 'text-slate-300 hover:text-blue-400'}`}
            >
              {note.todo_completed ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500 fill-emerald-100 dark:fill-emerald-950/40" aria-hidden="true" />
              ) : (
                <Circle className="w-5 h-5 text-slate-400 hover:text-blue-500" aria-hidden="true" />
              )}
            </button>
          )}

          {isReadOnlyMode ? (
            <h1
              dir={isRtl ? 'rtl' : 'ltr'}
              className={`flex-1 min-w-0 text-base sm:text-lg font-bold tracking-tight select-text truncate py-0.5 ${
                isLight ? 'text-slate-900' : 'text-white'
              } ${isRtl ? 'text-right' : 'text-left'}`}
            >
              {note.title || (language === 'id' ? 'Catatan Tanpa Judul' : 'Untitled Note')}
            </h1>
          ) : (
            <input
              type="text"
              aria-label={t.note_title_label}
              dir={isRtl ? 'rtl' : 'ltr'}
              value={note.title}
              onChange={handleTitleChange}
              placeholder={t.note_title_placeholder}
              className={`flex-1 min-w-0 bg-transparent text-base sm:text-lg font-bold focus:outline-none tracking-tight select-text truncate ${
                isLight ? 'text-slate-900 placeholder:text-slate-500' : 'text-white placeholder:text-slate-400'
              } ${isRtl ? 'text-right' : 'text-left'}`}
            />
          )}

          <div className="flex items-center gap-1 shrink-0">
            {!isReadOnlyMode && onOpenGraphView && (
              <button
                type="button"
                onClick={onOpenGraphView}
                aria-label={t.open_graph_view}
                title={language === 'id' ? 'Lihat dalam Grafik Pengetahuan (Ctrl+G)' : 'View in Knowledge Graph (Ctrl+G)'}
                className={`flex items-center gap-1 p-1.5 sm:px-2 sm:py-1 rounded-lg border text-xs font-medium transition shrink-0 active:scale-95 ${
                  isLight
                    ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 shadow-xs'
                    : 'bg-emerald-950/40 hover:bg-emerald-900/60 text-emerald-300 border-emerald-800/60'
                }`}
              >
                <Share2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                <span className="hidden lg:inline">{language === 'id' ? 'Grafik' : 'Graph'}</span>
              </button>
            )}

            {/* Convert to Kanban Board button */}
            {!isReadOnlyMode && (
              <button
                type="button"
                onClick={handleConvertToKanban}
                aria-label={t.open_kanban_board}
                title={language === 'id' ? 'Ubah menjadi Papan Kanban Proyek' : 'Convert to Project Kanban Board'}
                className={`flex items-center gap-1 p-1.5 sm:px-2 sm:py-1 rounded-lg border text-xs font-medium transition shrink-0 active:scale-95 ${
                  isLight
                    ? 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-300 shadow-xs'
                    : 'bg-blue-950/60 hover:bg-blue-900/80 text-blue-300 border-blue-800/80'
                }`}
              >
                <Kanban className="w-3.5 h-3.5 text-blue-500 shrink-0" aria-hidden="true" />
                <span className="hidden lg:inline">{language === 'id' ? 'Papan Kanban' : 'Kanban'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Compact Metadata Strip (Folder, Due Date, Tags) */}
        <div className="flex items-center gap-2 mt-2 text-xs overflow-x-auto custom-scrollbar flex-nowrap pb-0.5">
          {/* Elegant Folder selector chip */}
          <div
            className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md shrink-0 transition-colors ${
              isLight
                ? 'bg-slate-100 hover:bg-slate-200/70 text-slate-700 font-medium'
                : 'bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 font-medium'
            }`}
          >
            <FolderIcon className="w-3.5 h-3.5 text-blue-500 shrink-0" aria-hidden="true" />
            {isReadOnlyMode ? (
              <span className="font-medium max-w-[150px] truncate">
                {folders.find((f) => f.id === note.folder_id)?.title || (language === 'id' ? 'Buku Catatan' : 'Notebook')}
              </span>
            ) : (
              <select
                aria-label={t.notebooks}
                value={note.folder_id}
                onChange={handleFolderChange}
                className={`bg-transparent border-0 border-none outline-none text-xs font-medium cursor-pointer max-w-[150px] truncate ${
                  isLight ? 'text-slate-800' : 'text-slate-200'
                }`}
              >
                {folders.map((f) => (
                  <option key={f.id} value={f.id} className={isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-slate-100'}>
                    {f.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* To-Do Due Date */}
          {note.is_todo && (
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md shrink-0 text-xs transition-colors ${
                isLight
                  ? 'bg-amber-50 text-amber-900 font-medium'
                  : 'bg-amber-950/40 text-amber-300 font-medium'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
              {isReadOnlyMode ? (
                <span className="font-medium">
                  {note.todo_due ? new Date(note.todo_due).toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US') : '-'}
                </span>
              ) : (
                <>
                  <input
                    type="date"
                    aria-label={t.alarm_due_date}
                    value={note.todo_due ? formatLocalDate(note.todo_due) : ''}
                    onChange={handleDueDateChange}
                    className="bg-transparent text-xs font-medium outline-none cursor-pointer"
                  />
                  {note.todo_due > 0 && (
                    <button
                      type="button"
                      onClick={() => onUpdateNote({ todo_due: 0, updated_time: Date.now() })}
                      aria-label={t.clear_due_date}
                      title={t.clear_due_date}
                      className="ml-0.5 text-amber-700 dark:text-amber-300 hover:text-red-600 transition"
                    >
                      <X className="w-2.5 h-2.5" aria-hidden="true" />
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* Tags list */}
          <div className="flex items-center gap-1.5 shrink-0">
            <TagIcon className={`w-3.5 h-3.5 shrink-0 ${isLight ? 'text-slate-600' : 'text-slate-300'}`} aria-hidden="true" />
            {note.tags && note.tags.length > 0 ? (
              note.tags.map((tName) => (
                <span
                  key={tName}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium shrink-0 transition-colors ${
                    isLight
                      ? 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'
                      : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  <span className="opacity-60 text-[10px] select-none font-mono" aria-hidden="true">#</span>
                  <span>{tName}</span>
                  {!isReadOnlyMode && (
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tName)}
                      aria-label={`${t.remove_tag_prefix} ${tName}`}
                      title={`${t.remove_tag_prefix} ${tName}`}
                      className={`ml-0.5 p-0.5 rounded transition ${
                        isLight ? 'text-slate-600 hover:text-red-600 hover:bg-red-50' : 'text-slate-300 hover:text-red-400 hover:bg-slate-700'
                      }`}
                    >
                      <X className="w-2.5 h-2.5" aria-hidden="true" />
                    </button>
                  )}
                </span>
              ))
            ) : (
              <span className={`text-xs italic shrink-0 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>{t.no_tags}</span>
            )}

            {/* Add tag button / input */}
            {!isReadOnlyMode && (
              <>
                {showTagInput ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      ref={tagInputRef}
                      type="text"
                      aria-label={t.add_tag}
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddTag(newTagInput);
                        if (e.key === 'Escape') setShowTagInput(false);
                      }}
                      placeholder="tag..."
                      className={`text-[11px] px-1.5 py-0.5 rounded border border-blue-500 outline-none w-16 ${
                        isLight ? 'bg-white text-slate-900 placeholder:text-slate-500' : 'bg-slate-900 text-slate-200 placeholder:text-slate-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => handleAddTag(newTagInput)}
                      aria-label={t.add_tag}
                      className="text-blue-500 hover:text-blue-400 font-bold text-xs"
                    >
                      <span aria-hidden="true">✓</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTagInput(false)}
                      aria-label={t.cancel}
                      className={`text-xs ${isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-slate-200'}`}
                    >
                      <span aria-hidden="true">✕</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowTagInput(true)}
                    aria-label={t.add_tag}
                    title={t.add_tag}
                    className={`p-0.5 rounded transition shrink-0 ${
                      isLight ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200' : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Read-Only Notice Banner when in Preview Mode */}
        {isReadOnlyMode && (
          <div className={`mt-2 px-3 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 shrink-0 ${
            isLight
              ? 'bg-blue-50 border-blue-200 text-blue-800'
              : 'bg-blue-950/40 border-blue-800/50 text-blue-300'
          }`}>
            <Eye className="w-3.5 h-3.5 text-blue-500 shrink-0" aria-hidden="true" />
            <span>{language === 'id' ? 'Mode Pratinjau: Tampilan baca saja (hanya lihat).' : 'Preview Mode: Read-only view (view only).'}</span>
          </div>
        )}

        {/* Attachments bar (if note has attachments) - Fully theme-responsive & high contrast */}
        {note.attachments && note.attachments.length > 0 && (
          <div
            className={`mt-2.5 p-2.5 rounded-xl border text-xs overflow-x-auto custom-scrollbar flex items-center gap-2 flex-wrap transition-colors ${
              isLight
                ? 'bg-slate-100/90 border-slate-300/90 shadow-2xs'
                : 'bg-slate-800/50 border-slate-700/60'
            }`}
          >
            <span
              className={`flex items-center gap-1.5 text-[11px] font-bold shrink-0 ${
                isLight ? 'text-slate-900' : 'text-slate-200'
              }`}
            >
              <Paperclip className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              {t.attachments_label}
            </span>
            {note.attachments.map((att) => {
              const isUrl = !!att.dataUrl && (att.dataUrl.startsWith('http://') || att.dataUrl.startsWith('https://'));
              return (
                <div
                  key={att.id}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] transition group ${
                    isLight
                      ? 'bg-white hover:bg-slate-50 border-slate-300 hover:border-blue-500 text-slate-900 shadow-2xs'
                      : 'bg-slate-800 hover:bg-slate-750 border-slate-700 hover:border-slate-500 text-slate-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleDownloadOrOpenAttachment(att)}
                    title={
                      isUrl
                        ? language === 'id'
                          ? 'Buka tautan berkas di tab baru'
                          : 'Open file link in new tab'
                        : language === 'id'
                        ? 'Unduh berkas'
                        : 'Download file'
                    }
                    className={`flex items-center gap-1.5 text-left transition ${
                      isLight ? 'hover:text-blue-700' : 'hover:text-blue-400'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                    <span
                      className={`truncate max-w-[150px] font-semibold ${
                        isLight ? 'text-slate-900 group-hover:text-blue-700' : 'text-slate-100 group-hover:text-blue-300'
                      }`}
                    >
                      {att.name}
                    </span>
                    {att.size > 0 && (
                      <span className={`text-[10px] font-mono font-medium ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                        ({(att.size / 1024).toFixed(0)} KB)
                      </span>
                    )}
                    {isUrl ? (
                      <ExternalLink
                        aria-hidden="true"
                        className={`w-3 h-3 shrink-0 transition ${
                          isLight ? 'text-slate-600 group-hover:text-blue-700' : 'text-slate-300 group-hover:text-blue-400'
                        }`}
                      />
                    ) : (
                      <Download
                        aria-hidden="true"
                        className={`w-3 h-3 shrink-0 transition ${
                          isLight ? 'text-slate-600 group-hover:text-blue-700' : 'text-slate-300 group-hover:text-blue-400'
                        }`}
                      />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(att.id)}
                    aria-label={`${t.remove_attachment_prefix} ${att.name}`}
                    title={language === 'id' ? 'Hapus lampiran' : 'Remove attachment'}
                    className={`ml-1 p-0.5 rounded transition ${
                      isLight
                        ? 'text-slate-600 hover:text-red-700 hover:bg-red-100/80'
                        : 'text-slate-300 hover:text-red-400 hover:bg-slate-700/60'
                    }`}
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Editor Toolbar - Desktop & Tablet only; Mobile uses MobileEditorRibbon at the bottom */}
      {!isMobile && (
        <EditorToolbar
          settingsEditorMode={settingsEditorMode}
          markdownViewMode={markdownViewMode}
          onMarkdownViewModeChange={onMarkdownViewModeChange}
          onCommand={handleCommand}
          note={note}
          isEncrypted={note.is_encrypted}
          isUnlocked={isVaultUnlocked}
          onToggleEncrypt={onToggleEncrypt}
          onOpenPublish={onOpenPublish}
          onOpenInfo={onOpenInfo}
          onCopyMarkdown={handleCopyMarkdown}
          onOpenCheatSheet={(mathOnly) => {
            setIsCheatSheetMathOnly(!!mathOnly);
            setIsCheatSheetOpen(true);
          }}
          onInsertImage={handleInsertImage}
          onOpenImageModal={() => setIsImageModalOpen(true)}
          onOpenAttachmentModal={() => setIsFileAttachmentModalOpen(true)}
          onOpenTemplates={onOpenTemplates}
          onOpenRevisionHistory={onOpenRevisionHistory}
          onOpenVoiceRecorder={onOpenVoiceRecorder}
          onOpenDrawingCanvas={onOpenDrawingCanvas}
          onExportPdf={onExportPdf}
          onExportMarkdown={onExportMarkdown}
          onOpenExportModal={onOpenExportModal}
          onOpenOCR={onOpenOCR}
          onOpenSRS={onOpenSRS}
          onToggleSplitScreen={onToggleSplitScreen}
          isSplitScreen={isSplitScreen}
          isSourceInspectorOpen={isSourceInspectorOpen}
          onToggleSourceInspector={() => setIsSourceInspectorOpen((prev) => !prev)}
          language={language}
        />
      )}

      {/* Editor Body, Locked Screen, or Mobile Reading Preview */}
      <div
        className="flex-1 relative overflow-hidden flex flex-col"
        onPaste={handleEditorPaste}
        onDrop={handleEditorDrop}
        onContextMenu={handleContextMenu}
        onDragOver={(e) => {
          if (e.dataTransfer?.types?.includes('Files')) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }
        }}
      >
        {isEncryptedAndLocked ? (
          <div className="h-full w-full flex flex-col items-center justify-center p-8 text-center bg-[#182130]">
            <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mb-4">
              <Lock className="w-8 h-8 text-amber-400" aria-hidden="true" />
            </div>
            <h3 className="text-lg font-bold text-white mb-2">{t.locked_note_title}</h3>
            <p className="text-xs text-slate-300 max-w-sm mb-6 leading-relaxed">
              {t.locked_note_desc}
            </p>
            <button
              type="button"
              onClick={onRequestUnlock}
              className="flex items-center gap-2 px-4 py-2 rounded bg-amber-600 hover:bg-amber-500 text-white font-medium text-xs shadow-md transition"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.unlock_vault_btn}</span>
            </button>
          </div>
        ) : isMobile && mobileReadingMode ? (
          /* Mobile Distraction-Free Reading Mode (Reading View) */
          <div
            ref={readingContainerRef}
            role="region"
            aria-label={language === 'id' ? 'Pratinjau baca catatan' : 'Note reading view'}
            className={`flex-1 overflow-y-auto px-4 py-4 sm:px-6 custom-scrollbar select-text ${
              isLight ? 'bg-white text-slate-900' : 'bg-[#1e2738] text-slate-100'
            }`}
          >
            <div
              className={`qalam-markdown-preview prose ${isLight ? 'prose-slate text-slate-900' : 'prose-invert text-slate-100'} max-w-none text-sm leading-relaxed`}
              dangerouslySetInnerHTML={{ __html: markdownToHtml(note.body, isLight ? 'light' : 'dark') }}
            />
          </div>
        ) : (
          <>
            <div className="flex-1 relative overflow-hidden">
              {settingsEditorMode === 'wysiwyg' && (
                isSourceInspectorOpen ? (
                  <div className={`flex h-full w-full divide-x transition-colors ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                    {/* Left Pane: WYSIWYG Editor */}
                    <div className="flex-1 h-full overflow-hidden relative">
                      <WYSIWYGEditor
                        key={`wysiwyg-insp-${note.id}`}
                        noteId={note.id}
                        noteTitle={note.title}
                        content={note.body}
                        htmlContent={note.body_html}
                        onChange={handleBodyChange}
                        isRtl={isRtl}
                        language={language}
                        isLight={isLight}
                        onOpenWikiLink={onOpenWikiLink}
                        availableNotes={allNotes}
                        currentNoteId={note.id}
                        onShowToast={onShowToast}
                        onActiveBlockChange={setActiveWysiwygBlock}
                        targetedBlockIndex={targetedWysiwygBlockIndex}
                      />
                    </div>

                    {/* Right Pane: Read-Only Source Inspector */}
                    <div className="w-1/2 min-w-[320px] max-w-[55%] h-full overflow-hidden relative">
                      <SourceInspector
                        key={`insp-${note.id}`}
                        htmlContent={note.body_html || markdownToHtml(note.body, { theme: isLight ? 'light' : 'dark', direction: isRtl ? 'rtl' : 'ltr' })}
                        markdownContent={note.body}
                        activeBlockIndex={activeWysiwygBlock?.index ?? null}
                        activeBlockTag={activeWysiwygBlock?.tagName ?? null}
                        isLight={isLight}
                        language={language}
                        onShowToast={onShowToast}
                        onClose={() => setIsSourceInspectorOpen(false)}
                        onSelectBlock={(idx) => setTargetedWysiwygBlockIndex(idx)}
                      />
                    </div>
                  </div>
                ) : (
                  <WYSIWYGEditor
                    key={`wysiwyg-${note.id}`}
                    noteId={note.id}
                    noteTitle={note.title}
                    content={note.body}
                    htmlContent={note.body_html}
                    onChange={handleBodyChange}
                    isRtl={isRtl}
                    language={language}
                    isLight={isLight}
                    onOpenWikiLink={onOpenWikiLink}
                    availableNotes={allNotes}
                    currentNoteId={note.id}
                    onShowToast={onShowToast}
                  />
                )
              )}
              {settingsEditorMode === 'markdown' && markdownViewMode === 'raw' && (
                <MarkdownEditor
                  key={`raw-${note.id}`}
                  noteTitle={note.title}
                  content={note.body}
                  onChange={(md) => handleBodyChange(md)}
                  isRtl={isRtl}
                  isLight={isLight}
                  language={language}
                  availableNotes={allNotes}
                  currentNoteId={note.id}
                  onShowToast={onShowToast}
                />
              )}
              {settingsEditorMode === 'markdown' && markdownViewMode === 'split' && (
                <SplitEditor
                  key={`split-${note.id}`}
                  noteTitle={note.title}
                  content={note.body}
                  onChange={(md) => handleBodyChange(md)}
                  isRtl={isRtl}
                  isLight={isLight}
                  language={language}
                  onOpenWikiLink={onOpenWikiLink}
                  availableNotes={allNotes}
                  currentNoteId={note.id}
                  onShowToast={onShowToast}
                />
              )}
            </div>

            {/* Mobile Quick Formatting Ribbon - Full Feature Parity with Desktop */}
            {isMobile && (
              <MobileEditorRibbon
                onCommand={handleCommand}
                onInsertImage={handleInsertImage}
                onOpenImageModal={() => setIsImageModalOpen(true)}
                onOpenAttachmentModal={() => setIsFileAttachmentModalOpen(true)}
                onOpenTemplates={onOpenTemplates}
                onOpenVoiceRecorder={onOpenVoiceRecorder}
                onOpenDrawingCanvas={onOpenDrawingCanvas}
                language={language}
                note={note}
                isEncrypted={note.is_encrypted}
                isUnlocked={isVaultUnlocked}
                onToggleEncrypt={onToggleEncrypt}
                onOpenPublish={onOpenPublish}
                onOpenInfo={onOpenInfo}
                onOpenCheatSheet={(mathOnly) => {
                  setIsCheatSheetMathOnly(!!mathOnly);
                  setIsCheatSheetOpen(true);
                }}
                onOpenRevisionHistory={onOpenRevisionHistory}
                onExportPdf={onExportPdf}
                onExportMarkdown={onExportMarkdown}
                onOpenExportModal={onOpenExportModal}
                onCopyMarkdown={handleCopyMarkdown}
                settingsEditorMode={settingsEditorMode}
                markdownViewMode={markdownViewMode}
                onMarkdownViewModeChange={onMarkdownViewModeChange}
              />
            )}
          </>
        )}
      </div>

      {/* Web Link Modal */}
      <LinkModal
        isOpen={isLinkModalOpen}
        onClose={() => setIsLinkModalOpen(false)}
        onInsert={handleInsertLink}
        initialText={linkInitialText}
        language={language}
      />

      {/* Markdown Cheatsheet / Math Guide Modal */}
      <MarkdownCheatSheetModal
        isOpen={isCheatSheetOpen}
        onClose={() => setIsCheatSheetOpen(false)}
        onInsertSnippet={handleInsertCheatSheetSnippet}
        language={language}
        mathOnly={isCheatSheetMathOnly}
      />

      {/* Image Modal (From Local Folder or Web URL) */}
      <ImageModal
        isOpen={isImageModalOpen}
        onClose={() => setIsImageModalOpen(false)}
        onInsertImageFile={handleInsertImageFile}
        onInsertImageUrl={handleInsertImageUrl}
        language={language}
        theme={theme}
      />

      {/* File Attachment Modal (From Local Folder or Web/Cloud URL) */}
      <FileAttachmentModal
        isOpen={isFileAttachmentModalOpen}
        onClose={() => setIsFileAttachmentModalOpen(false)}
        onInsertAttachmentFile={handleInsertAttachmentFile}
        onInsertAttachmentUrl={handleInsertAttachmentUrl}
        language={language}
        theme={theme}
      />

      {/* Editor Contextual Right-Click Menu */}
      <EditorContextMenu
        isOpen={contextMenu.isOpen}
        position={{ x: contextMenu.x, y: contextMenu.y }}
        onClose={() => setContextMenu((prev) => ({ ...prev, isOpen: false }))}
        selectedText={contextMenu.selectedText}
        onCommand={handleCommand}
        onInsertDateTime={handleInsertDateTime}
        onOpenImageModal={() => setIsImageModalOpen(true)}
        onOpenAttachmentModal={() => setIsFileAttachmentModalOpen(true)}
        onOpenOCR={onOpenOCR}
        onOpenSRS={onOpenSRS}
        onToggleSplitScreen={onToggleSplitScreen}
        onCopyMarkdown={handleCopyMarkdown}
        language={language}
        theme={theme}
      />
    </div>
  );
};
