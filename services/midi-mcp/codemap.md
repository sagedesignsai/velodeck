# services/midi-mcp/

## Responsibility
Legacy standalone FastMCP server for MIDI experiments.

## Design
Python, `mido` / `pretty_midi`, optional bearer `MIDI_MCP_AUTH_TOKEN`. Reads `packages/shared/src/daw-mappings.json` from disk. No style profiles and no `compose_original_beat`.

## Flow
`uv run python src/server.py` serves stateless HTTP on port 8000. Nothing in `apps/web` connects to it.

## Integration
Prefer `packages/ai-services/src/services/midi.ts`. This service remains for direct experiments only.
