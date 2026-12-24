# VeloDeck development guide

This is the developer handbook for how VeloDeck works. It describes the
committed tree on branch `omos/dev-docs` at `30f74d7` (`refactor: complete
phase 3 package boundaries`). It is not a product pitch and it is not a
rewrite of the planning notes in `docs/ai-studio-agent-handoff.md` and
`SOUND_SYSTEM_PLAN.md`.

Read this index first, then the chapter that matches the change you are
about to make. Each chapter includes Mermaid diagrams for the flows that
are easy to misread as prose. With the web app running, the same pages are
at [/docs](/docs) (Handbook in the app shell). The renderer is the
`@velodeck/docs` package; this folder remains the source. The root
[`codemap.md`](../../codemap.md) is the short atlas for agents.

```mermaid
flowchart LR
  user[Musician] --> studio[Studio session]
  studio --> play[Audio engine]
  studio --> draw[Pixi or legacy stage]
  studio --> save[Postgres studio_state]
  user --> agent[Co-producer]
  agent -->|typed command| studio
  agent -->|acknowledgement| agent
```

## What VeloDeck is

VeloDeck is a browser music studio. A person arranges tracks, shapes sounds,
plays them back, and optionally asks an AI co-producer to edit the live
session. Export is MIDI or WAV. DAW handoff is optional guidance, not the
product.

The running application is the Next.js app in `apps/web`. Shared contracts,
synthesis, the WebGL stage, and the AI toolset live in workspace packages.
Nothing in the web app calls the Python service.

## Chapters

| Chapter | Read it when you need to… |
| --- | --- |
| [Architecture](./architecture.md) | See the runtime, package boundaries, and the two big loops (play and chat). |
| [Studio session](./studio-session.md) | Change tracks, clips, notes, sounds, save/load, or the Zustand store. |
| [Audio and stage](./audio-and-stage.md) | Change playback, synthesis, effects, export, or the Pixi/legacy canvases. |
| [AI co-producer](./ai-coproducer.md) | Change the agent, tools, studio commands, or chat persistence. |
| [Data, auth, and API](./data-auth-and-api.md) | Change Postgres, R2, sessions, quotas, or a Route Handler. |
| [Extending the app](./extending.md) | Add a sound, a command, a route, or a package without breaking the boundaries. |

## Where the truth lives

| Concern | Source of truth |
| --- | --- |
| Editable session shape | `packages/shared/src/schemas/studio-session.ts` (`StudioSessionStateSchema`) |
| Note, clip, role, DAW profile | `packages/shared/src/schemas/midi.ts` |
| Synth, drum kit, track effects | `packages/shared/src/schemas/synth.ts` |
| Sampler zones | `packages/shared/src/schemas/sampler.ts` |
| AI snapshot and commands | `packages/shared/src/schemas/studio-agent.ts` |
| Style profiles | `packages/shared/src/styles/` plus `schemas/style.ts` |
| DAW mapping tables | `packages/shared/src/daw-mappings.json` |
| Live studio state | `apps/web/src/stores/use-studio-store.ts` |
| Saved project | `projects.studio_state` plus scalar columns in `apps/web/src/db/schema.ts` |
| Agent tools and instructions | `packages/ai-services/src/agent.ts` |
| Browser command execution | `apps/web/src/lib/ai/studio-commands.ts` |
| Playback | `packages/audio-engine` via the store's scheduler |

If a README, `AGENTS.md`, or plan disagrees with those files, trust the
files. Known disagreements are listed in [Architecture](./architecture.md#documents-that-lag-the-code).

## How a change should travel

1. If the data shape changes, change the Zod schema in `@velodeck/shared` first.
2. If playback must hear it, change `@velodeck/audio-engine` so live playback
   and offline WAV render share the same definitions.
3. If the canvas must show it, change `@velodeck/studio-stage` or the legacy
   canvas in `apps/web`, and keep both renderers on the same store actions.
4. If the co-producer must do it, add a typed command, execute it in the
   browser, and return a verified acknowledgement. Do not mutate the store
   from the model process.
5. If it must survive reload, persist it inside `StudioSessionState` (or a
   scalar project column) through `POST /api/projects/:id/save`.

## Related notes that are not this handbook

- [`docs/ai-studio-agent-handoff.md`](../ai-studio-agent-handoff.md) — phase
  notes for the command/acknowledgement boundary. Still useful, but the
  schemas and `studio-commands.ts` are authoritative.
- [`SOUND_SYSTEM_PLAN.md`](../../SOUND_SYSTEM_PLAN.md) — product plan. Several
  phases are already in the code (v3 synth, effects, sends, sampler zones).
- [`BRANDING.md`](../../BRANDING.md) — name, logos, track color tokens.
- [`sound-library/README.md`](../../sound-library/README.md) — what may and
  may not be shipped as samples.
