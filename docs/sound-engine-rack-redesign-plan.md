# Sound Engine & Effects Rack Redesign — Implementation Plan

Status: **Draft for approval** (no implementation started)

## 1. Locked decisions (from interview)

- **Presentation:** wider docked **right rack**, single scrolling stack, resizable **420–560 px** (default ~460 px), persisted width, collapsible to a slim rail.
- **No more accordions / nested cards** for the instrument. Each engine is a single faceplate with its own layout, visual identity, and domain controls.
- **Four bespoke engine faces**, same four engines:
  - **Piano & Keys** — DirectWave-style multi-zone sampler faceplate.
  - **Drums & Percussion** — drum machine faceplate with genre drum packs, pads, per-pad editing, mixer, kit bus, sends.
  - **Plucks** — dedicated pluck faceplate on the sampler core, sharing the in-rack zone/sample editor.
  - **Synth** — full subtractive/FM/wavetable synth faceplate.
- **Drum Pack = complete genre kit bundle:** pad map + sample/synth sources + tuning + per-pad mixer defaults + kit bus + sends + macros. Selecting a pack re-voices the kit as one undoable action.
- **Synth expansion:** richer oscillator section, dual filters + filter envelope, voice/performance modes, FM and/or wavetable synthesis. LFOs, mod envelopes, and mod matrix are also included (requested in the first interview round and needed to make the modulation faceplate real).
- **Sampler expansion:** in-rack zone & sample editing; Keys gets zone table + keyboard map; Plucks gets its own dedicated faceplate while sharing the sampler core and zone editor.
- **Effects:** stacked compact modules, **all visible** at once; power, reorder, inline key knobs, graph, mix knob; add-device. New devices: **saturation/distortion, EQ, compressor, phaser/flanger**.
- **Routing:** per-track insert chain + **2 global send/return buses (A/B)** feeding shared return racks (default Reverb / Delay). Returns appear in the mixer.
- **Patch workflow:** sticky patch bar with preset name, prev/next, Browse (catalog dialog), Save (project custom patch), Init.
- **Theme:** keep VeloDeck tokens + track accent; light and dark themes.
- **Surfaces:** right rack + TrackMixerRail + MobileTrackStrip + SoundCatalogDialog, phase by phase.
- **Sequencing:** plan doc first (this document), then phased implementation.
- **Constraints:** new params save/load from the first phase they ship; AI agent/studio-command support comes in a later phase; breaking schema changes are acceptable, but built-in presets/starters must be migrated so the app still boots with content. Live playback and offline WAV/MIDI export must stay in parity for every feature.

### Assumptions recorded from the answers

1. **Plucks** has a dedicated faceplate but shares the sampler core and zone editor with Keys (both options were selected).
2. **Drum mixer/kit bus/pad editor** are included as part of the complete Drum Pack bundle and the earlier request for "its own knobs, mixers, etc.", even though only the pack selector was selected in the must-have checklist.
3. **LFOs + mod matrix + mod envelope** are included in Synth Phase 2, carried over from the first-round free-text request.
4. **Patch Save** is project-local for now (`studioState`). Cloud/DB user preset library is not in this plan.
5. **New one-shot sample assets** may be needed for convincing Trap/Afro/Amapiano packs beyond the existing built-in one-shots; content sourcing is called out in Phase 3.

---

## 2. What exists today (baseline)

- `RightStudioRack.tsx`: 310 px sidebar, header + output scope + M/S/volume, 5 macro knobs, 4 accordion slots (`Source`, `Filter`, `Envelope`, `Effects`), AI/export buttons.
- `SoundEnginePanel.tsx`: one generic panel; synth engine split across 3 accordion slots; sampler zones hidden in a `<details>` drawer; drum pads are a small button grid. All engines share `RackKnobBank` cells and bordered cards.
- `RackEffectsPanel.tsx`: accordion list with drag/power/arrows/delete, always-visible Mix range slider, one effect expanded at a time.
- Engines:
  - `piano_keys` and `plucks` → sampler core (`SamplerPatch` with zones already rich: key/velocity range, root, keyTrack, gain, tune, start/end, loop).
  - `drums_percussion` → synthesized `DrumKitPatch` (voice types with pitch/decay/tone) plus sample-backed drum presets stored as `SamplerPatch`.
  - `synth` → `SynthPatch` (1–4 osc, 1 filter, 1 ADSR, patch FX nodes `saturation/delay/reverb`, 5 macros).
