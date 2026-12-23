# Sound Library

Local-only staging area for source audio and future production sound-library work.

## Local test library

`sound-library/local/` is generated from the downloaded production packs and is
**local-only**. It is ignored by git and must not be copied into the runtime
catalog, committed, or uploaded to R2 without explicit redistribution rights.

Every generated pack is marked with `redistributionAllowed: false`,
`localOnly: true`, and a license status in `local/manifest.json`.

### Layout

```text
sound-library/
  build-local-library.mjs   # copy + index + registry generator
  local/                    # generated, gitignored
    audio/<engine>/<pack>/<category>/...
    midi/<pack>/...
    manifest.json           # full per-asset index + provenance
    registry.json           # compact engine/pack/category lookup
```

### Rebuild

```bash
node sound-library/build-local-library.mjs \
  --source-root /data/Sounds/Production
```

The script copies only selected, sampler-friendly one-shots and MIDI
references. It excludes full acappellas, producer tags, and unsupported
container formats. Audio metadata and SHA-256 hashes are indexed with
`ffprobe`/Node.

### Selected local content

- **Drums & Percussion**
  - AngelicVibes Free HipHop 2023 one-shots: kicks, snares, hats/percussion
  - AngelicVibes Old Skool one-shots: hats, kicks, percussion, snares/rims/claps
  - Cymatics Infinity Beta Pack 2 — Zeus Percussion preview one-shots
  - RAMBO011: 808s, kicks, log drums, shakers, FX
- **Synth sample sources**
  - RAMBO011: bass, pads
- **MIDI references**
  - Musician Paradise Amapiano chord progressions
  - Cymatics Infinity MIDI collection

Each pack carries its license status in the manifest. None of the downloaded
packs are cleared for redistribution into the shipped product or R2. If a
creator provides written permission later, promote only the approved entries
through the production ingestion path.
