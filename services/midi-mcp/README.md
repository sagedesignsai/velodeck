# Legacy VeloDeck Symbolic MIDI MCP (`services/midi-mcp`)

This standalone Python service is retained for compatibility and experiments. The VeloDeck
web application no longer connects to it: MIDI generation runs natively in the Node.js
server-side AI toolset under `packages/ai-services`.

## Responsibilities
- Deterministic music theory & scale/key locking
- Multi-layer drum, voice-led chord, and bass/melody MIDI synthesis via `mido` / `pretty_midi`
- DAW-specific remapping using `../../packages/shared/src/daw-mappings.json`
- Returning `.mid` binary payloads + compact `previewNotes` JSON to the Next.js host (Next.js handles R2 upload & Postgres persistence)

## Running Locally

Only needed when developing this legacy service directly:

```bash
cd services/midi-mcp
uv sync
uv run python src/server.py
```
