# packages/studio-stage/

## Responsibility
Pixi v8 stages for arrangement, piano roll, drum pads, transport, and rack graphs.

## Design
Stages are controlled. They receive props and emit callbacks. They do not import the Zustand store or the audio engine.

## Flow
Web adapters in `components/studio` map store state to stage props and write edits back through store actions.

## Integration
[docs/development/audio-and-stage.md](../../docs/development/audio-and-stage.md).
