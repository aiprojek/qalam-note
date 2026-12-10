import React, { useRef, useMemo, useState, useEffect } from 'react';
import { FileText, CheckSquare, Link2, Plus } from 'lucide-react';
import type { Note, AppLanguage } from '../../types';
import { searchWikiLinkSuggestions } from '../../utils/wikilinks';
import { parseListLineMarker } from '../../utils/listStyles';
import { isMarkdownText, isValidUrl, isRichHtml, convertHtmlForMarkdown } from '../../utils/smartPaste';
import { getT } from '../../utils/i18n';

interface MarkdownEditorProps {
  content: string;
  onChange: (markdown: string) => void;
  readOnly?: boolean;
  isRtl?: boolean;
  isLight?: boolean;
  noteTitle?: string;
  availableNotes?: Note[];
  currentNoteId?: string;
  language?: AppLanguage;
  onShowToast?: (message: string, type?: 'success' | 'info') => void;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  onCursorActivity?: (cursorLine: number) => void;
  onEditorScroll?: (scrollTop: number, scrollHeight: number, clientHeight: number) => void;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  content,
  onChange,
  readOnly = false,
  isRtl = false,
  isLight = false,
  noteTitle,
  availableNotes = [],
  currentNoteId,
  language = 'id',
  onShowToast,
  textareaRef: externalTextareaRef,
  onCursorActivity,
  onEditorScroll,
}) => {
  const t = getT(language);
  const localTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = (externalTextareaRef || localTextareaRef) as React.MutableRefObject<HTMLTextAreaElement | null>;
  const gutterRef = useRef<HTMLDivElement>(null);

  const calculateCursorLine = () => {
    if (!textareaRef.current || !onCursorActivity) return;
    const pos = textareaRef.current.selectionStart;
    const textBefore = content.substring(0, pos);
    const lineNum = textBefore.split('\n').length;
    onCursorActivity(lineNum);
  };

  useEffect(() => {
    const handleDocSelectionChange = () => {
      if (document.activeElement === textareaRef.current) {
        calculateCursorLine();
      }
    };
    document.addEventListener('selectionchange', handleDocSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', handleDocSelectionChange);
    };
  }, [content, onCursorActivity]);

  // Reset scroll to top when opening or switching to a different note
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.scrollTop = 0;
      textareaRef.current.selectionStart = 0;
      textareaRef.current.selectionEnd = 0;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = 0;
    }
  }, [currentNoteId]);

  const handleScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const target = e.currentTarget;
    if (gutterRef.current) {
      gutterRef.current.scrollTop = target.scrollTop;
    }
    if (onEditorScroll) {
      onEditorScroll(target.scrollTop, target.scrollHeight, target.clientHeight);
    }
  };

  // WikiLink [[ autocomplete state
  const [showWikiSuggestions, setShowWikiSuggestions] = useState(false);
  const [wikiQuery, setWikiQuery] = useState('');
  const [wikiTriggerIndex, setWikiTriggerIndex] = useState(-1);
  const [selectedWikiIndex, setSelectedWikiIndex] = useState(0);
  const suggestionsListRef = useRef<HTMLDivElement>(null);

  const wikiSuggestions = useMemo(() => {
    if (!showWikiSuggestions) return [];
    return searchWikiLinkSuggestions(wikiQuery, availableNotes, currentNoteId);
  }, [showWikiSuggestions, wikiQuery, availableNotes, currentNoteId]);

  const totalItemsCount = wikiSuggestions.length + (wikiQuery.trim() ? 1 : 0);

  // Auto-scroll dropdown list to keep keyboard selection in view
  useEffect(() => {
    if (showWikiSuggestions && suggestionsListRef.current) {
      const container = suggestionsListRef.current;
      const buttons = container.querySelectorAll<HTMLButtonElement>('button');
      const activeEl = buttons[selectedWikiIndex];
      if (activeEl) {
        const containerTop = container.scrollTop;
        const containerHeight = container.clientHeight;
        const itemTop = activeEl.offsetTop - container.offsetTop;
        const itemBottom = itemTop + activeEl.offsetHeight;

        if (itemTop < containerTop) {
          container.scrollTop = itemTop;
        } else if (itemBottom > containerTop + containerHeight) {
          container.scrollTop = itemBottom - containerHeight;
        }
      }
    }
  }, [selectedWikiIndex, showWikiSuggestions]);

  const linesCount = useMemo(() => {
    return (content || '').split('\n').length;
  }, [content]);

  // Insert selected WikiLink into textarea
  const insertWikiLink = (title: string) => {
    if (!textareaRef.current || wikiTriggerIndex === -1) return;
    const textarea = textareaRef.current;
    const currentCursor = textarea.selectionStart;

    const before = content.substring(0, wikiTriggerIndex);
    // If the text after cursor has closing brackets from previous [[...]], replace them
    const textRest = content.substring(currentCursor);
    const after = textRest.replace(/^\]+/, '');
    const replacement = `[[${title}]]`;
    const updated = before + replacement + after;

    onChange(updated);
    setShowWikiSuggestions(false);

    setTimeout(() => {
      textarea.focus();
      textarea.selectionStart = textarea.selectionEnd = before.length + replacement.length;
    }, 10);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const cursorPos = e.target.selectionStart;
    onChange(val);

    // Check if cursor is immediately following [[ or inside [[...
    const beforeCursor = val.substring(0, cursorPos);
    const lastOpenIndex = beforeCursor.lastIndexOf('[[');
    if (lastOpenIndex !== -1) {
      const textAfter = beforeCursor.substring(lastOpenIndex + 2);
      const cleanTextAfter = textAfter.replace(/\]+$/, '');
      if (!cleanTextAfter.includes('\n')) {
        setWikiQuery((prev) => {
          if (prev !== cleanTextAfter) {
            setSelectedWikiIndex(0);
          }
          return cleanTextAfter;
        });
        setWikiTriggerIndex(lastOpenIndex);
        setShowWikiSuggestions(true);
        return;
      }
    }
    setShowWikiSuggestions(false);
  };

  // Smart Clipboard Paste Handler:
  // 1. Files & images: bubble to parent NoteEditor
  // 2. Shift+Paste: standard unformatted plain-text
  // 3. Selection + URL: wraps selection into [selected text](url)
  // 4. Rich HTML: automatically converts HTML into clean Markdown syntax
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    // 1. Pass file attachments to NoteEditor
    const items = e.clipboardData?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file') {
          return; // Let bubble to NoteEditor's handleEditorPaste
        }
      }
    }

    // 2. Shift+Paste bypass
    const isShiftPressed = Boolean((e.nativeEvent as unknown as { shiftKey?: boolean })?.shiftKey);
    if (isShiftPressed) {
      return;
    }

    const textarea = textareaRef.current;
    if (!textarea) return;

    const plainText = e.clipboardData?.getData('text/plain') || '';
    const htmlData = e.clipboardData?.getData('text/html') || '';

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selectedText = textarea.value.substring(start, end).trim();

    // 3. Smart Linkification: if text is selected in markdown and user pastes a valid URL
    if (selectedText && isValidUrl(plainText.trim())) {
      e.preventDefault();
      const url = plainText.trim();
      const replacement = `[${selectedText}](${url})`;
      const before = textarea.value.substring(0, start);
      const after = textarea.value.substring(end);
      const newContent = before + replacement + after;
      onChange(newContent);
      setTimeout(() => {
        textarea.focus();
        textarea.selectionStart = start + replacement.length;
        textarea.selectionEnd = start + replacement.length;
      }, 0);
      onShowToast?.(
        language === 'id' ? 'Tautan berhasil disisipkan ke teks terpilih!' : 'Link applied to selected text!',
        'info'
      );
      return;
    }

    // 4. Smart HTML to Markdown conversion:
    // If user copied rich formatted HTML (tables, headings, lists, docs) and plainText is NOT already markdown
    if (htmlData && isRichHtml(htmlData) && !isMarkdownText(plainText)) {
      e.preventDefault();
      const convertedMd = convertHtmlForMarkdown(htmlData);
      if (convertedMd) {
        const before = textarea.value.substring(0, start);
        const after = textarea.value.substring(end);
        const newContent = before + convertedMd + after;
        onChange(newContent);
        setTimeout(() => {
          textarea.focus();
          textarea.selectionStart = start + convertedMd.length;
          textarea.selectionEnd = start + convertedMd.length;
        }, 0);
        onShowToast?.(
          language === 'id'
            ? 'Konten HTML kaya otomatis dikonversi ke format Markdown!'
            : 'Rich HTML automatically converted to Markdown!',
          'info'
        );
        return;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!textareaRef.current) return;
    const textarea = textareaRef.current;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.substring(start, end);
    const isMetaOrCtrl = e.ctrlKey || e.metaKey;

    // Handle WikiLink popup keyboard navigation
    if (showWikiSuggestions && totalItemsCount > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedWikiIndex((prev) => (prev + 1) % totalItemsCount);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedWikiIndex((prev) => (prev - 1 + totalItemsCount) % totalItemsCount);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        if (selectedWikiIndex < wikiSuggestions.length) {
          const selectedNote = wikiSuggestions[selectedWikiIndex];
          if (selectedNote) insertWikiLink(selectedNote.title);
        } else if (wikiQuery.trim()) {
          insertWikiLink(wikiQuery.trim());
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowWikiSuggestions(false);
        return;
      }
    }

    // Indent / Outdent Keyboard Shortcuts: Tab / Shift+Tab or Ctrl+] / Ctrl+[
    const isIndentShortcut = (e.key === 'Tab' && !e.shiftKey) || (isMetaOrCtrl && e.key === ']');
    const isOutdentShortcut = (e.key === 'Tab' && e.shiftKey) || (isMetaOrCtrl && e.key === '[');

    if (isIndentShortcut) {
      e.preventDefault();
      const lineStart = content.lastIndexOf('\n', start - 1) + 1;
      let lineEnd = content.indexOf('\n', end);
      if (lineEnd === -1) lineEnd = content.length;

      const selectedBlock = content.substring(lineStart, lineEnd);
      const lines = selectedBlock.split('\n');
      const indented = lines.map((l) => '  ' + l).join('\n');
      const updated = content.substring(0, lineStart) + indented + content.substring(lineEnd);
      onChange(updated);

      setTimeout(() => {
        if (!textareaRef.current) return;
        textareaRef.current.focus();
        const addedTotal = 2 * lines.length;
        textareaRef.current.selectionStart = start + 2;
        textareaRef.current.selectionEnd = end + addedTotal;
      }, 0);
      return;
    }

    if (isOutdentShortcut) {
      e.preventDefault();
      const lineStart = content.lastIndexOf('\n', start - 1) + 1;
      let lineEnd = content.indexOf('\n', end);
      if (lineEnd === -1) lineEnd = content.length;

      const selectedBlock = content.substring(lineStart, lineEnd);
      const lines = selectedBlock.split('\n');
      let removedTotal = 0;
      let firstRemoved = 0;
      const outdented = lines
        .map((l, idx) => {
          let rem = 0;
          let res = l;
          if (res.startsWith('  ')) {
            res = res.substring(2);
            rem = 2;
          } else if (res.startsWith(' ') || res.startsWith('\t')) {
            res = res.substring(1);
            rem = 1;
          }
          if (idx === 0) firstRemoved = rem;
          removedTotal += rem;
          return res;
        })
        .join('\n');

      const updated = content.substring(0, lineStart) + outdented + content.substring(lineEnd);
      onChange(updated);

      setTimeout(() => {
        if (!textareaRef.current) return;
        textareaRef.current.focus();
        textareaRef.current.selectionStart = Math.max(lineStart, start - firstRemoved);
        textareaRef.current.selectionEnd = Math.max(lineStart, end - removedTotal);
      }, 0);
      return;
    }

    // Enter key: smart list continuation with full Word-like list styles support (abjad, roman, icons, checklist)
    if (e.key === 'Enter') {
      const before = content.substring(0, start);
      const currentLineStart = before.lastIndexOf('\n') + 1;
      const currentLine = before.substring(currentLineStart);

      const parsed = parseListLineMarker(currentLine);
      if (parsed) {
        e.preventDefault();
        // If line has marker but empty text -> outdent or clear
        if (!parsed.text.trim()) {
          const leadingSpaces = parsed.indent;
          if (leadingSpaces.length >= 2) {
            const newSpaces = leadingSpaces.substring(2);
            const replacement = `${newSpaces}${parsed.marker} `;
            const updated = content.substring(0, currentLineStart) + replacement + content.substring(start);
            onChange(updated);
            setTimeout(() => {
              if (!textareaRef.current) return;
              textareaRef.current.selectionStart = textareaRef.current.selectionEnd = currentLineStart + replacement.length;
            }, 0);
          } else {
            // At root: clear marker
            const updated = content.substring(0, currentLineStart) + content.substring(start);
            onChange(updated);
            setTimeout(() => {
              if (!textareaRef.current) return;
              textareaRef.current.selectionStart = textareaRef.current.selectionEnd = currentLineStart;
            }, 0);
          }
          return;
        }

        // Non-empty line: insert next marker
        const nextMarker = parsed.nextMarker || parsed.marker;
        const insertion = `\n${parsed.indent}${nextMarker} `;
        const updated = content.substring(0, start) + insertion + content.substring(end);
        onChange(updated);
        setTimeout(() => {
          if (!textareaRef.current) return;
          textareaRef.current.selectionStart = textareaRef.current.selectionEnd = start + insertion.length;
        }, 0);
        return;
      }
    }

    // Ctrl+B: Bold
    if (isMetaOrCtrl && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      const replacement = `**${selected || 'bold text'}**`;
      const updated = content.substring(0, start) + replacement + content.substring(end);
      onChange(updated);
      setTimeout(() => {
        textarea.selectionStart = start + 2;
        textarea.selectionEnd = start + replacement.length - 2;
      }, 0);
    }

    // Ctrl+I: Italic
    if (isMetaOrCtrl && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      const replacement = `*${selected || 'italic text'}*`;
      const updated = content.substring(0, start) + replacement + content.substring(end);
      onChange(updated);
      setTimeout(() => {
        textarea.selectionStart = start + 1;
        textarea.selectionEnd = start + replacement.length - 1;
      }, 0);
    }

    // Ctrl+L / Cmd+L: Link (Ctrl+K is exclusively for Command Palette)
    if (isMetaOrCtrl && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      const replacement = `[${selected || 'Link Title'}](https://)`;
      const updated = content.substring(0, start) + replacement + content.substring(end);
      onChange(updated);
      setTimeout(() => {
        textarea.selectionStart = start + replacement.length - 9;
        textarea.selectionEnd = start + replacement.length - 1;
      }, 0);
    }

    // Ctrl+Shift+S / Ctrl+Shift+X: Strikethrough
    if (isMetaOrCtrl && e.shiftKey && (e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'x')) {
      e.preventDefault();
      const replacement = `~~${selected || 'strikethrough text'}~~`;
      const updated = content.substring(0, start) + replacement + content.substring(end);
      onChange(updated);
      setTimeout(() => {
        textarea.selectionStart = start + 2;
        textarea.selectionEnd = start + replacement.length - 2;
      }, 0);
    }

    // Ctrl+Shift+H: Highlight
    if (isMetaOrCtrl && e.shiftKey && e.key.toLowerCase() === 'h') {
      e.preventDefault();
      const replacement = `==${selected || 'highlighted text'}==`;
      const updated = content.substring(0, start) + replacement + content.substring(end);
      onChange(updated);
      setTimeout(() => {
        textarea.selectionStart = start + 2;
        textarea.selectionEnd = start + replacement.length - 2;
      }, 0);
    }
  };

  return (
    <div
      className={`flex h-full w-full font-mono text-[13px] overflow-hidden transition-colors ${
        isLight ? 'bg-white text-slate-900' : 'bg-[#161d2b] text-slate-100'
      }`}
    >
      {/* Line Numbers */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className={`w-12 shrink-0 select-none py-4 pr-3 text-right font-mono text-xs overflow-hidden transition-colors ${
          isLight
            ? 'bg-slate-50 text-slate-500 border-r border-slate-200'
            : 'bg-[#121824] text-slate-400 border-r border-slate-800/80'
        }`}
      >
        {Array.from({ length: Math.max(linesCount, 1) }).map((_, i) => (
          <div key={i} className="leading-6">
            {i + 1}
          </div>
        ))}
      </div>

      {/* Textarea */}
      <div className="flex-1 relative h-full">
        {/* Floating WikiLink Suggestion Dropdown */}
        {showWikiSuggestions && (wikiSuggestions.length > 0 || wikiQuery.trim().length > 0) && (
          <div
            className={`absolute left-4 top-4 z-40 w-80 rounded-xl border shadow-2xl overflow-hidden text-xs animate-in fade-in duration-100 ${
              isLight
                ? 'bg-white border-blue-400 text-slate-900 shadow-xl'
                : 'bg-[#1e2739] border-blue-500/60 text-slate-100 shadow-2xl'
            }`}
          >
            <div
              className={`px-3 py-1.5 border-b text-[10px] uppercase font-bold flex items-center justify-between ${
                isLight
                  ? 'bg-blue-50/80 border-slate-200 text-blue-700'
                  : 'bg-[#161d2b] border-slate-700/80 text-blue-400'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Link2 className="w-3 h-3 text-blue-500" aria-hidden="true" />
                <span>{language === 'id' ? 'Tautkan Catatan ([[WikiLink]])' : 'Link Note ([[WikiLink]])'}</span>
              </span>
              <kbd
                className={`px-1.5 py-0.5 rounded text-[9px] ${
                  isLight ? 'bg-slate-200 text-slate-700' : 'bg-slate-800 text-slate-300'
                }`}
              >
                ↵ / Tab
              </kbd>
            </div>
            <div
              ref={suggestionsListRef}
              role="listbox"
              aria-label={language === 'id' ? 'Saran tautan catatan' : 'Note link suggestions'}
              className="max-h-56 overflow-y-auto custom-scrollbar divide-y divide-slate-700/20"
            >
              {wikiSuggestions.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={idx === selectedWikiIndex}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insertWikiLink(item.title);
                  }}
                  className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition ${
                    idx === selectedWikiIndex
                      ? 'bg-blue-600 text-white font-medium'
                      : isLight
                      ? 'text-slate-800 hover:bg-slate-100'
                      : 'text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.is_todo ? (
                      <CheckSquare
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 shrink-0 ${idx === selectedWikiIndex ? 'text-white' : 'text-amber-400'}`}
                      />
                    ) : (
                      <FileText
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 shrink-0 ${idx === selectedWikiIndex ? 'text-white' : 'text-blue-400'}`}
                      />
                    )}
                    <span className="truncate">{item.title || t.untitled_note}</span>
                  </div>
                </button>
              ))}

              {/* Option to link or create new note */}
              {wikiQuery.trim() && (
                <button
                  key="create-wikilink-option"
                  type="button"
                  role="option"
                  aria-selected={selectedWikiIndex === wikiSuggestions.length}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insertWikiLink(wikiQuery.trim());
                  }}
                  className={`w-full px-3 py-2 text-left flex items-center gap-2 transition text-xs font-semibold ${
                    selectedWikiIndex === wikiSuggestions.length
                      ? 'bg-blue-600 text-white'
                      : isLight
                      ? 'text-blue-700 hover:bg-blue-50'
                      : 'text-blue-400 hover:bg-slate-800'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5 shrink-0 text-blue-500" aria-hidden="true" />
                  <span className="truncate">
                    {language === 'id' ? `Tautkan: "[[${wikiQuery.trim()}]]"` : `Link to: "[[${wikiQuery.trim()}]]"`}
                  </span>
                </button>
              )}

              {wikiSuggestions.length === 0 && !wikiQuery.trim() && (
                <div
                  className={`p-3 text-center text-xs ${
                    isLight ? 'text-slate-600' : 'text-slate-400'
                  }`}
                >
                  {language === 'id'
                    ? 'Ketik nama catatan untuk mencari atau menautkan'
                    : 'Type note title to search or link'}
                </div>
              )}
            </div>
          </div>
        )}

        <textarea
          ref={textareaRef as unknown as React.RefObject<HTMLTextAreaElement>}
          aria-label={`${t.markdown_editor_label} ${noteTitle || t.untitled_note}`}
          dir={isRtl ? 'rtl' : 'auto'}
          value={content}
          onChange={handleTextChange}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          onKeyUp={() => {
            calculateCursorLine();
          }}
          onClick={() => {
            calculateCursorLine();
          }}
          onSelect={() => {
            calculateCursorLine();
          }}
          onScroll={handleScroll}
          readOnly={readOnly}
          spellCheck={false}
          placeholder={
            language === 'id'
              ? 'Tulis catatan Anda dalam format Markdown... (Ketik [[ untuk menautkan catatan lain)'
              : 'Write your note in Markdown format... (Type [[ to link another note)'
          }
          className={`h-full w-full resize-none bg-transparent p-4 focus:outline-none leading-6 font-mono select-text transition-colors ${
            isLight
              ? 'text-slate-900 placeholder:text-slate-500'
              : 'text-slate-100 placeholder:text-slate-400'
          }`}
        />
      </div>
    </div>
  );
};
