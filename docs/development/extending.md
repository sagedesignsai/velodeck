# Extending the app

This chapter is the change checklist. The earlier chapters explain why
each step exists.

```mermaid
flowchart TD
  shape[Change the Zod schema in shared]
  hear{Must it be heard?}
  engine[Update audio-engine and the worklet if that path is live]
  see{Must it be seen?}
  canvas[Update Pixi and the legacy canvas]
  agent{Must the co-producer do it?}
  command[Typed command, browser execute, verified ack]
  keep{Must it survive reload?}
  save[Session schema and the save mapper]

  shape --> hear
  hear -->|yes| engine --> see
  hear -->|no| see
  see -->|yes| canvas --> agent
  see -->|no| agent
  agent -->|yes| command --> keep
  agent -->|no| keep
  keep -->|yes| save
```

## Handbook reader

The in-app reader is `@velodeck/docs`. It does not own the Markdown. `loadDocCatalog` reads a directory, `DocsReader` paints it, and `apps/web/src/app/(app)/docs` mounts that at `/docs`. Add a chapter by adding a `.md` file under `docs/development` and, if it should appear in a fixed place, its filename in `chapterOrder` inside `packages/docs/src/parse.ts`. Mermaid fences render in the browser. Do not copy the handbook into the package.

## Local loop

Requirements: Node `>= 22`, pnpm `12.x` (the repo pins `pnpm@12.21.0`).
Python and `uv` are only for hacking on `services/midi-mcp`.

```bash
pnpm install
cp .env.example apps/web/.env.local
# fill DATABASE_URL, BETTER_AUTH_SECRET, and one model provider
pnpm db:push          # applies schema; not a dry run
pnpm dev              # turbo run dev → next dev
```

Checks:

```bash
pnpm typecheck
pnpm test
pnpm --filter @velodeck/web lint
pnpm --filter @velodeck/web typecheck
pnpm --filter @velodeck/ai-services skills:build   # after skill markdown edits
```

Turbo tasks (`turbo.json`): `build` depends on `^build` and emits
`.next/**` (except cache) and `dist/**`. `dev` is persistent and uncached.
`test` depends on `^typecheck`. There is no root ESLint config that
replaces package scripts; web lint is `eslint .` inside `apps/web`.

UI components are Base UI, not Radix. Compose with the `render` prop, not
`asChild`. Class merging is `cn` from `@velodeck/ui/lib/utils`. Icons in
product UI are Tabler (`@tabler/icons-react`). Add a shadcn component with
`pnpm dlx shadcn@latest add <name> -c apps/web`; the alias writes into
`packages/ui/src/components/`. Chat UI should reuse `message-scroller`,
`message`, `bubble`, `trace`, `attachment`, and `marker`.

Fonts are loaded in `apps/web/src/app/layout.tsx`: Space Grotesk (display),
IBM Plex Sans (UI), JetBrains Mono (meters and BPM). Track colors stay the
semantic tokens in `BRANDING.md`.

## Add a studio command

1. Add a variant to `StudioCommandSchema` and to `STUDIO_COMMAND_ACTIONS`
   in `packages/shared/src/schemas/studio-agent.ts`.
2. If it can destroy or broadly rewrite, add the approval rule in
   `studioCommandRequiresApproval`, not only in the panel. The executor
   must also refuse when `approvalGranted` is missing.
3. Require an expected-target field whenever the command names an existing
   object (name, beat position, note count, patch, effect, bus, zone,
   pad MIDI note, checkpoint label). Compare it in
   `executeStudioCommand` before writing.
4. Implement the mutation as a store action if the UI should be able to
   do the same thing. The executor should call that action, not duplicate
   the music logic.
5. Return a `StudioCommandResult` that `StudioCommandResultSchema` accepts.
   Include created ids when a follow-up command will need them.
6. Extend `createStudioSnapshot` if the model cannot see the new state.
7. Mention the action in the `apply_studio_command` tool description in
   `packages/ai-services/src/agent.ts`. The model will not discover a
   schema variant that the description hides.
8. Add a case to `apps/web/src/lib/ai/studio-commands.test.ts` for the
   applied state, the stale-target block, and the approval block if any.
9. If the change must survive reload, confirm `handleSaveProject` already
   sends the field. If it does not, extend `StudioTrackStateSchema` and
   the save mapper together.

Do not add the command as a server-side `execute`. Client tools without
`execute` are how the AI SDK waits for `addToolOutput`.

## Add a sound or effect

