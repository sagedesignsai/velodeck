---
name: producing-amapiano
description: Produce original Amapiano beats with the amapiano style profile, log-drum bass, shaker pocket, Rhodes-style chord voicings, and an audio-review checklist. Use for Amapiano, log drum, piano-house, or South African house requests.
license: Proprietary
---

# Producing Amapiano

Create an original Amapiano arrangement from general genre traits, never from a named artist's song, hook, or bassline.

## Workflow

1. Inspect the live Studio. Keep any BPM, key, or scale the user fixed; otherwise use the profile defaults near 113 BPM in a minor key.
2. Call `compose_original_beat` with `styleProfile: "amapiano"`. Do not invent separate chord, bass, and motif parameters unless the user explicitly asks to override them. The profile supplies the four-on-the-floor kick, shaker and rim pocket, log-drum bass cells, extended Rhodes-style chord voicings, sound patches, and an 8–32 bar arc.
3. Use the returned `styleEvidence` to describe what was actually generated. Mention the arrangement length, kick grid, bass movement, chord extensions, and motif range only from that evidence.
4. Apply the stems in the Studio before requesting `review_studio_audio`. The review request includes the Amapiano record and exact note evidence.
5. Treat the Gemini review as a listening check, not an authenticity score. Make at most one focused change per actionable issue, then re-review.

## Arrangement shape

Start with a clear groove and chord colour, let the verse breathe, add percussion layers and chord stabs for the chorus, and pull back in a bridge before the final chorus. Read `references/arrangement.md` when you need bar-level guidance.

## Sound and review

Keep the log drum round and mono-compatible, the shaker light, and the Rhodes voicings open. For listening criteria and evidence interpretation, read `references/review-checklist.md`.

If the request names a South African artist or producer as inspiration, use `discover_music_references` for high-level traits only. Convert those traits into an original brief. Never recreate a specific recorded melody, lyric, bassline, or arrangement, and never imply endorsement.
