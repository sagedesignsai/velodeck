---
name: sound-design
description: Shape original synth patches, drum kits, effects, and mix balance in the Studio. Use for timbre, texture, tone, preset, EQ, reverb, delay, saturation, or sound-design requests.
license: Proprietary
---

# Sound design

Describe a sound in musical terms before changing controls, then make the smallest edit that achieves it.

## Turn adjectives into parameters

- **Brighter / airier:** raise filter cutoff or use a high-pass to clear low mud; add restrained presence rather than maximum resonance.
- **Warmer / rounder:** lower cutoff, shorten decay, add gentle saturation, or layer a sine/triangle below the main oscillator.
- **Harder / punchier:** shorten attack and decay, add a modest pitch envelope, and use saturation before boosting level.
- **Wider / more spacious:** use stereo chorus or short delay for motion and longer reverb for depth. Keep bass mostly centred and dry.
- **Softer / more distant:** soften attack, reduce sustain, lower cutoff, and increase reverb mix while lowering direct level.

## Work with the tools

Inspect the live Studio first. Use `apply_studio_command` with `set_synth_patch`, `set_drum_pad`, or effect commands, matching the exact target patch or effect from the snapshot. Explain the intended change briefly. Keep sound-design changes separate from composition changes unless the user asked for both.

Never claim a patch, effect, or mix change was applied unless the browser returned success. If the user asks for audio they can audition, use the audio review workflow rather than describing a hypothetical result.

## Originality

Create patches from synthesis and effect principles. If an artist or record is named as a reference, translate it into high-level traits such as brightness, envelope speed, low-end weight, or stereo space. Do not recreate a specific commercially released sound recording or preset pack.
