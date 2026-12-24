# packages/ui/

## Responsibility
Shared Base UI and Tailwind components, including product chat primitives.

## Design
Imports are path exports: `@velodeck/ui/components/*`, `@velodeck/ui/lib/utils`. Composition uses the Base UI `render` prop. `cn` is `clsx` plus `tailwind-merge`.

## Flow
Web and future shells import components. This package does not know about tracks or projects.

## Integration
Chat should prefer `message`, `bubble`, `trace`, `attachment`, `marker`, `message-scroller`, and `ai-elements`.
