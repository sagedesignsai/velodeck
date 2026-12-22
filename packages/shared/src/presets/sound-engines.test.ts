import { describe, expect, it } from 'vitest';
import {
  SOUND_ENGINES,
  getSoundEnginePreset,
  normalizeTrackSound,
  resolveSamplerZones,
  resolveTrackSound,
  type SamplerPatch,
} from '../index';

describe('sound engine catalog', () => {
  it('ships the four launch engines with compatible curated presets', () => {
    expect(SOUND_ENGINES.map((engine) => engine.id)).toEqual([
      'piano_keys',
      'drums_percussion',
      'plucks',
      'synth',
    ]);
    expect(getSoundEnginePreset('keys-concert-grand')?.samplerPatch?.zones).toHaveLength(10);
    expect(getSoundEnginePreset('drums-amapiano-percussion')?.samplerPatch?.zones).toHaveLength(9);
    expect(getSoundEnginePreset('plucks-kalimba-drops')?.engineId).toBe('plucks');
  });

  it('migrates a legacy single-sample patch to one full-range zone', () => {
    const legacy: SamplerPatch = {
      patchName: 'Uploaded recording',
      engine: 'sampler',
      sampleId: 'legacy-sample',
      rootNote: 64,
      keyTrack: true,
      gain: 0.8,
      startSec: 0.1,
      filter: { type: 'lowpass', cutoffHz: 9000, resonance: 0.5 },
      envelope: { attackMs: 5, decayMs: 400, sustain: 0.6, releaseMs: 220 },
      fx: [],
      macros: { cutoff: 0.65, punch: 0.5, decay: 0.5, drive: 0.2, space: 0.25 },
    };
    const normalized = normalizeTrackSound({
      id: 'track',
      role: 'chords',
      samplerPatch: legacy,
    });

    expect(normalized.samplerPatch?.soundEngineId).toBe('piano_keys');
    expect(normalized.samplerPatch?.soundVersion).toBe(2);
    expect(resolveSamplerZones(normalized.samplerPatch!)).toEqual([
      {
        id: 'legacy-zone',
        sampleId: 'legacy-sample',
        rootNote: 64,
        keyTrack: true,
        keyRange: { low: 0, high: 127 },
        velocityRange: { low: 1, high: 127 },
        gain: 0.8,
        tuneSemitones: 0,
        startSec: 0.1,
      },
    ]);
  });

  it('resolves engine and preset identity from a patch', () => {
    const preset = getSoundEnginePreset('plucks-kalimba-drops')!;
    const track = normalizeTrackSound({
      id: 'track',
      role: 'melody',
      samplerPatch: structuredClone(preset.samplerPatch!),
    });

    expect(resolveTrackSound(track)).toMatchObject({
      engineId: 'plucks',
      presetId: 'plucks-kalimba-drops',
      presetName: 'Kalimba Drops',
      isCustom: false,
    });
  });

  it('recognizes saved patches from before engine identity metadata existed', () => {
    const starterPatch = getSoundEnginePreset('synth-round-house-sub')?.synthPatch;
    expect(starterPatch).toBeDefined();
    const legacyPatch = structuredClone(starterPatch!);
    delete legacyPatch.soundEngineId;
    delete legacyPatch.presetId;
    delete legacyPatch.soundVersion;
    const track = normalizeTrackSound({
      id: 'legacy-track',
      role: 'bass',
      synthPatch: legacyPatch,
    });

    expect(track.synthPatch?.soundEngineId).toBe('synth');
    expect(track.synthPatch?.presetId).toBe('synth-round-house-sub');
    expect(resolveTrackSound(track).presetName).toBe(legacyPatch.patchName);
  });
});