1. Extend the Zod patch or `TrackEffectSchema` in `@velodeck/shared`.
2. Voice it in `@velodeck/audio-engine` for both the live scheduler and
   `renderTrackOffline` / `renderProjectOffline`.
3. If the worklet path has its own DSP, update
   `apps/web/public/worklets/velodeck-engine.js` and
   `worklet-protocol.ts`.
4. Add rack controls in the faceplate or effects panel. Graphs belong in
   `packages/studio-stage/src/rack` if both themes need them.
5. Give the agent a focused command (`update_track_effect` already carries
   a full `TrackEffect`) rather than a free-form patch blob outside Zod.
6. Keep built-in presets in `packages/shared/src/presets/`. Do not copy
   `sound-library/local` into the catalog.

## Add an API route

1. Create `apps/web/src/app/api/<name>/route.ts`. Export `GET` / `POST` /
   `PATCH` / `DELETE`. No Server Actions.
2. Resolve the session from request headers.
3. Parse the body with Zod from `@velodeck/shared` if the shape is shared,
   or a local schema if it is transport-only (see `SaveStudioSchema`).
4. Check ownership before any user-scoped read or write. Missing rows are
   404.
5. Writes to project children use `onDelete: 'cascade'` from `projects.id`.
6. Do not call Python, and do not open a long-lived client you fail to
   close. The current AI route does not open MCP clients; if you add an
   external client, close it on both success and error.

## Add a page

Shell pages go in `apps/web/src/app/(app)/` and get `AppShell`. Add the
nav item in `apps/web/src/components/app-shell/nav.ts` only. Studio routes
stay outside the shell, full viewport, and mount `StudioWorkspace` rather
than a second store.

## Add an agent skill

1. Add `packages/ai-services/src/skills/<name>/SKILL.md` with `name` and
   `description` frontmatter. The description is what the catalog prompt
   uses to decide whether to load it.
2. Optional references go in `references/` and must be returned by
   `load_skill` as ids. Do not paste long references into the system
   prompt.
3. Run `pnpm --filter @velodeck/ai-services skills:build` so
   `src/generated/skills.ts` updates.
4. If the skill implies a new musical structure, encode it as a
   `StyleProfile` and a `styleProfile` id. Do not rely on the model to
   improvise the groove the skill promised.

## Package boundary cheats

- `@velodeck/shared` must not import React, Next, Drizzle, or `ai`.
- `@velodeck/audio-engine` may import `@velodeck/shared` only.
- `@velodeck/studio-stage` may import `@velodeck/shared` and `pixi.js`.
  It must not import the Zustand store.
- `@velodeck/ai-services` may import `@velodeck/shared` and AI SDK
  packages. Persistence is a port (`ProducerAgentContext`), implemented
  in the web app.
- `@velodeck/ui` must not import studio types.
- DAW channel maps stay in `packages/shared/src/daw-mappings.json`. Do not
  copy them into TypeScript tables or into the Python service.

## Tests that already pin the risky seams

| File | Pins |
| --- | --- |
| `packages/shared/src/schemas/studio-agent.test.ts` | Command schema, approval classification, snapshot bounds. |
| `apps/web/src/lib/ai/studio-commands.test.ts` | Executor: applied, missing target, approval, receipts. |
| `apps/web/src/lib/ai/studio-commands-phase6.test.ts` | Later command coverage. |
| `apps/web/src/lib/ai/sessions.test.ts` | Reconciliation rejects forged or mismatched tool outputs. |
| `apps/web/src/lib/ai/project-context.test.ts` | Ownership, live-snapshot precedence, guest continuation. |
| `packages/ai-services/src/services/midi.test.ts` | Native MIDI generation. |
| `packages/ai-services/src/services/style-composer.test.ts` | Profile beats and evidence. |
| `packages/audio-engine/src/*.test.ts` | Scheduler, drums, sampler, effects, sends, export. |

A command or exporter change that does not touch the matching test is
probably unpinned. Add the case next to the existing ones rather than a
new harness.

## Known incomplete surfaces

- `apps/web` has no `apps/tauri`. HUD and `allowTauriHud` are reservations.
- Pricing has no checkout. Tiers other than `free` and `guest` are not
  reachable unless a row's `usage_ledger.tier` is written by hand.
- WAV and MIDI download from the studio do not enforce
  `allowWavStemExport` or `midiExportsPerMonth`. Those limits are pricing
  copy plus an unused artifact-URL check.
- Cross-project preset libraries are described in `SOUND_SYSTEM_PLAN.md`
  and are not a table yet. Custom patches are per session.
- The companion HUD does not send prompts or load the project.
- Root `AGENTS.md` still describes the retired MCP MIDI path.
