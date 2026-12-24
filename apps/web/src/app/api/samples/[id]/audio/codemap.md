# audio/

## Responsibility
GET. Built-ins redirect to their public URL. User samples require the owner and redirect to a presigned URL.

## Design
Route Handler. No Server Actions.

## Flow
The browser navigates or fetches this path. Protected handlers resolve `auth.api.getSession({ headers })` and check ownership before a user-scoped read or write.

## Integration
Parent map: [../codemap.md](../codemap.md). Route table: [docs/development/data-auth-and-api.md](../../../../../../../../docs/development/data-auth-and-api.md).
