import type { ReactNode } from 'react';

export type DocInline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: DocInline[] }
  | { type: 'em'; children: DocInline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: DocInline[] }
  | { type: 'break' };

export type DocBlock =
  | { type: 'heading'; level: number; id: string; children: DocInline[] }
  | { type: 'paragraph'; children: DocInline[] }
  | { type: 'list'; ordered: boolean; items: DocBlock[][] }
  | { type: 'table'; header: DocInline[][]; rows: DocInline[][][] }
  | { type: 'code'; language: string; code: string }
  | { type: 'mermaid'; code: string }
  | { type: 'quote'; children: DocBlock[] }
  | { type: 'hr' };

export type DocHeading = {
  id: string;
  level: number;
  text: string;
};

export type DocPage = {
  slug: string;
  filename: string;
  href: string;
  title: string;
  navTitle: string;
  description: string;
  blocks: DocBlock[];
  headings: DocHeading[];
};

export type DocCatalog = {
  pages: DocPage[];
};

export type DocsLinkProps = {
  href: string;
  className?: string;
  children: ReactNode;
  'aria-current'?: 'page';
};
