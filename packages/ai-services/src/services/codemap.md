# packages/ai-services/src/services/

## Responsibility
Tool factories: MIDI, style beats, research, speech, ElevenLabs SFX, and stem encoding.

## Design
`createMidiTools` closes over BPM, key, and scale. `compose_original_beat` uses the arguments the model passed. One-loop generators use the closed-over context. Research tools no-op or return a clear failure when their API key is missing.

## Flow
Generated stems return preview notes and optional base64 MIDI. The web port uploads bytes and inserts `midi_artifacts`.

## Integration
DAW maps are read from `@velodeck/shared` JSON for tool context. The web agent does not expose `lock_project_parameters`.
