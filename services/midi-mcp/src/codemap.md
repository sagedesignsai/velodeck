# services/midi-mcp/src/

## Responsibility
Python MCP tools: parameter lock, drum, harmony, bass/melody, and stem packaging.

## Design
`server.py` is the FastMCP entry. `theory.py` and `midi_builder.py` are deterministic helpers. `auth_middleware.py` enforces a bearer token only when `MIDI_MCP_AUTH_TOKEN` is set.

## Flow
Tool call → theory → MIDI bytes → JSON preview notes. The historical contract expected Next.js to upload to R2. The current web app does not use that contract.

## Integration
Do not copy DAW maps into this folder.
