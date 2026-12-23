import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_SAMPLES,
  DRUM_PACK_PRESETS,
  SOUND_ENGINES,
  SOUND_SAMPLE_PACKS,
  getDrumKitSampleIds,
  getSamplerPatchSampleIds,
  getSoundEnginePreset,
  getSynthPatchSampleIds,
  getTrackSampleIds,
  normalizeTrackSound,
  resolveSamplerZones,
  resolveTrackSound,
  type DrumKitPatch,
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
    expect(getSoundEnginePreset('drums-amapiano-percussion')?.drumKit?.pads).toHaveLength(16);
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
    expect(normalized.samplerPatch?.soundVersion).toBe(3);
    expect(resolveSamplerZones(normalized.samplerPatch!)).toEqual([
      {
        id: 'legacy-zone',
        sampleId: 'legacy-sample',
        rootNote: 64,
        keyTrack: true,
        keyRange: { low: 0, high: 127 },
        velocityRange: { low: 1, high: 127 },
        gain: 0.8,
        pan: 0,
        tuneSemitones: 0,
        startSec: 0.1,
      },
    ]);
  });

  it('ships migrated v3 synth presets with showcase modulation and dual filters', () => {
    const glass = getSoundEnginePreset('synth-glass-horizon')?.synthPatch;
    expect(glass).toBeDefined();
    expect(glass?.oscillators.some((osc) => osc.mode === 'wavetable')).toBe(true);
    expect(glass?.oscillators.some((osc) => osc.unisonVoices > 1)).toBe(true);
    expect(glass?.filters).toHaveLength(2);
    expect(glass?.filters.every((filter) => filter.enabled)).toBe(true);
    expect(glass?.lfos).toHaveLength(2);
    expect(glass?.modMatrix.length).toBeGreaterThan(0);
    expect(glass?.modEnvelope.amount).toBeGreaterThan(0);

    const raindrop = getSoundEnginePreset('plucks-raindrop-synth')?.synthPatch;
    expect(raindrop?.oscillators[0]?.mode).toBe('fm');
    expect(raindrop?.sub.enabled).toBe(true);
    expect(raindrop?.modMatrix.length).toBeGreaterThan(0);

    for (const preset of SOUND_ENGINES.flatMap((engine) => engine.presets)) {
      if (!preset.synthPatch) continue;
      expect(preset.synthPatch.oscillators.length).toBeGreaterThanOrEqual(1);
      expect(preset.synthPatch.oscillators.length).toBeLessThanOrEqual(3);
      expect(preset.synthPatch.filters).toHaveLength(2);
      expect(preset.synthPatch.lfos).toHaveLength(2);
      expect(preset.synthPatch.soundVersion).toBe(3);
    }
  });


  it('ships six complete hybrid drum packs and preloads their sample pads', () => {
    expect(DRUM_PACK_PRESETS).toHaveLength(6);
    expect(DRUM_PACK_PRESETS.map((pack) => pack.drumKit.packName)).toEqual([
      'Trap',
      'Afro',
      'Amapiano',
      'House',
      'Boom Bap',
      'Chamber Acoustic',
    ]);
    for (const pack of DRUM_PACK_PRESETS) {
      expect(pack.engineId).toBe('drums_percussion');
      expect(pack.drumKit.pads).toHaveLength(16);
      expect(pack.drumKit.packId).toBe(pack.drumKit.packId.trim());
      expect(pack.drumKit.pads.some((pad) => pad.source.kind === 'sample')).toBe(true);
      expect(pack.drumKit.pads.some((pad) => pad.source.kind === 'synth')).toBe(true);
      expect(pack.sampleIds.length).toBeGreaterThan(0);
      expect(new Set(getDrumKitSampleIds(pack.drumKit))).toEqual(new Set(pack.sampleIds));
      expect(getSoundEnginePreset(pack.id)?.drumKit?.pads).toHaveLength(16);
    }
  });

  it('ships CC0 public sample-backed presets with resolvable assets', () => {
    const builtInIds = new Set(BUILT_IN_SAMPLES.map((sample) => sample.asset.id));
    const harp = getSoundEnginePreset('plucks-chamber-harp');
    expect(harp?.engineId).toBe('plucks');
    expect(harp?.samplerPatch?.zones).toHaveLength(9);
    expect(harp?.tags).toContain('sample-backed');

    for (const id of [
      'synth-chamber-flute',
      'synth-bowed-cymbal',
      'synth-bell-tree',
    ]) {
      const preset = getSoundEnginePreset(id);
      expect(preset?.engineId).toBe('synth');
      expect(preset?.samplerPatch).toBeDefined();
      expect(preset?.synthPatch).toBeUndefined();
      expect(preset?.tags).toContain('sample-backed');
      const sampleIds = getSamplerPatchSampleIds(preset?.samplerPatch);
      expect(sampleIds.length).toBeGreaterThan(0);
      for (const sampleId of sampleIds) {
        expect(builtInIds.has(sampleId)).toBe(true);
      }
    }

    for (const pack of SOUND_SAMPLE_PACKS) {
      for (const assetId of pack.assetIds) {
        expect(builtInIds.has(assetId)).toBe(true);
      }
    }

    const publicSamples = BUILT_IN_SAMPLES.filter(({ asset }) =>
      asset.id.startsWith('public-') || asset.id.startsWith('perc-acoustic-'),
    );
    expect(publicSamples.length).toBeGreaterThanOrEqual(27);
    for (const { asset } of publicSamples) {
      expect(asset.attribution.license).toBe('CC0-1.0');
      expect(asset.attribution.sourceUrl).toContain('VSCO-2-CE');
    }
  });

  it('migrates legacy sample-backed drum tracks into canonical drum kits', () => {
    const legacyTrack = normalizeTrackSound({
      id: 'legacy-drums',
      role: 'drums',
      samplerPatch: {
        patchName: 'Legacy Sample Kit',
        engine: 'sampler',
        sampleId: 'drum-kick-amapiano',
        rootNote: 36,
        keyTrack: false,
        gain: 1,
        startSec: 0,
        zones: [
          {
            id: 'kick',
            sampleId: 'drum-kick-amapiano',
            rootNote: 36,
            keyTrack: false,
            keyRange: { low: 36, high: 36 },
            gain: 1.1,
          },
          {
            id: 'snare',
            sampleId: 'drum-snare-tight',
            rootNote: 38,
            keyTrack: false,
            keyRange: { low: 38, high: 38 },
            gain: 0.9,
          },
        ],
        filter: { type: 'lowpass', cutoffHz: 16000, resonance: 0.4 },
        envelope: { attackMs: 1, decayMs: 400, sustain: 0.8, releaseMs: 120 },
        fx: [],
        macros: { cutoff: 0.8, punch: 0.6, decay: 0.5, drive: 0.1, space: 0.1 },
      },
    });
    expect(legacyTrack.samplerPatch).toBeUndefined();
    const migratedKit = (legacyTrack as { drumKit?: DrumKitPatch }).drumKit;
    expect(migratedKit?.pads).toHaveLength(2);
    expect(migratedKit?.pads[0]?.source).toMatchObject({
      kind: 'sample',
      sampleId: 'drum-kick-amapiano',
      tuneSemitones: 0,
    });
    expect(migratedKit?.soundEngineId).toBe('drums_percussion');
  });

  it('ships sampler presets with zone pan and crossfaded loop showcase settings', () => {
    const velvet = getSoundEnginePreset('keys-velvet-loop')?.samplerPatch;
    expect(velvet).toBeDefined();
    const velvetZone = resolveSamplerZones(velvet!)[0];
    expect(velvetZone?.pan).toBeCloseTo(-0.08, 5);
    expect(velvetZone?.loop).toMatchObject({
      enabled: true,
      startSec: 0.55,
      endSec: 2.55,
      crossfadeMs: 80,
    });
    expect(velvetZone?.endSec).toBe(3.1);

    const concert = getSoundEnginePreset('keys-concert-grand')?.samplerPatch;
    const concertZones = resolveSamplerZones(concert!);
    expect(concertZones.some((zone) => zone.pan < 0)).toBe(true);
    expect(concertZones.some((zone) => zone.pan > 0)).toBe(true);

    const marimba = getSoundEnginePreset('plucks-warm-marimba')?.samplerPatch;
    expect(resolveSamplerZones(marimba!)[0]?.pan).toBeCloseTo(-0.12, 5);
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

  it('ships hybrid synth presets with a preloadable sample layer', () => {
    for (const id of ['synth-bowed-brass-horizon', 'synth-glass-bell-hybrid']) {
      const preset = getSoundEnginePreset(id);
      expect(preset?.engineId).toBe('synth');
      expect(preset?.synthPatch?.sampleLayer?.enabled).toBe(true);
      const sampleIds = getSynthPatchSampleIds(preset?.synthPatch);
      expect(sampleIds).toEqual([preset?.synthPatch?.sampleLayer?.sampleId]);
      expect(preset?.sampleIds).toEqual(sampleIds);
    }

    const hybrid = getSoundEnginePreset('synth-bowed-brass-horizon')!;
    const track = normalizeTrackSound({
      id: 'track',
      role: 'chords',
      synthPatch: structuredClone(hybrid.synthPatch!),
    });
    expect(getTrackSampleIds(track)).toContain('public-bowed-cymbal');
  });

  it('preserves synth identity for sampler-backed synth presets', () => {
    const preset = getSoundEnginePreset('synth-bowed-cymbal')!;
    const track = normalizeTrackSound({
      id: 'track',
      role: 'chords',
      samplerPatch: structuredClone(preset.samplerPatch!),
    });

    expect(resolveTrackSound(track)).toMatchObject({
      engineId: 'synth',
      presetId: 'synth-bowed-cymbal',
      presetName: 'Bowed Cymbal Drift',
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
