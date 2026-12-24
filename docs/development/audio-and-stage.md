# Audio and stage

Sound and pixels are separate. The store is the shared input. Changing a
canvas must not fork the scheduler, and changing a synth must not assume
Pixi is mounted.

## Which scheduler runs

`createLiveScheduler` in `use-studio-store.ts` runs once per page load and
stashes the instance on `globalThis.__velodeckAudioScheduler` so Fast
Refresh does not start a second clock.

| Condition | Class | `engineKind` |
| --- | --- | --- |
| `localStorage.velodeck_audio_engine === 'legacy'`, or no `AudioWorkletNode` | `TransportScheduler` | `legacy` |
| otherwise | `WorkletTransportScheduler` | `worklet` |

`getAudioEngineKind()` reports which one is live. The visual
`?stage=legacy` query does **not** switch the audio engine.

```mermaid
flowchart TD
  pref{"localStorage velodeck_audio_engine"}
  hasNode{"AudioWorkletNode exists"}
  loaded{"worklet module loads"}
  worklet[WorkletTransportScheduler]
  legacy[TransportScheduler]

  pref -->|legacy| legacy
  pref -->|unset or worklet| hasNode
  hasNode -->|no| legacy
  hasNode -->|yes| loaded
  loaded -->|fail| legacy
  loaded -->|ok| worklet
```

If the worklet fails after construction, `WorkletTransportScheduler`
creates a private `TransportScheduler` and forwards `setTracks`,
transport, audition, and meters to it. Callers still hold the worklet
adapter.

### Legacy scheduler

`packages/audio-engine/src/scheduler.ts`. A lookahead Web Audio scheduler
locked to `AudioContext.currentTime`.

- Lookahead: 0.5 s (`LOOKAHEAD_SEC`).
- Tick: 25 ms (`SCHEDULER_INTERVAL_MS`), preferably a tiny Web Worker so a
  React stall does not drop notes.
- Step grid: 16th notes (`currentStep`).
- Graph: per-track gain, insert effects, A/B sends, master gain, analysers
  for meters.

### Worklet scheduler

`packages/audio-engine/src/worklet-scheduler.ts` implements the same
`PlaybackScheduler` interface (`playback-scheduler.ts`). It loads
`/worklets/velodeck-engine.js` (`apps/web/public/worklets/velodeck-engine.js`)
and posts `WorkletInboundMessage` values from `worklet-protocol.ts`
(serialized tracks, hits, wavetables, transport). Master volume is applied
inside the worklet so the reported master meter matches what is heard.
The processor does not use the legacy 0.5 s lookahead. `process()` advances
`transportBeat` inside the current audio quantum. The worklet DSP is a
second implementation of the same patch data, not a compile of the
TypeScript graph.

The worklet file is plain JS on purpose. It runs on the audio thread and
is not part of the TypeScript package graph. If you change the protocol,
change the worklet and `worklet-protocol.ts` together.

## From notes to audio

```mermaid
flowchart LR
  notes["clips and PreviewNote"]
  expand[expandArrangementNotes]
  route{"role and patch"}
  drums[triggerDrumHit]
  sampler[triggerSamplerNote]
  synth[triggerSynthNote]
  inserts["patch FX, space, inserts"]
  sends["A/B returns"]
  master[master]
  out[speakers]

  notes --> expand --> route
  route -->|drums| drums
  route -->|samplerPatch| sampler
  route -->|synthPatch| synth
  drums --> inserts
  sampler --> inserts
  synth --> inserts
  inserts --> sends --> master --> out
```

Important modules:

| Module | Role |
| --- | --- |
| `compiler.ts` | MIDI note to Hz, effective patch after macros, amp envelope, saturation curve, `triggerSynthNote` |
| `synth-notes.ts` | Note rendering for synth tracks |
| `drums.ts` | Pad voices and the drum bus |
| `sampler.ts` | Zone selection, pitch, loop, granular options |
| `sample-loader.ts`, `sample-buffer-store.ts` | Decode and cache `AudioBuffer`s |
| `effects.ts` | Insert effect graph matching `TrackEffect` |
| `sends.ts` | A/B return buses |
| `note-playback.ts` | Shared note triggering used by live play and offline render |
| `exporters.ts` | Offline render, WAV encode, level metrics, optional Opus via WebCodecs |
| `midi-export.ts` | `encodeMidiFromNotes`, `expandArrangementNotes` |

`renderTrackOffline` (48 kHz stereo) and `renderProjectOffline` (24 kHz,
1–8 bars) exist so WAV export and the Gemini audio-review preview use the
same instrument and effect definitions as playback. A new effect that is
only wired in the live graph will export dry. Wire it in both, and in the
worklet file if that path is active.

Macros (`cutoff`, `punch`, `decay`, `drive`, `space`) are not a second
patch. `resolveEffectivePatch` folds them into the synth the scheduler
plays. The co-producer is told to prefer `set_track_macro` for safe
musical changes and full patch commands when the patch itself must change.

## Samples

Shipped CC0 samples live in `apps/web/public/samples/packs/` and are indexed
by `packages/shared/src/presets/sampler-assets.ts`. User samples are rows
in `sample_assets` with bytes in R2, streamed by
`GET /api/samples/:id/audio`.

