# packages/shared/src/

## Responsibility
Schema modules, theory helpers, arrangement math, style profiles, and preset catalogs.

## Design
`index.ts` re-exports the public surface. Session state, notes, synth, sampler, and agent commands are separate schema files so callers can import the barrel.

## Flow
A style profile does not build a session by itself. `ai-services` `buildStyleProfileBeat` consumes it. Vibe starters are hand-authored sessions.

## Integration
Subfolders: `schemas/`, `styles/`, `presets/`.
