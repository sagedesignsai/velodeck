# packages/audio-engine/src/

## Responsibility
Scheduler, voices, effect graph, sample cache, and exporters.

## Design
`note-playback.ts` routes a hit to drums, sampler, or synth. `compiler.ts` folds macros into the effective patch. Offline render uses the same effect definitions as the live TypeScript graph. The worklet is a second DSP implementation.

## Flow
Legacy clock: 25 ms tick, 0.5 s lookahead, 16th-note grid. Worklet clock: advance inside `process()`.

## Integration
Web export and audio review import `renderTrackOffline`, `renderProjectOffline`, and `encodeMidiFromNotes`.
