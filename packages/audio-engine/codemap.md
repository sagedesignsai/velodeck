# packages/audio-engine/

## Responsibility
Playback, synthesis, sampling, effects, sends, and MIDI/WAV export.

## Design
The store depends on `PlaybackScheduler`. `TransportScheduler` is the legacy lookahead graph. `WorkletTransportScheduler` posts to `/worklets/velodeck-engine.js` and falls back to the legacy scheduler if the worklet fails.

## Flow
`setTracks` → expand clips → voice → inserts → A/B sends → master.

## Integration
[docs/development/audio-and-stage.md](../../docs/development/audio-and-stage.md). Depends only on `@velodeck/shared`.
