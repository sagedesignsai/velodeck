# apps/

## Responsibility
Application hosts. Today this is only the Next.js app.

## Design
`apps/web` is the product. A Tauri shell is planned and is not in this tree.

## Flow
`pnpm dev` runs the web package through Turborepo.

## Integration
See [apps/web/codemap.md](web/codemap.md) and [docs/development/architecture.md](../docs/development/architecture.md).
