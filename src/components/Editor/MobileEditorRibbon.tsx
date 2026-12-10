import React, { useRef, useState } from 'react';
import { ListStyleMenu } from './ListStyleMenu';
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  Strikethrough,
  Underline,
  Highlighter,
  Heading1,
  Heading2,
  Heading3,
  CheckSquare,
  List,
  ListOrdered,
  Quote,
  Code,
  Terminal,
  AlertCircle,
  Link,
  Link2,
  Image as ImageIcon,
  Calculator,
  Minus,
  Mic,
  PenTool,
  Sparkles,
  Table as TableIcon,
  HelpCircle,
  Bookmark,
  ChevronDown,
  Globe,
  Share2,
  Lock,
  Unlock,
  History,
  Printer,
  Download,
  Info,
  Columns,
  AlignLeft,
  AlignRight,
  Paperclip,
  FileDown,
  IndentIncrease,
  IndentDecrease,
  Copy,
  Check,
} from 'lucide-react';
import { getT } from '../../utils/i18n';
import { useRovingToolbar } from '../../hooks/useRovingToolbar';
import type { AppLanguage, Note } from '../../types';

interface MobileEditorRibbonProps {
  onCommand: (command: string, value?: string) => void;
  onInsertImage?: (file: File) => void;
  onOpenImageModal?: () => void;
  onOpenAttachmentModal?: () => void;
  onOpenTemplates?: () => void;
  onOpenVoiceRecorder?: () => void;
  onOpenDrawingCanvas?: () => void;
  language?: AppLanguage;
  note?: Note;
  isEncrypted?: boolean;
  isUnlocked?: boolean;
  onToggleEncrypt?: () => void;
  onOpenPublish?: () => void;
  onOpenInfo?: () => void;
  onOpenCheatSheet?: (mathOnly?: boolean) => void;
  onOpenRevisionHistory?: () => void;
  onExportPdf?: () => void;
  onExportMarkdown?: () => void;
  onOpenExportModal?: () => void;
  onCopyMarkdown?: () => void;
  settingsEditorMode?: 'wysiwyg' | 'markdown';
  markdownViewMode?: 'raw' | 'split';
  onMarkdownViewModeChange?: (view: 'raw' | 'split') => void;
}

