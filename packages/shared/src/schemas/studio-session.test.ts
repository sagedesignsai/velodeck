import { describe, expect, it } from 'vitest';
import {
  StudioSessionStateSchema,
  createDefaultSendBuses,
  normalizeSendBuses,
  normalizeTrackSends,
} from './studio-session';

describe('StudioSessionState send/return round-trip', () => {
  it('defaults and normalizes track sends and send buses', () => {
    expect(normalizeTrackSends()).toEqual({ a: 0, b: 0 });
    expect(normalizeTrackSends({ a: 0.25 })).toEqual({ a: 0.25, b: 0 });
    expect(createDefaultSendBuses()).toMatchObject({
      a: { enabled: true, level: 0.8, pan: 0, effect: { type: 'reverb', mix: 1 } },
      b: { enabled: true, level: 0.75, pan: 0, effect: { type: 'delay', mix: 1 } },
    });
    expect(normalizeSendBuses(undefined)).toEqual(createDefaultSendBuses());
    expect(() => normalizeTrackSends({ a: 2 })).toThrow();
  });

  it('preserves sends, buses and new insert effects in session state', () => {
    const sendBuses = {
      a: {
        enabled: true,
        level: 0.7,
        pan: -0.2,
        effect: {
          type: 'compressor' as const,
          enabled: true,
          thresholdDb: -18,
          ratio: 4,
          attackMs: 10,
          releaseMs: 180,
          makeupDb: 1.5,
          mix: 1,
        },
      },
      b: {
        enabled: false,
        level: 0.5,
        pan: 0.3,
        effect: {
          type: 'phaser' as const,
          enabled: true,
          mode: 'flanger' as const,
          rateHz: 0.4,
          depth: 0.5,
          feedback: 0.3,
          mix: 1,
        },
      },
    };
    const state = StudioSessionStateSchema.parse({
      version: 2,
      tracks: [
        {
          id: 'trk-1',
          name: 'Synth',
          role: 'bass',
          fileName: 'bass.mid',
          bars: 4,
          volume: 0.8,
          muted: false,
          solo: false,
          notes: [],
          sends: { a: 0.2, b: 0.15 },
          effects: [
            {
              type: 'saturation',
              enabled: true,
              mode: 'distortion',
              drive: 0.6,
              tone: 0.4,
              mix: 0.8,
            },
            {
              type: 'eq',
              enabled: true,
              lowGainDb: 2,
              midGainDb: -3,
              midFreqHz: 900,
              highGainDb: 1.5,
              mix: 1,
            },
          ],
        },
      ],
      customPatches: [
        {
          id: 'custom-1',
          name: 'My Bass',
          engineId: 'synth',
          role: 'bass',
          synthPatch: {
            patchName: 'My Bass',
            oscillators: [{ mode: 'analog', waveform: 'sawtooth' }],
            filters: [{ type: 'lowpass', cutoffHz: 1200, resonance: 1 }],
            envelope: { attackMs: 5, decayMs: 180, sustain: 0.4, releaseMs: 120 },
            modEnvelope: {
              attackMs: 5,
              decayMs: 180,
              sustain: 0.4,
              releaseMs: 120,
              amount: 0.3,
              destination: 'filter1',
            },
            lfos: [
              {
                id: 'lfo-1',
                waveform: 'sine',
                rateHz: 1,
                sync: false,
                syncDivision: '1/4',
                amount: 0.5,
                retrigger: true,
                phase: 0,
              },
              {
                id: 'lfo-2',
                waveform: 'triangle',
                rateHz: 0.35,
                sync: false,
                syncDivision: '1/2',
                amount: 0.35,
                retrigger: true,
                phase: 0,
              },
            ],
          },
        },
      ],
      sendBuses,
    });

    expect(state.version).toBe(2);
    expect(state.tracks[0]?.sends).toEqual({ a: 0.2, b: 0.15 });
    expect(state.tracks[0]?.effects?.map((effect) => effect.type)).toEqual([
      'saturation',
      'eq',
    ]);
    expect(state.sendBuses?.a.effect.type).toBe('compressor');
    expect(state.sendBuses?.b.effect).toMatchObject({ type: 'phaser', mode: 'flanger' });
    expect(state.customPatches?.[0]?.name).toBe('My Bass');
  });
});
