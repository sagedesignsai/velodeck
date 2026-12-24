---
name: producing-sa-grooves
description: Produce original South African Afropop, Gospel, Gqom, or Kwaito beats using the installed deterministic style profiles. Use for South African pop, worship instrumental, Durban club, Gqom, or Kwaito requests.
license: Proprietary
---

# Producing South African grooves

Use the installed profile that matches the user's regional and musical intent. Do not flatten every African pop request into one label or treat "Afrobeats" as a synonym for South African styles.

## Pick the profile

- **`sa_afropop`** — warm South African pop with bright keys, rounded bass, plucked hooks, and a light percussive pocket. Use for SA pop or Afro-soul requests. For contemporary global pop, load `producing-pop`; for West African Afrobeats/Afrofusion, load `producing-afrobeats`; for SA hip-hop, load `producing-sa-hiphop`.
- **`sa_gospel`** — instrumental gospel/worship pocket with organ-like keys, live-feel drums, and call-and-response phrasing. Do not generate vocals or lyrics.
- **`gqom`** — dark, minimal Durban club groove with a broken kick grid, tom/rim weight, deep sub, and sparse minor stabs.
- **`kwaito`** — slower Soweto house-adjacent groove with deep bass, shuffled shaker motion, and short looping chord stabs.

## Workflow

1. Inspect the Studio and preserve any BPM, key, or scale the user fixed.
2. Call `compose_original_beat` with the matching `styleProfile`. Let the profile supply progression, groove, bass, sound patches, and section arc unless the user explicitly asks for a custom structure.
3. Apply the generated stems, then request `review_studio_audio`. Use the returned `styleEvidence` as exact structural evidence, paired with audible observations from the review.
4. Make at most one focused change per actionable issue and re-review once.

## Originality and culture

Profiles describe broad, publicly discussed genre traits. They do not encode a named artist's song or claim cultural authority. Use `discover_music_references` for named-artist or genre research and translate findings into high-level traits. Never imitate a specific recording, hook, lyric, or arrangement, and never imply an artist's endorsement.

For profile-specific groove checks, call `read_skill_reference` with skill `producing-sa-grooves` and reference `groove-map`.
