# Architecture

## Runtime

One Node process serves the product: `apps/web` (`next dev` / `next start`).
Turborepo starts it from the repo root with `pnpm dev`. Workspace packages
are TypeScript source, transpiled by Next via `transpilePackages` in
`apps/web/next.config.ts`. There is no separate API server, no
`middleware.ts` auth gate, and no required Python process.

```mermaid
flowchart TB
  subgraph browser [Browser]
    workspace[StudioWorkspace]
    store[Zustand store]
    stage[Pixi or legacy stage]
    audio[AudioWorklet or legacy scheduler]
    panel[AiCoProducerPanel]
  end

  subgraph server [Next.js apps/web]
    routes[Route Handlers]
    auth[Better Auth]
    agent[ToolLoopAgent]
  end

  subgraph stored [Persistence]
    pg[(Neon Postgres)]
    r2[(Cloudflare R2)]
  end

  subgraph outside [Optional providers]
    models[Chat model providers]
    media[Research speech and media APIs]
  end

  workspace --> store
  stage --> store
  store --> audio
  panel -->|cookie or Bearer| routes
  routes --> auth
  routes --> agent
  routes --> pg
  routes --> r2
  agent --> models
  agent --> media
  panel -->|client tool acknowledgement| routes
```

`services/midi-mcp` is a leftover standalone Python MCP server. The web app
does not import it, does not open an MCP client, and does not fetch it.
MIDI generation is deterministic TypeScript in
`packages/ai-services/src/services/midi.ts` and
`packages/ai-services/src/services/style-composer.ts`.

Tauri is not in this tree. Auth already trusts `velodeck://`,
`tauri://localhost`, and `https://tauri.localhost` so a future shell can
present a Bearer session. The companion page
`apps/web/src/app/studio/[projectId]/hud/page.tsx` is a narrow visual HUD.
Its prompt form clears the input and does not call the agent, and the page
does not hydrate the project, so it is not a working second studio.

## Packages

| Package | Job | Must not |
| --- | --- | --- |
| `@velodeck/web` | Routes, auth, DB, R2, studio UI, Zustand store, browser command runner | Define a second copy of a shared schema |
| `@velodeck/shared` | Zod contracts, music theory, style profiles, DAW mappings, presets | Import React, the DB, or the AI SDK |
| `@velodeck/audio-engine` | Scheduling, synthesis, drums, sampler, effects, sends, MIDI/WAV export | Import the web app or touch the network |
| `@velodeck/studio-stage` | Pixi v8 arrangement, piano roll, drum pads, transport, rack graphs | Own musical state; it renders and emits edits |
| `@velodeck/ai-services` | Model registry, agent, skills, MIDI/research/speech tools | Write Postgres or R2 itself; the web app injects persistence ports |
| `@velodeck/ui` | Base UI + Tailwind components, chat primitives | Know about tracks, notes, or projects |
| `services/midi-mcp` | Legacy experiments | Be required by `pnpm dev` |

`pnpm-workspace.yaml` includes `apps/*` and `packages/*` only. The Python
service is outside the JS workspace and uses `uv`.

```mermaid
flowchart LR
  shared["@velodeck/shared"]
  audio["@velodeck/audio-engine"]
  stagePkg["@velodeck/studio-stage"]
  ai["@velodeck/ai-services"]
  ui["@velodeck/ui"]
  web["@velodeck/web"]

  audio --> shared
  stagePkg --> shared
  ai --> shared
  web --> shared
  web --> audio
  web --> stagePkg
  web --> ai
  web --> ui
```

`@velodeck/ui` does not depend on the other packages. The stage package
does not import the audio engine. The web app is the only place those two
meet, and they meet in the Zustand store.

## The two loops

Everything a developer changes sits on one of these loops, or on the seam
between them.

### Play loop

The store is the live session. Playback does not read React state on each
tick. `useStudioStore` owns a process-wide `PlaybackScheduler` (see
`createLiveScheduler` in `apps/web/src/stores/use-studio-store.ts`). UI
components call store actions. The scheduler pulls tracks, tempo, and loop
length from the store when transport starts or the session changes.

```mermaid
sequenceDiagram
  participant UI as Studio UI
  participant Store as useStudioStore
  participant Sched as PlaybackScheduler
  participant Out as Speakers

  UI->>Store: moveClip, patch edit, or togglePlay
  Store->>Sched: setTracks, updateConfig, start, or stop
  Sched->>Out: voices on the audio clock
  Sched-->>UI: subscribePlayhead and meter pulls
```

Meters go the other way: `subscribePlayhead`, `getMasterLevels`,
`getTrackOutputLevel`, and `getTrackEffectReduction` are module functions,
not React state, so the playhead can move without rerendering the whole
workspace.

### Chat loop

The model never writes the store. The browser sends a bounded snapshot, the
model asks for a typed command, and the browser applies it.

