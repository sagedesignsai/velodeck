---
name: producing-pop
description: Produce original contemporary pop instrumentals using the pop style profile with bright piano/synth chords, punchy backbeat, bouncy bass, and a hook-forward verse-chorus lift. Use for pop, dance-pop, synth-pop, or radio pop requests. For South African pop/Afro-soul use producing-sa-grooves instead.
license: Proprietary
---

# Producing contemporary pop

Create an original, hook-forward pop arrangement around 100–124 BPM. VeloDeck generates instrumental parts only, not vocals or lyrics.

## Workflow

1. Inspect the Studio and preserve any BPM, key, or scale the user fixed.
2. Call `compose_original_beat` once with `styleProfile: "pop"`. The profile supplies bright add9/seventh harmony, a punchy pop backbeat, bouncy bass, sound patches, and an 8–32 bar intro-verse-chorus arc.
3. Apply the stems and request `review_studio_audio`. Use the returned `styleEvidence` for exact structural facts and the audible review for listening feedback. Make the chorus clearly lift through added layers and a fuller hook, not just volume.
4. Make at most one focused change per actionable issue and re-review once.

## Genre routing

- Use **`pop`** for contemporary global pop, dance-pop, synth-pop, or radio-ready pop without a regional brief.
- Use **`sa_afropop`** via `producing-sa-grooves` for South African pop, Afro-soul, or requests with warm local percussion and African pop harmony.
- Use **`afrobeats`** via `producing-afrobeats` for West African Afrobeats/Afrofusion.

## Originality

Profiles describe broad public production traits. Never imitate a named artist's song, melody, hook, lyric, or arrangement, and never imply endorsement. Use `discover_music_references` for artist or genre research and translate findings into high-level traits.

For arrangement and listening checks, call `read_skill_reference` with skill `producing-pop` and reference `arrangement`.
