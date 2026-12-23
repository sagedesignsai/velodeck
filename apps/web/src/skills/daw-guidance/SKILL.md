---
name: daw-guidance
description: Give practical, DAW-specific instructions for importing MIDI, setting up instruments, routing effects, exporting stems, and continuing work outside VeloDeck. Use for FL Studio, GarageBand, General MIDI, plugin, routing, or export questions.
license: Proprietary
---

# DAW guidance

Give steps for the export destination the user chooses. Do not assume the project has a target DAW. Ask if the destination is unclear, and use research tools rather than guessing menu names.

## Workflow

1. Use the destination the user named or selected for export. If none is named, ask which DAW they use or give general advice.
2. Prefer stock instruments and built-in effects when they accomplish the goal; mention a third-party plugin only when the user asks about one.
3. Give the shortest ordered set of steps that gets the user to a playable result.
4. Distinguish between what VeloDeck can change in the browser Studio and what the user must do inside their own DAW.

## Facts and versions

DAW menus and features change. For version-sensitive or factual claims, use research tools and cite what was actually found. If search is unavailable or inconclusive, say so and give general guidance clearly labelled as such. Do not invent exact menu paths, download links, or feature availability.

When explaining an export, mention what the user should receive: MIDI stems for arrangement and editable instruments, or rendered audio for auditioning and sharing.

## VeloDeck export facts

- MIDI exports carry notes, timing, and drum-channel mapping only; they do not carry VeloDeck synth patches, sampler zones, drum packs, insert effects, or send/return settings. Recreate those with the target DAW's stock instruments and effects.
- Rendered WAV stems include the track's selected engine/patch, insert effect chain, and the active A/B global send/return buses (default Reverb/Delay) plus their tails, matching live Studio playback. Use WAV stems when the user needs the sound design preserved.
- VeloDeck has two global return buses, A and B, with per-track post-fader sends. When translating to a DAW manually, create two aux return tracks with the matching reverb/delay and copy each track's send levels.
- Project custom patches are local to that VeloDeck project; they do not export as files. Render a WAV stem or recreate the sound in the DAW if the project will be shared without VeloDeck.
