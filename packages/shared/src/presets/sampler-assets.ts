import type { TrackRole } from '../schemas/midi';
import type { SampleAsset, SamplerPatch } from '../schemas/sampler';
import { SOUND_SYSTEM_VERSION, type SoundEngineId } from '../schemas/sound-engine';
import type { DrumKitPatch, SynthPatch } from '../schemas/synth';
import type { SoundEnginePreset } from './sound-engines';

export const SAMPLER_PATCH_DEFAULTS = {
  rootNote: 60,
  keyTrack: true,
  gain: 1,
  startSec: 0,
  filter: { type: 'lowpass' as const, cutoffHz: 14000, resonance: 0.4 },
  envelope: { attackMs: 3, decayMs: 600, sustain: 0.85, releaseMs: 280 },
  fx: [],
  macros: { cutoff: 0.8, punch: 0.5, decay: 0.55, drive: 0.08, space: 0.2 },
};

export function createSamplerPatchFromAsset(
  asset: SampleAsset,
  engineId: SoundEngineId = 'piano_keys',
): SamplerPatch {
  const presetId = `sample-${asset.id}`;
  const zoneId = `zone-${asset.id}`;
  return {
    patchName: asset.name,
    engine: 'sampler',
    sampleId: asset.id,
    rootNote: SAMPLER_PATCH_DEFAULTS.rootNote,
    keyTrack: SAMPLER_PATCH_DEFAULTS.keyTrack,
    gain: SAMPLER_PATCH_DEFAULTS.gain,
    startSec: SAMPLER_PATCH_DEFAULTS.startSec,
    zones: [
      {
        id: zoneId,
        sampleId: asset.id,
        rootNote: SAMPLER_PATCH_DEFAULTS.rootNote,
        keyTrack: SAMPLER_PATCH_DEFAULTS.keyTrack,
        keyRange: { low: 0, high: 127 },
        velocityRange: { low: 1, high: 127 },
        gain: 1,
        tuneSemitones: 0,
        startSec: 0,
      },
    ],
    filter: { ...SAMPLER_PATCH_DEFAULTS.filter },
    envelope: { ...SAMPLER_PATCH_DEFAULTS.envelope },
    fx: [...SAMPLER_PATCH_DEFAULTS.fx],
    macros: { ...SAMPLER_PATCH_DEFAULTS.macros },
    soundEngineId: engineId,
    presetId,
    soundVersion: SOUND_SYSTEM_VERSION,
  };
}

export function samplerPresetFromAsset(
  asset: SampleAsset,
  engineId: SoundEngineId = 'piano_keys',
): SoundEnginePreset {
  const role: TrackRole =
    engineId === 'drums_percussion'
      ? 'drums'
      : engineId === 'plucks'
        ? 'melody'
        : 'chords';
  return {
    id: `sample-${asset.id}`,
    engineId,
    name: asset.name,
    description: 'Your uploaded sample, pitch-tracked across the keys.',
    tags: ['custom', 'sample', asset.attribution.license],
    role,
    previewNote: role === 'drums' ? 36 : 60,
    source: asset.attribution.creditText ?? asset.attribution.author,
    sampleIds: [asset.id],
    samplerPatch: createSamplerPatchFromAsset(asset, engineId),
  };
}

export interface SoundCompatibleFields {
  synthPatch?: SynthPatch;
  samplerPatch?: SamplerPatch;
  drumKit?: DrumKitPatch;
}

/** Whether a preset/patch bundle can be applied to a track role. */
export function isSoundCompatibleWithRole(
  role: TrackRole,
  sound: SoundCompatibleFields,
): boolean {
  if (role === 'drums') {
    return Boolean(sound.drumKit ?? sound.samplerPatch);
  }
  return Boolean(sound.synthPatch ?? sound.samplerPatch);
}
