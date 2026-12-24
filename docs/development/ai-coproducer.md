# AI co-producer

The co-producer is a tool-loop agent with a hard boundary: it may describe
music and request typed edits, but the browser is the only process that
mutates the studio. A tool result is the only thing the model is allowed
to treat as success.

## Where the agent is built

Two functions share the name `createProducerAgent`.

| Function | File | Role |
| --- | --- | --- |
| Web wrapper | `apps/web/src/lib/agent.ts` | Builds the persistence ports (memory, R2 MIDI, SFX, speech) and calls the core. |
| Core | `packages/ai-services/src/agent.ts` | Constructs `ToolLoopAgent`, instructions, and tools. |

`POST /api/chat` imports the wrapper from `@/lib/agent`. Do not call the
core from a route without the wrapper, or generated MIDI and speech will
not be stored and memory will be missing.

```mermaid
flowchart LR
  panel[AiCoProducerPanel]
  wrapper["apps/web createProducerAgent"]
  core["ai-services createProducerAgent"]
  loop[ToolLoopAgent]

  panel -->|POST /api/chat| wrapper
  wrapper -->|memory and R2 ports| core
  core --> loop
```

The core agent:

- Model: `getLanguageModel(modelId)` from `packages/ai-services/src/registry.ts`.
- Stops after 12 steps (`stopWhen: isStepCount(12)`).
- Injects `core.md` user memory in `prepareCall` when the user is signed
  in. That text is labeled as user-provided context, not instructions.
- Has no MCP client. Close-on-error MCP cleanup in root `AGENTS.md` does
  not apply to this path.

Default model id is Alibaba `deepseek-v4.1-flash-1214`
(`ALIBABA_DEFAULT_MODEL_ID`). Provider selection is
`resolveAlibabaProviderConfig` in `packages/ai-services/src/alibaba/config.ts`.
Token Plan (`sk-sp-` keys, Token Plan hosts) fails closed when
`NODE_ENV=production`. Production must use Model Studio
(`ALIBABA_PROVIDER_MODE=model-studio`, `ALIBABA_API_KEY`). Other providers
are optional and appear in the panel only when their env key is set.
The panel stores the user's pick in `localStorage` under
`velodeck-ai-model-id`.

When the request omits `modelId`, `resolveDefaultModelId()` walks:
`VELODECK_MODEL_ID` if set, else configured Alibaba, else AI Gateway
`gateway:openai/gpt-4o`, else Gemini `gemini:gemini-2.5-flash`, else
OpenRouter `openrouter:openai/gpt-4o-mini`, else Groq
`groq:llama-3.3-70b-versatile`, else `openai:gpt-5`. The last step is
returned even when `OPENAI_API_KEY` is missing. NVIDIA and v0 are
selectable when keyed, but they are not in that fallback chain. A set but
unconfigured Alibaba override throws `AlibabaProviderConfigError`. A
broken Alibaba environment (`getAlibabaProviderStatus().error`) also
throws before the chain falls through to another provider.

`GET /api/ai/models` lists configured, chat-capable models. The panel sends
the chosen id back as `modelId`. Unknown or unconfigured ids are rejected
with `invalid_model` or `provider_not_configured`.

## Request path

`AiCoProducerPanel` uses AI SDK `useChat`. Every send attaches a fresh
snapshot:

```text
prepareSendMessagesRequest
  studioSnapshot: createStudioSnapshot(useStudioStore.getState())
  modelId from the panel ref
POST /api/chat
```

`apps/web/src/app/api/chat/route.ts`:

1. `auth.api.getSession({ headers })`. A thrown lookup is 503, not 401.
2. Zod-parse the body (`id`, `messages` ≤ 100, `projectContext`, optional
   `studioSnapshot`, optional `modelId`).
3. Attachments: at most 3 files, PNG/JPEG/WebP/GIF/PDF, data URLs, 2 MB each.
4. Guests: `readGuestTurnCount` cookie, also considering
   `guestMessageCount`. Two turns, then 401 `authentication_required`.
   The cookie is signed in `apps/web/src/lib/ai/guest-quota.ts`.
5. Signed-in: load the project only if `projects.userId` matches. Quota
   via `checkAiQuota`. A foreign project is not a sandbox.
