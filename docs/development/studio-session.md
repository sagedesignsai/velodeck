# Studio session

The studio session is the musical document. Playback, the canvases, save,
and the co-producer are all views of it. They are not separate documents.

## Two shapes, one session

There are two persisted representations and three derived views. Do not
invent another document.

```mermaid
flowchart TB
  columns["projects columns: title, bpm, key, scale, loopBars"]
  json["projects.studio_state StudioSessionState"]
  live["Zustand StudioState"]
  snap["StudioSnapshot for the agent"]
  play["PlayableTrack for the scheduler"]

  columns --> live
  json --> live
  live --> snap
  live --> play
  live -->|POST /api/projects/:id/save| json
  live -->|same save| columns
```

**Persisted** — `StudioSessionState` in
`packages/shared/src/schemas/studio-session.ts`.

```text
version: 1 | 2          (save always writes 2)
tracks: StudioTrackState[]          max 64
customPatches: StudioPatch[]        max 128, optional
sendBuses: { a, b }                 optional; missing means defaults
```

Tempo, key, scale, loop length, and title are **not** inside this object.
They are columns on `projects` and fields on the Zustand store. A save
payload sends both. `POST /api/projects/:id/save` writes the columns and a
version-2 `studioState` together.

**Live** — `StudioState` in `apps/web/src/stores/use-studio-store.ts`.

The store adds UI and transport that must not be persisted as musical
content: playhead, recording capture, undo/redo flags, checkpoints, dirty
bit, sample-load progress, selected track/clip, in-key mode. Checkpoints
and undo history are browser-local. Reloading a project does not restore
them.

`SandboxTrackPreset` is the track type the store mutates. On save, the
workspace maps each track onto `StudioTrackState` explicitly (id, name,
role, file name, bars, mixer, notes, clips, patches, effects, sends, scale
override). If you add a field the user must hear after reload, add it to
that mapper and to the Zod schema in the same change.

## Track

`StudioTrackStateSchema` fields:

| Field | Meaning |
| --- | --- |
| `id`, `name`, `role`, `fileName` | Identity. `role` is `drums`, `bass`, `chords`, `melody`, or `fx`. |
| `bars` | Nominal length used by older one-loop flows. Arrangement clips can extend past `loopBars`. |
| `volume`, `muted`, `solo` | Mixer. Volume is 0–1. |
| `notes` | Timeline notes, max 20,000. Coordinates are beats from the start of the track timeline. |
| `arrangementClips` | Optional clips, max 128. Each has `startBeat`, `lengthBeats`, `sourceStartBeat`, and optional clip-local `notes`. |
| `synthPatch` / `samplerPatch` / `drumKit` | The sound. A track uses the patch that matches its engine. |
| `effects` | Ordered insert chain, max 16. |
| `sends` | Levels 0–1 into the session's fixed A/B returns. |
| `scaleOverride` | Optional per-track key/scale. Absent means the project key. |

`PreviewNote` (`schemas/midi.ts`) is the only note shape: MIDI pitch 0–127,
`startBeat`, `durationBeats`, velocity 1–127, optional `roll` or legacy
`repeat`, optional `pan` and `tune`.

Clip notes are clip-local. Timeline notes are not. `edit_clip_notes` and
the Shape lens speak clip-local beats. `edit_bar_range` speaks timeline
beats, with bar 1 starting at beat 0 and four beats per bar. Mixing those
coordinate systems is the usual cause of notes landing a clip-length away
from where the user clicked.

Arrangement extent is capped at 256 beats (`MAX_ARRANGEMENT_BEATS` in the
store). Arrange drag snap is a quarter beat (`ARRANGE_SNAP_BEATS = 0.25`).

## Sounds

Engines are product surfaces, not separate synthesizers. `SoundEngineId` is
`piano_keys`, `drums_percussion`, `plucks`, or `synth`
(`schemas/sound-engine.ts`). Each preset stores `soundEngineId`,
`presetId`, and `soundVersion`. `SOUND_SYSTEM_VERSION` is `3`.

Playback cores behind those engines:

| Core | Patch | Where it is voiced |
| --- | --- | --- |
| Subtractive / FM / wavetable synth | `SynthPatch` | `audio-engine` `compiler.ts`, `synth-notes.ts` |
| Sampler zones | `SamplerPatch` | `audio-engine/src/sampler.ts` |
| Drum kit (synth pads and/or one-shots) | `DrumKitPatch` | `audio-engine/src/drums.ts` |

A synth oscillator `mode` is `analog`, `fm`, or `wavetable`. Filters are
lowpass, highpass, bandpass, or notch. Track insert effects are `filter`,
`delay`, `reverb`, `chorus`, `saturation`, `eq`, `compressor`, `phaser`,
and `tapeEcho` (`TrackEffectSchema`).

The session has two fixed send returns, not a user-created bus list:

- Bus A defaults to a reverb return (decay 2s, mix 1, level 0.8).
- Bus B defaults to a delay return (320 ms, feedback 0.35, mix 1, level 0.75).

`createDefaultSendBuses()` clones those defaults. `normalizeSendBuses(null)`
does the same. Saving always stores a concrete bus pair.

Custom patches (`StudioPatch`) are project-local copies saved from the rack
patch bar. They are not a global user library yet. The sound-system plan
describes cross-project preset ownership; the schema that exists today is
`customPatches` on the session.

Built-in catalog data lives under `packages/shared/src/presets/`
(`init-sounds`, `sound-engines`, `drum-packs`, `samples`, `sampler-assets`,
`wavetables`, `vibe-starters`, `demo-amapiano`). Applying a preset must
replace the sound and leave notes and clips alone. That rule is both a
product constraint and what `applySoundPreset` is for.

