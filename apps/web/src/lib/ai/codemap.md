# apps/web/src/lib/ai/

## Responsibility
Co-producer browser and persistence logic: snapshots, command execution, delivery, sessions, streams, memory, guest quota, and audio review.

## Design
`executeStudioCommand` mutates the Zustand store and verifies the result. Approval-gated commands no-op without `approvalGranted`. `reconcileClientToolOutputs` rejects forged tool results.

## Flow
```mermaid
sequenceDiagram
  participant Panel as AiCoProducerPanel
  participant Cmd as studio-commands.ts
  participant Store as useStudioStore
  Panel->>Cmd: planStudioCommandExecution
  Cmd->>Store: execute or wait for approval
  Store-->>Panel: verified StudioCommandResult
```

## Integration
Schemas live in `packages/shared/src/schemas/studio-agent.ts`. Handbook: [docs/development/ai-coproducer.md](../../../../../docs/development/ai-coproducer.md).
