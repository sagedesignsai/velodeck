# apps/web/src/components/

## Responsibility
Client UI for marketing, auth, the app shell, projects, and the studio.

## Design
Product components compose `@velodeck/ui` with Base UI `render`, not Radix `asChild`. Studio musical state stays in the Zustand store. Lens state stays in `StudioWorkspace`.

## Flow
Shell pages use `AppShell`. Studio pages use `StudioWorkspace`, which picks Vibe, Arrange, Shape, or Export.

## Integration
Stage pixels come from `@velodeck/studio-stage` or the legacy canvases in `components/studio`.
