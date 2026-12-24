# [...all]/

## Responsibility
GET and POST delegated to better-auth toNextJsHandler. Database failures become 503 database_unavailable.

## Design
Route Handler. No Server Actions.

## Flow
The browser navigates or fetches this path. Protected handlers resolve `auth.api.getSession({ headers })` and check ownership before a user-scoped read or write.

## Integration
Parent map: [../codemap.md](../codemap.md). Route table: [docs/development/data-auth-and-api.md](../../../../../../../docs/development/data-auth-and-api.md).
