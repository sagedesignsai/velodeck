<p align="center">
  <img src="./assets/logo-wordmark.svg" alt="VeloDeck" height="64" />
</p>

# VeloDeck

> **From vibe to DAW-ready MIDI in one flight.**

**VeloDeck** is a cross-platform (Web, PWA, Tauri Desktop/Mobile) agentic AI MIDI studio and DAW co-producer tailored to beginners using **FL Studio**, **FL Studio Mobile**, and **GarageBand**.

## Monorepo Topology

```text
├── apps/
│   ├── web/               # Next.js 16 App Router (UI, PWA, /api/* Route Handlers, MCP Host)
│   └── tauri/             # (Planned) Tauri v2 native shell (Desktop drag-out/FS/PiP, Mobile share)
├── packages/
│   ├── shared/            # Zod schemas, TypeScript types, canonical daw-mappings.json
│   └── ui/                # Shared Shadcn UI (Base UI + Tailwind v4, style: base-lyra)
├── services/
│   └── midi-mcp/          # Stateless Python FastMCP server (mido / pretty_midi synthesis)
└── assets/                # Brand SVG marks and wordmarks
```

## Quickstart

### Prerequisites
- **Node.js** `>= 22` & **pnpm** `12.x`
- **Python** `>= 3.12` & **uv**
- **Neon Postgres** & **Cloudflare R2** credentials (see `.env.example`)

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Configure Environment
```bash
cp .env.example apps/web/.env.local
```

### 3. Run Development Servers
```bash
# Start Next.js web app & Turborepo watchers
pnpm dev

# Start Python Symbolic MIDI MCP server (separate terminal)
cd services/midi-mcp
uv sync && uv run python src/server.py
```

### Common Scripts
- `pnpm typecheck` — Typecheck all TypeScript packages via Turborepo
- `pnpm build` — Build all apps and packages
- `pnpm db:generate` / `pnpm db:push` — Generate/push Drizzle migrations to Neon Postgres

## Documentation
- [BRANDING.md](./BRANDING.md) — Name rationale, logo assets, and OKLCH track color tokens
- [AGENTS.md](./AGENTS.md) — Engineering conventions and AI coding agent instructions
