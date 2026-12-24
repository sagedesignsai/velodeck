# apps/web/src/db/

## Responsibility
Drizzle schema and Neon client.

## Design
`schema.ts` is the table list. `getDb()` creates a new HTTP client per call. Reads retry; writes do not. Foreign keys to `projects.id` cascade.

## Flow
Route handler → `getDb()` → Neon. `studio_state` jsonb is the arrangement. Scalar musical columns are duplicated on `projects`.

## Integration
[docs/development/data-auth-and-api.md](../../../../docs/development/data-auth-and-api.md).
