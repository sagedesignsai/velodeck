---
name: beat-production
description: Plan and produce complete beats with a clear role for each part, section contrast, and Studio-ready MIDI stems. Use for composition, arrangement, groove, bassline, melody, chord, or structure requests.
license: Proprietary
---

# Beat production

Build a beat as a small arrangement with intentional roles, not as four unrelated loops.

## Start from the request

1. Decide what the user actually asked for: a full beat, one part, a variation, or a change to something already in the Studio.
2. Inspect the live Studio when the target or current settings matter. Preserve any BPM, key, or scale the user explicitly fixed; otherwise choose settings that fit the mood and genre.
3. If a style-specific skill exists for the request, load it before choosing patterns. Load references only when their detail is needed.

## Give every part a job

- **Drums:** carry the pulse and make the backbeat or broken rhythm obvious. Keep fills occasional so they signal section changes.
- **Bass:** lock to the kick where the style expects it and leave room where the kick is dense. Move between root, chord tones, and tasteful approach notes instead of repeating one pitch.
- **Chords:** choose a short progression with a clear tonal centre. Control density: sustained pads, syncopated stabs, and broken chords all occupy different amounts of space.
- **Lead or motif:** write a short, memorable phrase from the scale and chord tones. Leave rests; silence is part of the hook.

## Shape sections

Use an 8–32 bar structure with an arc such as intro, verse, chorus, bridge, chorus, outro. Change energy through note density, register, percussion layers, and chord rhythm rather than simply copying the same bar. Mark the highest-energy section clearly and let intros and outros breathe.

## Deliver

For a full beat, call `compose_original_beat` once with the complete plan instead of assembling many unrelated generators. Use the returned stems as playable parts with their sound patches and effects intact. Do not claim the beat is arranged in the Studio until the browser acknowledges the pending stems were applied.

For deeper arrangement guidance, call `read_skill_reference` with skill `beat-production` and reference `arrangement`.

## Finish honestly

A complete beat is not finished just because MIDI was generated. After it is applied, request an audio review for a representative excerpt. If review is declined or unavailable, say the beat is a playable draft rather than claiming it was heard, mixed, or mastered.
