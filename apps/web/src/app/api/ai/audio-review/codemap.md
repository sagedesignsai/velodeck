# audio-review/

## Responsibility
POST. Signed-in project owner uploads a short WAV plus metrics. Gemini reviews it. Does not increment AI message quota.

## Design
Route Handler. No Server Actions.

## Flow
The browser navigates or fetches this path. Protected handlers resolve `auth.api.getSession({ headers })` and check ownership before a user-scoped read or write.

## Integration
Parent map: [../codemap.md](../codemap.md). Route table: [docs/development/data-auth-and-api.md](../../../../../../../docs/development/data-auth-and-api.md).
