import { StyleProfileSchema } from '../schemas/style';
import {
  DRUM_MIX_REVERB,
  createBassPatch,
  createDrumKit,
  createKeysPatch,
  createPluckPatch,
} from './sound-helpers';

/**
 * South African Afropop profile: bright, warm keys and plucked hooks over a
 * syncopated percussive pocket. This is intentionally separate from the broad
 * West African "Afrobeats" umbrella so regional traits are not flattened.
 */
export const SA_AFROPOP_PROFILE = StyleProfileSchema.parse({
  id: 'sa_afropop',
  version: 1,
  label: 'SA Afropop',
  description:
    'Warm South African pop with rounded bass, bright keys, plucked call-and-response hooks, and a light syncopated percussion pocket.',
  bpm: { min: 96, max: 116, default: 104 },
  defaultKey: 'C',
  defaultScale: 'major',
  preferredScales: ['major', 'mixolydian', 'dorian', 'minor'],
  swing: 0.05,
  progression: [
    { degree: 0, quality: 'maj9' },
    { degree: 4, quality: '7' },
    { degree: 5, quality: 'm9' },
    { degree: 3, quality: 'maj9' },
  ],
  sections: [
    { section: 'intro', bars: 4, energy: 0.34 },
    { section: 'verse', bars: 8, energy: 0.62 },
    { section: 'chorus', bars: 8, energy: 0.9 },
    { section: 'bridge', bars: 4, energy: 0.52 },
    { section: 'chorus', bars: 8, energy: 0.94 },
  ],
  drums: {
    layers: [
      {
        voice: 'kick',
        pitch: 36,
        steps: [0.9, 0, 0, 0, 0, 0, 0.82, 0, 0, 0, 0.88, 0, 0, 0, 0, 0],
        velocity: 0.92,
        durationBeats: 0.26,
        minEnergy: 0,
      },
      {
        voice: 'clap',
        pitch: 39,
        steps: [0, 0, 0, 0, 0.7, 0, 0, 0, 0, 0, 0, 0, 0.74, 0, 0, 0],
        velocity: 0.8,
        durationBeats: 0.15,
        minEnergy: 0.36,
      },
      {
        voice: 'rim',
        pitch: 37,
        steps: [0, 0, 0, 0.46, 0, 0, 0, 0.52, 0, 0, 0, 0.46, 0, 0, 0, 0.56],
        velocity: 0.68,
        durationBeats: 0.12,
        minEnergy: 0.5,
      },
      {
        voice: 'closedHat',
        pitch: 42,
        steps: [0.5, 0.25, 0.62, 0.28, 0.54, 0.24, 0.66, 0.3, 0.5, 0.26, 0.64, 0.28, 0.54, 0.25, 0.68, 0.3],
        velocity: 0.7,
        durationBeats: 0.1,
        minEnergy: 0.25,
      },
      {
        voice: 'perc',
        pitch: 51,
        steps: [0, 0, 0, 0.36, 0, 0, 0, 0.4, 0, 0, 0, 0.38, 0, 0, 0, 0.44],
        velocity: 0.58,
        durationBeats: 0.11,
        minEnergy: 0.7,
      },
      {
        voice: 'openHat',
        pitch: 46,
        steps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.62, 0],
        velocity: 0.7,
        durationBeats: 0.26,
        minEnergy: 0.64,
      },
    ],
    fills: [
      {
        voice: 'rim',
        pitch: 37,
        step: 15,
        velocity: 0.5,
        durationBeats: 0.11,
        minEnergy: 0.82,
      },
      {
        voice: 'perc',
        pitch: 51,
        step: 13,
        velocity: 0.44,
        durationBeats: 0.1,
        minEnergy: 0.88,
      },
    ],
  },
  bass: {
    rootOctave: 1,
    cells: [
      { step: 0, lengthSteps: 3, tone: 'root', velocity: 0.9, minEnergy: 0 },
      { step: 6, lengthSteps: 2, tone: 'fifth', velocity: 0.76, minEnergy: 0.42 },
      { step: 10, lengthSteps: 3, tone: 'root', velocity: 0.82, minEnergy: 0.38 },
      { step: 14, lengthSteps: 1, tone: 'octave', velocity: 0.64, minEnergy: 0.68 },
    ],
  },
  chords: {
    octave: 3,
    hits: [
      { step: 0, lengthSteps: 6, velocity: 0.76, minEnergy: 0 },
      { step: 8, lengthSteps: 4, velocity: 0.66, minEnergy: 0.5 },
      { step: 12, lengthSteps: 3, velocity: 0.64, minEnergy: 0.7 },
    ],
  },
  melody: {
    octave: 4,
    phraseBars: 4,
    cells: [
      { step: 2, lengthSteps: 2, degree: 0, velocity: 0.68, minEnergy: 0.34 },
      { step: 5, lengthSteps: 2, degree: 2, velocity: 0.72, minEnergy: 0.38 },
      { step: 8, lengthSteps: 3, degree: 4, velocity: 0.78, minEnergy: 0.42 },
      { step: 12, lengthSteps: 2, degree: 3, velocity: 0.66, minEnergy: 0.58 },
      { step: 14, lengthSteps: 1, degree: 5, velocity: 0.7, minEnergy: 0.84 },
    ],
  },
  sounds: {
    drums: createDrumKit({ kitName: 'SA_Afropop_Percussion_v1', kickHz: 54 }),
    bass: createBassPatch({
      patchName: 'Round_Afropop_Bass_v1',
      cutoffHz: 520,
      resonance: 1.15,
      decayMs: 300,
      drive: 0.18,
      subGain: 0.34,
    }),
    chords: createKeysPatch({
      patchName: 'Warm_Afropop_Keys_v1',
      cutoffHz: 2300,
      decayMs: 620,
      sustain: 0.38,
      reverbMix: 0.25,
    }),
    melody: createPluckPatch({
      patchName: 'Afropop_Marimba_Pluck_v1',
      cutoffHz: 3400,
      resonance: 1.35,
      decayMs: 220,
      delayMix: 0.24,
      reverbMix: 0.2,
    }),
  },
  mix: {
    drums: {
      trackName: 'SA Afropop Percussion',
      fileName: '01_SA_Afropop_Drums.mid',
      volume: 0.82,
      effects: [DRUM_MIX_REVERB(0.12)],
    },
    bass: {
      trackName: 'Rounded Afropop Bass',
      fileName: '02_SA_Afropop_Bass.mid',
      volume: 0.78,
      effects: [
        {
          type: 'filter',
          enabled: true,
          mode: 'lowpass',
          cutoffHz: 900,
          resonance: 0.9,
          mix: 0.4,
        },
      ],
    },
    chords: {
      trackName: 'Warm Afropop Keys',
      fileName: '03_SA_Afropop_Chords.mid',
      volume: 0.58,
      effects: [
        {
          type: 'chorus',
          enabled: true,
          rateHz: 0.42,
          depthMs: 7,
          mix: 0.14,
        },
        { type: 'reverb', enabled: true, decaySec: 1.6, mix: 0.22 },
      ],
    },
    melody: {
      trackName: 'Plucked Afropop Hook',
      fileName: '04_SA_Afropop_Hook.mid',
      volume: 0.5,
      effects: [
        {
          type: 'delay',
          enabled: true,
          timeMs: 285,
          feedback: 0.26,
          mix: 0.22,
        },
        { type: 'reverb', enabled: true, decaySec: 1.4, mix: 0.16 },
      ],
    },
  },
  reviewFocus: [
    'The pocket feels light and syncopated rather than a rigid four-on-the-floor club loop.',
    'Warm keys and the plucked hook leave each other room; the hook reads as a short memorable phrase.',
    'Bass is rounded and supportive without masking the kick or chord low-mids.',
    'The excerpt balances bright melody with an uncluttered midrange and controlled highs.',
  ],
});
