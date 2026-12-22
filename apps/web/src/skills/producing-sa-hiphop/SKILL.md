---
name: producing-sa-hiphop
description: Produce original South African hip-hop instrumentals using the sa_hiphop_trap, sa_hiphop_boombap, or sa_hiphop_local style profiles. Use for SA hip-hop, trap/ATM, boom bap, Motswako, Kasi rap, spaza, vernacular/local rap, or gqom-trap requests.
license: Proprietary
---

# Producing South African hip-hop

Create original South African hip-hop instrumentals that leave a clear pocket for a rapper. Never write or claim to generate lyrics or vocal recordings.

## Pick the profile

- **`sa_hiphop_trap`** — dark half-time trap/ATM around 140 BPM: beat-three snare/clap, rolling hats, tuned 808 bass with rests, sparse minor keys, and a distant bell motif. Use for trap, ATM, African trap, gqom-trap, or dark 808 requests.
- **`sa_hiphop_boombap`** — swung boom bap around 90 BPM: dusty kick-snare backbeat on two and four, warm Rhodes extensions, rounded upright-style bass, and a short looped motif. Use for boom bap, dusty drums, jazz-rap, or sample-flavoured beats.
- **`sa_hiphop_local`** — relaxed local/vernacular bounce around 96 BPM: offbeat rim answers, clap backbeat, rounded bass, warm chord loop, and space for local-language flow. Use for Motswako, Kasi rap, spaza, or general SA hip-hop without a trap or boom-bap brief.

If the user only says "South African hip hop", choose from mood: dark 808 energy -> `sa_hiphop_trap`; classic dusty/jazzy -> `sa_hiphop_boombap`; laid-back or vernacular/local -> `sa_hiphop_local`. Mention the choice briefly.

## Workflow

1. Inspect the live Studio and preserve any BPM, key, or scale the user fixed.
2. Call `compose_original_beat` once with the matching `styleProfile`. Let the profile supply progression, drum pocket, bass cells, sounds, and the 8–32 bar arc unless the user asks for a custom structure.
3. Apply the stems, then request `review_studio_audio`. Use the returned `styleEvidence` for exact structural facts and the audible review for how the beat actually sounds. Keep the vocal pocket clear; do not claim vocals, lyrics, or a finished mix.
4. Make at most one focused change per actionable issue and re-review once.

## Originality and culture

Profiles describe broad, publicly discussed genre traits rather than any artist's recording. Use `discover_music_references` for named artists or subgenres and translate findings into high-level traits. Never recreate a specific song, hook, bassline, or arrangement, and never imply an artist's endorsement.

For subgenre traits and review checks, call `read_skill_reference` with skill `producing-sa-hiphop` and reference `subgenre-map`.
