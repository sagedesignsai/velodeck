# packages/shared/src/schemas/

## Responsibility
Zod contracts for notes, sessions, sounds, agent commands, styles, guides, and quotas.

## Design
`studio-session.ts` is the saved document. `studio-agent.ts` is the bounded snapshot and command union. `midi.ts` is the note and clip shape. Commands that name an existing object carry an expected-target field.

## Flow
Browser validates commands with these schemas before mutating the store. The chat route validates the snapshot the same way.

## Integration
Approval helpers `studioCommandRequiresApproval` and `isStudioDeliveryAction` live next to the command union.
