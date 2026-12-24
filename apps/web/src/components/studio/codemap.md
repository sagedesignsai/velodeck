# apps/web/src/components/studio/

## Responsibility
The studio shell: lenses, transport, mixer, rack, canvases, and the co-producer dock.

## Design
`StudioWorkspace` owns lens, load, save, and shortcuts. Musical edits go through `useStudioStore`. Pixi and legacy canvases are selected by `useStudioStageVariant` and must call the same store actions.

## Flow
```mermaid
flowchart TB
  ws[StudioWorkspace]
  ws --> vibe[VibeLens]
  ws --> arrange[PlaylistCanvas]
  ws --> shape[ShapeLens]
  ws --> deliver[DeliverLens]
  ws --> rack[RightStudioRack]
  ws --> ai[AiCoProducerPanel]
  arrange --> store[useStudioStore]
  shape --> store
  ai -->|acknowledgement| store
```

## Integration
Handbook: [docs/development/studio-session.md](../../../../../docs/development/studio-session.md) and [docs/development/audio-and-stage.md](../../../../../docs/development/audio-and-stage.md).