```mermaid
sequenceDiagram
  participant Panel as AiCoProducerPanel
  participant API as POST /api/chat
  participant Agent as ToolLoopAgent
  participant Store as useStudioStore

  Panel->>API: messages plus studioSnapshot
  API->>Agent: stream, stop after 12 steps
  alt server tool
    Agent->>Agent: MIDI, research, speech, memory, skills, inspect_studio
    Agent-->>Panel: result in the same stream
  else client tool
    Agent-->>Panel: tool call, then the stream ends
    Panel->>Store: apply command, inspect notes, or review audio
    Panel->>API: addToolOutput, then automatic continuation
    Note over API: continuation is not a second quota charge
  end
```

`inspect_studio` returns the snapshot captured when the request started.
`inspect_studio_notes` reads the store at tool-call time, which is why the
agent is told to use it after `select_target` or an applied edit.

## Pages

| Route | What mounts |
| --- | --- |
| `/` | Marketing page. No store, no auth. |
| `/sign-in`, `/sign-up` | `AuthForm` inside the auth studio shell. |
| `/projects` | Project list and create dialog. Inside `AppShell`. |
| `/sandbox` | `StudioWorkspace` with no `initialProjectId`. Guest-capable. |
| `/pricing` | Plan copy driven by `TIER_LIMITS`. Checkout is not implemented. |
| `/studio/[projectId]` | `StudioWorkspace` hydrated from `GET /api/projects/:id`. |
| `/studio/[projectId]/hud` | Incomplete companion HUD. Not a second source of truth. |

`/projects`, `/sandbox`, and `/pricing` sit in the `(app)` route group and
get `AppShell`. Studio and marketing routes do not. Navigation items live
only in `apps/web/src/components/app-shell/nav.ts`.

## Studio surface

`StudioWorkspace` is the shell. It owns the active lens, the co-producer
dock, project load/save, and global shortcuts. Musical state stays in
`useStudioStore`.

Lenses (`StudioLens` in `StageLensBar.tsx`):

| Id | Label | Surface |
| --- | --- | --- |
| `vibe` | Vibe | Title, tempo, key, scale, loop length, vibe starters |
| `arrange` | Arrange | Playlist / arrangement timeline |
| `shape` | Shape | Piano roll or drum pads for the selected clip |
| `deliver` | Export | MIDI/WAV download, checkpoints, optional DAW handoff |

Shortcuts handled in `StudioWorkspace`: Space plays/stops, `Ctrl/Cmd+S`
saves, `Ctrl/Cmd+J` toggles the co-producer, `Ctrl/Cmd+Z` undoes,
`Ctrl/Cmd+Shift+Z` or `Ctrl+Y` redo, `Alt+1`–`Alt+4` switch lenses.
Arrangement and piano-roll editing shortcuts live on the stage components,
not in the workspace handler.

The visual renderer and the audio engine are independent switches:

- Stage: `useStudioStageVariant`. Default Pixi. `NEXT_PUBLIC_STUDIO_STAGE=legacy`
  or `?stage=legacy` forces the DOM/canvas path. Missing WebGL falls back
  to legacy even if `?stage=pixi` was requested.
- Audio: `localStorage['velodeck_audio_engine']`. Default `worklet`. Value
  `legacy`, a browser without `AudioWorkletNode`, or a worklet that fails
  to load, uses `TransportScheduler`. `WorkletTransportScheduler` keeps a
  private fallback instance and forwards transport calls to it.

## Persistence seam

Scalar musical settings (title, bpm, loop bars, key, scale, time signature,
song structure) are columns on `projects`. The editable arrangement is
`projects.studio_state` JSON, validated on save as version `2` of
`StudioSessionState`. MIDI files in R2 (`midi_artifacts`) are derived
artifacts. Reopening a project hydrates from `studio_state`, not from those
files.

Guest sandbox state lives only in the browser. Save creates a project
(`POST /api/projects`) and then posts the session
(`POST /api/projects/:id/save`). Guests who hit save get the auth dialog
instead of a write.

## Documents that lag the code

These are easy to follow by mistake:

| Document | What it still says | What the code does |
| --- | --- | --- |
| Root `AGENTS.md` | Python handles MIDI generation; chat should follow MCP client patterns and close MCP clients. | Chat uses `ToolLoopAgent` and native MIDI tools. No MCP client is opened. |
| Root `AGENTS.md` | The web package has no test script. | `apps/web/package.json` has `"test": "vitest run"`. Root `pnpm test` runs workspace tests through Turbo. |
| Root `README.md` topology | Lists only `shared` and `ui` under `packages/`. | `ai-services`, `audio-engine`, and `studio-stage` are first-class packages. |
| `services/midi-mcp/README.md` | Correctly marks itself legacy. | Matches the web app. Prefer this over root `AGENTS.md` for MIDI. |
| HUD page | Looks like a working companion prompt. | The form does not submit to `/api/chat`. |

When you fix one of those docs, do not "correct" the code back toward MCP
unless that is an explicit product decision. The native tool path is the
application.
