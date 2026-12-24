# [projectId]/

## Responsibility
Loads StudioWorkspace with initialProjectId. Does not show the demo arrangement if load fails.

## Design
App Router page or route group. It does not own musical state.

## Flow
The browser navigates or fetches this path. Protected handlers resolve `auth.api.getSession({ headers })` and check ownership before a user-scoped read or write.

## Integration
Parent map: [../codemap.md](../codemap.md). Route table: [docs/development/data-auth-and-api.md](../../../../../../docs/development/data-auth-and-api.md).
