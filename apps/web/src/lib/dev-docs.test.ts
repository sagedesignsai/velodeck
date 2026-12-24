import { describe, expect, it } from 'vitest';
import { developmentDocsDir, getDevelopmentDocs } from './dev-docs';

describe('development docs route data', () => {
  it('resolves the handbook from the web package and exposes reader routes', () => {
    expect(developmentDocsDir()).toMatch(/docs\/development$/);
    const catalog = getDevelopmentDocs();
    expect(catalog.pages.map((page) => page.href)).toEqual([
      '/docs',
      '/docs/architecture',
      '/docs/studio-session',
      '/docs/audio-and-stage',
      '/docs/ai-coproducer',
      '/docs/data-auth-and-api',
      '/docs/extending',
    ]);
    const diagrams = catalog.pages.reduce(
      (count, page) => count + page.blocks.filter((block) => block.type === 'mermaid').length,
      0,
    );
    expect(diagrams).toBeGreaterThan(0);
  });
});
