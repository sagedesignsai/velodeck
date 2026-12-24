# apps/web/src/components/app-shell/

## Responsibility
Sidebar, topbar, page container, and the nav catalog for `(app)` routes.

## Design
`nav.ts` is the only nav source. `AppShell` reads the `sidebar_state` cookie via the layout.

## Flow
Layout → `AppShell` → sidebar and topbar → page children.

## Integration
Does not know about tracks or the audio engine.
