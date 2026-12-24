# Data, auth, and API

All HTTP entry points are Route Handlers under `apps/web/src/app/api`.
There are no Server Actions. Session resolution is always
`auth.api.getSession({ headers: req.headers })` so cookie sessions (web,
PWA) and `Authorization: Bearer` (a future Tauri shell) hit the same code.

## Auth

`apps/web/src/lib/auth.ts` configures Better Auth with the Drizzle adapter
and the `bearer()` plugin. Email and password are enabled
(`minPasswordLength: 8`). Trusted origins are localhost, `velodeck://`,
`tauri://localhost`, and `https://tauri.localhost`.

Client helpers are `apps/web/src/lib/auth-client.ts` (`getAuthHeaders`)
and `apps/web/src/hooks/use-auth.ts`. The studio treats
`isAuthPending` as "do not load a project yet" so a saved session is not
fetched anonymously and then shown as missing.

Tables `user`, `session`, `account`, and `verification` are the Better Auth
core tables in `apps/web/src/db/schema.ts`. Deleting a user cascades to
sessions, accounts, projects, memories, samples, and usage is keyed by the
same user id (usage is not a foreign key).

## Auth decision

There is no `middleware.ts`. Each handler decides.

```mermaid
flowchart TD
  req[Route Handler]
  session{getSession}
  guest{route allows a guest?}
  owner{row belongs to this user?}
  work[read or write]

  req --> session
  session -->|throws| unavailable["503, do not treat as logged out"]
  session -->|missing| guest
  guest -->|no| unauth[401]
  guest -->|chat only, under 2 turns| work
  guest -->|anything else| unauth
  session -->|present| owner
  owner -->|no matching row| missing["404, not 403"]
  owner -->|yes| work
```

Cookie sessions and `Authorization: Bearer` both arrive as request
headers. The browser client stores a bearer token from `set-auth-token`
in `localStorage` (`velodeck_bearer_token`) and attaches it from
`getAuthHeaders()`. A missing project for a signed-in user is 404 so the
handler does not confirm that the id exists.

## Database

Drizzle config is `apps/web/drizzle.config.ts`. Schema is
`apps/web/src/db/schema.ts`. `getDb()` in `apps/web/src/db/index.ts` uses
`@neondatabase/serverless` and `DATABASE_URL`.

`pnpm db:generate` creates SQL. `pnpm db:push` applies the schema to the
configured database. Push is not a dry run. `getDb()` builds a new Neon
HTTP client per call. Reads retry transient network errors; writes do not.

```mermaid
erDiagram
  USER ||--o{ SESSION : has
  USER ||--o{ PROJECTS : owns
  PROJECTS ||--o{ MIDI_ARTIFACTS : derives
  PROJECTS ||--o{ STUDIO_GUIDES : has
  PROJECTS ||--o{ CHAT_SESSIONS : has
  CHAT_SESSIONS ||--o{ CHAT_MESSAGES : stores
  CHAT_SESSIONS ||--o{ CHAT_STREAMS : runs
  CHAT_STREAMS ||--o{ CHAT_STREAM_CHUNKS : orders
  USER ||--o{ USER_MEMORIES : keeps
  USER ||--o| USAGE_LEDGER : counts
  USER ||--o{ SAMPLE_ASSETS : uploads
  PROJECTS ||--o{ MEDIA_JOBS : requests
```

`usage_ledger.user_id` is the primary key and is not a foreign key, so
deleting a user does not cascade the ledger. `chat_messages.session_id`
cascades but is nullable. Guide rows have no unique index; the reader uses
the first row.

| Table | Owns | Cascade |
| --- | --- | --- |
| `projects` | Title, musical columns, `studio_state` jsonb, legacy nullable `target_daw` | User delete cascades the project |
| `midi_artifacts` | Derived `.mid` (and optional audio) R2 keys, preview notes, patch snapshot | Project delete cascades |
| `studio_guides` | Optional DAW handoff steps for one project | Project delete cascades |
| `chat_sessions` | Co-producer sessions, `active_stream_id` | Project and user delete cascade |
| `chat_messages` | `role` + `parts` jsonb | Session delete cascades |
| `chat_streams` | `active` / `completed` / `stopped` / `failed`, last sequence | Session delete cascades |
| `chat_stream_chunks` | Ordered SSE chunks, unique `(stream_id, sequence)` | Stream delete cascades |
| `user_memories` | Path + text, unique `(user_id, path)` | User delete cascades |
| `usage_ledger` | Monthly counters, primary key `user_id` | No FK |
| `sample_assets` | User samples, or `user_id` null for built-ins | User delete cascades owned rows |
| `media_generation_jobs` | Alibaba video tasks, provider task id unique | Project and user delete cascade |

Foreign keys to `projects.id` use `onDelete: 'cascade'`. Keep that when
you add a project-owned table.

`studio_state` is the arrangement. `midi_artifacts.preview_notes` is a
generation snapshot for the library card, not the live piano roll. Editing
a clip does not rewrite the artifact until something generates or exports
a new file.

## Object storage

