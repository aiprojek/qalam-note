/**
 * Qalam Note - Markdown Parser & HTML Renderer
 * Handles markdown formatting, checklists, tables, code blocks, and math preview with sanitization
 * Supports Dark/Light themes and RTL (Right-to-Left) rendering
 */

import DOMPurify from 'dompurify';
import katex from 'katex';
import { isBlockRTL } from './rtl';
import { getSyncAttachmentUrl } from './attachments';
import { toRoman, toAlpha } from './listStyles';
import { parseMarkdownToRawHtml } from './markdownParser';

export interface MarkdownOptions {
  theme?: 'dark' | 'light';
  direction?: 'ltr' | 'rtl';
  withLineNumbers?: boolean;
}

const SAFE_KATEX_CSS_PROPS = new Set([
  'height',
  'width',
  'min-width',
  'max-width',
  'top',
  'bottom',
  'left',
  'right',
  'vertical-align',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-width',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-style',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-color',
  'font-size',
  'line-height',
  'transform',
  'display',
  'background-color',
]);

function isSafeKatexInlineStyle(styleValue: string): boolean {
  if (!styleValue) return false;
  if (/url\s*\(|expression\s*\(|javascript:|vbscript:|@import|behavior\s*:/i.test(styleValue)) {
    return false;
  }
  const declarations = styleValue
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean);
  if (declarations.length === 0) return false;
  return declarations.every((decl) => {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) return false;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    return SAFE_KATEX_CSS_PROPS.has(prop);
  });
}

function getPurifierInstance(): any {
  if (typeof (DOMPurify as any)?.sanitize === 'function') {
    return DOMPurify;
  }
  const win = typeof window !== 'undefined' ? window : (globalThis as any)?.window;
  if (win && typeof (DOMPurify as any) === 'function') {
    return (DOMPurify as any)(win);
  }
  return DOMPurify;
}

let domPurifyHooksRegistered = false;

function ensureDOMPurifyHooks(): any {
  const purifier = getPurifierInstance();
  if (domPurifyHooksRegistered || typeof purifier?.addHook !== 'function') return purifier;
  domPurifyHooksRegistered = true;

  purifier.addHook('uponSanitizeElement', (node: any) => {
    if (!node || typeof node.nodeName !== 'string') return;
    const tagName = node.nodeName.toLowerCase();
    if (tagName === 'input') {
      const el = node as Element;
      const inputType = (el.getAttribute?.('type') || '').trim().toLowerCase();
      if (inputType !== 'checkbox') {
        el.parentNode?.removeChild(el);
      }
    }
  });

  purifier.addHook('uponSanitizeAttribute', (node: any, data: any) => {
    if (!data || !node) return;
    const attrName = (data.attrName || '').toLowerCase();
    const tagName = (node.nodeName || '').toLowerCase();

    if (attrName === 'style') {
      const inKatex =
        typeof (node as Element).closest === 'function' &&
        Boolean((node as Element).closest('.katex'));
      if (inKatex && isSafeKatexInlineStyle(data.attrValue || '')) {
        data.forceKeepAttr = true;
      }
      return;
    }

    if (attrName === 'href' || attrName === 'xlink:href' || attrName === 'action' || attrName === 'formaction') {
      const cleaned = (data.attrValue || '').replace(/[\u0000-\u0020]+/g, '').toLowerCase();
      if (
        cleaned.startsWith('data:') ||
        cleaned.startsWith('blob:') ||
        cleaned.startsWith('javascript:') ||
        cleaned.startsWith('vbscript:')
      ) {
        data.keepAttr = false;
        data.attrValue = '';
      }
      return;
    }

    if (attrName === 'src' || attrName === 'poster') {
      const cleaned = (data.attrValue || '').replace(/[\u0000-\u0020]+/g, '').toLowerCase();
      if (cleaned.startsWith('javascript:') || cleaned.startsWith('vbscript:')) {
        data.keepAttr = false;
        data.attrValue = '';
        return;
      }
      if (cleaned.startsWith('data:')) {
        const isSafeImgData =
          tagName === 'img' &&
          cleaned.startsWith('data:image/') &&
          !cleaned.startsWith('data:image/svg+xml');
        if (!isSafeImgData) {
          data.keepAttr = false;
          data.attrValue = '';
        }
      }
    }
  });

  purifier.addHook('afterSanitizeAttributes', (node: any) => {
    if (!node || typeof node.nodeName !== 'string') return;
    if (node.nodeName.toLowerCase() === 'a') {
      const el = node as Element;
      const target = (el.getAttribute('target') || '').trim().toLowerCase();
      if (target === '_blank') {
        const existingRel = (el.getAttribute('rel') || '')
          .split(/\s+/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        const relSet = new Set(existingRel);
        relSet.add('noopener');
        relSet.add('noreferrer');
        el.setAttribute('rel', Array.from(relSet).join(' '));
      }
    }
  });

  return purifier;
}

export const QALAM_SANITIZE_CONFIG = {
  USE_PROFILES: { html: true, mathMl: true, svg: true },
  FORBID_TAGS: ['form', 'button', 'iframe', 'object', 'embed', 'use', 'style'],
  FORBID_ATTR: ['style'],
  ADD_TAGS: [
    'div', 'span', 'details', 'summary', 'kbd', 'input', 'sup', 'sub', 'mark', 'del', 'ins',
    'audio', 'source', 'figure', 'figcaption',
    'math', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'msubsup', 'mfrac',
    'mroot', 'msqrt', 'mtable', 'mtr', 'mtd', 'annotation', 'mspace', 'mover', 'munder',
    'munderover', 'mtext', 'mpadded', 'mphantom', 'svg', 'path', 'line',
  ],
  ADD_ATTR: [
    'target', 'rel', 'disabled', 'checked', 'type', 'dir', 'class', 'id', 'href', 'src',
    'alt', 'controls', 'download', 'start', 'data-wikilink', 'data-align', 'data-indent',
    'data-attachment-id', 'data-line', 'data-tex', 'data-density', 'data-table-width',
    'title', 'width', 'height',
    'aria-hidden', 'aria-label', 'xmlns', 'viewBox', 'd', 'encoding', 'mathvariant', 'display',
  ],
  ADD_DATA_URI_TAGS: ['img'],
  ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|data|blob|attachment):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
};

