# VeloDeck agent notes

## Boundaries that affect implementation

- The pnpm workspace is `apps/*` + `packages/*` (`services/midi-mcp` is separate). Root `dev`, `lint`, `typecheck`, and `build` scripts run through Turborepo; use `pnpm --filter @velodeck/web <script>` to target the web package. Shared packages include `@velodeck/shared`, `@velodeck/ui`, `@velodeck/ai-services`, and `@velodeck/audio-engine`.
- Backend endpoints belong in `apps/web/src/app/api/*` Route Handlers; do not add Server Actions. Resolve auth with `auth.api.getSession({ headers: req.headers })` so cookie and Bearer sessions work. Check project ownership before user-scoped operations; see `apps/web/AGENTS.md` for web-specific rules.
- Keep `services/midi-mcp` stateless: Python handles deterministic music theory/MIDI generation, while web Route Handlers own database and object-storage writes. `packages/shared/src/daw-mappings.json` is the canonical DAW mapping source; do not copy mappings into TypeScript or Python.
- For MCP-backed AI requests, follow the existing AI SDK patterns in `apps/web/src/app/api/chat/route.ts` and `apps/web/src/lib/agent.ts`; close MCP clients on completion and error paths.
- Shared UI components are in `packages/ui/src/components/`; import via `@velodeck/ui/components/...`. This uses Base UI, so use its `render` composition API rather than Radix `asChild`. Use `@velodeck/ui/lib/utils` for `cn`.

## Commands

- Install JS dependencies with `pnpm install` (Node >=22, pnpm 12.x). Python service requires Python >=3.12 and `uv`; from `services/midi-mcp`, run `uv sync` then `uv run python src/server.py`.
- `pnpm lint`, `pnpm typecheck`, and `pnpm build` run workspace-wide. The web package has no test script; its focused checks are `pnpm --filter @velodeck/web lint` and `pnpm --filter @velodeck/web typecheck`.
- Database scripts are `pnpm db:generate` and `pnpm db:push` (both target `@velodeck/web`; push applies schema to the configured database). Review environment values in `.env.example` before running the app or database commands.