- Effects: 5 types (`filter`, `delay`, `reverb`, `chorus`, `tapeEcho`), flat `mix`, no sends/buses.
- Baseline presets/starters already present: Dark Trap, Dusty Boom Bap, Deep House, Amapiano starter; built-in drum/perc one-shots (kick, snare, clap, closed/open hat, shaker, rim, log drum, tom, conga).
- Audio paths: `packages/audio-engine` live scheduler + offline render/export, both driven by the same schemas; project save via `/api/projects/[id]/save` stores `StudioSessionState`.
- Sample upload already exists (`/api/samples`, `SampleUploadDialog`); the rack can reuse it for in-rack assignment.

---

## 3. Target rack shell

```
┌─ Right rack (460px default, drag-resize 420–560) ─────────────┐
│ ● Track name   [Engine badge]              Audition  M  S  ⋯  │
│ ◀  Preset name ▾  ▶   | Browse | Save | Init                  │  sticky patch bar
├───────────────────────────────────────────────────────────────┤
│                                                               │
│  ENGINE FACEPLATE (unique per engine, replaces accordions)    │
│                                                               │
├───────────────────────────────────────────────────────────────┤
│  FX RACK                                                      │
│  ┌ ⠿ ● Saturation   [curve]  Drive ◯  Mix ◯              × ┐  │
│  └──────────────────────────────────────────────────────────┘  │
│  ┌ ⠿ ● Delay        [taps]   Time ◯ Feedback ◯ Mix ◯     × ┐  │
│  └──────────────────────────────────────────────────────────┘  │
│  [ + Add device ]                                             │
├───────────────────────────────────────────────────────────────┤
│  SENDS   A ◯ Reverb Return   B ◯ Delay Return   Returns ›      │
├───────────────────────────────────────────────────────────────┤
│  OUTPUT  Level meter  Volume ◯  Macros  Export buttons        │
└───────────────────────────────────────────────────────────────┘
```

- `RightStudioRack` becomes the shell: track header, sticky `PatchBar`, engine faceplate, `RackEffectsPanel`, `SendsStrip`, output/macros/export footer.
- Width persisted in `localStorage` (e.g. `velodeck:studio-rack-width`); drag handle on the left border; keyboard-accessible resize (optional +/- keys); collapses to the existing slim rail.
- Macros move out of the always-on strip into each engine's **Output / Macros** section, where labels are engine-specific. Macro values remain in the patch schema for compatibility with existing logic and the AI agent.
- On mobile (`isSheet`), the rack fills the screen; controls get ≥44 px touch targets, single column, same faceplates.
- Control primitives: build reusable DOM/SVG faceplate controls in `packages/studio-stage` (knob with arc + readout + drag/Shift-fine/double-click reset/keys, vertical fader, bipolar mod slider, segmented switch, pill/dropdown select, tabs, graph wrapper). Keep Pixi/DOM graphs where they already work. This fixes the accessibility/theming limits of the current Pixi-only knob bank.

### Patch bar

- Displays preset name + Custom/Preset badge; `◀ ▶` cycle through presets compatible with this track/engine; `Browse` opens the existing `SoundCatalogDialog`; `Save` writes/updates a project custom patch; `Init` resets to engine default (undoable).
- Project custom patches live in `StudioSessionState` (new `customPatches: StudioPatch[]` field, session version bump); `SaveStudioSchema` and project load/save update accordingly.
- The catalog stays the place for full browsing/uploading; custom patches appear alongside built-ins with a Custom badge.

---

## 4. Engine faceplates

Each faceplate uses subtle panel shading instead of nested rounded cards, large knobs/faders/graphs, and section tabs only where modules repeat (e.g. Osc 1/2/3, Filter 1/2, LFO 1/2).

### 4.1 Synth (`SynthFaceplate`)

