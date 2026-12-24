# apps/web/src/components/studio/rack/faceplate/

## Responsibility
Engine faceplates: drums, keys, plucks, synth, sampler zones, macros, and shared tone sections.

## Design
Presentational controls bind to store patch updaters. Applying a preset replaces the sound and leaves notes and clips alone.

## Flow
Knob or select → store updater → scheduler refresh.

## Integration
Patch shapes are `SynthPatch`, `SamplerPatch`, and `DrumKitPatch` from `@velodeck/shared`.
