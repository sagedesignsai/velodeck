# packages/shared/

## Responsibility
Canonical musical contracts, theory, style profiles, presets, and DAW mappings.

## Design
Zod schemas are the source of truth. `daw-mappings.json` is the only DAW map. Do not copy it into TypeScript or Python.

## Flow
Web, audio, stage, and AI import `@velodeck/shared`. Save validates tracks with `StudioTrackStateSchema`.

## Integration
[docs/development/studio-session.md](../../docs/development/studio-session.md).