```
┌ PATCH BAR ───────────────────────────────────────────────┐
│ OSC 1 | OSC 2 | OSC 3 | SUB/NOISE      [wave/form selector]│
│ [wave display]  Octave  Semi  Detune  Level  Pan  Unison   │
│   FM mode: Ratio / Index / Feedback     WT mode: table/pos │
├ FILTER ───────────────────────────────────────────────────┤
│ [Filter 1] [Filter 2]  Serial | Parallel   [response graph]│
│ Type  Cutoff  Reso  KeyTrack  Drive  Env Amt                │
├ ENVELOPES / LFO / MOD ────────────────────────────────────┤
│ [Amp Env graph + faders A D S R]  [Mod Env graph + amount] │
│ LFO 1 | LFO 2: shape  rate/sync  amount  retrig  phase     │
│ MOD MATRIX: source → destination  amount (bipolar)  + Add  │
├ VOICE / OUTPUT ───────────────────────────────────────────┤
│ Poly | Mono | Legato   Voices  Glide  Bend Range  Macros   │
└────────────────────────────────────────────────────────────┘
```

- **Oscillators:** up to 3 oscillators + sub + noise; modes `analog` (sine/triangle/sawtooth/square/pulse/noise), `fm` (modulator ratio/index/feedback), `wavetable` (procedural harmonic tables + position). Per-osc: octave, semitone, detune cents, level, pan, unison voices/spread, pitch env where present.
- **Filters:** 2 filters, types lowpass/highpass/bandpass/notch, cutoff, resonance, key track, drive, serial/parallel routing; dedicated filter/mod envelope with amount; draggable response curve.
- **Modulation:** amp ADSR + mod/filter ADSR, 2 tempo-syncable LFOs (sine/triangle/saw/square/S&H, retrigger/global, phase), mod matrix routes `source → destination` with bipolar amount (sources: LFO 1/2, envelopes, velocity, mod wheel, pitch bend, keytrack, macros; destinations: osc pitch/level/pan/FM index/WT position, filter cutoff, amp, FX).
- **Voice:** Poly / Mono / Legato, max voices, glide, pitch bend range.
- **Patch FX:** existing `fx` nodes (saturation/delay/reverb) remain supported; surfaced under Output and driven by macros `drive`/`space`. (Full instrument-internal FX strip is optional later; track inserts + sends cover the main workflow.)

**Schema sketch (`SynthPatch` v3):**

```ts
SynthOscillatorConfig = {
  id: string;
  enabled: boolean;
  mode: 'analog' | 'fm' | 'wavetable';
  waveform?: 'sine' | 'triangle' | 'sawtooth' | 'square' | 'pulse' | 'noise';
  wavetableId?: string;
  wtPosition?: number;                      // 0..1
  fm?: { ratio: number; index: number; feedback?: number };
  octaveOffset: number; detuneCents: number; semitoneOffset?: number;
  gain: number; pan?: number;
  unisonVoices?: number; unisonSpread?: number;
  pitchEnv?: { startSemitones: number; decayMs: number };
};
FilterConfigV3 = {
  id: string; type: 'lowpass'|'highpass'|'bandpass'|'notch';
  cutoffHz: number; resonance: number; keyTrack?: number; drive?: number;
};
SynthPatchV3 = {
  patchName: string; engine: string;
  oscillators: SynthOscillatorConfig[];      // 1..3
  sub: { enabled: boolean; waveform: Waveform; octave: -1 | -2; gain: number };
  noise: { enabled: boolean; gain: number; color?: number };
  filters: FilterConfigV3[];                 // 1..2
  filterRouting: 'serial' | 'parallel';
  envelope: EnvelopeConfig;                  // amp
  modEnvelope: EnvelopeConfig & { amount: number; destination: 'filter1'|'filter2' };
  lfos: LfoConfig[];                         // 2
  modMatrix: ModRoute[];                     // max 16
  voice: { mode: 'poly'|'mono'|'legato'; maxVoices: number; glideMs: number; pitchBendRange: number };
  fx: FxNode[]; macros: SynthMacros; ...identity;
};
```

**Audio engine work:**
- Extend `triggerSynthNote`/compiler path used by both live scheduler and offline renderer: pulse/wavetable via `PeriodicWave`, FM via modulator oscillator → gain → carrier frequency, dual filters serial/parallel, filter envelope on filter frequency, LFOs and matrix via audio-rate modulators and scheduled parameter offsets, voice modes/glide/max voices.
- Deterministic offline behavior: seeded/phase-reset oscillators where feasible; shared code path so live and export match.
- Migrate existing synth presets/starters (oscillators, filter, envelope, fx, macros) into v3 shape via normalizer.