export const MobileEditorRibbon: React.FC<MobileEditorRibbonProps> = ({
  onCommand,
  onInsertImage,
  onOpenImageModal,
  onOpenAttachmentModal,
  onOpenTemplates,
  onOpenVoiceRecorder,
  onOpenDrawingCanvas,
  language = 'id',
  note,
  isEncrypted = false,
  isUnlocked = false,
  onToggleEncrypt,
  onOpenPublish,
  onOpenInfo,
  onOpenCheatSheet,
  onOpenRevisionHistory,
  onExportPdf,
  onExportMarkdown,
  onOpenExportModal,
  onCopyMarkdown,
  settingsEditorMode,
  markdownViewMode,
  onMarkdownViewModeChange,
}) => {
  const isId = language === 'id';
  const t = getT(language);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [listMenuAnchor, setListMenuAnchor] = useState<{
    mode: 'bullet' | 'ordered';
    bottom: number;
    left: number;
  } | null>(null);

  const { onKeyDown: handleToolbarKeyDown, onFocusCapture: handleToolbarFocusCapture } = useRovingToolbar(
    toolbarRef,
    'horizontal',
    [settingsEditorMode, markdownViewMode, isEncrypted, isUnlocked]
  );

  const handleCopyMarkdown = () => {
    if (onCopyMarkdown) {
      onCopyMarkdown();
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0] && onInsertImage) {
      onInsertImage(e.target.files[0]);
      e.target.value = '';
    }
  };

  return (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label={t.toolbar_mobile}
      aria-orientation="horizontal"
      onKeyDown={handleToolbarKeyDown}
      onFocusCapture={handleToolbarFocusCapture}
      className="flex items-center h-11 px-2 bg-[#171f2c] border-t border-slate-700/80 text-slate-300 select-none overflow-x-auto no-scrollbar flex-nowrap gap-1 shrink-0 w-full z-20"
    >
      {/* Hidden file input for image/file attachments */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/*,.pdf,.txt,.doc,.docx"
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
      />

      {/* 1. Undo & Redo */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('undo')}
        title={isId ? 'Urungkan (Undo)' : 'Undo'}
        aria-label={isId ? 'Urungkan (Undo)' : 'Undo'}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <Undo2 className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('redo')}
        title={isId ? 'Ulangi (Redo)' : 'Redo'}
        aria-label={isId ? 'Ulangi (Redo)' : 'Redo'}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <Redo2 className="w-4 h-4" aria-hidden="true" />
      </button>

      <span aria-hidden="true" className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />

      {/* 2. Text Styles */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('bold')}
        title={t.tb_bold}
        aria-label={t.tb_bold}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <Bold className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('italic')}
        title={t.tb_italic}
        aria-label={t.tb_italic}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <Italic className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('strikethrough')}
        title={t.tb_strikethrough}
        aria-label={t.tb_strikethrough}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <Strikethrough className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('underline')}
        title={isId ? 'Garis Bawah (Underline)' : 'Underline'}
        aria-label={isId ? 'Garis Bawah (Underline)' : 'Underline'}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <Underline className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('highlight')}
        title={isId ? 'Sorot Teks (Highlight)' : 'Highlight'}
        aria-label={isId ? 'Sorot Teks (Highlight)' : 'Highlight'}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-amber-300 shrink-0"
      >
        <Highlighter className="w-4 h-4" aria-hidden="true" />
      </button>

      <span aria-hidden="true" className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />

      {/* 3. Headings */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('h1')}
        title={t.tb_h1}
        aria-label={t.tb_h1}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <Heading1 className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('h2')}
        title={t.tb_h2}
        aria-label={t.tb_h2}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <Heading2 className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('h3')}
        title={t.tb_h3}
        aria-label={t.tb_h3}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <Heading3 className="w-4 h-4" aria-hidden="true" />
      </button>

      <span aria-hidden="true" className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />

      {/* 4. Checkbox / Todo & Lists */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('todo')}
        title={t.tb_todo}
        aria-label={t.tb_todo}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-amber-400 shrink-0"
      >
        <CheckSquare className="w-4 h-4" aria-hidden="true" />
      </button>

      {/* Bullet List with Mobile Gallery */}
      <div className="relative inline-flex items-center shrink-0">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onCommand('bullet')}
          title={t.tb_bullet}
          aria-label={t.tb_bullet}
          className="h-[34px] px-2 flex items-center justify-center rounded-l-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300"
        >
          <List className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            if (listMenuAnchor?.mode === 'bullet') {
              setListMenuAnchor(null);
            } else {
              const rect = e.currentTarget.getBoundingClientRect();
              setListMenuAnchor({
                mode: 'bullet',
                bottom: Math.max(8, window.innerHeight - rect.top + 6),
                left: Math.max(8, Math.min(rect.left - 40, window.innerWidth - 336)),
              });
            }
          }}
          aria-expanded={listMenuAnchor?.mode === 'bullet'}
          aria-haspopup="dialog"
          title={isId ? 'Pilihan Simbol Poin' : 'Bullet Library'}
          aria-label={isId ? 'Pilihan Simbol Poin' : 'Bullet Library'}
          className={`h-[34px] px-1.5 -ml-0.5 flex items-center justify-center rounded-r-lg transition cursor-pointer ${
            listMenuAnchor?.mode === 'bullet'
              ? 'bg-blue-600/30 text-blue-400'
              : 'hover:bg-slate-700/70 text-slate-400 hover:text-white'
          }`}
        >
          <ChevronDown className="w-2.5 h-2.5" aria-hidden="true" />
        </button>
      </div>

      {/* Numbered List with Mobile Gallery */}
      <div className="relative inline-flex items-center shrink-0">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onCommand('numbered')}
          title={t.tb_numbered}
          aria-label={t.tb_numbered}
          className="h-[34px] px-2 flex items-center justify-center rounded-l-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300"
        >
          <ListOrdered className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            if (listMenuAnchor?.mode === 'ordered') {
              setListMenuAnchor(null);
            } else {
              const rect = e.currentTarget.getBoundingClientRect();
              setListMenuAnchor({
                mode: 'ordered',
                bottom: Math.max(8, window.innerHeight - rect.top + 6),
                left: Math.max(8, Math.min(rect.left - 40, window.innerWidth - 336)),
              });
            }
          }}
          aria-expanded={listMenuAnchor?.mode === 'ordered'}
          aria-haspopup="dialog"
          title={isId ? 'Pilihan Penomoran & Abjad' : 'Numbering Library'}
          aria-label={isId ? 'Pilihan Penomoran & Abjad' : 'Numbering Library'}
          className={`h-[34px] px-1.5 -ml-0.5 flex items-center justify-center rounded-r-lg transition cursor-pointer ${
            listMenuAnchor?.mode === 'ordered'
              ? 'bg-blue-600/30 text-blue-400'
              : 'hover:bg-slate-700/70 text-slate-400 hover:text-white'
          }`}
        >
          <ChevronDown className="w-2.5 h-2.5" aria-hidden="true" />
        </button>
      </div>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('outdent')}
        title={t.tb_outdent}
        aria-label={t.tb_outdent}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <IndentDecrease className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('indent')}
        title={t.tb_indent}
        aria-label={t.tb_indent}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <IndentIncrease className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('quote')}
        title={t.tb_quote}
        aria-label={t.tb_quote}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <Quote className="w-4 h-4" aria-hidden="true" />
      </button>

      <span aria-hidden="true" className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />

      {/* 5. Code & Callout */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('code')}
        title={isId ? 'Blok Kode (Code Block ```)' : 'Code Block'}
        aria-label={isId ? 'Blok Kode (Code Block ```)' : 'Code Block'}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-blue-400 shrink-0"
      >
        <Code className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('code-inline')}
        title={isId ? 'Kode Segaris (Inline Code)' : 'Inline Code'}
        aria-label={isId ? 'Kode Segaris (Inline Code)' : 'Inline Code'}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-emerald-400 shrink-0"
      >
        <Terminal className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('callout')}
        title={isId ? 'Kotak Catatan / Callout (> [!NOTE])' : 'Callout Box'}
        aria-label={isId ? 'Kotak Catatan / Callout (> [!NOTE])' : 'Callout Box'}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-sky-400 shrink-0"
      >
        <AlertCircle className="w-4 h-4" aria-hidden="true" />
      </button>

      <span aria-hidden="true" className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />

      {/* 6. Links */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('link')}
        title={t.tb_link}
        aria-label={t.tb_link}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <Link className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('wikilink')}
        title={isId ? 'WikiLink Catatan ([[...]])' : 'Note WikiLink ([[...]])'}
        aria-label={isId ? 'WikiLink Catatan ([[...]])' : 'Note WikiLink ([[...]])'}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-blue-400 shrink-0"
      >
        <Link2 className="w-4 h-4" aria-hidden="true" />
      </button>

      <span aria-hidden="true" className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />

      {/* 7. Media & Creative Tools */}
      {/* Handwriting / Sketch Canvas */}
      {onOpenDrawingCanvas && (
        <button
          type="button"
          onClick={onOpenDrawingCanvas}
          title={isId ? 'Kanvas Sketsa Tangan' : 'Handwriting Sketch'}
          aria-label={isId ? 'Kanvas Sketsa Tangan' : 'Handwriting Sketch'}
          className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-amber-400 shrink-0"
        >
          <PenTool className="w-4 h-4" aria-hidden="true" />
        </button>
      )}

      {/* Image (Folder or Link) */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (onOpenImageModal) {
            onOpenImageModal();
          } else {
            fileInputRef.current?.click();
          }
        }}
        title={t.tb_image}
        aria-label={t.tb_image}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-sky-400 shrink-0"
      >
        <ImageIcon className="w-4 h-4" aria-hidden="true" />
      </button>

      {/* File Attachment (Folder or Link) */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (onOpenAttachmentModal) {
            onOpenAttachmentModal();
          }
        }}
        title={t.tb_attachment}
        aria-label={t.tb_attachment}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-emerald-400 shrink-0"
      >
        <Paperclip className="w-4 h-4" aria-hidden="true" />
      </button>

      {/* Voice Memo */}
      {onOpenVoiceRecorder && (
        <button
          type="button"
          onClick={onOpenVoiceRecorder}
          title={isId ? 'Memo Suara' : 'Voice Memo'}
          aria-label={isId ? 'Rekam Memo Suara' : 'Record Voice Memo'}
          className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-red-400 shrink-0"
        >
          <Mic className="w-4 h-4" aria-hidden="true" />
        </button>
      )}

      {/* Templates */}
      {onOpenTemplates && (
        <button
          type="button"
          onClick={onOpenTemplates}
          title={t.open_templates_modal}
          aria-label={t.open_templates_modal}
          className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-purple-400 shrink-0"
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
        </button>
      )}

      {/* Table */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('table')}
        title={t.tb_table}
        aria-label={t.tb_table}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-cyan-400 shrink-0"
      >
        <TableIcon className="w-4 h-4" aria-hidden="true" />
      </button>

      {/* Math Formula */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('math')}
        title={t.tb_math}
        aria-label={t.tb_math}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-purple-400 shrink-0"
      >
        <Calculator className="w-4 h-4" aria-hidden="true" />
      </button>

      {/* Collapsible Details */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('details')}
        title={isId ? 'Kotak Rincian Terlipat (<details>)' : 'Collapsible Spoiler'}
        aria-label={isId ? 'Kotak Rincian Terlipat (<details>)' : 'Collapsible Spoiler'}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
      >
        <ChevronDown className="w-4 h-4" aria-hidden="true" />
      </button>

      {/* Footnote */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('footnote')}
        title={isId ? 'Catatan Kaki ([^1])' : 'Footnote'}
        aria-label={isId ? 'Catatan Kaki ([^1])' : 'Footnote'}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-teal-400 shrink-0"
      >
        <Bookmark className="w-4 h-4" aria-hidden="true" />
      </button>

      {/* Horizontal Divider */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('hr')}
        title={t.tb_hr}
        aria-label={t.tb_hr}
        className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-400 shrink-0"
      >
        <Minus className="w-4 h-4" aria-hidden="true" />
      </button>

      <span aria-hidden="true" className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />

      {/* 8. Text Direction (LTR / RTL) */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('dir-ltr')}
        title={t.tb_ltr}
        aria-label={t.tb_ltr}
        className="h-[34px] px-2 flex items-center gap-1 rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 text-[11px] font-mono shrink-0"
      >
        <AlignLeft className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
        <span>LTR</span>
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onCommand('dir-rtl')}
        title={t.tb_rtl}
        aria-label={t.tb_rtl}
        className="h-[34px] px-2 flex items-center gap-1 rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 text-[11px] font-mono shrink-0"
      >
        <AlignRight className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
        <span>RTL</span>
      </button>

      <span aria-hidden="true" className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />

      {/* 9. Markdown View Mode (Raw vs Split) - if in markdown mode */}
      {settingsEditorMode === 'markdown' && onMarkdownViewModeChange && (
        <button
          type="button"
          aria-pressed={markdownViewMode === 'split'}
          onClick={() => onMarkdownViewModeChange(markdownViewMode === 'split' ? 'raw' : 'split')}
          title={
            markdownViewMode === 'split'
              ? isId ? 'Kembali ke Editor Tunggal (Raw)' : 'Single Editor View'
              : isId ? 'Tampilan Belah dengan Pratinjau (Split)' : 'Split Preview View'
          }
          aria-label={
            markdownViewMode === 'split'
              ? isId ? 'Kembali ke Editor Tunggal (Raw)' : 'Single Editor View'
              : isId ? 'Tampilan Belah dengan Pratinjau (Split)' : 'Split Preview View'
          }
          className={`h-[34px] px-2 flex items-center gap-1.5 rounded-lg border text-xs font-medium transition shrink-0 ${
            markdownViewMode === 'split'
              ? 'bg-blue-600 text-white border-blue-500 shadow-xs'
              : 'hover:bg-slate-700/70 text-slate-300 border-slate-700'
          }`}
        >
          <Columns className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
          <span className="text-[11px] font-mono">{markdownViewMode === 'split' ? 'Split' : 'Raw'}</span>
        </button>
      )}

      {/* 10. Desktop Action Tools: Publish, E2EE, History, PDF, Download, Info, Cheatsheet */}
      {/* Publish Note via GAS */}
      {onOpenPublish && (
        <button
          type="button"
          onClick={onOpenPublish}
          title={t.open_publish_modal}
          aria-label={t.open_publish_modal}
          className={`h-[34px] px-2.5 flex items-center gap-1.5 rounded-lg text-xs font-medium transition shrink-0 ${
            note?.published_info?.is_published
              ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/50'
              : 'bg-blue-600/90 hover:bg-blue-500 text-white shadow-xs'
          }`}
        >
          {note?.published_info?.is_published ? (
            <>
              <Share2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span className="text-[11px]">{isId ? 'Online' : 'Published'}</span>
            </>
          ) : (
            <>
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="text-[11px]">{isId ? 'Publikasi' : 'Publish'}</span>
            </>
          )}
        </button>
      )}

      {/* E2EE Lock / Unlock */}
      {onToggleEncrypt && (
        <button
          type="button"
          onClick={onToggleEncrypt}
          aria-pressed={isEncrypted}
          title={
            isEncrypted
              ? isUnlocked
                ? isId ? 'Catatan Terenkripsi (Brankas Terbuka)' : 'Encrypted (Vault Unlocked)'
                : isId ? 'Catatan Terenkripsi (Terkunci)' : 'Encrypted (Locked)'
              : isId ? 'Enkripsi Catatan (E2EE)' : 'Encrypt Note (E2EE)'
          }
          aria-label={
            isEncrypted
              ? isUnlocked
                ? isId ? 'Catatan Terenkripsi (Brankas Terbuka)' : 'Encrypted (Vault Unlocked)'
                : isId ? 'Catatan Terenkripsi (Terkunci)' : 'Encrypted (Locked)'
              : isId ? 'Enkripsi Catatan (E2EE)' : 'Encrypt Note (E2EE)'
          }
          className={`min-w-[34px] h-[34px] flex items-center justify-center rounded-lg transition shrink-0 ${
            isEncrypted
              ? isUnlocked
                ? 'text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20'
                : 'text-amber-400 bg-amber-500/10 hover:bg-amber-500/20'
              : 'hover:bg-slate-700/70 text-slate-400'
          }`}
        >
          {isEncrypted ? (
            isUnlocked ? <Unlock className="w-4 h-4 text-emerald-400" aria-hidden="true" /> : <Lock className="w-4 h-4 text-amber-400" aria-hidden="true" />
          ) : (
            <Lock className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      )}

      {/* Version History */}
      {onOpenRevisionHistory && (
        <button
          type="button"
          onClick={onOpenRevisionHistory}
          title={isId ? 'Riwayat Versi (Time Machine)' : 'Version History'}
          aria-label={isId ? 'Riwayat Versi (Time Machine)' : 'Version History'}
          className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-blue-400 shrink-0"
        >
          <History className="w-4 h-4" aria-hidden="true" />
        </button>
      )}

      {/* Unified Export Modal (Direct PDF, Word DOCX, MD, HTML) */}
      {onOpenExportModal ? (
        <button
          type="button"
          onClick={onOpenExportModal}
          title={isId ? 'Ekspor Catatan (PDF Langsung, Word DOCX, MD)' : 'Export Note (Direct PDF, Word DOCX, MD)'}
          aria-label={isId ? 'Ekspor Catatan (PDF Langsung, Word DOCX, MD)' : 'Export Note (Direct PDF, Word DOCX, MD)'}
          className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30 hover:bg-blue-600 hover:text-white active:bg-blue-600 active:text-white transition shrink-0"
        >
          <FileDown className="w-4 h-4" aria-hidden="true" />
        </button>
      ) : (
        <>
          {/* Print / Export to PDF fallback */}
          {onExportPdf && (
            <button
              type="button"
              onClick={onExportPdf}
              title={isId ? 'Cetak / Ekspor PDF' : 'Print / Export PDF'}
              aria-label={isId ? 'Cetak / Ekspor PDF' : 'Print / Export PDF'}
              className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-emerald-400 shrink-0"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          {/* Download Markdown (.md) fallback */}
          {onExportMarkdown && (
            <button
              type="button"
              onClick={onExportMarkdown}
              title={isId ? 'Unduh Berkas Markdown (.md)' : 'Download Markdown (.md)'}
              aria-label={isId ? 'Unduh Berkas Markdown (.md)' : 'Download Markdown (.md)'}
              className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </>
      )}

      {/* Copy Note as Markdown for Social Media */}
      {onCopyMarkdown && (
        <button
          type="button"
          onClick={handleCopyMarkdown}
          title={t.tb_copy_markdown}
          aria-label={copied ? t.tb_copy_copied_badge : t.tb_copy_markdown}
          className={`min-w-[34px] h-[34px] flex items-center justify-center rounded-lg border transition shrink-0 active:scale-95 ${
            copied
              ? 'bg-emerald-600/30 text-emerald-300 border-emerald-500/50'
              : 'bg-cyan-600/20 text-cyan-400 border-cyan-500/30 hover:bg-cyan-600 hover:text-white'
          }`}
        >
          {copied ? <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
        </button>
      )}

      {/* Note Info & Stats */}
      {onOpenInfo && (
        <button
          type="button"
          onClick={onOpenInfo}
          title={t.tb_note_properties}
          aria-label={t.tb_note_properties}
          className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-slate-300 shrink-0"
        >
          <Info className="w-4 h-4 text-blue-400" aria-hidden="true" />
        </button>
      )}

      {/* Cheatsheet / Guide */}
      {onOpenCheatSheet && (
        <button
          type="button"
          onClick={() => onOpenCheatSheet(settingsEditorMode === 'wysiwyg')}
          title={
            settingsEditorMode === 'wysiwyg'
              ? isId ? 'Panduan Rumus Matematika' : 'Math Guide'
              : isId ? 'Panduan Sintaks Markdown' : 'Markdown Guide'
          }
          aria-label={
            settingsEditorMode === 'wysiwyg'
              ? isId ? 'Panduan Rumus Matematika' : 'Math Guide'
              : isId ? 'Panduan Sintaks Markdown' : 'Markdown Guide'
          }
          className="min-w-[34px] h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-700/70 active:bg-blue-600 active:text-white transition text-amber-400 shrink-0"
        >
          <HelpCircle className="w-4 h-4" aria-hidden="true" />
        </button>
      )}

      {listMenuAnchor && (
        <ListStyleMenu
          isOpen={true}
          mode={listMenuAnchor.mode}
          position={{ bottom: listMenuAnchor.bottom, left: listMenuAnchor.left }}
          language={language}
          onClose={() => setListMenuAnchor(null)}
          onSelectStyle={(payload) => {
            onCommand('apply-list-style', JSON.stringify(payload));
            setListMenuAnchor(null);
          }}
        />
      )}
    </div>
  );
};
