import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadDocCatalog } from './load';
import { parseMarkdown, plainText } from './parse';

const packageDir = path.dirname(fileURLToPath(import.meta.url));
const handbookDir = path.resolve(packageDir, '../../../docs/development');

describe('parseMarkdown', () => {
  it('keeps mermaid fences out of code blocks and rewrites chapter links', () => {
    const blocks = parseMarkdown(
      [
        '# Architecture',
        '',
        'See [the session](./studio-session.md#save-and-reopen).',
        '',
        '```mermaid',
        'flowchart LR',
        '  A --> B',
        '```',
        '',
        '| Chapter | Job |',
        '| --- | --- |',
        '| Audio | Playback |',
      ].join('\n'),
      (href) => (href.startsWith('./studio-session.md') ? `/docs/studio-session${href.slice('./studio-session.md'.length)}` : href),
    );

    const heading = blocks.find((block) => block.type === 'heading');
    expect(heading).toMatchObject({ type: 'heading', id: 'architecture' });
    const paragraph = blocks.find((block) => block.type === 'paragraph');
    expect(paragraph?.type).toBe('paragraph');
    if (paragraph?.type === 'paragraph') {
      const link = paragraph.children.find((node) => node.type === 'link');
      expect(link).toMatchObject({
        type: 'link',
        href: '/docs/studio-session#save-and-reopen',
      });
    }
    expect(blocks.some((block) => block.type === 'mermaid' && block.code.includes('flowchart LR'))).toBe(true);
    expect(blocks.some((block) => block.type === 'code')).toBe(false);
    const table = blocks.find((block) => block.type === 'table');
    expect(table?.type).toBe('table');
    if (table?.type === 'table') {
      expect(plainText(table.header[0] ?? [])).toBe('Chapter');
      expect(plainText(table.rows[0]?.[1] ?? [])).toBe('Playback');
    }
  });
});

describe('loadDocCatalog', () => {
  it('loads the development handbook and preserves every mermaid fence', () => {
    const catalog = loadDocCatalog(handbookDir);
    expect(catalog.pages.map((page) => page.slug)).toEqual([
      'index',
      'architecture',
      'studio-session',
      'audio-and-stage',
      'ai-coproducer',
      'data-auth-and-api',
      'extending',
    ]);

    const overview = catalog.pages[0];
    expect(overview?.href).toBe('/docs');
    const architectureLink = overview?.blocks
      .flatMap((block) => (block.type === 'table' ? block.rows.flat() : []))
      .find((cell) => cell.some((node) => node.type === 'link' && node.href === '/docs/architecture'));
    expect(architectureLink).toBeTruthy();

    for (const filename of readdirSync(handbookDir).filter((name) => name.endsWith('.md'))) {
      const source = readFileSync(path.join(handbookDir, filename), 'utf8');
      const fenceCount = source.match(/```mermaid/g)?.length ?? 0;
      const page = catalog.pages.find((item) => item.filename === filename);
      const rendered = page?.blocks.filter((block) => block.type === 'mermaid').length ?? 0;
      expect(rendered, filename).toBe(fenceCount);
    }
  });
});
