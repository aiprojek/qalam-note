/**
 * Qalam Note - Marked-based Markdown Parser & Renderer
 * Structured AST parsing with custom extensions for Qalam syntax:
 * wikilinks, highlights, sub/sup, footnotes, callouts, KaTeX math,
 * checklists, tables, and per-block RTL detection.
 */

import { Marked, type RendererObject, type TokenizerAndRendererExtension, type Tokens } from 'marked';
import katex from 'katex';
import { isBlockRTL } from './rtl';
import { getSyncAttachmentUrl } from './attachments';
import { parseListLineMarker } from './listStyles';

export interface MarkedParserOptions {
  theme?: 'dark' | 'light';
  direction?: 'ltr' | 'rtl';
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveAttachmentRef(url: string): string {
  if (!url.startsWith('attachment:')) return url;
  const id = url.replace('attachment:', '').trim();
  return getSyncAttachmentUrl(id) || url;
}

function stripTagsForDirection(htmlOrText: string): string {
  return htmlOrText.replace(/<[^>]+>/g, ' ').trim();
}

export function renderKatexMarkup(formula: string, displayMode: boolean, isLight: boolean = false): string {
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
    const escapedTex = escapeHtmlAttr(clean);
    if (displayMode) {
      return `<div dir="ltr" class="qalam-math-block direction-ltr my-3.5 p-3.5 overflow-x-auto text-center rounded-xl border ${
        isLight
          ? 'bg-blue-50/70 border-blue-200/80 text-slate-900 shadow-xs'
          : 'bg-blue-950/30 border-blue-800/50 text-slate-100 shadow-xs'
      }" data-tex="${escapedTex}">${rendered}</div>`;
    }
    return `<span dir="ltr" class="qalam-math-inline direction-ltr inline-block px-1 py-0.5 rounded ${
      isLight ? 'bg-blue-50/70 text-slate-900' : 'bg-blue-950/40 text-slate-100'
    }" data-tex="${escapedTex}">${rendered}</span>`;
  } catch (err: any) {
    const escaped = escapeHtmlText(clean);
    if (displayMode) {
      return `<div dir="ltr" class="qalam-math-block direction-ltr font-mono p-2.5 my-2.5 rounded-lg border text-center text-xs text-rose-400 bg-rose-950/20 border-rose-800/40">$$ ${escaped} $$<div class="text-[10px] text-rose-500 mt-1">${escapeHtmlText(err?.message || 'KaTeX Parse Error')}</div></div>`;
    }
    return `<code dir="ltr" class="qalam-math-inline direction-ltr px-1.5 py-0.5 rounded text-xs text-rose-400 bg-rose-950/20 border border-rose-800/40 font-mono">\\( ${escaped} \\)</code>`;
  }
}