### 4.2 Drums & Percussion (`DrumFaceplate`)

```
┌ PATCH BAR ───────────────────────────────────────────────┐
│ PACK  [ Trap ] [ Afro ] [ Amapiano ] [ House ] [ Boom Bap ]│
│       Trap Kit · 16 pads · hybrid samples/synth            │
├ PAD GRID (4 × 4) ────────────────────────────────────────┤
│ [Kick][Snare][Clap][Rim]   (color per voice, M/S/sends)    │
│ [Hat ][O.Hat][Tom ][Perc] ... selected pad highlighted     │
├ PAD EDITOR · selected pad ───────────────────────────────┤
│ Source: Synth | Sample   [voice / sample picker + upload]  │
│ Tune  Decay  Tone  Level  Pan  Send A  Send B  [M] [S]     │
├ KIT MIXER / BUS ─────────────────────────────────────────┤
│ [per-pad mini channel rows: level/pan/sends/M/S]           │
│ BUS  Drive  Tone  Glue  Room  Level   Macros               │
└────────────────────────────────────────────────────────────┘
```

- **Drum Packs:** selectable genre bundles: **Trap, Afro, Amapiano, House, Boom Bap** (exact list confirmable; Gqom/others can follow). Each pack is a full `DrumKitPatch` v3: 16-pad map, synth or sample source per pad, tuned defaults, per-pad mixer values, kit bus, send levels, macros. Selecting a pack replaces the kit in one history entry.
- **Hybrid pads:** `source.kind = 'synth'` uses existing drum voices; `source.kind = 'sample'` plays built-in or uploaded one-shots. This unifies the current synthesized `DrumKitPatch` and sample-backed drum presets.
- **Pad editor + mixer:** 4×4 grid with pad audition; selected-pad editor; per-pad level/pan/mute/solo/tune/decay/tone/sends; kit bus drive/tone/glue/room. Mixer rows stay compact; no fake controls — every control maps to DSP.
- **Content:** map existing built-in one-shots and vibe-start kits into the five packs; add a small set of genre-specific one-shots if needed for Trap/Afro/Amapiano authenticity (flag during Phase 3).
- **Schema sketch:**

```ts
DrumPadConfigV3 = {
  id: string; midiNote: number; label: string; enabled: boolean;
  source:
    | { kind: 'synth'; voice: DrumVoiceType; pitchHz?: number; decayMs: number; tone: number }
    | { kind: 'sample'; sampleId: string; tuneSemitones?: number; decayMs?: number; tone?: number };
  level: number; pan: number; mute?: boolean; solo?: boolean;
  sendA: number; sendB: number;
};
DrumKitPatchV3 = {
  kitName: string; packId: string; packName: string;
  pads: DrumPadConfigV3[];                    // 1..16
  bus: { drive: number; tone: number; glue: number; room: number; level: number; sendA: number; sendB: number };
  macros: SynthMacros; ...identity;
};
```

- **Audio engine work:** sample loader/preload for drum pads; per-hit kit mixer (pad gain/pan → kit bus drive/tone/glue) wired to track output; pad/kit send taps to global returns; deterministic live + offline; tail duration accounts for room/sends/new FX.

### 4.3 Piano & Keys (`KeysFaceplate`)

```
┌ PATCH BAR ───────────────────────────────────────────────┐
│ ZONES  [+ Add] [Duplicate] [Delete]                       │
│ ┌ Zone ─ Sample ─────── Key ──── Vel ── Root Tune Gain Loop┐│
│ │ C4 main  salamander-c4  54–65  64–127 60   0   1.0  —   ││
│ │ C4 soft  salamander-c4s 54–65  1–63   60   0   1.1  —   ││
│ └──────────────────────────────────────────────────────────┘│
│ KEYBOARD MAP  ▓▓▓▓▒▒▒▒░░░░ [zone range bars, draggable]    │
│ WAVEFORM  [full waveform + start/end/loop handles]         │
│ SELECTED ZONE  Sample ▾ Upload · Root · Tune · Gain · Pan  │
│                Key low/high · Vel low/high · Loop on/start/end│
├ FILTER / ENVELOPE / OUTPUT ──────────────────────────────┤
│ Filter graph + Cutoff Reso Type  |  Amp envelope graph+ADSR│
│ Macros · Volume · Sends                                    │
└────────────────────────────────────────────────────────────┘
```

