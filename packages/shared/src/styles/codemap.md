# packages/shared/src/styles/

## Responsibility
Deterministic style profiles for original beat generation.

## Design
Each file exports one `StyleProfile`. `index.ts` registers them. Ids match `StyleProfileIdSchema`: amapiano, sa_afropop, sa_gospel, gqom, kwaito, three SA hip-hop profiles, pop, and afrobeats.

## Flow
The agent passes `styleProfile` to `compose_original_beat`. `buildStyleProfileBeat` walks the profile and returns notes, patches, and `styleEvidence`.

## Integration
Skills in `ai-services` tell the model which id to pass. The profile, not the prompt, supplies the groove.
