# `@velodeck/web` — Agent Guidelines

- **Route Handlers only:** Place all API endpoints under `src/app/api/*`. Never use Server Actions.
- **Auth:** Use `auth.api.getSession({ headers: req.headers })` from `@/lib/auth`. Supports both cookies (Web/PWA) and `Authorization: Bearer` (Tauri).
- **Database:** Schema lives in `src/db/schema.ts`. Foreign keys to `projects.id` use `onDelete: 'cascade'`.
- **UI & Components:**
  - Add new Shadcn components via `pnpm dlx shadcn@latest add <name> -c apps/web` (the alias automatically writes them into `packages/ui/src/components/`).
  - Compose chat interfaces with `@velodeck/ui/components/message-scroller`, `message`, `bubble`, `trace`, `attachment`, and `marker`.
  - Use Tabler icons (`@tabler/icons-react`) for UI components per `components.json`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