- DirectWave-style zone table + keyboard range map + waveform editor, all visible/editable (no hidden `<details>`).
- In-rack add/remove/duplicate zone, sample picker listing built-in samples + uploaded samples (`/api/samples`), upload via existing `SampleUploadDialog`, range editors with validation.
- Schema: keep sampler v3, extend zones with `pan` (and optional `loopCrossfadeMs` if DSP supports it); preserve existing zone fields and normalization. Per-zone filter/envelope remains optional/deferred (not selected).

### 4.4 Plucks (`PlucksFaceplate`)

- Dedicated faceplate on the sampler core, visually distinct from Keys: big waveform/loop view as the hero, pluck-focused controls (Attack/Decay/Release shape graph, Tone/Cutoff, Resonance, Damp/High-pass, Body/Tune, Space, Drive), and a compact zone strip/editor sharing the Keys zone components for in-rack sample/zone editing.
- Reuses `SamplerPatch` schema and sampler audio core; no separate engine core. Macro labels come from the `plucks` engine definition.

---

## 5. Effects rack & routing

### 5.1 Stacked compact modules

- Every enabled/disabled module is always rendered as a compact device faceplate: drag handle, power/bypass, device name, mini graph/visualization, primary knobs inline, Mix knob, remove. Drag to reorder (with keyboard accessible move actions); `+` add slot at end and/or between modules; add-device menu grouped by category.
- Remove the per-effect Mix range slider in favor of a Mix knob consistent with the control language.
- Existing devices: Filter, Delay, Reverb, Chorus, Tape Echo. (Optionally reorder screen order user-driven.)

### 5.2 New devices

Extend `TrackEffectSchema` and `effects.ts`:
- **Saturation / Distortion** — drive, tone, mix (and mode/type if useful).
- **EQ** — 3-band (low/mid/high gain + mid freq, or 4-band) with response graph.
- **Compressor** — threshold, ratio, attack, release, makeup + gain reduction meter (UI meter optional; audio with DynamicsCompressorNode for live/offline parity).
- **Phaser / Flanger** — rate, depth, feedback, mix (Allpass filter chains + LFO in WebAudio; deterministic in offline).

### 5.3 Global send/return buses

- 2 fixed buses on the session: **A** (default Reverb), **B** (default Delay), each with its own effect parameters + return level/pan + bypass.
- Per-track send levels `sends: { a: number; b: number }` in `StudioTrackState` and store; rack `SendsStrip` exposes A/B knobs with return names; per-pad sends in DrumKit feed the same buses; `TrackMixerRail` gains send rows and return strips (or a Returns drawer) for return level/mute.
- Audio graph: post-fader track taps → send gain → global return effect → master; sum with dry. Tail-length calculations and `auditionPad` cleanup include send tails and new devices. Offline exporter builds the same bus graph.

---

## 6. Surface-by-surface changes

| Surface | Changes |
|---|---|
| `RightStudioRack.tsx` | Resizable stack shell, sticky `PatchBar`, engine faceplate router, fx rack, sends strip, output/macros/export footer; remove accordion `RackSlot`s. |
| `rack/SoundEnginePanel.tsx` → `rack/engine/*` | Split into four faceplates + shared subcomponents (`ZoneTable`, `KeyboardMap`, `EnvelopeEditor`, `Knob`, `Fader`, `Select`, `FilterGraph`, `ModMatrix`, `PadGrid`). Shared `RackKnobBank` replaced or kept as fallback where useful. |
| `rack/RackEffectsPanel.tsx` | Rewritten as stacked compact device modules with add-device menu, drag/keyboard reorder, knobs + graphs; no accordion expand. |
| `rack/RackTweaksPanel.tsx` | Absorbed into each faceplate's Output/Macros section; delete standalone macro strip. |
| `TrackMixerRail.tsx` | Engine/preset badge on track strips, FX count/summary, send A/B controls, return A/B strips (level, mute, edit), align visuals with new rack. |
| `MobileTrackStrip.tsx` / mobile sheet | Same faceplates in full-screen rack sheet, wider controls/touch targets; strip shows engine color/badge; no desktop-only affordances. |
| `SoundCatalogDialog.tsx` | Align visuals with patch bar/browser language; surface project custom patches with Custom badge; keep drag/drop and upload; engine compatibility aware. |
| `StudioWorkspace.tsx` | Pass rack width/collapse persistence; update sheet wiring; keep AI/export callbacks. |

