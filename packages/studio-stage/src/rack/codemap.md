# packages/studio-stage/src/rack/

## Responsibility
Presentational rack controls and curves: knobs, faders, filter and envelope graphs, sampler waveform, output scope.

## Design
Controls do not read audio params. `effect-controls.ts` lists one definition per `TrackEffect` type. Math helpers live in `math.ts`.

## Flow
Web faceplates pass values and `onChange`. The store applies the patch.

## Integration
Used by `apps/web/src/components/studio/rack`.
