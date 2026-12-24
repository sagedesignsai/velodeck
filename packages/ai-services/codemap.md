# packages/ai-services/

## Responsibility
Model registry, co-producer agent, skills, and native MIDI, research, and speech tools.

## Design
Persistence is a port. This package does not import Drizzle or the S3 client. Skills are compiled from markdown into `src/generated/skills.ts`.

## Flow
Web `createProducerAgent` builds ports and calls the core, which returns a `ToolLoopAgent` limited to 12 steps.

## Integration
[docs/development/ai-coproducer.md](../../docs/development/ai-coproducer.md). Does not call `services/midi-mcp`.
