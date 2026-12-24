# packages/

## Responsibility
Workspace libraries shared by the web app.

## Design
`shared` is the contract package. `audio-engine`, `studio-stage`, and `ai-services` depend on it and not on each other. `ui` depends on none of them. `docs` renders the handbook and does not depend on the studio packages.

## Flow
Next transpiles these packages from TypeScript source. They are not published.

## Integration
See each package `codemap.md` and [docs/development/architecture.md](../docs/development/architecture.md).
