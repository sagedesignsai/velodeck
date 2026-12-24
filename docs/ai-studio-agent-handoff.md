# VeloDeck Studio Agent: Coding Handoff

## Purpose

The VeloDeck AI co-producer acts as an Agent over a meaningful, explicitly bounded
subset of the Studio. It never implies it can operate the whole Studio, and it reports
actions as completed only after the browser has applied them and acknowledged the
verified result. Focused edits are reversible through Studio undo; destructive edits
pass through an explicit approval card bound to the exact command and expected targets.

This document describes the completed state of that boundary and what remains.

## Command/acknowledgement boundary (unchanged contract)

1. The browser sends a bounded snapshot of current Studio state with every chat request.
2. The model requests a typed Studio command through `apply_studio_command`.
3. The browser validates and routes the command:
   - direct store commands execute immediately against `useStudioStore`;
   - delivery commands run browser-only save/export workflows;
   - destructive commands wait for user approval in the Co-Producer panel.
4. The browser verifies the resulting store/download state and returns a structured
   acknowledgement (applied, blocked, or failed).
5. Session reconciliation accepts only outputs that match a stored
   `tool-apply_studio_command` call with identical inputs.

## What is implemented

### Phase 1 — Command boundary tested

- Shared Zod schemas (`packages/shared/src/schemas/studio-agent.ts`) are the single
  contract for snapshots, commands, and results, including approval classification
  (`studioCommandRequiresApproval`, `STUDIO_APPROVAL_REQUIRED_ACTIONS`), delivery
  routing (`isStudioDeliveryAction`), and `describeStudioCommand` labels.
- `apps/web/src/lib/ai/studio-commands.ts` executes commands against the real store
  with injectable `getState` for tests, verifies post-state after every mutation, and
  exposes pure receipt helpers (`resolveStudioCommandReceipt`,
  `rememberStudioCommandReceipt`) for replay deduplication.
- Test suites (vitest, run with `pnpm test` / `pnpm --filter <pkg> test`):
  - `packages/shared/src/schemas/studio-agent.test.ts` — schema acceptance/rejection,
    approval/delivery classification, result codes, snapshot bounds.
  - `apps/web/src/lib/ai/studio-commands.test.ts` — applied/verified state, missing
    targets, invalid inputs, stale-target blocks, approval gating, idempotent explicit
    state, snapshot projection, receipt replay and mismatch handling.
  - `apps/web/src/lib/ai/sessions.test.ts` — reconciliation accepts matching client
    acknowledgements and rejects altered inputs, invalid outputs, outputs for
    server-side tools, and oversized error text.
  - `apps/web/src/lib/ai/project-context.test.ts` — stored-project ownership,
    live-snapshot precedence, foreign-snapshot rejection, guest continuation.

### Phase 2 — Approval contract

- `delete_track` (requires `expectedName`), `delete_clip` (requires
  `expectedStartBeat`/`expectedLengthBeats`), and `restore_checkpoint` (requires
  `expectedLabel`) are approval-gated.
- Broad edits also require approval: multi-setting project changes, bar-range edits
  spanning more than four bars or 128 notes, and clip-note replacements over 256 notes.
- Executing them without approval returns `approval_required` without mutating state.
- The Co-Producer panel renders an approval card for those commands and describes the
  requested target/settings. Approving runs the command with `approvalGranted`;
  declining returns `approval_denied`. Stale expected targets or a project change
  while approval is pending block execution.
- Declined or stale approvals never mutate the store.

### Phase 3 — Musical inspection and clip-scoped editing

- `inspect_studio` now includes `selectionDetail`: bounded clip-local pattern notes for
  the selected track/clip (`clipLocalBeats` states the coordinate system) and drum pads
  for the selected drum track.
- `edit_clip_notes` replaces one clip's pattern using clip-local beats and a required
  `expectedNoteCount` staleness guard. Notes that extend outside the clip are blocked.
  `edit_bar_range` edits track notes in timeline beats. Both create undo history;
  bar-range edits also create checkpoints.
- `set_drum_pad` edits one drum pad (pitch/decay/tone) with an `expectedMidiNote` guard.
- Snapshot clip entries report clip-scoped note counts instead of track totals.

### Phase 4 — Arrangement and sound workflow completion

- Effect chain ordering is exposed via `move_track_effect`; add/update/remove remain
  focused and undoable with expected-target guards.
- Track and clip deletion are exposed behind the Phase 2 approval contract.
- Track ordering remains intentionally unexposed because the Studio store has no
  track-order mutation; do not add it without a store capability and tests.

### Phase 5 — Project settings and transport

- `set_project_settings` sets tempo, key, scale, loop length, and title as
  explicit idempotent values; the executor verifies each applied value.
