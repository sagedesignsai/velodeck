# apps/web/src/app/

## Responsibility
App Router pages, layouts, global CSS, PWA manifest, and Route Handlers.

## Design
`(app)` gets `AppShell`. `(auth)` is sign-in and sign-up. Studio and marketing routes are full-bleed and sit outside the shell. There is no `middleware.ts`.

## Flow
`/` is marketing. `/sandbox` and `/studio/[projectId]` mount `StudioWorkspace`. `/api/*` is the backend.

## Integration
Navigation items live in `components/app-shell/nav.ts`, not in the layout.
