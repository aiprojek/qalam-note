// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { markdownToHtml, sanitizeHtml } from './markdown';

describe('HTML sanitization & XSS hardening', () => {
  it('strips dangerous HTML payloads, forms, non-checkbox inputs, inline styles, and unsafe URI schemes', () => {
    const payloads = [
      '<img src=x onerror=alert(1)>',
      '<form action="https://evil.example"><input type="password"></form>',
      '<div style="position:fixed;inset:0">overlay</div>',
      '[a](javascript:alert(1))',
      '[a](data:text/html;base64,PHNjcmlwdD4=)',
      '[a](blob:https://evil.example/id)',
      '<iframe src="https://evil.example"></iframe><object data="x"></object><embed src="x"><style>body{display:none}</style><button>click</button>',
    ].join('\n\n');

    const html = markdownToHtml(payloads, { theme: 'dark', direction: 'ltr' });
    const lower = html.toLowerCase();

    expect(lower).not.toContain('<form');
    expect(lower).not.toContain('type="password"');
    expect(lower).not.toContain('<button');
    expect(lower).not.toContain('<iframe');
    expect(lower).not.toContain('<object');
    expect(lower).not.toContain('<embed');
    expect(lower).not.toContain('<style');
    expect(lower).not.toContain('style="position:fixed');
    expect(lower).not.toContain('href="javascript:');
    expect(lower).not.toContain('href="data:');
    expect(lower).not.toContain('href="blob:');
    expect(lower).not.toContain('onerror=');
    expect(lower).not.toContain('<script');
  });

  it('still renders checklists, safe external images, data:image/* img src, and enforces rel="noopener noreferrer"', () => {
    const md = [
      '- [ ] x',
      '',
      '![a](https://example.com/a.png)',
      '',
      '[b](https://example.com)',
    ].join('\n');

    const html = markdownToHtml(md, { theme: 'light', direction: 'ltr' });
    const container = document.createElement('div');
    container.innerHTML = html;

    const checkbox = container.querySelector('input[type="checkbox"]');
    expect(checkbox).not.toBeNull();

    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe('https://example.com/a.png');

    const anchor = container.querySelector('a[target="_blank"]');
    expect(anchor).not.toBeNull();
    const rel = (anchor?.getAttribute('rel') || '').split(/\s+/);
    expect(rel).toContain('noopener');
    expect(rel).toContain('noreferrer');

    const imgDataHtml = sanitizeHtml('<img src="data:image/png;base64,iVBORw0KGgo=" alt="ok" /><img src="data:text/html;base64,PHNjcmlwdD4=" alt="bad" />');
    expect(imgDataHtml).toContain('data:image/png;base64,iVBORw0KGgo=');
    expect(imgDataHtml).not.toContain('data:text/html');
  });

  it('blocks malicious style="position:fixed" even if wrapped in .katex, while keeping legitimate KaTeX layout styles', () => {
    const spoofed = sanitizeHtml('<span class="katex" style="position:fixed;inset:0">spoof</span>');
    expect(spoofed).not.toContain('position:fixed');

    const mathHtml = markdownToHtml('Rumus $\\frac{a}{b}$ selesai.', { theme: 'dark', direction: 'ltr' });
    expect(mathHtml).toContain('class="katex"');
    expect(mathHtml).toContain('data-tex="\\frac{a}{b}"');
  });
});

