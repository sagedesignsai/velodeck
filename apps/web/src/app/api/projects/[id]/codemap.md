# [id]/

## Responsibility
GET returns project, studioState, guide, and chat. PATCH updates metadata. DELETE cascades children. Invalid studioState falls back to the newest MIDI artifact pack.

## Design
Route Handler. No Server Actions.

## Flow
The browser navigates or fetches this path. Protected handlers resolve `auth.api.getSession({ headers })` and check ownership before a user-scoped read or write.

## Integration
Parent map: [../codemap.md](../codemap.md). Route table: [docs/development/data-auth-and-api.md](../../../../../../../docs/development/data-auth-and-api.md).
