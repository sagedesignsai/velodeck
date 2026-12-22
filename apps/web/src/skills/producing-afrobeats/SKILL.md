---
name: producing-afrobeats
description: Produce original Afrobeats or Afrofusion instrumentals using the afrobeats style profile with clave-style percussion, syncopated kick, bouncy bass, warm extended keys, and bright plucked hooks. Use for Afrobeats, Afrofusion, Afro-fusion, West African pop, or Afropiano-adjacent requests. Not for Amapiano or SA Afropop.
license: Proprietary
---

# Producing Afrobeats and Afrofusion

Create an original West African Afrobeats/Afrofusion instrumental around 98–114 BPM. VeloDeck generates instrumental parts only, not vocals or lyrics.

## Terminology

- **Afrobeats** (with an s) is the contemporary West African pop umbrella rooted in Nigerian, Ghanaian, and diaspora scenes. It is not 1960s/70s Afrobeat.
- **Afrofusion** is often used as a synonym for contemporary Afrobeats, but the term also describes a separate South African jazz/mbaqanga/kwaito fusion lineage. If the user clearly means that South African lineage, say so and route toward `sa_afropop`, `kwaito`, or another appropriate local profile.
- For South African pop/Afro-soul use `sa_afropop`; for Amapiano use `amapiano`.

## Workflow

1. Inspect the Studio and preserve any BPM, key, or scale the user fixed.
2. Call `compose_original_beat` once with `styleProfile: "afrobeats"`. The profile supplies the clave-style rim/percussion pattern, syncopated kick and backbeat, bouncy bass, warm extended chords, bright plucked hook, sound patches, and an 8–32 bar arc.
3. Apply the stems and request `review_studio_audio`. Use exact `styleEvidence` for structural facts and the audible review for groove and balance feedback. Do not flatten the groove into SA Afropop or four-on-the-floor house.
4. Make at most one focused change per actionable issue and re-review once.

## Originality

Profiles encode broad, publicly discussed traits, not any artist's record. Use `discover_music_references` for named-artist or regional research and translate findings into high-level traits. Never recreate a specific melody, hook, drum pattern, or arrangement, and never imply endorsement.

For rhythm traits and listening checks, call `read_skill_reference` with skill `producing-afrobeats` and reference `rhythm-map`.
