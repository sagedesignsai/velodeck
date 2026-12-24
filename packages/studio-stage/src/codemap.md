# packages/studio-stage/src/

## Responsibility
Stage components, hit testing, drum-pad layout, track colors, and the Pixi app hook.

## Design
`usePixiApp` owns the canvas so React strict mode does not share a WebGL context. `note-interactions.ts` is DOM-free and snaps to 0.25 beats. `TRACK_COLOR_MAP` matches the branding tokens.

## Flow
Pointer → stage callback → web adapter → store. Playhead arrives through `subscribePlayhead`, which the web app passes in.

## Integration
Legacy canvases still import track colors from this package.
