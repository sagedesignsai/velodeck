# ai/

## Responsibility
Parent of image, video, model, and audio-review handlers. These are direct routes, not co-producer tools, except that the browser calls audio-review after consent.

## Design
Route Handler. No Server Actions.

## Flow
The browser navigates or fetches this path. Protected handlers resolve `auth.api.getSession({ headers })` and check ownership before a user-scoped read or write.

## Integration
Parent map: [../codemap.md](../codemap.md). Route table: [docs/development/data-auth-and-api.md](../../../../../../docs/development/data-auth-and-api.md).