describe('Marked AST parser Qalam extensions & edge cases', () => {
  it('never runs markdown or custom extensions inside fenced code blocks or inline code', () => {
    const md = [
      '```bash',
      '# komentar',
      'echo $HOME',
      'a*b*c',
      '==highlight==',
      '[[Wiki]]',
      '[^1]',
      '```',
      '',
      'Inline: `a*b*c`, `# komentar`, `$HOME`, `==x==`, `[[y]]`, `[^1]`.',
    ].join('\n');

    const html = markdownToHtml(md, { theme: 'dark', direction: 'ltr' });
    const container = document.createElement('div');
    container.innerHTML = html;

    const preCode = container.querySelector('.qalam-code-block pre code');
    expect(preCode?.textContent).toContain('# komentar');
    expect(preCode?.textContent).toContain('echo $HOME');
    expect(preCode?.textContent).toContain('a*b*c');
    expect(preCode?.textContent).toContain('==highlight==');
    expect(preCode?.textContent).toContain('[[Wiki]]');
    expect(container.querySelector('.qalam-code-block mark')).toBeNull();
    expect(container.querySelector('.qalam-code-block .qalam-wikilink')).toBeNull();
    expect(container.querySelector('.qalam-code-block h1')).toBeNull();

    const inlineCodes = Array.from(container.querySelectorAll('p code')).map((c) => c.textContent);
    expect(inlineCodes).toEqual(['a*b*c', '# komentar', '$HOME', '==x==', '[[y]]', '[^1]']);
  });

  it('correctly parses links containing balanced parentheses', () => {
    const html = markdownToHtml('[w](https://en.wikipedia.org/wiki/Foo_(bar))', { theme: 'dark' });
    const container = document.createElement('div');
    container.innerHTML = html;
    const link = container.querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://en.wikipedia.org/wiki/Foo_(bar)');
    expect(link?.textContent).toBe('w');
  });

  it('combines multi-line blockquotes into a single <blockquote> and properly closes callout containers', () => {
    const md = [
      '> Baris kutipan pertama',
      '> Baris kutipan kedua',
      '',
      '> [!NOTE] Catatan Penting',
      '> Isi baris satu',
      '> Isi baris dua',
      '',
      'Paragraf sesudah callout.',
    ].join('\n');

    const html = markdownToHtml(md, { theme: 'light' });
    const container = document.createElement('div');
    container.innerHTML = html;

    const blockquotes = container.querySelectorAll('blockquote');
    expect(blockquotes.length).toBe(1);
    expect(blockquotes[0].textContent).toContain('Baris kutipan pertama');
    expect(blockquotes[0].textContent).toContain('Baris kutipan kedua');

    const callout = container.querySelector('.qalam-callout');
    expect(callout).not.toBeNull();
    expect(callout?.textContent).toContain('Catatan Penting');
    expect(callout?.textContent).toContain('Isi baris satu');
    expect(callout?.textContent).not.toContain('Paragraf sesudah callout.');

    const paragraphs = Array.from(container.querySelectorAll(':scope > p'));
    expect(paragraphs.some((p) => p.textContent?.includes('Paragraf sesudah callout.'))).toBe(true);
  });

  it('supports highlights, sub/sup, footnotes, wikilinks, and RTL detection per block', () => {
    const md = [
      '==Sorotan== H~2~O x^2^ [[Catatan Target|Alias]] ref[^1].',
      '',
      'مرحبا بالعالم',
      '',
      '[^1]: Penjelasan catatan kaki.',
    ].join('\n');

    const html = markdownToHtml(md, { theme: 'dark' });
    const container = document.createElement('div');
    container.innerHTML = html;

    expect(container.querySelector('mark')?.textContent).toBe('Sorotan');
    expect(container.querySelector('sub')?.textContent).toBe('2');
    expect(container.querySelector('sup:not(.qalam-footnote-ref)')?.textContent).toBe('2');
    expect(container.querySelector('a.qalam-wikilink')?.getAttribute('data-wikilink')).toBe('Catatan%20Target');
    expect(container.querySelector('sup.qalam-footnote-ref a')?.getAttribute('href')).toBe('#fn-1');
    expect(container.querySelector('#fn-1.qalam-footnote-def')?.textContent).toContain('Penjelasan catatan kaki.');

    const rtlP = Array.from(container.querySelectorAll('p')).find((p) => p.textContent?.includes('مرحبا'));
    expect(rtlP?.getAttribute('dir')).toBe('rtl');
  });
});