6. `resolveAgentProjectContext` merges the stored project with the live
   snapshot. The live snapshot wins for musical settings. A snapshot for
   a different project is rejected (see `project-context.test.ts`).
7. `getOrCreateChatSession`, `loadChatMessages`,
   `reconcileClientToolOutputs` so a resumed turn cannot forge a tool
   result.
8. Stream with `maxDuration = 60`. Chunks go to `chat_stream_chunks`.
   `POST /api/chat/:id/stop` aborts the in-memory controller.
   `GET /api/chat/:id/stream` resumes from the last sequence.

Guest chats are not written to `chat_sessions`. Signed-in transcripts are
`chat_messages.parts` JSON.

## Tools

Server-executed tools (have `execute`):

| Tool | Module | Effect |
| --- | --- | --- |
| `compose_original_beat` | `services/midi.ts` | Deterministic 8–32 bar, four-stem beat. Profile path or legacy groove. |
| `generate_drum_midi` | `services/midi.ts` | One drum loop. |
| `generate_harmonic_midi` | `services/midi.ts` | Chord loop. |
| `generate_bass_and_melody_midi` | `services/midi.ts` | Bass and melody loops. |
| `search_daw_guides` | `services/research.ts` | Curated plus Tavily/Exa-style DAW lookup. |
| `discover_music_references` | `services/research.ts` | Public production traits. Not a sample-copying tool. |
| `scrape_production_doc` | `services/research.ts` | Firecrawl scrape of a production doc. |
| `serper_web_search` | `services/research.ts` | Serper web search. |
| `generate_sfx_riser` | `services/elevenlabs.ts` | ElevenLabs SFX. Optional R2 persist via `persistSfx`. |
| `speak_text` | `services/speech.ts` | Alibaba Qwen TTS when configured, otherwise Cartesia. Optional R2 persist. |
| `memory` | `agent.ts` | view/search/recall/create/update on `user_memories`. Signed-in only. |
| `load_skill` | `skills.ts` | Full text of one installed skill. |
| `read_skill_reference` | `skills.ts` | One whitelisted reference file. |
| `inspect_studio` | `agent.ts` | Returns the request snapshot. No live read. |

`lock_project_parameters` is omitted. The web wrapper sets
`includeParameterLock: false` because projects no longer have a target DAW.

Client-executed tools (no server `execute`; the panel's `onToolCall`
supplies the output):

| Tool | Browser behavior |
| --- | --- |
| `apply_studio_command` | Validate, maybe ask approval, run `executeStudioCommand` or `executeStudioDeliveryCommand`, return `StudioCommandResult`. |
| `inspect_studio_notes` | `executeStudioNotesInspection` against the store at call time. |
| `review_studio_audio` | Consent card, then a short rendered WAV to `POST /api/ai/audio-review`. Guests are refused before any audio is sent. Pending MIDI cards also block review. |

Generated stems are not automatically the arrangement. The agent
instructions say an empty studio may apply them and a populated studio
keeps them in the pending MIDI card until the user applies. Do not report
a beat as arranged until an acknowledgement or the store says so.
`persistGeneratedMidiStems` in the web wrapper uploads `.mid` bytes to
`projects/:projectId/:packId/:fileName` and inserts `midi_artifacts`.
Guests get a preview and `persisted: false`. Missing R2 credentials make
signed-in stems preview-only rather than a thrown 500.

## Command contract

`StudioCommandSchema` is a Zod union in
`packages/shared/src/schemas/studio-agent.ts`. One command, one action.
The agent instructions tell the model to call `apply_studio_command` once
per focused change.

Actions (`STUDIO_COMMAND_ACTIONS`):

- Arrangement: `add_track`, `duplicate_track`, `delete_track`, `add_clip`,
  `duplicate_clip`, `delete_clip`, `trim_clip`, `move_clip`, `select_target`.
- Mixer: `set_track_volume`, `set_track_mute`, `set_track_solo`,
  `set_track_send`, `update_send_bus`.