`sound-library/local/` is a gitignored staging area built by
`sound-library/build-local-library.mjs`. Those packs are marked
`redistributionAllowed: false`. Do not copy them into `public/samples` or
upload them to R2. The rule is in `sound-library/README.md`.

## Stage renderer

`useStudioStageVariant` (`apps/web/src/hooks/use-studio-stage-variant.ts`):

```mermaid
flowchart TD
  env{"NEXT_PUBLIC_STUDIO_STAGE"}
  query{"?stage="}
  gl{"WebGL available"}
  pixi[Pixi stages]
  dom[Legacy DOM canvases]

  query -->|legacy| dom
  query -->|pixi| gl
  query -->|absent| env
  env -->|legacy| dom
  env -->|pixi or unset| gl
  gl -->|yes| pixi
  gl -->|no| dom
```

1. Default is Pixi unless `NEXT_PUBLIC_STUDIO_STAGE=legacy`.
2. `?stage=pixi` or `?stage=legacy` overrides for that load.
3. If WebGL2/WebGL is missing, the variant becomes `legacy` even when Pixi
   was requested. Pixi modules are loaded with `next/dynamic` and
   `ssr: false`. `TransportStage` is not variant-gated; the transport bar
   always mounts it.

Web components in `apps/web/src/components/studio/` choose the
implementation:

| Wrapper | Pixi (`@velodeck/studio-stage`) | Legacy |
| --- | --- | --- |
| `PlaylistCanvas` | `PixiPlaylistCanvas` → `ArrangeStage` | `LegacyPlaylistCanvas` |
| `PianoRollCanvas` | `PixiPianoRollCanvas` → `PianoRollStage` | `LegacyPianoRollCanvas` |
| `DrumPadRack` | `PixiDrumPadRack` → `DrumPadStage` | `LegacyDrumPadRack` |

Both paths call the same store actions (`moveClip`, `trimClip`,
`replaceArrangementClipNotes`, `recordPadHit`, …). If you add an edit
gesture, add it to both renderers or the `?stage=legacy` session will
silently lose it.

`ArrangeStage`, `PianoRollStage`, and `DrumPadStage` are controlled. They
receive tracks, notes, and selection as props and emit edits. They do not
read the Zustand store. That split is why the stage package can stay free
of the web app.

Interaction helpers that must stay in agreement with the store:

- `packages/studio-stage/src/note-interactions.ts` — piano-roll hit
  testing and drag math.
- `packages/studio-stage/src/drum-pad-layout.ts` — 16-pad geometry, voice
  inference, selected pad.
- Store snap of 0.25 beats for arrangement drags. Shift-drag quarter-beat
  snap is a UI policy on top of that grid; check the playlist component
  before changing it.

Track colors are semantic, not decorative. `TRACK_COLOR_MAP` in
`packages/studio-stage/src/track-colors.ts` and the `--track-*` variables
in `apps/web/src/app/globals.css` must stay aligned with `BRANDING.md`:
drums amber, bass violet, chords blue, melody emerald, fx cyan.

## Rack

The right-hand rack is DOM, not Pixi, except for the graphs and knobs that
come from `@velodeck/studio-stage/src/rack`. Faceplates in
`apps/web/src/components/studio/rack/faceplate/` are the engine-specific
panels (keys, drums, plucks, synth, sampler zones). They call store
updaters (`updateTrackSynthPatch`, `updateTrackSamplerZone`,
`updateTrackDrumPad`, `updateTrackEffect`, …).

`OPEN_RACK_SECTION_EVENT` in `rack/rack-events.ts` is how other panels ask
the rack to show a section without prop-drilling a selected tab through
the workspace.

## Export

`DeliverLens` and `executeStudioDeliveryCommand`
(`apps/web/src/lib/ai/studio-delivery.ts`) share the browser export path.

- MIDI: `encodeMidiFromNotes` / arrangement expansion, optional
  `exportProfile` so channel and drum-map choices come from
  `daw-mappings.json` via `handoff-guide.ts`. The web agent does not pass
  a project DAW into generation (`includeParameterLock: false`,
  `targetDaw: 'general_midi'`).
- WAV: `renderProjectOffline` or per-track `renderTrackOffline`, then
  `encodeWavFromAudioBuffer`.
- Quota: `TIER_LIMITS` marks WAV export as a paid feature, and the pricing
  page repeats that. The browser export path does not consult it.
  `checkExportQuota` runs only on `GET /api/artifacts/:id/url`, which the
  studio UI does not call, and that handler does not increment
  `midiExportsUsed`. Local MIDI and WAV downloads therefore work on the
  free tier today. Do not describe the pricing copy as if the exporter
  enforced it.

A successful agent export acknowledgement means the browser started a
download (`downloadStarted`), not that the user confirmed the file landed
on disk. Do not change the agent instructions to claim otherwise.

## Timing model

Beats are the musical unit. BPM converts beats to seconds inside the
scheduler. `loopBars` is the transport loop the user edits in Vibe.
Playback and WAV export extend through the arrangement when clips run past
that loop (`getPlaybackLengthBeats`). Seeking is in beats
(`seekToBeat`, agent `control_transport` with `seekBeat`).

Do not schedule notes from `performance.now()` or from React render time.
Both schedulers exist to stay on the audio clock.
