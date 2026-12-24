# packages/ui/src/components/

## Responsibility
Visual primitives. Most files are the shadcn-style catalog. Product-specific files are the chat set.

## Design
Primitives wrap `@base-ui/react`. Product chat files are `message`, `bubble`, `trace`, `attachment`, `marker`, `message-scroller`, `ai-elements`, and `questionnaire`.

## Flow
`AiCoProducerPanel` composes `Bubble` with `Chat`, `ChatTurn`, `PromptInput`, `Reasoning`, and `Tool` from `ai-elements`.

## Integration
Do not add studio domain types here.
