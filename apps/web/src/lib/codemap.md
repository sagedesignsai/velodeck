# apps/web/src/lib/

## Responsibility
Server and shared helpers: auth, the agent wrapper, quotas, R2, and sample URLs.

## Design
`agent.ts` is the web adapter around `@velodeck/ai-services`. It injects memory and R2 ports. It does not construct a second agent implementation.

## Flow
Route → `createProducerAgent` → core `ToolLoopAgent`. Persistence failures degrade to preview when R2 is missing.

## Integration
Browser command execution lives in `lib/ai`, not here.
