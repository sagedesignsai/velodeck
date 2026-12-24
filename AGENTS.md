# VeloDeck agent notes

## Boundaries that affect implementation

- The pnpm workspace is `apps/*` + `packages/*` (`services/midi-mcp` is separate). Root `dev`, `lint`, `typecheck`, and `build` scripts run through Turborepo; use `pnpm --filter @velodeck/web <script>` to target the web package. Shared packages include `@velodeck/shared`, `@velodeck/ui`, `@velodeck/ai-services`, `@velodeck/audio-engine`, and `@velodeck/docs`. The handbook renderer reads `docs/development` and is mounted at `/docs`.
- Backend endpoints belong in `apps/web/src/app/api/*` Route Handlers; do not add Server Actions. Resolve auth with `auth.api.getSession({ headers: req.headers })` so cookie and Bearer sessions work. Check project ownership before user-scoped operations; see `apps/web/AGENTS.md` for web-specific rules.
- MIDI generation for the web app is native TypeScript in `@velodeck/ai-services`. `services/midi-mcp` is a legacy standalone Python service and is not called by the app. `packages/shared/src/daw-mappings.json` is the canonical DAW mapping source; do not copy mappings into TypeScript or Python.
- Co-producer requests use the AI SDK `ToolLoopAgent` in `packages/ai-services/src/agent.ts`, wrapped by `apps/web/src/lib/agent.ts` and streamed from `apps/web/src/app/api/chat/route.ts`. The web app does not open an MCP client.
- Shared UI components are in `packages/ui/src/components/`; import via `@velodeck/ui/components/...`. This uses Base UI, so use its `render` composition API rather than Radix `asChild`. Use `@velodeck/ui/lib/utils` for `cn`.

## Commands

- Install JS dependencies with `pnpm install` (Node >=22, pnpm 12.x). Python service requires Python >=3.12 and `uv`; from `services/midi-mcp`, run `uv sync` then `uv run python src/server.py`.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` run workspace-wide. Web-focused checks are `pnpm --filter @velodeck/web lint`, `pnpm --filter @velodeck/web typecheck`, and `pnpm --filter @velodeck/web test`.
- **Testing the AI co-producer:** run `pnpm agent:run -- "<prompt>"` to exercise the real producer agent, tools, and Studio store headlessly (no browser, HTTP, auth, DB, or R2). Add `--approve` for approval-gated commands, repeated `--prompt` for multi-turn runs, `--state-in <state.json>` to resume saved Studio state, or `--json` for machine-readable events. See `docs/ai-agent-headless-harness.md` and `apps/web/src/lib/ai/headless-agent.test.ts` (deterministic mock-model tests).
- Database scripts are `pnpm db:generate` and `pnpm db:push` (both target `@velodeck/web`; push applies schema to the configured database). Review environment values in `.env.example` before running the app or database commands.

## Repository Map

A full codemap is available at `codemap.md` in the project root. The long-form
explanation of how the application works is `docs/development/README.md`.

Before working on any task, read `codemap.md` to understand:
- Project architecture and entry points
- Directory responsibilities and design patterns
- Data flow and integration points between modules

For deep work on a specific folder, also read that folder's `codemap.md`.
For behavior, trust `docs/development/` over this file when they disagree:
MIDI generation is native TypeScript in `@velodeck/ai-services`, not the
legacy Python service, and `@velodeck/web` has a `test` script.
