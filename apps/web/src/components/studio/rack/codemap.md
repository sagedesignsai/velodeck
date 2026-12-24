# apps/web/src/components/studio/rack/

## Responsibility
Selected-track rack: patch bar, effects, sends, and the open-section event.

## Design
Faceplates are engine-specific panels. Graphs and knobs may come from `@velodeck/studio-stage`. `OPEN_RACK_SECTION_EVENT` lets other panels ask the rack to focus a section.

## Flow
Store selection → faceplate → `updateTrackSynthPatch` / effect / send actions → `scheduler.setTracks`.

## Integration
Does not own playback. The store notifies the scheduler.
