import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadDocCatalog, type DocCatalog } from '@velodeck/docs/load';

export function developmentDocsDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'docs/development'),
    path.resolve(process.cwd(), '../../docs/development'),
  ];
  const found = candidates.find((dir) => existsSync(path.join(dir, 'README.md')));
  if (!found) {
    throw new Error(
      `Could not find the development handbook. Looked in ${candidates.join(', ')}.`,
    );
  }
  return found;
}

export function getDevelopmentDocs(): DocCatalog {
  return loadDocCatalog(developmentDocsDir(), {
    hrefForSlug: (slug) => (slug === 'index' ? '/docs' : `/docs/${slug}`),
  });
}
