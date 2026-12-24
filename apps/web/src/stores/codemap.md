# apps/web/src/stores/

## Responsibility
The live studio session and the process-wide playback scheduler.

## Design
`useStudioStore` is the editor. `createLiveScheduler` picks `WorkletTransportScheduler` or `TransportScheduler` and stores it on `globalThis` so refresh does not start a second graph. Playhead listeners are module functions, not React state.

## Flow
UI and command executor call store actions. Actions that change sound call `scheduler.setTracks` or transport methods.

## Integration
Persisted shape is `StudioSessionState`. The store also holds undo, checkpoints, and transport, which are not saved.
