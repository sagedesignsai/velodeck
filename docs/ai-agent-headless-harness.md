# Headless AI Agent Harness

The headless harness runs the real VeloDeck co-producer from the terminal with
no browser, Next.js server, auth, Postgres, or object storage. It is meant for
coding agents and developers who need to understand agent steps, inspect tool
outputs, reproduce bugs, and test Studio edits without clicking through the UI.

## Quick start

```sh
# One turn (positional prompt or --prompt)
pnpm agent:run -- "Create an Amapiano beat at 112 BPM in A minor."

# Multi-turn conversation in one process
pnpm agent:run -- \
  --prompt "Create an Amapiano beat at 112 BPM in A minor." \
  --prompt "Lower the bass volume to 0.65 and confirm the new level."

# Continue a previous run from its saved Studio state
pnpm agent:run -- \
  --state-in /tmp/opencode/velodeck-agent/<run>/studio-state.json \
  --prompt "What tracks are in the Studio now?"
```

The model defaults to `VELODECK_MODEL_ID` or the first configured provider from
`apps/web/.env.local`. Override it with `--model provider:model`, for example
`--model alibaba:deepseek-v4.1-flash-1214`.

Run `pnpm agent:run -- --help` for every flag.

## What actually runs

The harness imports the same code the app uses:

- `createProducerAgent` from `@velodeck/ai-services` (real tools, instructions,
  skill catalog, memory injection, and model registry)
- the real Studio Zustand store (`apps/web/src/stores/use-studio-store.ts`)
- `executeStudioCommand`, `executeStudioNotesInspection`,
  `planStudioCommandExecution`, and `createStudioSnapshot` from
  `apps/web/src/lib/ai/studio-commands.ts`
- the same generated-stems-to-tracks mapping the Co-Producer panel uses
  (`apps/web/src/lib/ai/generated-tracks.ts`)

Each loop iteration rebuilds the agent with a fresh Studio snapshot and project
context, mirroring a new browser chat request.

### Browser-bound tools

These tools have no server `execute` in production. The headless runner handles
them in-process:

| Tool | Headless behavior |
| --- | --- |
| `apply_studio_command` | Runs against the real Studio store through `planStudioCommandExecution` / `executeStudioCommand`. Approval-gated commands follow `--approve` / `--approve-actions`. Delivery commands (`save_project`, `export_stem`) return a clear `execution_failed` because they require the browser. |
| `inspect_studio_notes` | Runs live against the current Studio store. |
| `review_studio_audio` | Returns `review_unavailable` because it needs browser audio rendering and Gemini consent; no audio is sent. |

Generated beats from `compose_original_beat` and `generate_*` tools are mapped to
Studio tracks and applied automatically (`--apply-generated auto`). The browser
panel applies compose results automatically only when the Studio is empty and
otherwise shows a pending MIDI card; use `--apply-generated append|replace|none`
to change headless behavior.

## Output and artifacts

Every run prints a readable timeline of requests, assistant text, tool calls,
tool results, Studio applications, and token usage:

```text
▶ Turn 1: Create an Amapiano beat at 112 BPM in A minor.
  ↳ request 1 · C minor · 120 BPM · 0 track(s)
  · load_skill {"name":"producing-amapiano"}
  ✓ load_skill → ...
  · apply_studio_command set_project_settings {"bpm":112,"musicalKey":"A","scale":"minor"}
  ─ finish=tool-calls · stoppedBy=tool-without-execute · 66,005 in / 260 out tokens
  ✓ apply_studio_command [headless] (8ms) → success=true · Updated project settings: ...
  ↳ request 2 · A minor · 112 BPM · 0 track(s)
  · compose_original_beat {"title":"...","styleProfile":"amapiano",...}
  ✓ compose_original_beat → success=true · persisted=true · stems=4 [...]
  ⚙ studio: replaced arrangement with 4 generated track(s) · active style amapiano v1
```

Artifacts are written under `--out-dir` (default
`/tmp/opencode/velodeck-agent/<timestamp>`):

- `trace.jsonl` — one JSON event per line (`turn-start`, `request-start`,
  `tool-call`, `tool-result`, `studio-applied`, `step-finish`,
  `request-finish`, `error`, etc.). Long arrays and base64 fields are truncated.
- `studio-state.json` — full serialized Studio state (project settings, tracks
  with all notes, patches, send buses, active style profile). Reuse it with
  `--state-in`.
- `memory.json` — final in-memory user memory (`core.md`, etc.). Seed with
  `--memory-in <file>`.
- `stems/<packId>/*.mid` — generated MIDI files.
- `sfx/` and `voice/` — generated SFX/speech files when requested.

Use `--json` to emit sanitized JSONL events plus a final `summary` object on
stdout instead of the readable timeline.

## Debugging a run

- Inspect `trace.jsonl` for exact tool inputs and outputs.
- Inspect `studio-state.json` for the resulting arrangement.
- Use `--approve` to simulate approving approval cards, or
  `--approve-actions delete_track,restore_checkpoint` to approve selectively.
- Use `--guest` to test guest behavior (no memory).
- Use `--show-reasoning` when the model emits reasoning deltas.
- Use `--debug` (or `VELODECK_HARNESS_DEBUG=1`) to print stack traces.

### Parity notes and known behavior

- **Request-start snapshots:** `inspect_studio` reads the snapshot captured at
  the start of the current request, exactly like the browser chat route. If
  `compose_original_beat` runs and the harness/panel applies the generated
  tracks later in that same request, a mid-request `inspect_studio` can still
  report the older track list until the next request (for example after a
  client tool call or a follow-up user turn). Use `inspect_studio_notes` or a
  follow-up turn to verify live state.
- **Auto-apply difference:** in a populated browser Studio, generated beats wait
  in a pending MIDI card until the user applies them. The headless default
  applies them automatically so follow-up edits can be tested. Use
  `--apply-generated none` to inspect the pending-card flow instead.
- **Not covered:** HTTP route behavior (auth, sessions, SSE persistence,
  quotas), DB/R2 writes, and browser save/export/download. Those still need
  route tests or browser integration tests.

## Deterministic tests

`apps/web/src/lib/ai/headless-agent.test.ts` uses `MockLanguageModelV4` from
`ai/test` to drive the real producer agent through compose → Studio command →
fresh snapshot inspection → final answer with no network calls. It also covers
approval policy, browser-only tool failures, multi-turn history, and state
restore:

```sh
pnpm --filter @velodeck/web exec vitest run src/lib/ai/headless-agent.test.ts
```

## Optional tooling from the AI SDK

- **AI SDK DevTools** (`@ai-sdk/devtools`) can capture and visually inspect runs
  (`registerTelemetry(DevToolsTelemetry())`) in a local web UI. It is not
  installed yet; the JSONL trace covers the same needs without a new dependency.
- **`@ai-sdk/tui`** provides an interactive terminal UI for `ToolLoopAgent`.
  The harness intentionally uses a non-interactive script so coding agents can
  read deterministic stdout, JSONL, and exit codes.

## Suggested next step

Add an eval/scenario runner on top of `runHeadlessAgent` that asserts expected
Studio state and tool sequences for core prompts (compose, edit, approval,
guest, delivery failure), turning ad-hoc traces into regression checks.
