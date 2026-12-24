import { Lexer } from 'marked';
import type { DocBlock, DocHeading, DocInline, DocPage } from './types';

type MarkedToken = {
  type: string;
  text?: string;
  depth?: number;
  lang?: string;
  href?: string;
  ordered?: boolean;
  tokens?: MarkedToken[];
  items?: MarkedToken[];
  header?: MarkedToken[];
  rows?: MarkedToken[][];
};

const CHAPTER_ORDER = [
  'README.md',
  'architecture.md',
  'studio-session.md',
  'audio-and-stage.md',
  'ai-coproducer.md',
  'data-auth-and-api.md',
  'extending.md',
];

export function slugFromFilename(filename: string): string {
  const base = filename.replace(/\.md$/i, '');
  return base.toLowerCase() === 'readme' ? 'index' : base;
}

export function chapterOrder(filenames: string[]): string[] {
  const present = new Set(filenames);
  return [
    ...CHAPTER_ORDER.filter((name) => present.has(name)),
    ...filenames.filter((name) => !CHAPTER_ORDER.includes(name)).sort(),
  ];
}

export function plainText(nodes: DocInline[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'text' || node.type === 'code') return node.text;
      if (node.type === 'break') return ' ';
      return plainText(node.children);
    })
    .join('');
}

export function parseMarkdown(
  source: string,
  rewriteHref: (href: string) => string = (href) => href,
): DocBlock[] {
  const tokens = Lexer.lex(source, { gfm: true }) as MarkedToken[];
  const usedIds = new Map<string, number>();
  return blocksFrom(tokens, rewriteHref, usedIds);
}

export function pageFromMarkdown(input: {
  slug: string;
  filename: string;
  href: string;
  source: string;
  rewriteHref?: (href: string) => string;
}): DocPage {
  const blocks = parseMarkdown(input.source, input.rewriteHref);
  const headings = collectHeadings(blocks);
  const title = headings.find((heading) => heading.level === 1)?.text ?? input.filename;
  const description = firstParagraph(blocks);
  return {
    slug: input.slug,
    filename: input.filename,
    href: input.href,
    title,
    navTitle: input.slug === 'index' ? 'Overview' : title,
    description,
    blocks,
    headings: headings.filter((heading) => heading.level > 1 && heading.level <= 3),
  };
}

function blocksFrom(
  tokens: MarkedToken[] | undefined,
  rewriteHref: (href: string) => string,
  usedIds: Map<string, number>,
): DocBlock[] {
  if (!tokens) return [];
  const blocks: DocBlock[] = [];
  for (const token of tokens) {
    const block = blockFrom(token, rewriteHref, usedIds);
    if (block) blocks.push(block);
  }
  return blocks;
}

function blockFrom(
  token: MarkedToken,
  rewriteHref: (href: string) => string,
  usedIds: Map<string, number>,
): DocBlock | null {
  switch (token.type) {
    case 'space':
      return null;
    case 'heading': {
      const children = inlinesFrom(token.tokens, rewriteHref);
      const text = plainText(children) || token.text || 'section';
      return {
        type: 'heading',
        level: token.depth ?? 1,
        id: uniqueId(slugify(text), usedIds),
        children,
      };
    }
    case 'paragraph':
      return { type: 'paragraph', children: inlinesFrom(token.tokens, rewriteHref) };
    case 'text':
      return { type: 'paragraph', children: inlinesFrom(token.tokens ?? [token], rewriteHref) };
    case 'list':
      return {
        type: 'list',
        ordered: Boolean(token.ordered),
        items: (token.items ?? []).map((item) =>
          blocksFrom(item.tokens, rewriteHref, usedIds),
        ),
      };
    case 'table':
      return {
        type: 'table',
        header: (token.header ?? []).map((cell) => inlinesFrom(cell.tokens, rewriteHref)),
        rows: (token.rows ?? []).map((row) =>
          row.map((cell) => inlinesFrom(cell.tokens, rewriteHref)),
        ),
      };
    case 'code': {
      const language = (token.lang ?? '').trim().toLowerCase();
      const code = token.text ?? '';
      if (language === 'mermaid') return { type: 'mermaid', code };
      return { type: 'code', language, code };
    }
    case 'blockquote':
      return { type: 'quote', children: blocksFrom(token.tokens, rewriteHref, usedIds) };
    case 'hr':
      return { type: 'hr' };
    case 'html': {
      const text = (token.text ?? '').replace(/<[^>]+>/g, '').trim();
      return text ? { type: 'paragraph', children: [{ type: 'text', text }] } : null;
    }
    default:
      return null;
  }
}

function inlinesFrom(
  tokens: MarkedToken[] | undefined,
  rewriteHref: (href: string) => string,
): DocInline[] {
  if (!tokens) return [];
  const nodes: DocInline[] = [];
  for (const token of tokens) {
    switch (token.type) {
      case 'text':
      case 'escape':
        if (token.tokens?.length) {
          nodes.push(...inlinesFrom(token.tokens, rewriteHref));
        } else if (token.text) {
          nodes.push({ type: 'text', text: token.text });
        }
        break;
      case 'strong':
        nodes.push({ type: 'strong', children: inlinesFrom(token.tokens, rewriteHref) });
        break;
      case 'em':
        nodes.push({ type: 'em', children: inlinesFrom(token.tokens, rewriteHref) });
        break;
      case 'codespan':
        nodes.push({ type: 'code', text: token.text ?? '' });
        break;
      case 'link':
        nodes.push({
          type: 'link',
          href: rewriteHref(token.href ?? ''),
          children: token.tokens?.length
            ? inlinesFrom(token.tokens, rewriteHref)
            : [{ type: 'text', text: token.text ?? token.href ?? '' }],
        });
        break;
      case 'br':
        nodes.push({ type: 'break' });
        break;
      case 'del':
        nodes.push(...inlinesFrom(token.tokens, rewriteHref));
        break;
      default:
        if (token.tokens?.length) {
          nodes.push(...inlinesFrom(token.tokens, rewriteHref));
        } else if (token.text) {
          nodes.push({ type: 'text', text: token.text });
        }
    }
  }
  return nodes;
}

function collectHeadings(blocks: DocBlock[]): DocHeading[] {
  const headings: DocHeading[] = [];
  for (const block of blocks) {
    if (block.type === 'heading') {
      headings.push({
        id: block.id,
        level: block.level,
        text: plainText(block.children),
      });
    } else if (block.type === 'quote') {
      headings.push(...collectHeadings(block.children));
    } else if (block.type === 'list') {
      for (const item of block.items) headings.push(...collectHeadings(item));
    }
  }
  return headings;
}

function firstParagraph(blocks: DocBlock[]): string {
  for (const block of blocks) {
    if (block.type === 'paragraph') {
      const text = plainText(block.children).replace(/\s+/g, ' ').trim();
      if (text) return text.length > 180 ? `${text.slice(0, 177)}...` : text;
    }
  }
  return '';
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
  return slug || 'section';
}

function uniqueId(base: string, used: Map<string, number>): string {
  const count = used.get(base) ?? 0;
  used.set(base, count + 1);
  return count === 0 ? base : `${base}-${count + 1}`;
}
