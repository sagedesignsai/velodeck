import { describe, expect, it } from 'vitest';
import { SynthPatchSchema, normalizeSynthPatch } from './synth';

describe('SynthPatchSchema v3', () => {
  it('migrates legacy single-filter patches into the canonical v3 shape', () => {
    const parsed = SynthPatchSchema.parse({
      patchName: 'Legacy Bass',
      engine: 'fm_subtractive',
      oscillators: [
        { type: 'sine', detuneCents: 0, octaveOffset: 0, gain: 0.9 },
        { type: 'triangle', detuneCents: -4, octaveOffset: -1, gain: 0.3 },
      ],
      filter: { type: 'lowpass', cutoffHz: 640, resonance: 1.8 },
      envelope: { attackMs: 4, decayMs: 320, sustain: 0.2, releaseMs: 140 },
      fx: [{ type: 'saturation', drive: 0.24 }],
      macros: { cutoff: 0.45, punch: 0.8, decay: 0.5, drive: 0.2, space: 0.05 },
    });

    expect(parsed.oscillators).toHaveLength(2);
    expect(parsed.oscillators[0]).toMatchObject({
      id: 'osc-1',
      enabled: true,
      mode: 'analog',
      waveform: 'sine',
      gain: 0.9,
      pan: 0,
      unisonVoices: 1,
      octaveOffset: 0,
    });
    expect(parsed.filters).toHaveLength(2);
    expect(parsed.filters[0]).toMatchObject({
      type: 'lowpass',
      cutoffHz: 640,
      resonance: 1.8,
      enabled: true,
      keyTrack: 0,
      drive: 0,
    });
    expect(parsed.filters[1]?.enabled).toBe(false);
    expect(parsed.sub).toMatchObject({ enabled: false, waveform: 'sine', octave: -1 });
    expect(parsed.noise).toMatchObject({ enabled: false, gain: 0.12, color: 0.5 });
    expect(parsed.modEnvelope).toMatchObject({
      amount: 0,
      destination: 'filter1',
    });
    expect(parsed.filterRouting).toBe('serial');
    expect(parsed.lfos).toHaveLength(2);
    expect(parsed.modMatrix).toEqual([]);
    expect(parsed.voice).toMatchObject({
      mode: 'poly',
      maxVoices: 8,
      glideMs: 0,
      pitchBendRange: 2,
    });
    expect(parsed.fx).toEqual([{ type: 'saturation', drive: 0.24 }]);
  });

  it('preserves FM, wavetable, modulation and voice settings', () => {
    const patch = normalizeSynthPatch({
      patchName: 'Neon Motion',
      oscillators: [
        {
          id: 'carrier',
          mode: 'fm',
          waveform: 'sine',
          fm: { ratio: 3.5, index: 4.2, feedback: 0.3 },
          unisonVoices: 3,
          unisonSpread: 0.6,
          pan: -0.25,
        },
        {
          id: 'table',
          mode: 'wavetable',
          wavetableId: 'glass-bell',
          wtPosition: 0.7,
          octaveOffset: 1,
        },
      ],
      sub: { enabled: true, waveform: 'sine', octave: -2, gain: 0.35 },
      noise: { enabled: true, gain: 0.08, color: 0.7 },
      filters: [
        {
          id: 'lp',
          enabled: true,
          type: 'notch',
          cutoffHz: 2100,
          resonance: 3.1,
          keyTrack: 0.4,
          drive: 0.15,
        },
        {
          id: 'hp',
          enabled: true,
          type: 'highpass',
          cutoffHz: 180,
          resonance: 0.9,
          keyTrack: 0.2,
          drive: 0,
        },
      ],
      filterRouting: 'parallel',
      envelope: { attackMs: 12, decayMs: 400, sustain: 0.5, releaseMs: 300 },
      modEnvelope: {
        attackMs: 5,
        decayMs: 250,
        sustain: 0.3,
        releaseMs: 200,
        amount: 0.65,
        destination: 'filter2',
      },
      lfos: [
        {
          id: 'l1',
          waveform: 'sampleHold',
          rateHz: 6,
          sync: false,
          syncDivision: '1/8',
          amount: 0.7,
          retrigger: false,
          phase: 0.25,
        },
        {
          id: 'l2',
          waveform: 'square',
          rateHz: 2,
          sync: true,
          syncDivision: '1/4',
          amount: 0.4,
          retrigger: true,
          phase: 0,
        },
      ],
      modMatrix: [
        { id: 'r1', source: 'lfo1', destination: 'osc1FmIndex', amount: 0.4 },
        { id: 'r2', source: 'velocity', destination: 'filter1Cutoff', amount: -0.3 },
      ],
      voice: { mode: 'legato', maxVoices: 4, glideMs: 85, pitchBendRange: 7 },
    });

    expect(patch.oscillators[0]).toMatchObject({
      id: 'carrier',
      mode: 'fm',
      fm: { ratio: 3.5, index: 4.2, feedback: 0.3 },
      unisonVoices: 3,
      unisonSpread: 0.6,
      pan: -0.25,
    });
    expect(patch.oscillators[1]).toMatchObject({
      id: 'table',
      mode: 'wavetable',
      wavetableId: 'glass-bell',
      wtPosition: 0.7,
      octaveOffset: 1,
    });
    expect(patch.filters.map((filter) => filter.type)).toEqual(['notch', 'highpass']);
    expect(patch.filterRouting).toBe('parallel');
    expect(patch.modEnvelope.destination).toBe('filter2');
    expect(patch.lfos[0]?.waveform).toBe('sampleHold');
    expect(patch.lfos[1]).toMatchObject({ sync: true, syncDivision: '1/4' });
    expect(patch.modMatrix).toEqual([
      { id: 'r1', source: 'lfo1', destination: 'osc1FmIndex', amount: 0.4 },
      { id: 'r2', source: 'velocity', destination: 'filter1Cutoff', amount: -0.3 },
    ]);
    expect(patch.voice).toEqual({
      mode: 'legato',
      maxVoices: 4,
      glideMs: 85,
      pitchBendRange: 7,
    });
  });
});