export function preprocessEmoticonsAndShortcodes(text: string): string {
  if (!text) return '';

  const preserved: string[] = [];
  let tokenized = text.replace(/(```[\s\S]*?```|\$\$[\s\S]*?\$\$|`[^`\n]+`|\$[^\$\n]+?\$)/g, (match) => {
    preserved.push(match);
    return `%%QLM_CODE_${preserved.length - 1}%%`;
  });

  const replacements: [RegExp, string][] = [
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

  tokenized = tokenized.replace(/%%QLM_CODE_(\d+)%%/g, (_m, idxStr) => {
    return preserved[parseInt(idxStr, 10)] || '';
  });

  return tokenized;
}

interface ExtendedListItem {
  indent: number;
  ordered: boolean;
  typeAttr: string;
  markerSymbol: string;
  text: string;
  tokens: any[];
}

export function createQalamMarked(options?: MarkedParserOptions): Marked {
  const theme: 'dark' | 'light' = options?.theme === 'light' ? 'light' : 'dark';
  const isLight = theme === 'light';

  const marked = new Marked({
    gfm: true,
    breaks: true,
  });

  let activeDirectionalBlockDir: 'rtl' | 'ltr' | null = null;

  // 1. Math Block: $$ ... $$
  const mathBlockExt: TokenizerAndRendererExtension = {
    name: 'qalamMathBlock',
    level: 'block',
    start(src: string) {
      const m = src.match(/^ {0,3}\$\$/m);
      return m?.index;
    },
    tokenizer(src: string) {
      const match = src.match(/^ {0,3}\$\$([\s\S]+?)\$\$[ \t]*(?:\r?\n|$)/);
      if (!match) return undefined;
      return {
        type: 'qalamMathBlock',
        raw: match[0],
        formula: match[1],
      };
    },
    renderer(token: Tokens.Generic) {
      return `${renderKatexMarkup(token.formula || '', true, isLight)}\n`;
    },
  };

  // 2. Callouts / Admonitions: > [!NOTE|TIP|WARNING|IMPORTANT|CAUTION] title\n> body
  const calloutExt: TokenizerAndRendererExtension = {
    name: 'qalamCallout',
    level: 'block',
    start(src: string) {
      const m = src.match(/^ {0,3}>[ \t]*\[!(?:NOTE|TIP|WARNING|IMPORTANT|CAUTION)\]/im);
      return m?.index;
    },
    tokenizer(src: string) {
      const match = src.match(
        /^ {0,3}>[ \t]*\[!(NOTE|TIP|WARNING|IMPORTANT|CAUTION)\](?:[ \t]+([^\r\n]*))?(?:\r?\n(?: {0,3}>[^\r\n]*))*(?:\r?\n|$)/i
      );
      if (!match) return undefined;
      const lines = match[0].replace(/\r?\n$/, '').split(/\r?\n/);
      const bodyLines = lines.slice(1).map((line) => line.replace(/^ {0,3}> ?/, ''));
      const bodyText = bodyLines.join('\n').trim();
      const tokens = bodyText ? this.lexer.blockTokens(bodyText, []) : [];
      return {
        type: 'qalamCallout',
        raw: match[0],
        calloutType: match[1].toUpperCase(),
        title: (match[2] || '').trim(),
        tokens,
      };
    },
    renderer(token: Tokens.Generic) {
      const upper = String(token.calloutType || 'NOTE').toUpperCase();
      const customTitle = String(token.title || '').trim();
      let borderColor = isLight
        ? 'border-blue-600 bg-blue-50 text-blue-950'
        : 'border-blue-500 bg-blue-950/30 text-blue-300';
      let titleColor = isLight ? 'text-blue-700' : 'text-blue-400';
      let icon = 'ℹ️';
      let label = customTitle || 'Note';

      if (upper === 'TIP') {
        borderColor = isLight
          ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
          : 'border-emerald-500 bg-emerald-950/30 text-emerald-300';
        titleColor = isLight ? 'text-emerald-700' : 'text-emerald-400';
        icon = '💡';
        label = customTitle || 'Tip';
      } else if (upper === 'WARNING' || upper === 'CAUTION') {
        borderColor = isLight
          ? 'border-amber-600 bg-amber-50 text-amber-950'
          : 'border-amber-500 bg-amber-950/30 text-amber-300';
        titleColor = isLight ? 'text-amber-800' : 'text-amber-400';
        icon = '⚠️';
        label = customTitle || (upper === 'CAUTION' ? 'Caution' : 'Warning');
      } else if (upper === 'IMPORTANT') {
        borderColor = isLight
          ? 'border-purple-600 bg-purple-50 text-purple-950'
          : 'border-purple-500 bg-purple-950/30 text-purple-300';
        titleColor = isLight ? 'text-purple-700' : 'text-purple-400';
        icon = '📌';
        label = customTitle || 'Important';
      }

      const bodyHtml = token.tokens && token.tokens.length > 0 ? this.parser.parse(token.tokens) : '';
      return `<div class="qalam-callout my-3 p-3 rounded-lg border-l-4 ${borderColor}"><div class="flex items-center gap-1.5 font-bold text-xs uppercase tracking-wide mb-1 ${titleColor}"><span>${icon}</span><span>${escapeHtmlText(label)}</span></div>${bodyHtml}</div>\n`;
    },
  };

  // 3. Footnote definition: [^id]: definition text
  const footnoteDefExt: TokenizerAndRendererExtension = {
    name: 'qalamFootnoteDef',
    level: 'block',
    start(src: string) {
      const m = src.match(/^ {0,3}\[\^[a-zA-Z0-9_-]+\]:/m);
      return m?.index;
    },
    tokenizer(src: string) {
      const match = src.match(/^ {0,3}\[\^([a-zA-Z0-9_-]+)\]:[ \t]+([^\r\n]+(?:\r?\n(?: {2,4}|\t)[^\r\n]+)*)(?:\r?\n|$)/);
      if (!match) return undefined;
      const body = match[2].replace(/\r?\n(?: {2,4}|\t)/g, '\n').trim();
      return {
        type: 'qalamFootnoteDef',
        raw: match[0],
        fnId: match[1],
        tokens: this.lexer.inlineTokens(body, []),
      };
    },
    renderer(token: Tokens.Generic) {
      const id = escapeHtmlAttr(String(token.fnId || ''));
      const content = this.parser.parseInline(token.tokens || []);
      return isLight
        ? `<div id="fn-${id}" class="qalam-footnote-def text-xs text-slate-600 my-2 pt-2 border-t border-slate-300 font-sans"><span class="font-mono font-bold text-blue-700">[${id}]</span> ${content}</div>\n`
        : `<div id="fn-${id}" class="qalam-footnote-def text-xs text-slate-400 my-2 pt-2 border-t border-slate-700/60 font-sans"><span class="font-mono font-bold text-blue-400">[${id}]</span> ${content}</div>\n`;
    },
  };

  // 4. Directional container block: <div dir="rtl">...</div> or <div dir="ltr">...</div>
  const directionalBlockExt: TokenizerAndRendererExtension = {
    name: 'qalamDirectionalDiv',
    level: 'block',
    start(src: string) {
      const m = src.match(/^ {0,3}<div\s+dir=["'](?:rtl|ltr)["']/im);
      return m?.index;
    },
    tokenizer(src: string) {
      const match = src.match(
        /^ {0,3}<div\s+dir=["'](rtl|ltr)["'](?![^>]*class=["'][^"']*(?:qalam-code-block|qalam-math-block|qalam-callout|qalam-todo-item))[^>]*>([\s\S]*?)<\/div>[ \t]*(?:\r?\n|$)/i
      );
      if (!match) return undefined;
      const inner = match[2].trim();
      // Ensure there isn't an unmatched nested <div inside inner before closing </div>
      const nestedOpens = (inner.match(/<div\b/gi) || []).length;
      const nestedCloses = (inner.match(/<\/div>/gi) || []).length;
      if (nestedOpens !== nestedCloses) return undefined;

      return {
        type: 'qalamDirectionalDiv',
        raw: match[0],
        dir: match[1].toLowerCase() === 'rtl' ? 'rtl' : 'ltr',
        tokens: inner ? this.lexer.blockTokens(inner, []) : [],
      };
    },
    renderer(token: Tokens.Generic) {
      const dir = token.dir === 'rtl' ? 'rtl' : 'ltr';
      const isRtlBlock = dir === 'rtl';
      const prevDir = activeDirectionalBlockDir;
      activeDirectionalBlockDir = dir;
      const innerHtml = token.tokens && token.tokens.length > 0 ? this.parser.parse(token.tokens) : '';
      activeDirectionalBlockDir = prevDir;
      return `<div dir="${dir}" class="my-3 ${isRtlBlock ? 'text-right font-arabic direction-rtl' : 'text-left direction-ltr'}">\n${innerHtml.trim()}\n</div>\n`;
    },
  };

  // 5. Extended lists: Roman/Alpha ordered lists (I., II., A., a.) and special bullets (○, ■)
  const extendedListExt: TokenizerAndRendererExtension = {
    name: 'qalamExtendedList',
    level: 'block',
    start(src: string) {
      const m = src.match(/^[ \t]*(?:(?:[IVXLCDM]+|[A-Za-z])[\.\)]|[○■◆➔✔★—])[ \t]+/m);
      return m?.index;
    },
    tokenizer(src: string) {
      const lines = src.split(/\r?\n/);
      const items: ExtendedListItem[] = [];
      let consumedLines = 0;

      for (const line of lines) {
        if (!line.trim()) break;
        // Never steal standard markdown lists (-, *, +, 1.)
        if (/^[ \t]*(?:[-*+]|\d+[\.\)])[ \t]+/.test(line)) break;
        const parsed = parseListLineMarker(line);
        if (!parsed || parsed.type === 'todo' || parsed.styleId === 'decimal' || parsed.styleId === 'decimal-paren' || parsed.styleId === 'disc') {
          break;
        }
        const spaces = parsed.indent.replace(/\t/g, '  ').length;
        const level = Math.floor(spaces / 2);
        let typeAttr = 'disc';
        let ordered = true;
        if (parsed.styleId === 'upper-roman') typeAttr = 'I';
        else if (parsed.styleId === 'lower-roman') typeAttr = 'i';
        else if (parsed.styleId === 'upper-alpha') typeAttr = 'A';
        else if (parsed.styleId === 'lower-alpha' || parsed.styleId === 'lower-alpha-paren') typeAttr = 'a';
        else {
          ordered = false;
          typeAttr = parsed.marker.trim();
        }

        items.push({
          indent: level,
          ordered,
          typeAttr,
          markerSymbol: parsed.marker.trim(),
          text: parsed.text,
          tokens: this.lexer.inlineTokens(parsed.text, []),
        });
        consumedLines++;
      }

      if (items.length === 0) return undefined;
      const raw = lines.slice(0, consumedLines).join('\n') + (lines.length > consumedLines ? '\n' : '');
      return {
        type: 'qalamExtendedList',
        raw,
        items,
      };
    },
    renderer(token: Tokens.Generic) {
      const items: ExtendedListItem[] = token.items || [];
      const textColor = isLight ? 'text-slate-900' : 'text-slate-200';
      const out: string[] = [];
      const stack: { tag: 'ul' | 'ol'; level: number }[] = [];

      const closeDownTo = (targetLevel: number) => {
        while (stack.length > 0 && stack[stack.length - 1].level > targetLevel) {
          const top = stack.pop()!;
          out.push(`</li></${top.tag}>`);
        }
      };

      const openTagFor = (item: ExtendedListItem) => {
        if (item.ordered) {
          const typeClass =
            item.typeAttr === 'A'
              ? 'list-[upper-alpha]'
              : item.typeAttr === 'a'
              ? 'list-[lower-alpha]'
              : item.typeAttr === 'I'
              ? 'list-[upper-roman]'
              : 'list-[lower-roman]';
          return `ol type="${item.typeAttr}" class="${typeClass} pl-5 my-1.5 space-y-1"`;
        }
        const bulletClass =
          item.markerSymbol === '○'
            ? 'list-[circle]'
            : item.markerSymbol === '■'
            ? 'list-[square]'
            : 'list-disc';
        return `ul class="${bulletClass} pl-5 my-1.5 space-y-1"`;
      };

      for (const item of items) {
        const listTag: 'ul' | 'ol' = item.ordered ? 'ol' : 'ul';
        const inlineHtml = this.parser.parseInline(item.tokens || []);
        const isItemRtl = isBlockRTL(stripTagsForDirection(inlineHtml) || item.text);
        const dirAttr = isItemRtl ? ' dir="rtl"' : ' dir="ltr"';
        const alignClass = isItemRtl ? ' text-right font-arabic direction-rtl' : ' text-left direction-ltr';
        const tagBase = openTagFor(item);

        if (stack.length === 0) {
          stack.push({ tag: listTag, level: item.indent });
          out.push(`<${tagBase}><li${dirAttr} class="my-0.5 ${textColor}${alignClass}">${inlineHtml}`);
        } else {
          const current = stack[stack.length - 1];
          if (item.indent > current.level) {
            stack.push({ tag: listTag, level: item.indent });
            out.push(`<${tagBase}><li${dirAttr} class="my-0.5 ${textColor}${alignClass}">${inlineHtml}`);
          } else if (item.indent < current.level) {
            closeDownTo(item.indent);
            if (stack.length > 0 && stack[stack.length - 1].tag !== listTag) {
              const top = stack.pop()!;
              out.push(`</li></${top.tag}><${tagBase}>`);
              stack.push({ tag: listTag, level: item.indent });
            } else if (stack.length > 0) {
              out.push('</li>');
            } else {
              stack.push({ tag: listTag, level: item.indent });
              out.push(`<${tagBase}>`);
            }
            out.push(`<li${dirAttr} class="my-0.5 ${textColor}${alignClass}">${inlineHtml}`);
          } else {
            if (current.tag !== listTag) {
              stack.pop();
              out.push(`</li></${current.tag}><${tagBase}>`);
              stack.push({ tag: listTag, level: item.indent });
            } else {
              out.push('</li>');
            }
            out.push(`<li${dirAttr} class="my-0.5 ${textColor}${alignClass}">${inlineHtml}`);
          }
        }
      }

      closeDownTo(-1);
      return `${out.join('\n')}\n`;
    },
  };

  // Inline Extensions (Note: marked runs built-in codespan when src starts with `)
  // 1. WikiLinks: [[Target]] or [[Target|Alias]]
  const wikiLinkExt: TokenizerAndRendererExtension = {
    name: 'qalamWikiLink',
    level: 'inline',
    start(src: string) {
      const idx = src.indexOf('[[');
      return idx === -1 ? undefined : idx;
    },
    tokenizer(src: string) {
      const match = src.match(/^\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/);
      if (!match) return undefined;
      return {
        type: 'qalamWikiLink',
        raw: match[0],
        target: match[1].trim(),
        alias: (match[2] || match[1]).trim(),
      };
    },
    renderer(token: Tokens.Generic) {
      const targetTitle = String(token.target || '');
      const displayText = escapeHtmlText(String(token.alias || targetTitle));
      const encodedTarget = escapeHtmlAttr(encodeURIComponent(targetTitle));
      return isLight
        ? `<a href="#wikilink-${encodedTarget}" data-wikilink="${encodedTarget}" class="qalam-wikilink inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-800 underline decoration-blue-300 hover:decoration-blue-600 decoration-1 underline-offset-2 transition break-all overflow-wrap-anywhere"><span class="text-[11px] opacity-75">🔗</span><span>${displayText}</span></a>`
        : `<a href="#wikilink-${encodedTarget}" data-wikilink="${encodedTarget}" class="qalam-wikilink inline-flex items-center gap-1 font-semibold text-blue-400 hover:text-blue-300 underline decoration-blue-500/60 hover:decoration-blue-300 decoration-1 underline-offset-2 transition break-all overflow-wrap-anywhere"><span class="text-[11px] opacity-75">🔗</span><span>${displayText}</span></a>`;
    },
  };

  // 2. Footnote Reference: [^id] (not followed by :)
  const footnoteRefExt: TokenizerAndRendererExtension = {
    name: 'qalamFootnoteRef',
    level: 'inline',
    start(src: string) {
      const idx = src.indexOf('[^');
      return idx === -1 ? undefined : idx;
    },
    tokenizer(src: string) {
      const match = src.match(/^\[\^([a-zA-Z0-9_-]+)\](?!:)/);
      if (!match) return undefined;
      return {
        type: 'qalamFootnoteRef',
        raw: match[0],
        fnId: match[1],
      };
    },
    renderer(token: Tokens.Generic) {
      const id = escapeHtmlAttr(String(token.fnId || ''));
      return `<sup class="qalam-footnote-ref font-mono text-[11px]"><a href="#fn-${id}" class="text-blue-400 hover:underline">[${id}]</a></sup>`;
    },
  };

  // 3. Inline Display Math fallback ($$...$$ inside a paragraph) & Inline Math ($...$)
  const mathDisplayInlineExt: TokenizerAndRendererExtension = {
    name: 'qalamMathDisplayInline',
    level: 'inline',
    start(src: string) {
      const idx = src.indexOf('$$');
      return idx === -1 ? undefined : idx;
    },
    tokenizer(src: string) {
      const match = src.match(/^\$\$([\s\S]+?)\$\$/);
      if (!match) return undefined;
      return {
        type: 'qalamMathDisplayInline',
        raw: match[0],
        formula: match[1],
      };
    },
    renderer(token: Tokens.Generic) {
      return renderKatexMarkup(token.formula || '', true, isLight);
    },
  };

  const mathInlineExt: TokenizerAndRendererExtension = {
    name: 'qalamMathInline',
    level: 'inline',
    start(src: string) {
      const m = src.match(/\$(?!\$)(?!\s)/);
      return m?.index;
    },
    tokenizer(src: string) {
      const match = src.match(/^\$(?!\$)(?!\s)([^\$\n]*?[^\$\n\s]|[^\$\n\s])\$(?!\$)/);
      if (!match) return undefined;
      return {
        type: 'qalamMathInline',
        raw: match[0],
        formula: match[1],
      };
    },
    renderer(token: Tokens.Generic) {
      return renderKatexMarkup(token.formula || '', false, isLight);
    },
  };

  // 4. Highlight: ==text==
  const highlightExt: TokenizerAndRendererExtension = {
    name: 'qalamHighlight',
    level: 'inline',
    start(src: string) {
      const idx = src.indexOf('==');
      return idx === -1 ? undefined : idx;
    },
    tokenizer(src: string) {
      const match = src.match(/^==([^\n]+?)==/);
      if (!match) return undefined;
      return {
        type: 'qalamHighlight',
        raw: match[0],
        tokens: this.lexer.inlineTokens(match[1], []),
      };
    },
    renderer(token: Tokens.Generic) {
      const inner = this.parser.parseInline(token.tokens || []);
      return isLight
        ? `<mark class="bg-amber-200 text-amber-900 px-1 py-0.5 rounded font-medium">${inner}</mark>`
        : `<mark class="bg-amber-500/30 text-amber-200 px-1 py-0.5 rounded font-medium">${inner}</mark>`;
    },
  };

  // 5. Subscript ~text~ (single tilde; GFM handles ~~strike~~)
  const subscriptExt: TokenizerAndRendererExtension = {
    name: 'qalamSubscript',
    level: 'inline',
    start(src: string) {
      const m = src.match(/~(?!~)[a-zA-Z0-9_-]+~/);
      return m?.index;
    },
    tokenizer(src: string) {
      const match = src.match(/^~(?!~)([a-zA-Z0-9_-]+)~(?!~)/);
      if (!match) return undefined;
      return {
        type: 'qalamSubscript',
        raw: match[0],
        text: match[1],
      };
    },
    renderer(token: Tokens.Generic) {
      return `<sub>${escapeHtmlText(String(token.text || ''))}</sub>`;
    },
  };

  // 6. Superscript ^text^
  const superscriptExt: TokenizerAndRendererExtension = {
    name: 'qalamSuperscript',
    level: 'inline',
    start(src: string) {
      const m = src.match(/\^[a-zA-Z0-9_-]+\^/);
      return m?.index;
    },
    tokenizer(src: string) {
      const match = src.match(/^\^([a-zA-Z0-9_-]+)\^/);
      if (!match) return undefined;
      return {
        type: 'qalamSuperscript',
        raw: match[0],
        text: match[1],
      };
    },
    renderer(token: Tokens.Generic) {
      return `<sup>${escapeHtmlText(String(token.text || ''))}</sup>`;
    },
  };

  // Helper to render list item inline tokens cleanly without wrapping <p> inside <span>/<li>
  const renderTaskOrTightTokens = (parser: any, tokens: any[]): { inlineHtml: string; subListsHtml: string } => {
    const inlineParts: string[] = [];
    const subParts: string[] = [];
    for (const tk of tokens) {
      if (tk.type === 'list' || tk.type === 'qalamExtendedList') {
        subParts.push(parser.parse([tk]));
      } else if (tk.type === 'text' && Array.isArray(tk.tokens)) {
        inlineParts.push(parser.parseInline(tk.tokens));
      } else if (tk.type === 'paragraph' && Array.isArray(tk.tokens)) {
        inlineParts.push(parser.parseInline(tk.tokens));
      } else if (tk.type === 'checkbox') {
        // Rendered explicitly by our checklist renderer
      } else {
        inlineParts.push(parser.parse([tk]));
      }
    }
    return {
      inlineHtml: inlineParts.join('').trim(),
      subListsHtml: subParts.join(''),
    };
  };

  const renderTaskItemsRecursively = (parser: any, items: Tokens.ListItem[], level: number): string => {
    const out: string[] = [];
    for (const item of items) {
      const { inlineHtml, subListsHtml } = renderTaskOrTightTokens(parser, item.tokens || []);
      const isDone = Boolean(item.checked);
      const plain = stripTagsForDirection(inlineHtml) || item.text;
      const isItemRtl = isBlockRTL(plain);
      const dirAttr = isItemRtl ? ' dir="rtl"' : ' dir="ltr"';
      const flexDir = isItemRtl ? 'flex-row-reverse text-right font-arabic direction-rtl' : 'flex-row text-left direction-ltr';
      const textStyle = isDone
        ? (isLight ? 'line-through text-slate-500' : 'line-through text-slate-400')
        : (isLight ? 'text-slate-900 font-medium' : 'text-slate-200');
      const clampedLevel = Math.min(Math.max(0, level), 6);

      out.push(
        `<div${dirAttr} data-indent="${clampedLevel}" class="qalam-todo-item flex items-start gap-2.5 my-1.5 ${flexDir}"><input type="checkbox" ${isDone ? 'checked ' : ''}class="qalam-todo-checkbox mt-1 accent-blue-600 rounded cursor-pointer" /><span class="${textStyle}">${inlineHtml}</span></div>`
      );

      // Render nested task sublists inside item.tokens
      for (const tk of item.tokens || []) {
        if (tk.type === 'list') {
          const nestedList = tk as Tokens.List;
          if (nestedList.items.every((sub) => sub.task)) {
            out.push(renderTaskItemsRecursively(parser, nestedList.items, level + 1));
          } else {
            out.push(parser.parse([tk]));
          }
        }
      }
      if (subListsHtml && !item.tokens?.some((t) => t.type === 'list')) {
        out.push(subListsHtml);
      }
    }
    return out.join('\n');
  };

  const renderer: RendererObject = {
    code({ text, lang }) {
      const cleanLang = escapeHtmlText((lang || '').trim());
      const escaped = escapeHtmlText(text);
      return isLight
        ? `<div dir="ltr" class="qalam-code-block direction-ltr relative my-3 rounded-lg bg-slate-50 border border-slate-300 p-3.5 overflow-x-auto text-left"><div class="absolute right-2.5 top-1.5 text-[10px] text-slate-500 uppercase tracking-wider font-mono">${cleanLang || 'code'}</div><pre class="font-mono text-sm text-slate-900 whitespace-pre-wrap break-all overflow-wrap-anywhere"><code>${escaped}</code></pre></div>\n`
        : `<div dir="ltr" class="qalam-code-block direction-ltr relative my-3 rounded-lg bg-slate-900 border border-slate-800 p-3.5 overflow-x-auto text-left"><div class="absolute right-2.5 top-1.5 text-[10px] text-slate-400 uppercase tracking-wider font-mono">${cleanLang || 'code'}</div><pre class="font-mono text-sm text-emerald-400 whitespace-pre-wrap break-all overflow-wrap-anywhere"><code>${escaped}</code></pre></div>\n`;
    },

    codespan({ text }) {
      const escaped = escapeHtmlText(text);
      return isLight
        ? `<code dir="ltr" class="direction-ltr px-1.5 py-0.5 rounded bg-slate-100 text-rose-700 font-mono text-xs border border-slate-300 font-medium whitespace-pre-wrap break-all overflow-wrap-anywhere">${escaped}</code>`
        : `<code dir="ltr" class="direction-ltr px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-xs border border-slate-700/50 whitespace-pre-wrap break-all overflow-wrap-anywhere">${escaped}</code>`;
    },

    heading({ tokens, depth, text }) {
      const inner = this.parser.parseInline(tokens);
      const isHeadRtl = isBlockRTL(stripTagsForDirection(inner) || text);
      const dirAttr = isHeadRtl ? ' dir="rtl"' : ' dir="ltr"';
      const dirClass = isHeadRtl ? ' text-right font-arabic direction-rtl' : ' text-left direction-ltr';

      if (isLight) {
        switch (depth) {
          case 6:
            return `<h6${dirAttr} class="text-xs font-bold text-slate-700 mt-4 mb-1.5 uppercase tracking-wider${dirClass}">${inner}</h6>\n`;
          case 5:
            return `<h5${dirAttr} class="text-sm font-bold text-slate-800 mt-4 mb-2${dirClass}">${inner}</h5>\n`;
          case 4:
            return `<h4${dirAttr} class="text-base font-bold text-slate-900 mt-4 mb-2${dirClass}">${inner}</h4>\n`;
          case 3:
            return `<h3${dirAttr} class="text-lg font-bold text-slate-950 mt-5 mb-2.5${dirClass}">${inner}</h3>\n`;
          case 2:
            return `<h2${dirAttr} class="text-xl font-extrabold text-slate-950 mt-6 mb-3 pb-1 border-b border-slate-200${dirClass}">${inner}</h2>\n`;
          case 1:
          default:
            return `<h1${dirAttr} class="text-2xl font-black text-slate-950 mt-6 mb-4 pb-2 border-b border-slate-300${dirClass}">${inner}</h1>\n`;
        }
      }
      switch (depth) {
        case 6:
          return `<h6${dirAttr} class="text-xs font-bold text-slate-300 mt-4 mb-1.5 uppercase tracking-wider${dirClass}">${inner}</h6>\n`;
        case 5:
          return `<h5${dirAttr} class="text-sm font-bold text-slate-200 mt-4 mb-2${dirClass}">${inner}</h5>\n`;
        case 4:
          return `<h4${dirAttr} class="text-base font-semibold text-slate-200 mt-4 mb-2${dirClass}">${inner}</h4>\n`;
        case 3:
          return `<h3${dirAttr} class="text-lg font-semibold text-slate-100 mt-5 mb-2.5${dirClass}">${inner}</h3>\n`;
        case 2:
          return `<h2${dirAttr} class="text-xl font-bold text-white mt-6 mb-3 pb-1 border-b border-slate-800${dirClass}">${inner}</h2>\n`;
        case 1:
        default:
          return `<h1${dirAttr} class="text-2xl font-bold text-white mt-6 mb-4 pb-2 border-b border-slate-700${dirClass}">${inner}</h1>\n`;
      }
    },

    paragraph({ tokens, text }) {
      const inner = this.parser.parseInline(tokens);
      const trimmedInner = inner.trim();
      if (!trimmedInner) return '';
      // Avoid wrapping standalone block figures/math blocks inside <p>
      if (/^<(?:figure|div\b[^>]*class="[^"]*qalam-math-block)/i.test(trimmedInner) && !trimmedInner.includes('\n')) {
        return `${trimmedInner}\n`;
      }
      const isParagraphRtl =
        activeDirectionalBlockDir !== null
          ? activeDirectionalBlockDir === 'rtl'
          : isBlockRTL(stripTagsForDirection(inner) || text);
      const dirAttr =
        activeDirectionalBlockDir !== null
          ? ''
          : isParagraphRtl
          ? ' dir="rtl"'
          : ' dir="ltr"';
      const dirClass = isParagraphRtl ? ' text-right font-arabic direction-rtl' : ' text-left direction-ltr';
      return isLight
        ? `<p${dirAttr} class="my-2 leading-relaxed text-slate-900 font-normal${dirClass}">${inner}</p>\n`
        : `<p${dirAttr} class="my-2 leading-relaxed text-slate-200 font-normal${dirClass}">${inner}</p>\n`;
    },

    blockquote({ tokens, text }) {
      const body = this.parser.parse(tokens);
      const isQuoteRtl = isBlockRTL(stripTagsForDirection(body) || text);
      if (isQuoteRtl) {
        return isLight
          ? `<blockquote dir="rtl" class="direction-rtl border-r-4 border-l-0 border-blue-600 bg-blue-50/70 pr-4 pl-0 py-2 my-3 text-slate-800 italic rounded-l text-right font-arabic break-words overflow-wrap-anywhere">${body}</blockquote>\n`
          : `<blockquote dir="rtl" class="direction-rtl border-r-4 border-l-0 border-blue-500 bg-blue-950/20 pr-4 pl-0 py-2 my-3 text-slate-300 italic rounded-l text-right font-arabic break-words overflow-wrap-anywhere">${body}</blockquote>\n`;
      }
      return isLight
        ? `<blockquote dir="ltr" class="direction-ltr border-l-4 border-blue-600 bg-blue-50/70 pl-4 py-2 my-3 text-slate-800 italic rounded-r text-left break-words overflow-wrap-anywhere">${body}</blockquote>\n`
        : `<blockquote dir="ltr" class="direction-ltr border-l-4 border-blue-500 bg-blue-950/20 pl-4 py-2 my-3 text-slate-300 italic rounded-r text-left break-words overflow-wrap-anywhere">${body}</blockquote>\n`;
    },

    hr() {
      return isLight ? '<hr class="my-6 border-slate-300" />\n' : '<hr class="my-6 border-slate-700/80" />\n';
    },

    del({ tokens }) {
      const inner = this.parser.parseInline(tokens);
      return isLight ? `<del class="text-slate-500">${inner}</del>` : `<del class="text-slate-400">${inner}</del>`;
    },

    list({ ordered, start, items }) {
      if (!ordered && items.length > 0 && items.every((item) => item.task)) {
        return `${renderTaskItemsRecursively(this.parser, items, 0)}\n`;
      }

      const tag = ordered ? 'ol' : 'ul';
      const startAttr = ordered && start !== 1 && start !== '' ? ` start="${start}"` : '';
      const cls = ordered ? 'list-decimal pl-5 my-1.5 space-y-1' : 'list-disc pl-5 my-1.5 space-y-1';
      const body = items.map((item) => this.listitem(item)).join('\n');
      return `<${tag}${startAttr} class="${cls}">\n${body}\n</${tag}>\n`;
    },

    listitem(item: Tokens.ListItem) {
      const textColor = isLight ? 'text-slate-900' : 'text-slate-200';
      const { inlineHtml, subListsHtml } = renderTaskOrTightTokens(this.parser, item.tokens || []);
      const plain = stripTagsForDirection(inlineHtml) || item.text;
      const isItemRtl = isBlockRTL(plain);
      const dirAttr = isItemRtl ? ' dir="rtl"' : ' dir="ltr"';
      const alignClass = isItemRtl ? ' text-right font-arabic direction-rtl' : ' text-left direction-ltr';

      if (item.task) {
        const checkedAttr = item.checked ? 'checked ' : '';
        return `<li${dirAttr} class="qalam-todo-item flex items-start gap-2.5 my-1.5 ${textColor}${alignClass}"><input type="checkbox" ${checkedAttr}class="qalam-todo-checkbox mt-1 accent-blue-600 rounded cursor-pointer" /><span>${inlineHtml}</span>${subListsHtml}</li>`;
      }
      return `<li${dirAttr} class="my-0.5 ${textColor}${alignClass}">${inlineHtml}${subListsHtml}</li>`;
    },

    table({ header, rows }) {
      const renderCells = (cells: Tokens.TableCell[], isHeader: boolean) =>
        cells
          .map((cell) => {
            const inner = this.parser.parseInline(cell.tokens || []);
            const isCellRtl = isBlockRTL(stripTagsForDirection(inner) || cell.text);
            const colAlign = cell.align || null;
            const alignClass = colAlign
              ? `text-${colAlign}${isCellRtl ? ' font-arabic' : ''}`
              : isCellRtl
              ? 'text-right font-arabic'
              : 'text-left';
            const dataAlignAttr = colAlign ? ` data-align="${colAlign}"` : '';
            const dirAttr = isCellRtl ? 'dir="rtl"' : 'dir="ltr"';
            if (isHeader) {
              return `<th class="px-3 py-2 ${isLight ? 'bg-slate-100 text-slate-900 border-slate-300' : 'bg-slate-800 text-slate-200 border-slate-700'} ${alignClass} font-bold text-xs border" ${dirAttr}${dataAlignAttr}>${inner}</th>`;
            }
            return `<td class="px-3 py-2 border ${isLight ? 'border-slate-200 text-slate-800' : 'border-slate-700/70 text-slate-300'} text-xs ${alignClass}" ${dirAttr}${dataAlignAttr}>${inner}</td>`;
          })
          .join('');

      const thead = `<tr>${renderCells(header, true)}</tr>`;
      const tbody = rows.map((row) => `<tr>${renderCells(row, false)}</tr>`).join('');
      return `<div class="qalam-table-wrapper my-4 w-full overflow-x-auto custom-scrollbar rounded-lg border ${
        isLight ? 'border-slate-300' : 'border-slate-700/80'
      } shadow-2xs"><table class="w-full border-collapse ${
        isLight ? 'border-slate-300' : 'border-slate-700'
      } text-sm"><thead>${thead}</thead><tbody>${tbody}</tbody></table></div>\n`;
    },

    link({ href, title, tokens, text }) {
      const inner = tokens && tokens.length > 0 ? this.parser.parseInline(tokens) : escapeHtmlText(text);
      const rawHref = href || '';
      if (rawHref.startsWith('attachment:')) {
        const id = rawHref.replace('attachment:', '').trim();
        const resolved = resolveAttachmentRef(rawHref);
        const cleanName = escapeHtmlAttr((text || '').replace(/[^\w\s.-]/g, '').trim() || 'attachment');
        return isLight
          ? `<a href="${escapeHtmlAttr(resolved)}" download="${cleanName}" data-attachment-id="${escapeHtmlAttr(id)}" class="inline-flex items-center gap-1.5 px-2.5 py-1 my-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium text-xs border border-blue-200 shadow-2xs transition"><span class="opacity-75">📎</span><span>${inner}</span></a>`
          : `<a href="${escapeHtmlAttr(resolved)}" download="${cleanName}" data-attachment-id="${escapeHtmlAttr(id)}" class="inline-flex items-center gap-1.5 px-2.5 py-1 my-1 rounded-md bg-blue-950/40 hover:bg-blue-900/60 text-blue-300 font-medium text-xs border border-blue-800/60 shadow-2xs transition"><span class="opacity-75">📎</span><span>${inner}</span></a>`;
      }
      const titleAttr = title ? ` title="${escapeHtmlAttr(title)}"` : '';
      return isLight
        ? `<a href="${escapeHtmlAttr(rawHref)}"${titleAttr} target="_blank" rel="noopener noreferrer" class="text-blue-600 hover:text-blue-700 font-medium underline underline-offset-2 transition break-all overflow-wrap-anywhere">${inner}</a>`
        : `<a href="${escapeHtmlAttr(rawHref)}"${titleAttr} target="_blank" rel="noopener noreferrer" class="text-blue-400 hover:text-blue-300 underline underline-offset-2 transition break-all overflow-wrap-anywhere">${inner}</a>`;
    },

    image({ href, title, text }) {
      const rawHref = href || '';
      const resolvedUrl = resolveAttachmentRef(rawHref);
      const alt = text || '';
      const isAltRtl = isBlockRTL(alt);
      const alignClass = isAltRtl ? ' text-right font-arabic' : ' text-left';
      const titleAttr = title ? ` title="${escapeHtmlAttr(title)}"` : '';
      const escapedAlt = escapeHtmlAttr(alt);
      const escapedSrc = escapeHtmlAttr(resolvedUrl);
      return isLight
        ? `<figure class="my-3"><img src="${escapedSrc}" alt="${escapedAlt}"${titleAttr} class="max-w-full rounded-md border border-slate-200 shadow-sm" /><figcaption class="text-xs text-slate-600 mt-1 italic${alignClass}">${escapeHtmlText(alt)}</figcaption></figure>`
        : `<figure class="my-3"><img src="${escapedSrc}" alt="${escapedAlt}"${titleAttr} class="max-w-full rounded-md border border-slate-700 shadow-md" /><figcaption class="text-xs text-slate-400 mt-1 italic${alignClass}">${escapeHtmlText(alt)}</figcaption></figure>`;
    },

    html({ text }) {
      let out = text;
      // Resolve attachment: URLs in raw <img src> or <audio src>
      out = out.replace(/(src|href)=["'](attachment:[a-zA-Z0-9_-]+)["']/gi, (_m, attr, ref) => {
        const resolved = resolveAttachmentRef(ref);
        return `${attr}="${escapeHtmlAttr(resolved)}"`;
      });
      // Apply Qalam classes to <ins>, <kbd>, <details>, <summary>, <span dir>, <div dir>
      out = out.replace(/<ins>/gi, '<u class="underline underline-offset-2">').replace(/<\/ins>/gi, '</u>');
      out = out.replace(
        /<kbd>/gi,
        isLight
          ? '<kbd class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-xs border border-slate-300 shadow-xs">'
          : '<kbd class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-xs border border-slate-600 shadow-xs">'
      );
      out = out.replace(
        /<details>/gi,
        isLight
          ? '<details class="my-3 p-3 bg-slate-50 rounded-lg border border-slate-300 text-slate-900 cursor-pointer">'
          : '<details class="my-3 p-3 bg-slate-900/60 rounded-lg border border-slate-800 text-slate-200 cursor-pointer">'
      );
      out = out.replace(
        /<summary>/gi,
        isLight
          ? '<summary class="font-semibold text-blue-700 hover:text-blue-800 select-none cursor-pointer outline-none mb-2">'
          : '<summary class="font-semibold text-blue-400 hover:text-blue-300 select-none cursor-pointer outline-none mb-2">'
      );
      out = out.replace(/<span\s+dir=["'](rtl|ltr)["'][^>]*>/gi, (_m, dir) => {
        const isRtlSpan = dir.toLowerCase() === 'rtl';
        return `<span dir="${dir.toLowerCase()}" class="${isRtlSpan ? 'text-right font-arabic direction-rtl' : 'text-left direction-ltr'}">`;
      });
      return out;
    },
  };

  marked.use({
    extensions: [
      mathBlockExt,
      calloutExt,
      footnoteDefExt,
      directionalBlockExt,
      extendedListExt,
      wikiLinkExt,
      footnoteRefExt,
      mathDisplayInlineExt,
      mathInlineExt,
      highlightExt,
      subscriptExt,
      superscriptExt,
    ],
    renderer,
  });

  return marked;
}

export function parseMarkdownToRawHtml(md: string, options?: MarkedParserOptions): string {
  if (!md) return '';
  const preprocessed = preprocessEmoticonsAndShortcodes(md);
  const marked = createQalamMarked(options);
  return marked.parse(preprocessed) as string;
}
