# usage/

## Responsibility
GET. Signed-in users get the usage_ledger snapshot. Anonymous callers get a zeroed guest payload that does not read the guest-turn cookie.

## Design
Route Handler. No Server Actions.

## Flow
The browser navigates or fetches this path. Protected handlers resolve `auth.api.getSession({ headers })` and check ownership before a user-scoped read or write.

## Integration
Parent map: [../codemap.md](../codemap.md). Route table: [docs/development/data-auth-and-api.md](../../../../../../docs/development/data-auth-and-api.md).
