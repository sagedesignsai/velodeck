# apps/web/src/app/api/

## Responsibility
HTTP API. Every endpoint is a Route Handler. There are no Server Actions.

## Design
Auth is `auth.api.getSession({ headers })` so cookies and Bearer tokens share a path. Ownership checks use `and(eq(id), eq(userId))` and return 404 when the row is missing.

## Flow
```mermaid
flowchart LR
  client[Browser] --> handler[route.ts]
  handler --> session[Better Auth]
  handler --> db[(Postgres)]
  handler --> r2[(R2)]
  handler --> agent[ToolLoopAgent]
```

## Integration
Route table: [docs/development/data-auth-and-api.md](../../../../../docs/development/data-auth-and-api.md).
