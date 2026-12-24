# Arrangement reference

## Energy without clutter

Think of each section as a change in density, not just a change in volume.

- **Intro:** establish one or two identity elements, such as the groove and a chord colour.
- **Verse:** keep the groove steady and leave room around the main motif.
- **Chorus/drop:** add the fullest drum layer, the clearest bass movement, and the highest lead register.
- **Bridge:** remove a layer or change harmony so the return feels earned.
- **Outro:** reduce density and end on a clear downbeat or held chord.

## Balance the frequency ranges

Keep the lowest part in the bass register, chords in the middle, and the lead above them where possible. Avoid doubling the exact same rhythm and register in the bass and chord parts. A busy percussion pattern usually needs simpler chords and a shorter bass phrase.

## Variation checklist

- The second half of a section is not an exact copy of the first.
- A fill or pickup appears at a phrase boundary, not in every bar.
- The bass changes pitch or rhythm between bars while keeping a recognisable pattern.
- The lead motif has a beginning, a small development, and a resting point.

## Editing in the Studio

Use `inspect_studio_notes` before pitch-level edits so the edit is based on the current clip. Keep edits inside the existing key unless the user asks for chromatic tension, and use one focused `apply_studio_command` call per change.