`apps/web/src/lib/r2.ts` talks to Cloudflare R2 with the AWS S3 client.
Required for uploads: `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and
either `R2_S3_API` or `R2_ACCOUNT_ID`. Bucket default in `.env.example` is
`sonic-genius`. `R2_PUBLIC_URL` is optional.

The agent wrapper checks those variables before offering `persistMidiStems`,
`persistSfx`, and `persistSpeechAudio`. Missing R2 degrades to preview; it
does not fail the chat request.

Key layout used by the wrapper:

```text
projects/:projectId/:packId/:fileName.mid
projects/:projectId/sfx/:fileName
projects/:projectId/voice/:fileName
```

`GET /api/artifacts/:id/url` returns a presigned download for an artifact
the caller owns. Do not return raw R2 credentials to the client.

## Route map

Auth is "session required" unless noted. Ownership means the project or
artifact row's user id matches the session.

| Method | Path | Auth | What it does |
| --- | --- | --- | --- |
| `*` | `/api/auth/[...all]` | Better Auth handler | Sign-in, sign-up, session. |
| `GET` | `/api/projects` | required | List the caller's projects. |
| `POST` | `/api/projects` | required | Create a project row. |
| `GET` | `/api/projects/:id` | owner | Project columns, `studioState`, chat session, messages. |
| `PATCH` | `/api/projects/:id` | owner | Partial project metadata update. |
| `DELETE` | `/api/projects/:id` | owner | Delete the project (cascades children). |
| `POST` | `/api/projects/:id/save` | owner | Validate and write musical columns + version-2 `studioState`. |
| `GET` | `/api/projects/:id/guide` | owner | Read the handoff guide. |
| `POST` | `/api/projects/:id/guide` | owner | Create a guide. |
| `PATCH` | `/api/projects/:id/guide` | owner | Update guide steps. |
| `GET` | `/api/projects/:id/chat-sessions` | owner | List co-producer sessions. |
| `POST` | `/api/projects/:id/chat-sessions` | owner | Start an empty session. |
| `GET` | `/api/projects/:id/chat-sessions/:sessionId` | owner | Messages for one session. |
| `POST` | `/api/chat` | optional | Co-producer turn. Guests allowed for 2 turns. See the AI chapter. |
| `GET` | `/api/chat/:id/stream` | session that owns the stream | Resume SSE after the last stored sequence. |
| `POST` | `/api/chat/:id/stop` | session that owns the stream | Abort the in-memory stream controller. |
| `GET` | `/api/samples` | required to list owned; built-ins are readable as designed in the handler | Sample catalog. |
| `POST` | `/api/samples` | required | Register an uploaded sample. |
| `GET` | `/api/samples/:id/audio` | owner or built-in | Audio bytes. |
| `GET` | `/api/artifacts/:id/url` | owner | Presigned MIDI artifact URL. Calls `checkExportQuota` and does not increment `midiExportsUsed`. The studio UI does not call this route. |
| `GET` | `/api/usage` | required | Usage snapshot plus `TIER_LIMITS`. |
| `GET` | `/api/ai/models` | none | Configured chat models. No secrets. |
| `POST` | `/api/ai/audio-review` | required | Gemini review of a short WAV. |
| `POST` | `/api/ai/images` | required | Image generation, quota-checked. |
| `POST` | `/api/ai/videos` | required | Start a video job. |
| `GET` | `/api/ai/videos/:id` | owner | Poll a video job. |
| `POST` | `/api/voice/speak` | required | Speech synthesis. |
| `POST` | `/api/voice/transcribe` | required | Transcription. |

When you add a route, follow an existing owner-checked handler rather than
a new helper framework. The pattern is: session, Zod parse, `and(eq(id),
eq(userId))`, 404 when the row is missing (do not 403, which confirms the
id exists), then the write.

## Environment

From `.env.example`. Copy to `apps/web/.env.local`.

| Variable | Required to |
| --- | --- |
| `DATABASE_URL` | Boot any signed-in path. Neon Postgres, `sslmode=require`. |
| `BETTER_AUTH_SECRET` | Sign sessions. 32-byte random value. |
| `BETTER_AUTH_URL` | Auth callbacks. Local default `http://localhost:3000`. |
| `ALIBABA_PROVIDER_MODE` + matching key | Run the default co-producer. `token-plan` is rejected in production. |
| `OPENAI_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `NVIDIA_API_KEY`, `V0_API_KEY`, `AI_GATEWAY_API_KEY` | Unlock that provider in the model picker. |
| `VELODECK_MODEL_ID` | Override the default model id. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Audio review. Optional model overrides: `VELODECK_AUDIO_REVIEW_MODEL_ID`, `VELODECK_AUDIO_REVIEW_FALLBACK_MODEL_ID`. |
| `TAVILY_API_KEY`, `EXA_API_KEY`, `FIRECRAWL_API_KEY`, `SERPER_API_KEY` | Research tools. Missing keys disable that tool rather than the agent. |
| `ELEVENLABS_API_KEY`, `CARTESIA_API_KEY` | SFX and speech tools. |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_S3_API` or `R2_ACCOUNT_ID` | Persist MIDI, samples, speech, SFX. Chat still runs without them. `R2_BUCKET_NAME` defaults to `sonic-genius`. |
| `R2_TOKEN_VALUE`, `R2_PUBLIC_URL` | Present in `.env.example`. Not read by application code. |
| `DEEPGRAM_API_KEY` | Transcription fallback. Used by `transcribeAudioBuffer`. Missing from `.env.example`. |
| `NEXT_PUBLIC_STUDIO_STAGE` | `pixi` (default) or `legacy`. Public, so it is visible to the client bundle. |
| `NEXT_PUBLIC_APP_URL` | SSR base URL for the auth client. Defaults to `http://localhost:3000`. |

Do not commit `.env` or `.env.local`. Both are gitignored.

## PWA

`apps/web/src/app/manifest.ts` is the web app manifest. The same cookie
session is what a installed PWA uses. Bearer auth is for a native shell
that cannot rely on the web origin's cookies.
