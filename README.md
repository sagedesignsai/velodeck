<p align="center">
  <img src="./assets/logo-wordmark.svg" alt="VeloDeck" height="64" />
</p>

# VeloDeck

> **From first idea to finished track in one flight.**

**VeloDeck** is a cross-platform (Web, PWA, Tauri Desktop/Mobile) AI-assisted browser music studio for making, arranging, and shaping tracks. Export MIDI or WAV when you are ready, with optional DAW handoff guides.

## Monorepo Topology

```text
├── apps/
│   ├── web/               # Next.js 16 App Router (UI, PWA, server-side AI agent and /api/*)
│   └── tauri/             # (Planned) Tauri v2 native shell (Desktop drag-out/FS/PiP, Mobile share)
├── packages/
│   ├── shared/            # Zod schemas, TypeScript types, canonical daw-mappings.json
│   └── ui/                # Shared Shadcn UI (Base UI + Tailwind v4, style: base-lyra)
├── services/
│   └── midi-mcp/          # Legacy standalone MIDI service (not required by the web app)
└── assets/                # Brand SVG marks and wordmarks
```

## Quickstart

### Prerequisites
- **Node.js** `>= 22` & **pnpm** `12.x`
- **Neon Postgres** & **Cloudflare R2** credentials (see `.env.example`)

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Configure Environment
```bash
cp .env.example apps/web/.env.local
```

### 3. Run the Development Server
```bash
# Native MIDI generation and AI tools run in the Node.js web server.
# No Python/MCP process is required.
pnpm dev
```

The server-side AI agent defaults to Alibaba (`deepseek-v4.1-flash-1214`) when the
configured Alibaba provider is available. Local development can use Token Plan via
`ALIBABA_TOKEN_PLAN_API_KEY` (auto-detected in development, or set
`ALIBABA_PROVIDER_MODE=token-plan`); production must use
`ALIBABA_PROVIDER_MODE=model-studio` with `ALIBABA_API_KEY` and a Model Studio
endpoint. Token Plan mode, `sk-sp-` keys, and Token Plan hosts fail closed in
production. Alibaba's Token Plan policy prohibits custom application-backend use;
obtain Alibaba's written approval before routing VeloDeck server-side calls through
Token Plan, including local testing. Other configured providers remain available in
the Co-Producer model selector. It generates MIDI natively,
and exposes optional DAW research (Tavily, Exa, Firecrawl, Serper), ElevenLabs sound effects,
and Cartesia speech tools. Optional integrations are enabled by their API keys; MIDI
generation itself does not require an external service. The co-producer also inspects
live Studio state and applies typed browser commands (mixer, sound, arrangement,
clip/bar note edits, project settings, transport, save/export). Destructive deletions
require explicit user approval inside the Co-Producer panel, and every command reports
a browser-verified acknowledgement (applied, blocked, or failed) before the agent
claims success.

### Studio Stage (PixiJS)

The arrangement timeline, piano roll, and 16-pad drum rack run on the PixiJS v8
WebGL stage by default. Force the original DOM/2D-canvas stage globally with
`NEXT_PUBLIC_STUDIO_STAGE=legacy` in `apps/web/.env.local`, or per-session by
appending `?stage=legacy` to `/studio/<id>` or `/sandbox` (`?stage=pixi` forces
the Pixi stage). WebGL-unavailable environments fall back to legacy automatically.
The audio engine, scheduler, and exporters remain unchanged and are shared by both renderers.
The studio lens bar switches between **Vibe** (direction and starters), **Arrange**
(timeline), **Shape** (piano roll and drum pads), and **Export** (MIDI/WAV downloads,
checkpoints, and optional DAW handoff). Arrange and Shape share the selected-track inspector. Vibe
also edits the session title, tempo, key, scale, and playback loop length; those
changes flow into the transport, piano roll scale lock, scheduler, and AI context.
Tempo, key, scale, and loop length are saved with authenticated projects.

Keyboard control: `Space` plays/stops, `Ctrl/Cmd+J` toggles the AI Co-Producer,
`Ctrl/Cmd+S` saves, `Ctrl/Cmd+Z` undoes, `Ctrl/Cmd+Shift+Z` redoes (`Ctrl+Y` also
redoes on Windows), and `Alt+1`–`Alt+4` switch lenses. Focused Pixi stages support
keyboard editing too — arrows seek and select tracks in Arrange (`Enter` opens the
selected track in Shape). Arrange clips drag to move and trim at either edge; hold
`Shift` while dragging for quarter-beat snapping. With a clip selected, `Ctrl/Cmd+D`
duplicates, `Delete` removes, `Ctrl/Cmd+Arrow` moves, `Alt+Arrow` trims the start,
and `[`/`]` trim the end. Use **Add track or clip** in the track rail to add a
playable drum, bass, chord, or melody track without AI, or add a four-bar clip to
the selected track. Selecting a clip and opening Shape edits that clip's own note
pattern; duplicating a clip copies the pattern so variations stay independent. In
the piano roll, arrow keys, `[`/`]`, and `Delete` edit the selected note. Record
starts playback and captures quantized drum-pad hits into the selected drum clip.
Playback and WAV export extend through the full arrangement when clips run past the
configured loop length.

The Pixi stages use a subtle vignette/grain ambience layer so the WebGL canvas sits
inside the same cinematic studio surface as the surrounding chrome. The Co-Producer
dock is resizable by pointer or keyboard, closes with `Esc`, and offers starter
prompts for common arrangement edits.

## Common Scripts
- `pnpm typecheck` — Typecheck all TypeScript packages via Turborepo
- `pnpm test` — Run focused vitest suites across packages
- `pnpm build` — Build all apps and packages
- `pnpm db:generate` / `pnpm db:push` — Generate/push Drizzle migrations to Neon Postgres

## Documentation
- [docs/development/README.md](./docs/development/README.md) — How the application works: architecture, studio session, audio, co-producer, API, and extension checklists, with Mermaid diagrams
- [codemap.md](./codemap.md) — Repository atlas for agents and new contributors
- [BRANDING.md](./BRANDING.md) — Name rationale, logo assets, and OKLCH track color tokens
- [AGENTS.md](./AGENTS.md) — Engineering conventions and AI coding agent instructions
