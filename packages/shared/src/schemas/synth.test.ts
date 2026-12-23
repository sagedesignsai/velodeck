import { describe, expect, it } from 'vitest';
import {
  DrumKitPatchSchema,
  SynthPatchSchema,
  normalizeDrumKitPatch,
  normalizeSynthPatch,
} from './synth';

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

describe('DrumKitPatchSchema v3', () => {
  it('migrates legacy synth drum pads into hybrid pad sources and mixer defaults', () => {
    const parsed = DrumKitPatchSchema.parse({
      kitName: 'Legacy Kit',
      macros: { cutoff: 0.8, punch: 0.7, decay: 0.45, drive: 0.2, space: 0.1 },
      pads: [
        {
          midiNote: 36,
          label: 'Kick',
          voice: 'kick',
          pitchHz: 52,
          decayMs: 220,
          tone: 0.5,
        },
        {
          midiNote: 38,
          label: 'Snare',
          voice: 'snare',
          decayMs: 145,
          tone: 0.6,
        },
      ],
    });

    expect(parsed.packId).toBe('custom');
    expect(parsed.packName).toBe('Legacy Kit');
    expect(parsed.pads[0]).toMatchObject({
      id: 'pad-1-36',
      midiNote: 36,
      enabled: true,
      level: 1,
      pan: 0,
      mute: false,
      solo: false,
      sendA: 0,
      sendB: 0,
      source: {
        kind: 'synth',
        voice: 'kick',
        pitchHz: 52,
        decayMs: 220,
        tone: 0.5,
      },
    });
    // Legacy kits get a neutral bus so their existing sound is preserved.
    expect(parsed.bus).toEqual({
      drive: 0,
      tone: 1,
      glue: 0,
      room: 0,
      level: 1,
      sendA: 0,
      sendB: 0,
    });
  });

  it('preserves canonical sample pads, bus settings and identity', () => {
    const parsed = normalizeDrumKitPatch({
      kitName: 'Hybrid Kit',
      packId: 'trap',
      packName: 'Trap',
      pads: [
        {
          id: 'kick',
          midiNote: 36,
          label: '808',
          source: {
            kind: 'sample',
            sampleId: 'drum-kick-trap-808',
            tuneSemitones: -2,
            decayMs: 800,
            tone: 0.6,
          },
          level: 1.1,
          pan: -0.1,
          sendA: 0.2,
          sendB: 0.1,
        },
      ],
      bus: {
        drive: 0.3,
        tone: 0.7,
        glue: 0.4,
        room: 0.2,
        level: 0.9,
        sendA: 0.12,
        sendB: 0.08,
      },
      macros: { cutoff: 0.7, punch: 0.8, decay: 0.5, drive: 0.3, space: 0.1 },
      soundEngineId: 'drums_percussion',
      presetId: 'drums-trap-kit',
      soundVersion: 3,
    });

    expect(parsed.pads[0]?.source).toEqual({
      kind: 'sample',
      sampleId: 'drum-kick-trap-808',
      tuneSemitones: -2,
      decayMs: 800,
      tone: 0.6,
    });
    expect(parsed.bus.glue).toBe(0.4);
    expect(parsed.presetId).toBe('drums-trap-kit');
  });
});