/**
 * Unified HTML sanitizer for all Markdown previews, WYSIWYG editor hydration,
 * paste handling, undo/redo snapshots, and public readers.
 */
export function sanitizeHtml(html: string): string {
  if (!html) return '';
  const purifier = ensureDOMPurifyHooks();
  if (typeof purifier?.sanitize === 'function') {
    return purifier.sanitize(html, QALAM_SANITIZE_CONFIG);
  }
  return html;
}

/**
 * Renders a LaTeX formula to accessible MathML + HTML using KaTeX.
 * Wraps with LTR direction to prevent RTL inversion in Arabic/Hebrew notes.
 */
export function renderKatex(formula: string, displayMode: boolean, isLight: boolean = false): string {
  const clean = (formula || '').trim();
  if (!clean) return '';
  try {
    const rendered = katex.renderToString(clean, {
      displayMode,
      throwOnError: false,
      output: 'htmlAndMathml',
      strict: false,
      trust: false,
    });
    const escapedTex = clean.replace(/"/g, '&quot;');
    if (displayMode) {
      return `<div dir="ltr" class="qalam-math-block my-3.5 p-3.5 overflow-x-auto text-center rounded-xl border ${
        isLight
          ? 'bg-blue-50/70 border-blue-200/80 text-slate-900 shadow-xs'
          : 'bg-blue-950/30 border-blue-800/50 text-slate-100 shadow-xs'
      }" data-tex="${escapedTex}">${rendered}</div>`;
    }
    return `<span dir="ltr" class="qalam-math-inline inline-block px-1 py-0.5 rounded ${
      isLight ? 'bg-blue-50/70 text-slate-900' : 'bg-blue-950/40 text-slate-100'
    }" data-tex="${escapedTex}">${rendered}</span>`;
  } catch (err: any) {
    const escaped = clean.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (displayMode) {
      return `<div dir="ltr" class="qalam-math-block font-mono p-2.5 my-2.5 rounded-lg border text-center text-xs text-rose-400 bg-rose-950/20 border-rose-800/40">$$\ ${escaped} \$$<div class="text-[10px] text-rose-500 mt-1">${err?.message || 'KaTeX Parse Error'}</div></div>`;
    }
    return `<code dir="ltr" class="qalam-math-inline px-1.5 py-0.5 rounded text-xs text-rose-400 bg-rose-950/20 border border-rose-800/40 font-mono">\\( ${escaped} \\)</code>`;
  }
}

/**
 * Converts ASCII emoticons and Slack/GitHub style emoji shortcodes to native Unicode emojis.
 * Preserves code fences and inline code verbatim.
 */
export function convertEmoticonsAndShortcodes(text: string): string {
  if (!text) return '';

  // Extract code blocks, math blocks, and inline code to preserve them verbatim
  const preserved: string[] = [];
  let tokenized = text.replace(/(```[\s\S]*?```|\$\$[\s\S]*?\$\$|`[^`\n]+`|\$[^\$\n]+?\$)/g, (match) => {
    preserved.push(match);
    return `%%QLM_CODE_${preserved.length - 1}%%`;
  });

  // Emoticon and shortcode replacements map
  const replacements: [RegExp, string][] = [
    // Standard smileys (must be preceded by start, space, or parenthesis, followed by end, space, or punctuation)
    [/(^|[\s(]):-?\)(?=[\s).,!?]|$)/g, '$1😊'],
    [/(^|[\s(]):-?D(?=[\s).,!?]|$)/g, '$1😃'],
    [/(^|[\s(]);-?\)(?=[\s).,!?]|$)/g, '$1😉'],
    [/(^|[\s(]):-?[pP](?=[\s).,!?]|$)/g, '$1😛'],
    [/(^|[\s(]):-?[oO](?=[\s).,!?]|$)/g, '$1😮'],
    [/(^|[\s(]):-?\((?=[\s).,!?]|$)/g, '$1🙁'],
    [/(^|[\s(]):'-\((?=[\s).,!?]|$)/g, '$1😢'],
    [/(^|[\s(]):-?\|(?=[\s).,!?]|$)/g, '$1😐'],
    [/(^|[\s(])<3(?=[\s).,!?]|$)/g, '$1❤️'],
    [/(^|[\s(])\(y\)(?=[\s).,!?]|$)/gi, '$1👍'],
    [/(^|[\s(])\(n\)(?=[\s).,!?]|$)/gi, '$1👎'],
    [/(^|[\s(])xD(?=[\s).,!?]|$)/g, '$1😆'],
    [/(^|[\s(])XD(?=[\s).,!?]|$)/g, '$1😆'],
    [/(^|[\s(])\^_\^(?=[\s).,!?]|$)/g, '$1😊'],
    [/(^|[\s(])T_T(?=[\s).,!?]|$)/g, '$1😭'],
    // Slack/GitHub style emoji shortcodes
    [/:rocket:/gi, '🚀'],
    [/:fire:/gi, '🔥'],
    [/:star:/gi, '⭐'],
    [/:star2:/gi, '🌟'],
    [/:bulb:/gi, '💡'],
    [/:memo:/gi, '📝'],
    [/:pencil2?:/gi, '✏️'],
    [/:folder:/gi, '📂'],
    [/:clock[0-9]*:/gi, '🕒'],
    [/:tag:/gi, '🏷️'],
    [/:warning:/gi, '⚠️'],
    [/:check:|:white_check_mark:/gi, '✅'],
    [/:x:|:cross_mark:/gi, '❌'],
    [/:link:/gi, '🔗'],
    [/:book:|:books:/gi, '📖'],
    [/:heart:/gi, '❤️'],
    [/:smile:/gi, '😊'],
    [/:grin:/gi, '😁'],
    [/:joy:/gi, '😂'],
    [/:rofl:/gi, '🤣'],
    [/:wink:/gi, '😉'],
    [/:thumbsup:|\:\+1\:/gi, '👍'],
    [/:thumbsdown:|\:\-1\:/gi, '👎'],
    [/:clap:/gi, '👏'],
    [/:party:|:tada:/gi, '🎉'],
    [/:sparkles:/gi, '✨'],
    [/:100:/gi, '💯'],
    [/:pin:/gi, '📌'],
    [/:key:/gi, '🔑'],
    [/:lock:/gi, '🔒'],
    [/:unlock:/gi, '🔓'],
    [/:bell:/gi, '🔔'],
    [/:gear:/gi, '⚙️'],
    [/:target:/gi, '🎯'],
    [/:trophy:/gi, '🏆'],
    [/:eyes:/gi, '👀'],
    [/:wave:/gi, '👋'],
    [/:pray:/gi, '🙏'],
  ];

  for (const [pattern, rep] of replacements) {
    tokenized = tokenized.replace(pattern, rep);
  }

  // Restore preserved code blocks verbatim
  tokenized = tokenized.replace(/%%QLM_CODE_(\d+)%%/g, (_m, idxStr) => {
    return preserved[parseInt(idxStr, 10)] || '';
  });

  return tokenized;
}



/**
 * Renders Markdown into HTML with [data-line] line markers for Bi-directional Sync Scrolling
 */
export function renderMarkdownWithLineNumbers(
  md: string,
  options?: 'dark' | 'light' | MarkdownOptions
): string {
  if (!md) return '';

  const lines = md.split('\n');
  const blocks: { startLine: number; lines: string[] }[] = [];
  let currentBlock: { startLine: number; lines: string[] } | null = null;
  let inFencedCode = false;
  let inMathBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const trimmed = line.trim();

    // Check code fence toggle ```
    if (trimmed.startsWith('```')) {
      if (!inFencedCode) {
        if (currentBlock) {
          blocks.push(currentBlock);
          currentBlock = null;
        }
        inFencedCode = true;
        currentBlock = { startLine: lineNum, lines: [line] };
        continue;
      } else {
        inFencedCode = false;
        currentBlock?.lines.push(line);
        if (currentBlock) blocks.push(currentBlock);
        currentBlock = null;
        continue;
      }
    }

    if (inFencedCode) {
      currentBlock?.lines.push(line);
      continue;
    }

    // Check math block toggle $$
    if (trimmed.startsWith('$$')) {
      if (!inMathBlock) {
        if (currentBlock) {
          blocks.push(currentBlock);
          currentBlock = null;
        }
        inMathBlock = true;
        currentBlock = { startLine: lineNum, lines: [line] };
        continue;
      } else {
        inMathBlock = false;
        currentBlock?.lines.push(line);
        if (currentBlock) blocks.push(currentBlock);
        currentBlock = null;
        continue;
      }
    }

    if (inMathBlock) {
      currentBlock?.lines.push(line);
      continue;
    }

    // Blank line ends current block
    if (!trimmed) {
      if (currentBlock) {
        blocks.push(currentBlock);
        currentBlock = null;
      }
      continue;
    }

    // Headings, HR, Table start, Blockquote start, List item start
    const isHeading = /^#{1,6}\s/.test(trimmed);
    const isHr = /^(?:---|\*\*\*|___)\s*$/.test(trimmed);
    const isTable = /^\|.+\|/.test(trimmed);
    const isBlockquote = /^>\s?/.test(trimmed);
    const isListItem = /^([-*+]|\d+\.)\s|^-\s*\[[ xX]\]\s/.test(trimmed);

    if (isHeading || isHr) {
      if (currentBlock) {
        blocks.push(currentBlock);
      }
      blocks.push({ startLine: lineNum, lines: [line] });
      currentBlock = null;
      continue;
    }

    if (isTable) {
      if (currentBlock && !currentBlock.lines[0].trim().startsWith('|')) {
        blocks.push(currentBlock);
        currentBlock = null;
      }
      if (!currentBlock) {
        currentBlock = { startLine: lineNum, lines: [line] };
      } else {
        currentBlock.lines.push(line);
      }
      continue;
    }

    if (isBlockquote) {
      if (currentBlock && !currentBlock.lines[0].trim().startsWith('>')) {
        blocks.push(currentBlock);
        currentBlock = null;
      }
      if (!currentBlock) {
        currentBlock = { startLine: lineNum, lines: [line] };
      } else {
        currentBlock.lines.push(line);
      }
      continue;
    }

    if (isListItem) {
      if (currentBlock && !/^([-*+]|\d+\.)\s|^-\s*\[[ xX]\]\s/.test(currentBlock.lines[0].trim())) {
        blocks.push(currentBlock);
        currentBlock = null;
      }
      if (!currentBlock) {
        currentBlock = { startLine: lineNum, lines: [line] };
      } else {
        currentBlock.lines.push(line);
      }
      continue;
    }

    // Standard paragraph or continued list/blockquote text
    if (!currentBlock) {
      currentBlock = { startLine: lineNum, lines: [line] };
    } else {
      currentBlock.lines.push(line);
    }
  }

  if (currentBlock) {
    blocks.push(currentBlock);
  }

  const baseOpts = typeof options === 'object' ? options : { theme: options };
  const renderedParts = blocks.map((b) => {
    const rawText = b.lines.join('\n');
    const blockHtml = markdownToHtml(rawText, {
      ...baseOpts,
      withLineNumbers: false,
    });
    if (!blockHtml.trim()) return '';

    // Inject data-line attribute into the opening tag of top-level element(s)
    return blockHtml.replace(
      /^<([a-zA-Z0-9\-]+)([^>]*)>/,
      `<$1 data-line="${b.startLine}"$2>`
    );
  });

  return renderedParts.filter(Boolean).join('\n');
}

export function markdownToHtml(
  md: string,
  options?: 'dark' | 'light' | MarkdownOptions
): string {
  if (!md) return '';

  const opts: MarkdownOptions =
    typeof options === 'string'
      ? { theme: options }
      : options || { theme: 'dark' };

  if (opts.withLineNumbers) {
    return renderMarkdownWithLineNumbers(md, { ...opts, withLineNumbers: false });
  }

  const theme: 'dark' | 'light' = opts.theme || 'dark';
  const rawHtml = parseMarkdownToRawHtml(md, { theme, direction: opts.direction });
  return sanitizeHtml(rawHtml);
}

/**
 * Converts basic HTML back to clean Markdown
 */
export function htmlToMarkdown(html: string, noteDirection: 'ltr' | 'rtl' = 'ltr'): string {
  if (!html) return '';

  const div = document.createElement('div');
  div.innerHTML = html;

  const blockTagSet = new Set([
    'div', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'blockquote', 'table', 'pre', 'hr', 'figure', 'details',
  ]);

  function traverse(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || '';
      const parentEl = node.parentElement;
      if (
        parentEl &&
        /^[ \t]*\n[ \t]*$/.test(text) &&
        !parentEl.closest('pre, code, p, span, li, blockquote, h1, h2, h3, h4, h5, h6')
      ) {
        const prevTag = (node.previousSibling as HTMLElement | null)?.tagName?.toLowerCase();
        const nextTag = (node.nextSibling as HTMLElement | null)?.tagName?.toLowerCase();
        if ((prevTag && blockTagSet.has(prevTag)) || (nextTag && blockTagSet.has(nextTag))) {
          return '';
        }
      }
      return text;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const children = Array.from(el.childNodes).map(traverse).join('');

    switch (tag) {
      case 'h1':
        return `\n# ${children.trim()}\n\n`;
      case 'h2':
        return `\n## ${children.trim()}\n\n`;
      case 'h3':
        return `\n### ${children.trim()}\n\n`;
      case 'h4':
        return `\n#### ${children.trim()}\n\n`;
      case 'h5':
        return `\n##### ${children.trim()}\n\n`;
      case 'h6':
        return `\n###### ${children.trim()}\n\n`;
      case 'strong':
      case 'b':
        return `**${children}**`;
      case 'em':
      case 'i':
        return `*${children}*`;
      case 'del':
      case 's':
      case 'strike':
        return `~~${children}~~`;
      case 'u':
      case 'ins':
        return `<u>${children}</u>`;
      case 'mark':
        return `==${children}==`;
      case 'sub':
        return `~${children}~`;
      case 'sup': {
        if (el.classList.contains('qalam-footnote-ref')) {
          const anchor = el.querySelector('a');
          const href = anchor?.getAttribute('href') || '';
          let fnId = '';
          if (href.startsWith('#fn-')) {
            fnId = href.slice('#fn-'.length).trim();
          }
          if (!fnId) {
            fnId = (el.textContent || '').replace(/^\[|\]$/g, '').trim();
          }
          return fnId ? `[^${fnId}]` : children;
        }
        return `^${children}^`;
      }
      case 'code':
        return el.parentElement?.tagName.toLowerCase() === 'pre' ? children : `\`${children}\``;
      case 'pre':
        return `\n\`\`\`\n${children.trim()}\n\`\`\`\n\n`;
      case 'blockquote': {
        const quotedLines = children
          .trim()
          .split('\n')
          .map((line) => (line.trim() ? `> ${line}` : '>'))
          .join('\n');
        return `\n${quotedLines}\n\n`;
      }
      case 'table': {
        const rows = Array.from(el.querySelectorAll('tr'));
        if (rows.length === 0) return children;
        let tableMd = '\n';
        rows.forEach((row, idx) => {
          const cellEls = Array.from(row.querySelectorAll('th, td'));
          const cells = cellEls.map((c) =>
            (c.textContent || '').trim().replace(/\|/g, '\\|')
          );
          tableMd += `| ${cells.join(' | ')} |\n`;
          if (idx === 0) {
            const separators = cellEls.map((c) => {
              const dataAlign = c.getAttribute('data-align')?.toLowerCase();
              const styleAlign = (c as HTMLElement).style?.textAlign?.toLowerCase();
              const resolvedAlign = dataAlign || styleAlign || '';
              if (resolvedAlign === 'center') return ':---:';
              if (resolvedAlign === 'right') return '---:';
              if (resolvedAlign === 'left') return ':---';
              return '---';
            });
            tableMd += `| ${separators.join(' | ')} |\n`;
          }
        });
        return `${tableMd}\n`;
      }
      case 'li': {
        let depth = 0;
        let ancestor = el.parentElement;
        while (ancestor && ancestor !== div) {
          if (ancestor.tagName.toLowerCase() === 'ul' || ancestor.tagName.toLowerCase() === 'ol') {
            depth++;
          }
          ancestor = ancestor.parentElement;
        }
        const indent = '  '.repeat(Math.max(0, depth - 1));

        const subListNodes: HTMLElement[] = [];
        const inlineNodes: Node[] = [];
        Array.from(el.childNodes).forEach((child) => {
          if (
            child.nodeType === Node.ELEMENT_NODE &&
            ['ul', 'ol'].includes((child as HTMLElement).tagName.toLowerCase())
          ) {
            subListNodes.push(child as HTMLElement);
          } else {
            inlineNodes.push(child);
          }
        });

        const inlineText = inlineNodes.map(traverse).join('').trim();
        const subListsText = subListNodes.map(traverse).join('');

        const isCheckbox = el.querySelector(':scope > input[type="checkbox"]');
        let itemHeader = '';
        if (isCheckbox) {
          const checked = (isCheckbox as HTMLInputElement).checked;
          const cleanText = inlineText.replace(/<input[^>]*>/, '').trim();
          itemHeader = `${indent}- [${checked ? 'x' : ' '}] ${cleanText}\n`;
        } else {
          const parentTag = el.parentElement?.tagName.toLowerCase();
          if (parentTag === 'ol') {
            const siblings = Array.from(el.parentElement?.children || []).filter(
              (s) => s.tagName.toLowerCase() === 'li'
            );
            const parentOl = el.parentElement as HTMLOListElement;
            const startVal = parseInt(parentOl?.getAttribute('start') || '1', 10) || 1;
            const index = siblings.indexOf(el) + startVal;
            const olType = parentOl?.getAttribute('type') || '';
            const listStyle = parentOl?.style?.listStyleType || '';

            if (olType === 'A' || listStyle.includes('upper-alpha')) {
              itemHeader = `${indent}${toAlpha(index, true)}. ${inlineText}\n`;
            } else if (olType === 'a' || listStyle.includes('lower-alpha')) {
              itemHeader = `${indent}${toAlpha(index, false)}. ${inlineText}\n`;
            } else if (olType === 'I' || listStyle.includes('upper-roman')) {
              itemHeader = `${indent}${toRoman(index, true)}. ${inlineText}\n`;
            } else if (olType === 'i' || listStyle.includes('lower-roman')) {
              itemHeader = `${indent}${toRoman(index, false)}. ${inlineText}\n`;
            } else {
              itemHeader = `${indent}${index > 0 ? index : 1}. ${inlineText}\n`;
            }
          } else {
            const parentUl = el.parentElement as HTMLUListElement;
            const listStyle = parentUl?.style?.listStyleType || '';
            const ulClass = parentUl?.className || '';
            let marker = '-';
            if (listStyle === 'circle' || ulClass.includes('list-[circle]')) marker = '○';
            else if (listStyle === 'square' || ulClass.includes('list-[square]')) marker = '■';
            else if (listStyle.includes("'") || listStyle.includes('"')) {
              const cleaned = listStyle.replace(/['"]/g, '').trim();
              if (cleaned) marker = cleaned;
            }
            itemHeader = `${indent}${marker} ${inlineText}\n`;
          }
        }

        return itemHeader + subListsText;
      }
      case 'ul':
      case 'ol': {
        if (el.parentElement?.tagName.toLowerCase() === 'li') {
          return children;
        }
        return `\n${children}\n`;
      }
      case 'details': {
        const summary = el.querySelector('summary')?.textContent || 'Details';
        const innerClone = el.cloneNode(true) as HTMLElement;
        const sumEl = innerClone.querySelector('summary');
        if (sumEl) sumEl.remove();
        return `\n\n<details><summary>${summary}</summary>\n\n${traverse(innerClone).trim()}\n\n</details>\n\n`;
      }
      case 'kbd':
        return `<kbd>${children.trim()}</kbd>`;
      case 'hr':
        return '\n---\n\n';
      case 'figure': {
        const img = el.querySelector('img');
        const alt = img?.getAttribute('alt') || 'image';
        const src = img?.getAttribute('src') || '';
        return `\n\n![${alt}](${src})\n\n`;
      }
      case 'audio': {
        const src = el.getAttribute('src') || '';
        return `\n\n<audio controls src="${src}"></audio>\n\n`;
      }
      case 'a': {
        const dataWiki = el.getAttribute('data-wikilink');
        const href = el.getAttribute('href') || '';
        if (dataWiki || href.startsWith('#wikilink-')) {
          const rawTarget = dataWiki || href.replace(/^#wikilink-/, '');
          const target = decodeURIComponent(rawTarget);
          const cleanText = children.replace(/^🔗\s*/, '').trim();
          if (cleanText && cleanText !== target) {
            return `[[${target}|${cleanText}]]`;
          }
          return `[[${target}]]`;
        }
        return `[${children}](${href})`;
      }
      case 'img':
        return `![${el.getAttribute('alt') || 'image'}](${el.getAttribute('src') || ''})`;
      case 'br':
        return '\n';
      case 'span': {
        if (el.classList.contains('qalam-math-block') || el.classList.contains('katex-display')) {
          const tex = el.getAttribute('data-tex') || el.querySelector('annotation')?.textContent || '';
          if (tex) return `\n$$\n${tex.trim()}\n$$\n\n`;
        }
        if (el.classList.contains('qalam-math-inline') || el.classList.contains('katex')) {
          const tex = el.getAttribute('data-tex') || el.querySelector('annotation')?.textContent || '';
          if (tex) return `$${tex}$`;
        }
        const dir = el.getAttribute('dir');
        if (dir) {
          return `<span dir="${dir}">${children}</span>`;
        }
        return children;
      }
      case 'font':
        return children;
      case 'div':
      case 'p': {
        if (el === div) {
          return children;
        }
        if (el.closest('li')) {
          return children.trim();
        }
        if (el.classList.contains('qalam-code-block')) {
          const preEl = el.querySelector('pre');
          const codeEl = preEl?.querySelector('code') || el.querySelector('code');
          const labelDiv = Array.from(el.children).find(
            (c) => c.tagName.toLowerCase() === 'div' && !c.querySelector('pre')
          );
          const rawLang = (labelDiv?.textContent || '').trim();
          const lang = rawLang && rawLang.toLowerCase() !== 'code' ? rawLang : '';
          const codeText = (codeEl?.textContent ?? preEl?.textContent ?? '').replace(/\n$/, '');
          return `\n\`\`\`${lang}\n${codeText}\n\`\`\`\n\n`;
        }
        const isCallout = el.classList.contains('qalam-callout');
        if (isCallout) {
          return `\n> ${children.trim()}\n\n`;
        }
        const isMathBlock = el.classList.contains('qalam-math-block');
        if (isMathBlock) {
          const tex =
            el.getAttribute('data-tex') ||
            el.querySelector('annotation')?.textContent ||
            (el.textContent || '').replace(/\$\$/g, '').trim();
          return `\n$$\n${tex.trim()}\n$$\n\n`;
        }
        const directCheckbox = el.querySelector(':scope > input[type="checkbox"]');
        if (directCheckbox) {
          const checked = (directCheckbox as HTMLInputElement).checked;
          const text = children.replace(/<input[^>]*>/, '').trim();
          const dataIndent = parseInt(el.getAttribute('data-indent') || '0', 10);
          const indent = '  '.repeat(Math.max(0, dataIndent));
          const prevIsTodo = Boolean(el.previousElementSibling?.querySelector(':scope > input[type="checkbox"]'));
          const nextIsTodo = Boolean(el.nextElementSibling?.querySelector(':scope > input[type="checkbox"]'));
          return `${prevIsTodo ? '' : '\n'}${indent}- [${checked ? 'x' : ' '}] ${text}${nextIsTodo ? '\n' : '\n\n'}`;
        }
        const isFootnoteDef = el.classList.contains('qalam-footnote-def') || el.id?.startsWith('fn-');
        if (isFootnoteDef && el.id) {
          const fnId = el.id.replace(/^fn-/, '');
          const cleanText = children.trim().replace(new RegExp(`^\\[${fnId}\\]`), '').trim();
          return `\n[^${fnId}]: ${cleanText}\n\n`;
        }
        const dir = el.getAttribute('dir')?.toLowerCase();
        const inheritedDir =
          el.parentElement?.closest('[dir="rtl"], [dir="ltr"]')?.getAttribute('dir')?.toLowerCase() ||
          noteDirection;
        if ((dir === 'ltr' || dir === 'rtl') && dir !== inheritedDir) {
          return `\n\n<div dir="${dir}">\n\n${children.trim()}\n\n</div>\n\n`;
        }
        return `\n${children.trim()}\n\n`;
      }
      default:
        return children;
    }
  }

  const result = traverse(div);
  return result.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Automatically wraps all <table> elements in a responsive, horizontally-scrollable
 * container (.qalam-table-wrapper) with smooth scrollbars to prevent clipping,
 * squishing, and overflow on mobile devices and narrow publisher viewers.
 */
export function wrapTablesWithScrollContainer(html: string): string {
  if (!html || !html.includes('<table')) return html;

  if (typeof document !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return html;

    const tables = Array.from(root.querySelectorAll('table'));
    tables.forEach((table) => {
      const parent = table.parentElement;
      if (
        parent &&
        (parent.classList.contains('qalam-table-wrapper') ||
          parent.classList.contains('overflow-x-auto'))
      ) {
        parent.classList.add('qalam-table-wrapper', 'custom-scrollbar', 'w-full', 'overflow-x-auto');
        return;
      }
      const wrapper = doc.createElement('div');
      wrapper.className =
        'qalam-table-wrapper my-4 w-full overflow-x-auto custom-scrollbar rounded-lg border border-slate-200 dark:border-slate-700/80 shadow-2xs';
      table.parentNode?.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    });

    return root.innerHTML;
  }

  // Fallback for SSR/node environments
  return html.replace(
    /(<table\b[^>]*>[\s\S]*?<\/table>)/gi,
    '<div class="qalam-table-wrapper my-4 w-full overflow-x-auto custom-scrollbar rounded-lg border border-slate-200 dark:border-slate-700/80 shadow-2xs">$1</div>'
  );
}

