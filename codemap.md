# Repository Atlas: VeloDeck

## Project Responsibility

VeloDeck is a browser music studio. The Next.js app in `apps/web` owns
the UI, auth, database, and object storage. Workspace packages own the
session schema, audio engine, WebGL stage, and AI toolset. The musician
edits a Zustand session. Playback and export read that session. The
co-producer may only request typed commands; the browser applies them and
returns a verified acknowledgement.

Long-form documentation, including Mermaid diagrams, starts at
[docs/development/README.md](docs/development/README.md).

```mermaid
flowchart TB
  web["apps/web"]
  shared["packages/shared"]
  audio["packages/audio-engine"]
  stage["packages/studio-stage"]
  ai["packages/ai-services"]
  ui["packages/ui"]
  py["services/midi-mcp legacy"]

  web --> shared
  web --> audio
  web --> stage
  web --> ai
  web --> ui
  audio --> shared
  stage --> shared
  ai --> shared
  py -.->|not called by web| shared
```

## System Entry Points

- `apps/web/src/app/layout.tsx` — root layout, fonts, theme.
- `apps/web/src/app/page.tsx` — marketing page.
- `apps/web/src/app/(app)/sandbox/page.tsx` — guest studio.
- `apps/web/src/app/studio/[projectId]/page.tsx` — saved studio.
- `apps/web/src/app/api/chat/route.ts` — co-producer turn.
- `apps/web/src/stores/use-studio-store.ts` — live session and scheduler.
- `packages/shared/src/index.ts` — canonical schemas and presets.
- `packages/ai-services/src/agent.ts` — `ToolLoopAgent` and tools.
- `package.json` — Turborepo scripts (`dev`, `test`, `typecheck`, `build`).

## Directory Map

| Directory | Responsibility | Detailed map |
| --- | --- | --- |
| `apps/web/` | Next.js App Router, Route Handlers, studio UI, Zustand store | [apps/web/codemap.md](apps/web/codemap.md) |
| `packages/shared/` | Zod contracts, theory, styles, DAW mappings, presets | [packages/shared/codemap.md](packages/shared/codemap.md) |
| `packages/audio-engine/` | Schedulers, voices, effects, MIDI and WAV export | [packages/audio-engine/codemap.md](packages/audio-engine/codemap.md) |
| `packages/studio-stage/` | Pixi arrangement, piano roll, drum pads, rack graphs | [packages/studio-stage/codemap.md](packages/studio-stage/codemap.md) |
| `packages/ai-services/` | Model registry, agent, skills, native MIDI tools | [packages/ai-services/codemap.md](packages/ai-services/codemap.md) |
| `packages/ui/` | Base UI components and chat primitives | [packages/ui/codemap.md](packages/ui/codemap.md) |
| `packages/docs/` | Handbook renderer mounted by the web app at `/docs` | [packages/docs/codemap.md](packages/docs/codemap.md) |
| `services/midi-mcp/` | Legacy Python MIDI server. Not used by the web app | [services/midi-mcp/codemap.md](services/midi-mcp/codemap.md) |
| `docs/development/` | How the application works | [docs/development/README.md](docs/development/README.md) |

## Flows

Play: UI action → `useStudioStore` → `PlaybackScheduler` → speakers.
Save: store → `POST /api/projects/:id/save` → `projects.studio_state`.
Chat: panel snapshot → `POST /api/chat` → tools → browser ack → continuation.

See [docs/development/architecture.md](docs/development/architecture.md) for
the sequence diagrams.
