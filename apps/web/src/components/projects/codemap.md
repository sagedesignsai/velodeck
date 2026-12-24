# apps/web/src/components/projects/

## Responsibility
Create-project dialog and starter MIDI preview used by the projects page.

## Design
Starters come from `VIBE_STARTERS`. Create posts `/api/projects`.

## Flow
Projects page → dialog → `POST /api/projects` → navigate to `/studio/:id`.

## Integration
`useProjects` in `hooks/` owns the list query.