- `control_transport` plays, stops, or seeks explicitly (no toggle-only commands).
- The chat route (`apps/web/src/lib/ai/project-context.ts`) resolves the agent's project
  context from the owned DB project overlaid by the validated live snapshot, so agent
  instructions match unsaved Studio edits for signed-in and guest sessions alike.

### Phase 6 — Save and delivery workflows

- `apps/web/src/lib/ai/studio-delivery.ts` runs browser-only `save_project` and
  `export_stem` (MIDI/WAV) workflows. Saving reuses the project save endpoints,
  marks the store saved, and reports `savedProjectId`; sandbox saves redirect to the
  new project route. Exports render through the audio engine and start a download,
  reporting `downloadStarted: true`; guests are blocked with a sign-in prompt.
- The Agent may claim a save or download only from the acknowledgement, never from
  intent.

### Existing non-Studio toolset (unchanged)

MIDI generation with in-tool persistence, research, SFX/speech, and memory tools
remain as previously implemented. DAW handoff guides are now optional export help,
not a project tool. The nonfunctional DAW folder injection tool stays removed.

## What is not complete

- **External DAW operation (Phase 7, conditional):** direct injection into
  FL Studio/GarageBand folders is unavailable until a real Tauri/native bridge with a
  permission flow exists. Do not restore an injection tool without defining permission,
  path validation, failure, and user-confirmation behavior first.
- **Piano-roll micro-editing:** note edits replace bounded sets (clip pattern or bar
  range); there is no per-note insert/delete command granularity. Add per-note
  commands only with expected-target guards if a use case demands them.
- **Track ordering:** not a store capability yet (see Phase 4 notes).
- **End-to-end verification:** unit tests do not run a browser chat stream, approval
  card, or actual save/export workflow. The headless agent harness
  (`pnpm agent:run`, see `docs/ai-agent-headless-harness.md`) runs the real producer
  agent and Studio store without HTTP/browser and covers tool loops and Studio edits;
  browser UI, HTTP route, and save/export workflows still need manual or browser
  integration verification before calling delivery and project-switch behavior
  production-safe.
- **Mid-request snapshot staleness:** `inspect_studio` returns the snapshot captured when
  the request started. A generated beat applied mid-request can therefore be absent from
  a same-request `inspect_studio` result; use `inspect_studio_notes` or a follow-up turn
  to confirm live state. This showed up in the live headless compose run.
- **Save/export edge cases:** test edits made during save and the browser download
  lifecycle. The export acknowledgement means a download was requested, not that a
  file was confirmed on disk.
- **Ordinary in-flight project binding:** pending approvals capture session/project
  identity, but verify a non-approval command or delivery call cannot execute against a
  different project if navigation happens while a stream is still active.
- **Lint:** ESLint remains unavailable in this workspace (`eslint` executable missing);
  typechecks, focused tests, and `git diff --check` are the verification gates.

## Verification performed for this state

- `pnpm typecheck` — 6/6 packages pass (`@velodeck/web`, `@velodeck/shared`,
  `@velodeck/ai-services`, `@velodeck/audio-engine`, `@velodeck/studio-stage`,
  `@velodeck/ui`).
- `pnpm test` — 12 shared schema tests, 36 web command/reconciliation/context tests,
  22 audio-engine tests, and 25 studio-stage tests pass (95 total).
- `git diff --check` — clean.

## Useful files

- `apps/web/src/lib/agent.ts` — tool registration and producer instructions
- `apps/web/src/lib/ai/studio-commands.ts` — snapshot projection, routing planner,
  receipt helpers, and store-command execution
- `apps/web/src/lib/ai/studio-delivery.ts` — browser save/export workflows
- `apps/web/src/lib/ai/project-context.ts` — agent project-context resolution
- `apps/web/src/lib/ai/sessions.ts` — chat persistence and client command-result
  reconciliation
- `apps/web/src/app/api/chat/route.ts` — server chat route and snapshot validation
- `apps/web/src/components/studio/AiCoProducerPanel.tsx` — client tool execution,
  approval card, receipts, and chat UI
- `apps/web/src/stores/use-studio-store.ts` — Studio state/actions/undo history
- `packages/shared/src/schemas/studio-agent.ts` — shared snapshot, command, and result
  schemas plus approval/delivery classification
- `apps/web/scripts/agent-harness.ts` — headless CLI runner, trace/state artifacts
- `apps/web/src/lib/ai/headless-agent.ts` — headless agent loop and browser-tool execution
- `docs/ai-agent-headless-harness.md` — harness usage, flags, parity notes, and limitations

## Suggested verification commands

```sh
pnpm typecheck
pnpm test
pnpm --filter @velodeck/web typecheck
pnpm --filter @velodeck/ai-services typecheck
git diff --check
```

Use the web lint script when ESLint is available in the workspace.
