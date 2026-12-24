import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chapterOrder, pageFromMarkdown, slugFromFilename } from './parse';
import type { DocCatalog } from './types';

export type { DocCatalog, DocPage } from './types';

export type LoadDocCatalogOptions = {
  /** App route for a page slug. Defaults to `/docs` and `/docs/:slug`. */
  hrefForSlug?: (slug: string) => string;
};

/**
 * Read a directory of Markdown files into a catalog the reader can render.
 * Relative `.md` links are rewritten to catalog routes when the target file
 * is in the same directory. Links outside the directory are left unchanged.
 */
export function loadDocCatalog(
  directory: string,
  options: LoadDocCatalogOptions = {},
): DocCatalog {
  const hrefForSlug =
    options.hrefForSlug ??
    ((slug: string) => (slug === 'index' ? '/docs' : `/docs/${slug}`));
  const filenames = readdirSync(directory).filter((name) => name.endsWith('.md'));
  const ordered = chapterOrder(filenames);
  const known = new Set(ordered.map(slugFromFilename));

  return {
    pages: ordered.map((filename) => {
      const source = readFileSync(path.join(directory, filename), 'utf8');
      const slug = slugFromFilename(filename);
      return pageFromMarkdown({
        slug,
        filename,
        href: hrefForSlug(slug),
        source,
        rewriteHref: (href) => rewriteDocHref(href, known, hrefForSlug),
      });
    }),
  };
}

export function rewriteDocHref(
  href: string,
  knownSlugs: Set<string>,
  hrefForSlug: (slug: string) => string,
): string {
  const hashAt = href.indexOf('#');
  const pathPart = hashAt >= 0 ? href.slice(0, hashAt) : href;
  const hash = hashAt >= 0 ? href.slice(hashAt) : '';
  if (!pathPart || /^[a-z][a-z0-9+.-]*:/i.test(pathPart)) return href;
  if (!pathPart.endsWith('.md')) return href;
  const base = path.posix.basename(pathPart).replace(/\.md$/i, '');
  const slug = base.toLowerCase() === 'readme' ? 'index' : base;
  if (!knownSlugs.has(slug)) return href;
  return `${hrefForSlug(slug)}${hash}`;
}
