# packages/docs/src/

## Responsibility
Parser, filesystem loader, reader, and diagram component for `@velodeck/docs`.

## Design
Markdown becomes a JSON block tree before React sees it. Mermaid fences are their own block type, not code blocks. Relative `.md` links rewrite only when the target is in the loaded directory.

## Flow
`loadDocCatalog` orders the known handbook chapters, then `DocsReader` paints the rail, article, and heading index.

## Integration
Tests in `catalog.test.ts` load the real `docs/development` files and assert every mermaid fence survives.
