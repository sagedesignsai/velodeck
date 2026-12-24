# apps/web/src/

## Responsibility
All web application source: App Router, components, hooks, lib, db, and the studio store.

## Design
`app/` is routing. `components/studio` is the product UI. `stores/use-studio-store.ts` is the live musical document. `lib/` is server-capable helpers used by routes.

## Flow
Pages mount `StudioWorkspace`. The workspace hydrates the store and renders a lens. Routes persist or stream.

## Integration
[docs/development/architecture.md](../../../docs/development/architecture.md).