- Sound: `set_sound_preset`, `set_track_macro`, `set_synth_patch`,
  `set_sampler_patch`, `update_sampler_zone`, `set_drum_pack`,
  `set_drum_pad`, `update_drum_bus`, `add_track_effect`,
  `update_track_effect`, `remove_track_effect`, `move_track_effect`,
  `save_custom_patch`, `delete_custom_patch`.
- Notes: `edit_clip_notes` (clip-local, `expectedNoteCount`),
  `edit_bar_range` (timeline beats).
- History: `undo_last_edit`, `redo_last_edit`, `restore_checkpoint`.
- Session: `set_project_settings`, `control_transport`.
- Delivery: `save_project`, `export_stem`.

`studioCommandRequiresApproval` returns true for:

- Always: `delete_track`, `delete_clip`, `delete_custom_patch`,
  `restore_checkpoint` (`STUDIO_APPROVAL_REQUIRED_ACTIONS`).
- `set_project_settings` when more than one of bpm/key/scale/loop/title
  is present.
- `edit_bar_range` longer than 4 bars or with more than 128 notes.
- `edit_clip_notes` with more than 256 notes.

The panel does not execute those until the user approves the exact
command. Decline returns `approval_denied` and does not mutate the store.
A stale expected target returns `target_not_found` or `invalid_state`.
Running an approval-gated command without `approvalGranted` returns
`approval_required` and does not mutate.

Delivery actions (`save_project`, `export_stem`) go through
`executeStudioDeliveryCommand`, not the store mutator. Guest delivery is
blocked with a sign-in prompt.

Results are `StudioCommandResultSchema`: `success: true` plus a short
summary and optional created ids, or `success: false` with
`target_not_found`, `invalid_state`, `execution_failed`,
`approval_required`, or `approval_denied`.

Receipts (`resolveStudioCommandReceipt` / `rememberStudioCommandReceipt`)
dedupe a tool-call id for the life of the tab (`sessionStorage`). Replay
returns the original result. `reconcileClientToolOutputs` in
`sessions.ts` refuses client outputs that do not match a stored
`tool-apply_studio_command` call with the same input. That is what stops
a resumed request from claiming a delete succeeded when the user denied
it.

## Sequence

```mermaid
sequenceDiagram
  participant User
  participant Panel as AiCoProducerPanel
  participant Chat as POST /api/chat
  participant Agent as ToolLoopAgent
  participant Store as useStudioStore

  User->>Panel: message
  Panel->>Chat: messages, projectContext, studioSnapshot, modelId
  Note over Chat: guest cap, ownership, quota, reconcile tool outputs
  Chat->>Agent: agent.stream, max 12 steps
  alt server tool
    Agent->>Agent: execute in Node
    Agent-->>Panel: tool result in this stream
  else apply_studio_command
    Agent-->>Panel: tool call, stream ends
    Panel->>Panel: planStudioCommandExecution
    alt approval required
      Panel->>User: approval card
      User-->>Panel: Approve or Decline
    end
    Panel->>Store: executeStudioCommand or delivery workflow
    Panel->>Chat: addToolOutput then automatic POST
    Note over Chat: no second AI-message charge
    Chat->>Agent: continuation
  end
  Agent-->>User: text only after tool results exist
```

```mermaid
flowchart TD
  call["apply_studio_command"]
  plan[planStudioCommandExecution]
  bad["invalid_state"]
  delivery[executeStudioDeliveryCommand]
  gate{User approves this exact command?}
  denied[approval_denied]
  run["executeStudioCommand and verify store"]
  ack[addToolOutput]

  call --> plan
  plan -->|invalid| bad --> ack
  plan -->|save or export| delivery --> ack
  plan -->|approval| gate
  gate -->|no| denied --> ack
  gate -->|yes| run --> ack
  plan -->|direct| run
```

Receipts live in memory and `sessionStorage` at
`velodeck:studio-command:{sessionId}:{toolCallId}`. A replay with the same
tool-call id returns the stored result and does not mutate again. A second
`POST /api/chat` while `activeStreamId` is set returns 409 `stream_active`.
A snapshot whose project id does not match the owned project returns 409
`studio_state_mismatch`. `GET /api/chat/:id/stream` marks a stream failed
when `updatedAt` is older than 90 seconds.

## Skills

