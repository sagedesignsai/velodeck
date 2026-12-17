# `@velodeck/web` — Agent Guidelines

- **Route Handlers only:** Place all API endpoints under `src/app/api/*`. Never use Server Actions.
- **Auth:** Use `auth.api.getSession({ headers: req.headers })` from `@/lib/auth`. Supports both cookies (Web/PWA) and `Authorization: Bearer` (Tauri).
- **Database:** Schema lives in `src/db/schema.ts`. Foreign keys to `projects.id` use `onDelete: 'cascade'`.
- **UI & Components:**
  - Add new Shadcn components via `pnpm dlx shadcn@latest add <name> -c apps/web` (the alias automatically writes them into `packages/ui/src/components/`).
  - Compose chat interfaces with `@velodeck/ui/components/message-scroller`, `message`, `bubble`, `trace`, `attachment`, and `marker`.
  - Use Tabler icons (`@tabler/icons-react`) for UI components per `components.json`.
