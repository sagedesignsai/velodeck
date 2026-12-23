---
name: sound-design
description: Shape original synth patches, drum kits, effects, and mix balance in the Studio. Use for timbre, texture, tone, preset, EQ, reverb, delay, saturation, or sound-design requests.
license: Proprietary
---

# Sound design

Describe a sound in musical terms before changing controls, then make the smallest edit that achieves it.

## Turn adjectives into parameters

- **Brighter / airier:** raise filter cutoff or use a high-pass to clear low mud; add a small high-band boost with EQ instead of maximum resonance.
- **Warmer / rounder:** lower cutoff, shorten decay, add gentle saturation, shape lows/mids with EQ, or layer a sine/triangle below the main oscillator.
- **Harder / punchier:** shorten attack and decay, add a modest pitch envelope, use saturation/distortion before boosting level, and control peaks with the compressor.
- **Wider / more spacious:** use stereo chorus, phaser/flanger motion, or short delay for movement; use longer reverb or send buses for depth. Keep bass mostly centred and dry.
- **Softer / more distant:** soften attack, reduce sustain, lower cutoff, increase reverb mix or send level, and reduce direct level.
- **Tighter dynamics:** use the compressor with threshold, ratio, attack, release and makeup; use the realtime gain-reduction meter to check movement while playing.

## Work with the tools

Inspect the live Studio first. Use `apply_studio_command` with `set_synth_patch` (v3 oscillators, wavetables/FM, dual filters, modulation matrix, voice modes), `set_sampler_patch` or `update_sampler_zone` (zone maps, key/velocity ranges, pan, loop and crossfade), `set_drum_pack`/`set_drum_pad`/`update_drum_bus` (hybrid sample/synth pads, pad mixer and sends, kit bus), and `add_track_effect`/`update_track_effect` for `filter`, `delay`, `reverb`, `chorus`, `tapeEcho`, `saturation` (saturation/distortion), `eq`, `compressor`, and `phaser` (phaser/flanger). Match the exact target patch, zone, pad, bus or effect from the snapshot, including expected guards where required. Use `set_track_send` and `update_send_bus` for the two global return buses A/B (default Reverb and Delay). Use `save_custom_patch` to store the current sound as a project-local patch and `set_sound_preset` with its id to recall it; deleting project patches needs approval. Explain the intended change briefly. Keep sound-design changes separate from composition changes unless the user asked for both.

Never claim a patch, effect, or mix change was applied unless the browser returned success. If the user asks for audio they can audition, use the audio review workflow rather than describing a hypothetical result.

## Originality

Create patches from synthesis and effect principles. If an artist or record is named as a reference, translate it into high-level traits such as brightness, envelope speed, low-end weight, or stereo space. Do not recreate a specific commercially released sound recording or preset pack.
