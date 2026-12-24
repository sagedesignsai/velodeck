# apps/web/src/hooks/

## Responsibility
Client hooks for auth, project lists, and the stage renderer switch.

## Design
`useAuth` wraps better-auth. `useStudioStageVariant` chooses Pixi or legacy and is independent of the audio-engine switch.

## Flow
Components call hooks. Hooks do not own the musical document.

## Integration
The store is imported directly by studio components, not through a hook.
