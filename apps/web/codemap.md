# apps/web/

## Responsibility
Next.js 16 App Router host: pages, Route Handlers, studio UI, auth, Drizzle, and R2.

## Design
Route Handlers only. Session via `auth.api.getSession({ headers })`. Musical contracts come from `@velodeck/shared`. The live session is Zustand, not React context.

## Flow
`next dev` serves the UI and `/api/*`. `transpilePackages` compiles the workspace packages from source.

## Integration
Depends on every `@velodeck/*` package. Does not call `services/midi-mcp`. Handbook: [docs/development/README.md](../../docs/development/README.md).
