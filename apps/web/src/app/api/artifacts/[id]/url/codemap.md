# url/

## Responsibility
GET. Owner only. Presigned URL for the artifact R2 key. Calls checkExportQuota and does not increment midiExportsUsed. The studio UI does not call this route.

## Design
Route Handler. No Server Actions.

## Flow
The browser navigates or fetches this path. Protected handlers resolve `auth.api.getSession({ headers })` and check ownership before a user-scoped read or write.

## Integration
Parent map: [../codemap.md](../codemap.md). Route table: [docs/development/data-auth-and-api.md](../../../../../../../../docs/development/data-auth-and-api.md).
