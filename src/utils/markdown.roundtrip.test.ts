// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { markdownToHtml, htmlToMarkdown } from './markdown';

function normalizeSpaces(s: string): string {
  return s
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

describe('Markdown <-> HTML WYSIWYG roundtrip', () => {
  it('BUG A: preserves heading + checklist without prefixing the entire document with "- [ ] "', () => {
    const rawHtml = '<h1>Judul</h1><ul><li><input type="checkbox"> tugas</li></ul>';
    expect(htmlToMarkdown(rawHtml)).toBe('# Judul\n\n- [ ] tugas');

    const md = ['# Judul', '', '- [ ] tugas pertama', '- [x] tugas selesai'].join('\n');
    const html = markdownToHtml(md, { theme: 'dark', direction: 'ltr' });
    const roundtrip = htmlToMarkdown(html, 'ltr');
    expect(normalizeSpaces(roundtrip)).toBe(normalizeSpaces(md));
  });

  it('BUG B: does not wrap plain paragraphs in <div dir="ltr"> when direction matches noteDirection', () => {
    const md = ['Paragraf pertama polos.', '', 'Paragraf kedua polos.'].join('\n');
    const html = markdownToHtml(md, { theme: 'light', direction: 'ltr' });
    const roundtrip = htmlToMarkdown(html, 'ltr');
    expect(roundtrip).not.toContain('<div dir="ltr">');
    expect(normalizeSpaces(roundtrip)).toBe(normalizeSpaces(md));

    // When element direction differs from noteDirection, preserve explicit <div dir>
    const mixedMd = ['<div dir="rtl">', '', 'مرحبا بكم', '', '</div>'].join('\n');
    const mixedHtml = markdownToHtml(mixedMd, { theme: 'light', direction: 'ltr' });
    const mixedRoundtrip = htmlToMarkdown(mixedHtml, 'ltr');
    expect(normalizeSpaces(mixedRoundtrip)).toBe(normalizeSpaces(mixedMd));
  });

  it('BUG C (code block): preserves qalam-code-block class and python language fence without leaking label text', () => {
    const md = ['```python', 'def sapa(nama):', '    return f"Halo {nama}"', '```'].join('\n');
    const html = markdownToHtml(md, { theme: 'dark', direction: 'ltr' });
    expect(html).toContain('qalam-code-block');
    const roundtrip = htmlToMarkdown(html, 'ltr');
    expect(normalizeSpaces(roundtrip)).toBe(normalizeSpaces(md));
  });

  it('BUG C (display math): preserves qalam-math-block class and round-trips to $$...$$ block', () => {
    const md = ['$$', '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', '$$'].join('\n');
    const html = markdownToHtml(md, { theme: 'dark', direction: 'ltr' });
    expect(html).toContain('qalam-math-block');
    const roundtrip = htmlToMarkdown(html, 'ltr');
    expect(normalizeSpaces(roundtrip)).toBe(normalizeSpaces(md));
  });

  it('BUG D: converts sup.qalam-footnote-ref back to [^id] cleanly', () => {
    const md = ['Kalimat dengan catatan kaki[^1].', '', '[^1]: Sumber referensi utama.'].join('\n');
    const html = markdownToHtml(md, { theme: 'light', direction: 'ltr' });
    expect(html).toContain('qalam-footnote-ref');
    const roundtrip = htmlToMarkdown(html, 'ltr');
    expect(roundtrip).not.toContain('^[[');
    expect(normalizeSpaces(roundtrip)).toBe(normalizeSpaces(md));
  });

  it('BUG E (empty cells & alignment): preserves empty table cells and applies separator alignment to th/td', () => {
    const md = [
      '| Kolom A | Kolom B | Kolom C |',
      '| --- | --- | --- |',
      '| isi 1 |  | isi 3 |',
      '|  | tengah |  |',
    ].join('\n');
    const html = markdownToHtml(md, { theme: 'dark', direction: 'ltr' });
    const container = document.createElement('div');
    container.innerHTML = html;
    const rows = container.querySelectorAll('tr');
    expect(rows[1].querySelectorAll('td').length).toBe(3);
    expect(rows[2].querySelectorAll('td').length).toBe(3);

    const roundtrip = htmlToMarkdown(html, 'ltr');
    expect(normalizeSpaces(roundtrip)).toBe(normalizeSpaces(md));

    // Alignment test (:--, :-:, --:)
    const alignedMd = [
      '| Kiri | Tengah | Kanan |',
      '| :--- | :---: | ---: |',
      '| a | b | c |',
    ].join('\n');
    const alignedHtml = markdownToHtml(alignedMd, { theme: 'light', direction: 'ltr' });
    const alignContainer = document.createElement('div');
    alignContainer.innerHTML = alignedHtml;
    const ths = alignContainer.querySelectorAll('th');
    const tds = alignContainer.querySelectorAll('td');
    expect(ths[0].getAttribute('data-align')).toBe('left');
    expect(ths[1].getAttribute('data-align')).toBe('center');
    expect(ths[2].getAttribute('data-align')).toBe('right');
    expect(ths[0].classList.contains('text-left')).toBe(true);
    expect(ths[1].classList.contains('text-center')).toBe(true);
    expect(ths[2].classList.contains('text-right')).toBe(true);
    expect(tds[0].getAttribute('data-align')).toBe('left');
    expect(tds[1].getAttribute('data-align')).toBe('center');
    expect(tds[2].getAttribute('data-align')).toBe('right');
    expect(normalizeSpaces(htmlToMarkdown(alignedHtml, 'ltr'))).toBe(normalizeSpaces(alignedMd));
  });

  it('BUG E (escaped pipes): respects \\| inside table cells during markdown <-> html roundtrip', () => {
    const md = [
      '| Operasi | Ekspresi |',
      '| --- | --- |',
      '| Bitwise OR | a \\| b |',
    ].join('\n');
    const html = markdownToHtml(md, { theme: 'dark', direction: 'ltr' });
    const container = document.createElement('div');
    container.innerHTML = html;
    const tds = container.querySelectorAll('td');
    expect(tds.length).toBe(2);
    expect(tds[1].textContent).toBe('a | b');

    const roundtrip = htmlToMarkdown(html, 'ltr');
    expect(normalizeSpaces(roundtrip)).toBe(normalizeSpaces(md));
  });
});
