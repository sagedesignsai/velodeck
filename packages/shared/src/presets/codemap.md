# packages/shared/src/presets/

## Responsibility
Built-in sessions, sound engines, drum packs, samples, wavetables, and the Amapiano demo.

## Design
Presets are data, not UI branches. `SOUND_ENGINES` is the rack catalog. `VIBE_STARTERS` are full starter sessions. `DEMO_AMAPIANO_113BPM` is the sandbox initial state.

## Flow
`applySoundPreset` copies a preset onto a track. `applyVibeStarter` replaces the session.

## Integration
Shipped audio files live under `apps/web/public/samples`, not in this folder.