Skills are markdown under `packages/ai-services/src/skills/*/SKILL.md`,
compiled into `src/generated/skills.ts` by `pnpm --filter @velodeck/ai-services skills:build`.
`pretest` and `pretypecheck` run that build. If a skill change is invisible
to the agent, the generated file is stale.

| Skill | Use |
| --- | --- |
| `beat-production` | Complete beats that do not match a genre skill. |
| `producing-amapiano` | Amapiano / log drum. |
| `producing-sa-grooves` | SA Afropop, SA Gospel, Gqom, Kwaito. |
| `producing-sa-hiphop` | SA hip-hop trap, boom bap, local/vernacular. |
| `producing-pop` | Contemporary pop. Not SA Afropop. |
| `producing-afrobeats` | Afrobeats / Afrofusion. Not Amapiano. |
| `sound-design` | Patches, kits, effects, mix balance. |
| `daw-guidance` | Optional FL / GarageBand / GM handoff. |
| `research` | Factual lookups. |
| `memory` | Stable preferences the user asked to remember. |

References next to a skill are not automatically in the prompt.
`read_skill_reference` loads one by the id `load_skill` returned.

## Other AI routes

These are not the co-producer loop. They are direct Route Handlers.

| Route | Purpose |
| --- | --- |
| `POST /api/ai/audio-review` | Gemini critique of a short browser-rendered WAV. Models from `getAudioReviewModels`. |
| `POST /api/ai/images` | Image generation. Quota-checked. |
| `POST /api/ai/videos`, `GET /api/ai/videos/:id` | Alibaba video job create/poll. Rows in `media_generation_jobs`. |
| `POST /api/voice/speak` | Speech outside the agent tool. Alibaba Qwen TTS if configured, else Cartesia. Returns audio bytes plus R2 URL headers. |
| `POST /api/voice/transcribe` | Multipart audio, max 10 MB. Alibaba ASR for WAV/MP3/OPUS if configured, else Deepgram `nova-3` (`DEEPGRAM_API_KEY`, not listed in `.env.example`). |
| `GET /api/usage` | Current tier usage versus `TIER_LIMITS`. |

Audio review is consent-gated in the panel. The route must still assume
the caller is authenticated and within quota; do not trust the panel as
the only check.

## Quotas

`TIER_LIMITS` in `packages/shared/src/schemas/quota.ts`:

| Tier | AI messages / month | MIDI exports / month | WAV stems | Custom patching | Tauri HUD |
| --- | --- | --- | --- | --- | --- |
| guest | 2 | 0 | no | no | no |
| free | 15 | 5 | no | no | no |
| pro | 300 | unlimited | yes | yes | no |
| studio | 1000 | unlimited | yes | yes | yes |

Guest turns are an HMAC cookie (`velodeck_guest_ai_turns`), not
`usage_ledger`. The route uses `max(guestMessageCount, cookie)` and caps
the cookie at 2. Signed-in counters live in `usage_ledger`, keyed by user,
with `periodMonth` `YYYY-MM`. New users are inserted as `free`. Only a new
user message increments `aiMessagesUsed`. Tool continuations and
regenerations of an existing message id are not charged again.
`POST /api/voice/speak`, `/api/voice/transcribe`, `/api/ai/images`, and
`/api/ai/videos` each also consume one AI message. Audio review does not.
Video seconds are charged when the provider accepts the job, before the
file exists.

`midiExportsPerMonth` is not checked by `export_stem`. `checkExportQuota`
runs on `GET /api/artifacts/:id/url`, which the studio does not call, and
that route does not increment the counter. `allowWavStemExport` and
`allowCustomSynthPatching` are pricing copy. The pricing page says
self-serve checkout does not exist. There is no Stripe client in
`apps/web`.

## What not to do

- Do not add a Server Action for chat or commands.
- Do not execute `apply_studio_command` on the server against a database
  copy of the session. The live store is the target, and the
  acknowledgement is the proof.
- Do not reopen an MCP client to `services/midi-mcp` to "match AGENTS.md".
- Do not let the model emit raw JSON notes into the store without
  `StudioCommandSchema`.
- Do not store secrets in `user_memories`. The tool description already
  forbids it; the route does not have a second secret scanner.