---

## 7. Data, persistence, store, audio architecture

- **Versioning:** bump `SOUND_SYSTEM_VERSION` to 3 and `StudioSessionState.version` to 2. Update Zod schemas in `packages/shared/src/schemas/{synth,sampler,studio-session}.ts`; add normalizers/migrations so built-in presets, vibe starters, and current project saves load into v3 shapes. Breaking changes are allowed, but existing built-in content must remain playable.
- **New preset data:** `presets/sound-engines.ts` updates + new `presets/drum-packs.ts` (5 genre packs) + optional `presets/wavetables.ts` (procedural tables) exported via `@velodeck/shared`.
- **Persistence:** update save route `SaveStudioSchema` (`apps/web/src/app/api/projects/[id]/save/route.ts`) and project load/serialization for new session fields (`customPatches`, sends, returns in session state). Store (`use-studio-store.ts`) gains granular update actions and keeps undo history behavior (`beginEditHistory` / `endEditHistory`) for every drag/point/edit and pack switch.
- **Audio engine:** shared paths for live scheduler and offline renderer (`scheduler.ts`, `compiler.ts`, `drums.ts`, `sampler.ts`, `effects.ts`, `exporters.ts`); new modules for synth v3 voices, drum kit mixer/pads, sampler pan, new FX devices, global send/return buses, and tail-length calc across live audition, playback, and WAV export.
- **AI agent (Phase 6):** extend `studio-commands.ts`, `schemas/studio-agent.ts`, project context, and `daw-guidance` skill for new engine features/packs/sends/custom patches. Until then, new fields must still save/load and round-trip through project context without breaking.
- **Accessibility & performance:** ARIA sliders/labels/keyboard control on new knobs/faders; respect reduced motion; avoid huge re-renders while dragging (local draft + commit, like current knob drag); graphs updated via refs/Pixi or SVG; verify light + dark themes and track accent colors.

---

## 8. Phased delivery

### Phase 1 — Rack shell, patch bar, four engine faceplates, stacked FX rack (existing params)
- Wider resizable rack + persisted width/collapse; sticky `PatchBar` (prev/next/browse/save/init, project custom patch storage); remove accordions and macro strip.
- New shared faceplate control primitives; all four bespoke layouts wired to current engine parameters (Synth: osc/filter/env/macros existing params; Drums: existing kit pads/pad editor + pack selector scaffolding; Keys: zone table/keyboard/waveform editing on existing zones; Plucks: dedicated compact faceplate).
- Rewrite `RackEffectsPanel` as stacked all-visible compact modules for the existing 5 effects, with knobs, graph, power, reorder, add menu, mix knob.
- Keep live/offline parity and undo history; no new DSP yet except any tiny fixes required by the new controls.
- **Done when:** no accordions in rack; rack resizes/persists; each engine is visually and interactionally distinct; effects all visible with inline controls; existing projects/presets render identically; `pnpm --filter @velodeck/web lint` and `typecheck` pass.

### Phase 2 — Synth engine v3 (oscillators, filters, modulation, voice, DSP)
- Schemas + normalizer + DSP for richer oscillators (3 + sub/noise + unison + pulse/wavetable/FM), dual filters + filter env, mod envelope, 2 LFOs, mod matrix, voice modes/glide/bend; presets migrated.
- Full Synth faceplate panels/graphs: waveform/FM/WT display, filter response graph, envelope graphs + faders, LFO panels, mod matrix rows, voice/output sections.
- Live + offline parity, tail/timing tests; presets/starter patches updated.