## Style profiles

A style profile is a deterministic recipe, not a prompt. Ids are fixed in
`StyleProfileIdSchema`:

`amapiano`, `sa_afropop`, `sa_gospel`, `gqom`, `kwaito`,
`sa_hiphop_trap`, `sa_hiphop_boombap`, `sa_hiphop_local`, `pop`, `afrobeats`.

Definitions are `packages/shared/src/styles/<id>.ts`, collected by
`STYLE_PROFILES` in `styles/index.ts`. `buildStyleProfileBeat` in
`packages/ai-services/src/services/style-composer.ts` turns a profile plus
BPM/key/scale into four stems (drums, bass, chords, melody) with patches
and `styleEvidence`. The agent must cite that evidence rather than invent
structure. SA Afropop, Afrobeats, and generic pop are different profiles
on purpose.

Legacy composition without a profile uses a groove enum
(`boom_bap`, `neo_soul`, `broken_beat`, `lofi_hip_hop`) inside
`compose_original_beat`. Prefer a profile when one matches.

## Store lifecycle

`hydrateProject` replaces the live session. `StudioWorkspace.loadProject`
calls it only after `GET /api/projects/:id` returns a project whose id
matches the route. A failed load shows an error. It does not fall back to
the demo arrangement. That fallback used to mask missing projects; do not
put it back.

Sandbox mode (`isSandbox: true`) is the workspace with no
`initialProjectId`. The store starts from the built-in demo/starter
content. First save creates a row, then writes state, then
`router` navigation to `/studio/:id` happens from the delivery path when
the co-producer saves. Manual save in the workspace marks the store saved
when the response is ok; read `handleSaveProject` before changing redirect
behavior, because guest save opens the auth dialog and returns.

Undo stores up to 50 edit snapshots (`MAX_EDIT_HISTORY`).
`beginEditHistory` / `endEditHistory` bracket pointer drags so a trim is
one undo step. `patchBarRange` also pushes a named checkpoint.
`restoreCheckpoint` is approval-gated when the agent requests it.

Transport actions (`togglePlay`, `stop`, `seekToBeat`, `toggleRecord`)
talk to the module-level scheduler. Record captures quantized drum-pad hits
into the selected drum clip through `recordPadHit` / `commitCapturedNotes`.
Live MIDI input uses `liveNoteOn` / `liveNoteOff` and
`apps/web/src/components/studio/use-web-midi-input.ts`.

## What the co-producer is allowed to see

`createStudioSnapshot` in `apps/web/src/lib/ai/studio-commands.ts` projects
the store into `StudioSnapshotSchema`. The snapshot is bounded: track
summaries, note counts, selected clip notes, drum pads, send buses, custom
patch names, undo/checkpoint availability. It is not the full 20,000-note
document. Commands that need note content use `edit_clip_notes`,
`edit_bar_range`, or `inspect_studio_notes`.

If you add store state the agent must respect (a new guard, a new id),
extend the snapshot schema and `createStudioSnapshot` together. An agent
that cannot see a field will invent a target.

## Save and reopen

```mermaid
sequenceDiagram
  participant WS as StudioWorkspace
  participant API as Route Handlers
  participant DB as projects

  alt first save of a sandbox
    WS->>API: POST /api/projects
    API->>DB: insert row
    API-->>WS: project id
  end
  WS->>API: POST /api/projects/:id/save
  Note over API: session, owner check, SaveStudioSchema
  API->>DB: columns plus studioState version 2
  API-->>WS: saved true
  WS->>WS: markSaved
```

```mermaid
sequenceDiagram
  participant Page as /studio/:id
  participant API as GET /api/projects/:id
  participant Store as hydrateProject

  Page->>API: cookie or Bearer
  API-->>Page: columns, studioState, chat session, messages
  alt studioState fails to parse
    API-->>Page: version-1 tracks rebuilt from the newest midi_artifacts pack
  end
  Page->>Store: hydrateProject
  Note over Store: stops playback, clears undo, activeStyleProfile becomes null
```

`GET /api/projects/:id` prefers a valid `studioState`. If that JSON does
not parse, `legacyTracksFromArtifacts` rebuilds tracks from the newest
`midi_artifacts` pack. Save always writes version 2, so that fallback is
for old rows, not the steady state.

`timeSignature` is a project column and a chat `ProjectContext` field.
The store has no time-signature field. The panel always sends `4/4`.
`songStructure` is written on create and is not read by the studio.
`hydrateProject` sets `activeStyleProfile` to null, so a reloaded project
loses style evidence until a new beat sets it again. Master volume,
selection, playhead, undo, and checkpoints are not in the save payload.

`targetDaw` remains a nullable column for old rows. New sessions do not
store a DAW. Export profile is chosen at export time
(`fl_desktop`, `fl_mobile`, `garageband`, `general_midi`).

## Invariants worth testing

- Applying a sound does not change `notes` or `arrangementClips`.
- Clip-local edits do not write notes outside the clip. The command schema
  rejects them.
- Delete and restore commands compare expected targets (`expectedName`,
  `expectedStartBeat` / `expectedLengthBeats`, `expectedLabel`) and refuse
  when the live object has moved.
- Solo/mute are explicit sets in agent commands (`set_track_mute`,
  `set_track_solo`), not toggles. The UI may still toggle. Do not make the
  agent path toggle.
- Live playback and WAV export must use the same patch, effect order, and
  send buses. If you special-case one, you have a bug.
