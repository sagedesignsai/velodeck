# save/

## Responsibility
POST. Owner. Validates SaveStudioSchema and writes musical columns plus studioState version 2. Does not upload audio.

## Design
Route Handler. No Server Actions.

## Flow
The browser navigates or fetches this path. Protected handlers resolve `auth.api.getSession({ headers })` and check ownership before a user-scoped read or write.

## Integration
Parent map: [../codemap.md](../codemap.md). Route table: [docs/development/data-auth-and-api.md](../../../../../../../../docs/development/data-auth-and-api.md).
