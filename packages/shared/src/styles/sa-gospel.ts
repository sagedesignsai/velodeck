import { StyleProfileSchema } from '../schemas/style';
import {
  DRUM_MIX_REVERB,
  createBassPatch,
  createDrumKit,
  createKeysPatch,
  createPadPatch,
} from './sound-helpers';

/**
 * South African gospel/worship instrumental profile. It produces a warm
 * organ/keys bed and live-feel pocket with no vocal or lyric generation.
 */
export const SA_GOSPEL_PROFILE = StyleProfileSchema.parse({
  id: 'sa_gospel',
  version: 1,
  label: 'SA Gospel',
  description:
    'Warm instrumental gospel and worship pocket with organ-like keys, supportive bass, live-feel drums, and a call-and-response lead line.',
  bpm: { min: 72, max: 92, default: 80 },
  defaultKey: 'C',
  defaultScale: 'major',
  preferredScales: ['major', 'mixolydian', 'dorian'],
  swing: 0.09,
  progression: [
    { degree: 0, quality: 'maj9' },
    { degree: 3, quality: 'maj9' },
    { degree: 5, quality: 'm7' },
    { degree: 4, quality: '7' },
  ],
  sections: [
    { section: 'intro', bars: 4, energy: 0.3 },
    { section: 'verse', bars: 8, energy: 0.58 },
    { section: 'chorus', bars: 8, energy: 0.88 },
    { section: 'bridge', bars: 4, energy: 0.5 },
    { section: 'chorus', bars: 8, energy: 0.92 },
  ],
  drums: {
    layers: [
      {
        voice: 'kick',
        pitch: 36,
        steps: [0.88, 0, 0, 0, 0, 0, 0, 0, 0.84, 0, 0.5, 0, 0, 0, 0, 0],
        velocity: 0.9,
        durationBeats: 0.28,
        minEnergy: 0,
      },
      {
        voice: 'snare',
        pitch: 38,
        steps: [0, 0, 0, 0, 0.66, 0, 0, 0, 0, 0, 0, 0, 0.72, 0, 0, 0],
        velocity: 0.78,
        durationBeats: 0.16,
        minEnergy: 0.35,
      },
      {
        voice: 'clap',
        pitch: 39,
        steps: [0, 0, 0, 0, 0.34, 0, 0, 0, 0, 0, 0, 0, 0.38, 0, 0, 0],
        velocity: 0.62,
        durationBeats: 0.15,
        minEnergy: 0.68,
      },
      {
        voice: 'closedHat',
        pitch: 42,
        steps: [0.42, 0, 0.54, 0, 0.4, 0, 0.58, 0, 0.44, 0, 0.54, 0, 0.42, 0, 0.6, 0],
        velocity: 0.68,
        durationBeats: 0.12,
        minEnergy: 0.24,
      },
      {
        voice: 'perc',
        pitch: 51,
        steps: [0, 0, 0, 0.34, 0, 0, 0, 0.36, 0, 0, 0, 0.34, 0, 0, 0, 0.4],
        velocity: 0.56,
        durationBeats: 0.11,
        minEnergy: 0.52,
      },
      {
        voice: 'openHat',
        pitch: 46,
        steps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.58, 0],
        velocity: 0.66,
        durationBeats: 0.28,
        minEnergy: 0.72,
      },
    ],
    fills: [
      {
        voice: 'snare',
        pitch: 38,
        step: 14,
        velocity: 0.44,
        durationBeats: 0.1,
        minEnergy: 0.78,
      },
      {
        voice: 'snare',
        pitch: 38,
        step: 15,
        velocity: 0.56,
        durationBeats: 0.1,
        minEnergy: 0.82,
      },
    ],
  },
  bass: {
    rootOctave: 1,
    cells: [
      { step: 0, lengthSteps: 3, tone: 'root', velocity: 0.88, minEnergy: 0 },
      { step: 4, lengthSteps: 2, tone: 'fifth', velocity: 0.76, minEnergy: 0.3 },
      { step: 8, lengthSteps: 3, tone: 'root', velocity: 0.84, minEnergy: 0.38 },
      { step: 12, lengthSteps: 2, tone: 'third', velocity: 0.68, minEnergy: 0.55 },
      { step: 14, lengthSteps: 1, tone: 'fifth', velocity: 0.6, minEnergy: 0.82 },
    ],
  },
  chords: {
    octave: 3,
    hits: [
      { step: 0, lengthSteps: 14, velocity: 0.74, minEnergy: 0 },
      { step: 8, lengthSteps: 6, velocity: 0.62, minEnergy: 0.52 },
      { step: 12, lengthSteps: 3, velocity: 0.56, minEnergy: 0.78 },
    ],
  },
  melody: {
    octave: 4,
    phraseBars: 4,
    cells: [
      { step: 0, lengthSteps: 3, degree: 0, velocity: 0.66, minEnergy: 0.3 },
      { step: 4, lengthSteps: 2, degree: 2, velocity: 0.7, minEnergy: 0.36 },
      { step: 8, lengthSteps: 4, degree: 4, velocity: 0.78, minEnergy: 0.42 },
      { step: 12, lengthSteps: 2, degree: 2, velocity: 0.66, minEnergy: 0.56 },
      { step: 10, lengthSteps: 2, degree: 5, velocity: 0.68, minEnergy: 0.84 },
    ],
  },
  sounds: {
    drums: createDrumKit({ kitName: 'SA_Gospel_Live_Kit_v1', kickHz: 50 }),
    bass: createBassPatch({
      patchName: 'Warm_Gospel_Bass_v1',
      cutoffHz: 480,
      resonance: 1.0,
      decayMs: 360,
      drive: 0.16,
      subGain: 0.36,
    }),
    chords: createKeysPatch({
      patchName: 'Sunday_Organ_Keys_v1',
      cutoffHz: 2100,
      resonance: 1.0,
      decayMs: 850,
      sustain: 0.52,
      waveform: 'sine',
      reverbMix: 0.3,
      upperGain: 0.3,
    }),
    melody: createPadPatch({
      patchName: 'Gospel_Lead_Keys_v1',
      cutoffHz: 2800,
      attackMs: 18,
      decayMs: 520,
      sustain: 0.42,
      reverbMix: 0.26,
      waveform: 'triangle',
    }),
  },
  mix: {
    drums: {
      trackName: 'Gospel Live Drums',
      fileName: '01_SA_Gospel_Drums.mid',
      volume: 0.8,
      effects: [DRUM_MIX_REVERB(0.15)],
    },
    bass: {
      trackName: 'Warm Gospel Bass',
      fileName: '02_SA_Gospel_Bass.mid',
      volume: 0.76,
      effects: [
        {
          type: 'filter',
          enabled: true,
          mode: 'lowpass',
          cutoffHz: 820,
          resonance: 0.9,
          mix: 0.35,
        },
      ],
    },
    chords: {
      trackName: 'Gospel Organ Keys',
      fileName: '03_SA_Gospel_Chords.mid',
      volume: 0.6,
      effects: [
        {
          type: 'chorus',
          enabled: true,
          rateHz: 0.28,
          depthMs: 9,
          mix: 0.18,
        },
        { type: 'reverb', enabled: true, decaySec: 2.0, mix: 0.28 },
      ],
    },
    melody: {
      trackName: 'Gospel Lead Keys',
      fileName: '04_SA_Gospel_Lead.mid',
      volume: 0.46,
      effects: [
        {
          type: 'delay',
          enabled: true,
          timeMs: 375,
          feedback: 0.22,
          mix: 0.16,
        },
        { type: 'reverb', enabled: true, decaySec: 1.8, mix: 0.24 },
      ],
    },
  },
  reviewFocus: [
    'The groove feels warm and human with restrained swing rather than quantized stiffness.',
    'Organ/keys sustain supports the harmony without masking the bass or becoming harsh.',
    'Bass and kick move together cleanly while leaving room for chord changes.',
    'Call-and-response phrasing has clear rests and builds energy in the chorus without clutter.',
  ],
});
