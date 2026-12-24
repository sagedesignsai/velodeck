# packages/ai-services/src/

## Responsibility
Agent construction, provider registry, skill loader, and tool modules.

## Design
Client tools `apply_studio_command`, `inspect_studio_notes`, and `review_studio_audio` have no `execute`. Server tools do. `includeParameterLock` is false for the web agent because projects have no target DAW.

## Flow
Instructions quote the resolved BPM, key, and scale. `inspect_studio` returns the request snapshot. Live note reads happen in the browser.

## Integration
`services/midi.ts` encodes MIDI in TypeScript. `style-composer.ts` applies style profiles.
