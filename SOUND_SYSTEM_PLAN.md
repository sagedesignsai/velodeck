# Sound System Plan

## Goal

Make instruments, reusable sounds, and track effects a core part of VeloDeck's
standalone music-making workflow. Users should be able to choose and shape
sounds, arrange and play them, save their work, and export audio without
depending on AI.

## Product direction

Build a programmable sound engine and a catalog of presets on top of it. Sounds
should be saved configurations of the engine, not hardcoded UI cases.

AI-generated synth sounds should initially be editable presets: AI returns a
validated patch that the user can audition, adjust, save, and choose to apply.
Generated recordings such as one-shots and loops are a different kind of asset
and should be added to the same catalog later, using sample playback.

## Decisions

- **First instrument capability:** strengthen the existing subtractive synth.
- **Longer-term engine direction:** support subtractive, FM, wavetable, and
  sample-based instruments. Do not require all of these in the first release.
- **First AI sound workflow:** prompt-to-editable synth preset.
- **Initial catalog:** a compact, curated selection spanning keys and plucks,
  bass, leads, pads and textures, and drums and percussion.
- **Catalog UI:** a polished sound dialog opened from a track. Auditioning is
  non-destructive; applying a sound is explicit and targets that track.
- **Preset ownership:** users can save presets to a project and reuse them in
  their personal library across projects.
- **Effects placement:** ordered, per-track effects chains. Shared sends and
  master processing can be considered later.
- **Initial effects families:** EQ/filter, reverb, delay, modulation, and
  creative time effects.
- **Effects controls:** simple high-impact controls first, with expandable
  advanced parameters.
- **Effects workflow:** users can add, remove, enable, and reorder effects.
- **AI effects:** defer generated effect-chain suggestions until after
  instrument preset generation is established.

## Phased plan

### 1. Establish sound and effect data contracts

- Define a saved instrument/source model that can accommodate the current
  subtractive synth and later support FM, wavetable, and samples.
- Define a saved, ordered per-track effects-chain model.
- Preserve compatibility with existing projects and synth/drum presets.
- Keep generated presets schema-validated and constrained to supported engine
  capabilities; do not execute AI-generated code.
- Ensure project data can reopen without relying on transient UI state.

### 2. Improve the subtractive synth and build the catalog experience

- Strengthen the existing oscillator, envelope, and filter-based synth so it
  is predictable and expressive enough to support a useful preset library.
- Build a curated starter library with a compact selection across all five
  prioritized sound families.
- Add the track-scoped sound dialog with browsing, preview, and explicit apply.
- Make applying or replacing an instrument preserve the track's notes and
  arrangement clips.
- Support saving and reusing presets across projects.

### 3. Add the first track effects rack

- Implement the initial effect families: EQ/filter, reverb, delay, modulation,
  and creative time effects.
- Support adding, removing, enabling, and reordering effects.
- Present a small number of useful controls by default and expose deeper
  controls on demand.
- Keep the effects rack useful without AI.
- Use consistent effect definitions and settings for real-time playback and
  WAV export.

### 4. Add AI prompt-to-preset generation

- Let users describe an instrument and receive a candidate patch within the
  supported synth schema.
- Validate generated patches before audition or save.
- Allow users to audition and adjust a candidate before applying it to a
  track.
- Save accepted presets to the current project and the user's reusable library.
- Keep generation optional; built-in instruments and catalog browsing continue
  to work without AI.

### 5. Expand engine types and generated audio assets

- Add FM, wavetable, and sample-based instruments in stages, based on product
  needs and the stability of the initial engine.
- Add reusable generated one-shots and loops as audio assets, distinct from
  synth-patch presets.
- Support previewing and using generated audio in projects.
- Consider AI-generated effect-chain suggestions after the instrument workflow
  is established.

## First milestone

A user can open the sound dialog from a track, audition and apply a curated
preset, play the track, save and reopen the project, and hear the same
instrument in WAV export. Applying a new sound must not alter the track's notes
or clips.

## Success criteria

- Sound selection and basic instrument use work without AI.
- Presets are reusable and survive project save/reopen.
- Applying a sound is explicit and does not damage existing musical content.
- Track effects and their order persist with the project.
- Live playback and WAV export use the same instrument and effect settings.
- AI-generated presets are validated, editable, auditionable, and optional.
- The initial catalog has meaningful coverage across all prioritized sound
  families without requiring a large library at launch.

## Out of scope for the initial release

- Implementing every synthesis method and a general-purpose modular patch graph
  at once.
- Treating generated recordings as synth patches.
- AI-generated effect chains.
- Shared effect sends or master-bus processing.
- A public community preset marketplace.
