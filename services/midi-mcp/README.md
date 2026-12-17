# VeloDeck Symbolic MIDI MCP (`services/midi-mcp`)

Stateless Python FastMCP service exposing Streamable HTTP transport (`MIDI_MCP_SERVER_URL`) for Next.js `@ai-sdk/mcp`.

## Responsibilities
- Deterministic music theory & scale/key locking
- Multi-layer drum, voice-led chord, and bass/melody MIDI synthesis via `mido` / `pretty_midi`
- DAW-specific remapping using `../../packages/shared/src/daw-mappings.json`
- Returning `.mid` binary payloads + compact `previewNotes` JSON to the Next.js host (Next.js handles R2 upload & Postgres persistence)

## Running Locally
```bash
cd services/midi-mcp
uv sync
uv run python src/server.py
```