### Phase 3 — Drum engine packs & mixer
- `DrumKitPatch` v3 + hybrid sample/synth pads + sample loading/preload; 5 complete genre packs (Trap, Afro, Amapiano, House, Boom Bap) with pad maps, mixer/bus/sends/macros; migrate drum presets/starters; built-in pack selector.
- Full Drum faceplate: 4×4 pad grid, selected-pad editor, per-pad mixer rows, kit bus, send knobs (stored now; bus routing complete in Phase 5), sample picker/upload for pads.
- Update live/offline drum DSP (per-hit pad mixer/bus), tail calculation; tests for packs/pad sample playback.

### Phase 4 — Keys & Plucks sampler faceplates
- Sampler schema v3 extensions (`pan`, optional loop fade), migrations; audio engine pan/loop updates; sample preload for zones.
- Shared in-rack zone editor: DirectWave-style zone table, keyboard range map with draggable ranges, waveform editor with start/end/loop handles, add/duplicate/remove zone, sample picker + upload; validation.
- `KeysFaceplate` (zone-table hero) and `PlucksFaceplate` (waveform/pluck-shaping hero with compact zone editor sharing components); update presets/sample kits.

### Phase 5 — FX expansion + send/return buses
- New devices: Saturation/Distortion, EQ (with response graph), Compressor (with GR meter if feasible), Phaser/Flanger — schema, DSP, module UI, add-menu categories.
- Session-level send/return buses A/B (default Reverb/Delay), per-track sends, drum pad/kit sends, rack `SendsStrip`, mixer return strips + send rows; save/load/session v2; live/offline parity + tails + audition cleanup.

### Phase 6 — Surfaces, catalog, AI agent, polish
- Align `TrackMixerRail`, `MobileTrackStrip`/mobile sheet, `SoundCatalogDialog` (custom patch visibility, drag/drop, uploads, engine compatibility).
- AI studio commands/agent schemas/context/skill updates for new synth params, drum packs, sampler zones, FX devices, sends/returns, custom patches.
- Accessibility audit (keyboard/ARIA/touch targets), light/dark + accent theme audit, performance pass (knob dragging, graph updates), regression tests across audio-engine/shared/web.

---

## 9. Key files likely touched

- `packages/shared/src/schemas/{synth,sampler,studio-session,studio-agent,midi}.ts`
- `packages/shared/src/presets/{sound-engines,samples,vibe-starters,demo-amapiano}.ts`, new `drum-packs.ts` (and wavetable tables)
- `packages/audio-engine/src/{compiler,drums,sampler,effects,scheduler,exporters,index}.ts` + new synth/drum-kit/sends modules and tests
- `packages/studio-stage/src/rack/*` (new control primitives, graphs; keep Pixi graphs where useful)
- `apps/web/src/components/studio/RightStudioRack.tsx`, `rack/*` (new `engine/*`, `PatchBar`, `SendsStrip`, rewritten `RackEffectsPanel`), `TrackMixerRail.tsx`, `MobileTrackStrip.tsx`, `SoundCatalogDialog.tsx`, `StudioWorkspace.tsx`
- `apps/web/src/stores/use-studio-store.ts`, `apps/web/src/app/api/projects/[id]/save/route.ts`, project load/context helpers
- `apps/web/src/lib/ai/studio-commands.ts`, `apps/web/src/lib/ai/project-context.ts`, `apps/web/src/skills/daw-guidance/SKILL.md`

---

## 10. Risks & open items for approval

- **Scope:** Phase 2–5 are substantial DSP/schema additions. Each phase ends in a working, shippable slice; approval gate between phases.
- **Built-in preset migration:** breaking changes are acceptable, but every built-in preset/starter must be converted and tested; old saved projects will be normalized where reasonable.
- **Drum pack audio content:** existing built-in one-shots cover Amapiano/Afro/some Trap, but authentic Trap/Afro/House/Boom Bap packs may need a handful of new one-shot assets; confirm we can add/generate built-in samples in Phase 3.
- **Wavetable/FM quality & cost:** procedural wavetables + 2-op FM are planned first; higher-order FM is optional if needed.
- **Send buses:** assumed two fixed buses (A/Reverb, B/Delay) with editable return effects; swappable bus effect types or more buses can be added later if requested.
- **Custom patches:** project-local only in this plan; cloud library deferred.
- **Pattern preview for drums** was not selected as a must-have; excluded from Phase 3 unless requested.

Next step: approve this plan (or adjust the open items), then Phase 1 begins.
