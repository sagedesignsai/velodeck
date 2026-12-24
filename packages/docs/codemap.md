# packages/docs/

## Responsibility
Workspace package that turns a directory of Markdown into a readable handbook, including Mermaid diagrams.

## Design
`load.ts` is the Node catalog loader. `parse.ts` is the GFM block model. `DocsReader.tsx` is the React reader and stays free of Next.js so the web app can pass its own link component. Diagrams render in `MermaidBlock.tsx` on the client.

## Flow
Web route reads `docs/development` → `loadDocCatalog` → `DocsReader` at `/docs` and `/docs/[slug]`.

## Integration
Consumed by `@velodeck/web`. Source files stay in `docs/development`; this package does not copy them.
