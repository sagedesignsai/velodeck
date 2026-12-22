import { StyleProfileSchema } from '../schemas/style';
import {
  DRUM_MIX_REVERB,
  createBassPatch,
  createDrumKit,
  createKeysPatch,
  createPluckPatch,
} from './sound-helpers';

/**
 * Kwaito profile: a slower house-adjacent Soweto groove with deep bass,
 * shuffled percussion, and short looping chord stabs.
 */
export const KWAITO_PROFILE = StyleProfileSchema.parse({
  id: 'kwaito',
  version: 1,
  label: 'Kwaito',
  description:
    'Slow, confident Soweto groove with a steady kick, deep bass, shuffled shaker pocket, and short looping chord stabs.',
  bpm: { min: 100, max: 116, default: 108 },
  defaultKey: 'A',
  defaultScale: 'minor',
  preferredScales: ['minor', 'dorian', 'mixolydian'],
  swing: 0.08,
  progression: [
    { degree: 0, quality: 'm7' },
    { degree: 5, quality: 'maj7' },
    { degree: 2, quality: 'maj7' },
    { degree: 4, quality: 'm7' },
  ],
  sections: [
    { section: 'intro', bars: 4, energy: 0.34 },
    { section: 'verse', bars: 8, energy: 0.62 },
    { section: 'chorus', bars: 8, energy: 0.9 },
    { section: 'bridge', bars: 4, energy: 0.5 },
    { section: 'chorus', bars: 8, energy: 0.93 },
  ],
  drums: {
    layers: [
      {
        voice: 'kick',
        pitch: 36,
        steps: [0.9, 0, 0, 0, 0.86, 0, 0, 0, 0.9, 0, 0, 0, 0.86, 0, 0, 0],
        velocity: 0.94,
        durationBeats: 0.28,
        minEnergy: 0,
      },
      {
        voice: 'clap',
        pitch: 39,
        steps: [0, 0, 0, 0, 0.68, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0, 0],
        velocity: 0.8,
        durationBeats: 0.15,
        minEnergy: 0.38,
      },
      {
        voice: 'rim',
        pitch: 37,
        steps: [0, 0, 0, 0.52, 0, 0, 0, 0, 0, 0, 0.56, 0, 0, 0, 0, 0],
        velocity: 0.68,
        durationBeats: 0.12,
        minEnergy: 0.52,
      },
      {
        voice: 'closedHat',
        pitch: 42,
        steps: [0.46, 0.24, 0.62, 0.28, 0.48, 0.25, 0.64, 0.3, 0.46, 0.24, 0.62, 0.28, 0.48, 0.26, 0.66, 0.3],
        velocity: 0.68,
        durationBeats: 0.11,
        minEnergy: 0.26,
      },
      {
        voice: 'openHat',
        pitch: 46,
        steps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.62, 0],
        velocity: 0.68,
        durationBeats: 0.26,
        minEnergy: 0.64,
      },
      {
        voice: 'perc',
        pitch: 51,
        steps: [0, 0, 0, 0.34, 0, 0, 0, 0.38, 0, 0, 0, 0.34, 0, 0, 0, 0.42],
        velocity: 0.54,
        durationBeats: 0.11,
        minEnergy: 0.72,
      },
    ],
    fills: [
      {
        voice: 'rim',
        pitch: 37,
        step: 15,
        velocity: 0.46,
        durationBeats: 0.11,
        minEnergy: 0.82,
      },
    ],
  },
  bass: {
    rootOctave: 1,
    cells: [
      { step: 0, lengthSteps: 2, tone: 'root', velocity: 0.92, minEnergy: 0 },
      { step: 3, lengthSteps: 2, tone: 'fifth', velocity: 0.76, minEnergy: 0.42 },
      { step: 6, lengthSteps: 2, tone: 'root', velocity: 0.84, minEnergy: 0.34 },
      { step: 10, lengthSteps: 2, tone: 'fifth', velocity: 0.78, minEnergy: 0.48 },
      { step: 14, lengthSteps: 1, tone: 'octave', velocity: 0.62, minEnergy: 0.74 },
    ],
  },
  chords: {
    octave: 3,
    hits: [
      { step: 2, lengthSteps: 3, velocity: 0.7, minEnergy: 0 },
      { step: 6, lengthSteps: 2, velocity: 0.68, minEnergy: 0.42 },
      { step: 10, lengthSteps: 3, velocity: 0.72, minEnergy: 0.36 },
      { step: 14, lengthSteps: 1, velocity: 0.62, minEnergy: 0.76 },
    ],
  },
  melody: {
    octave: 4,
    phraseBars: 4,
    cells: [
      { step: 0, lengthSteps: 2, degree: 0, velocity: 0.66, minEnergy: 0.32 },
      { step: 4, lengthSteps: 2, degree: 2, velocity: 0.7, minEnergy: 0.38 },
      { step: 8, lengthSteps: 3, degree: 4, velocity: 0.76, minEnergy: 0.42 },
      { step: 12, lengthSteps: 2, degree: 1, velocity: 0.66, minEnergy: 0.58 },
      { step: 14, lengthSteps: 1, degree: 3, velocity: 0.64, minEnergy: 0.84 },
    ],
  },
  sounds: {
    drums: createDrumKit({ kitName: 'Kwaito_Shuffle_Kit_v1', kickHz: 51 }),
    bass: createBassPatch({
      patchName: 'Kwaito_Deep_Bass_v1',
      cutoffHz: 460,
      resonance: 1.5,
      decayMs: 330,
      drive: 0.28,
      pitchEnvSemitones: 12,
      pitchEnvDecayMs: 60,
      subGain: 0.4,
    }),
    chords: createKeysPatch({
      patchName: 'Kwaito_Loop_Stab_v1',
      cutoffHz: 1750,
      resonance: 1.2,
      decayMs: 430,
      sustain: 0.3,
      reverbMix: 0.22,
    }),
    melody: createPluckPatch({
      patchName: 'Kwaito_Hook_Pluck_v1',
      cutoffHz: 3000,
      resonance: 1.5,
      decayMs: 250,
      delayMix: 0.22,
      reverbMix: 0.18,
    }),
  },
  mix: {
    drums: {
      trackName: 'Kwaito Shuffle Drums',
      fileName: '01_Kwaito_Drums.mid',
      volume: 0.84,
      effects: [DRUM_MIX_REVERB(0.12)],
    },
    bass: {
      trackName: 'Kwaito Deep Bass',
      fileName: '02_Kwaito_Bass.mid',
      volume: 0.82,
      effects: [
        {
          type: 'filter',
          enabled: true,
          mode: 'lowpass',
          cutoffHz: 680,
          resonance: 1.0,
          mix: 0.4,
        },
      ],
    },
    chords: {
      trackName: 'Kwaito Loop Stabs',
      fileName: '03_Kwaito_Chords.mid',
      volume: 0.57,
      effects: [
        {
          type: 'chorus',
          enabled: true,
          rateHz: 0.35,
          depthMs: 7,
          mix: 0.14,
        },
        { type: 'reverb', enabled: true, decaySec: 1.45, mix: 0.2 },
      ],
    },
    melody: {
      trackName: 'Kwaito Plucked Hook',
      fileName: '04_Kwaito_Hook.mid',
      volume: 0.48,
      effects: [
        {
          type: 'delay',
          enabled: true,
          timeMs: 278,
          feedback: 0.28,
          mix: 0.22,
        },
        { type: 'reverb', enabled: true, decaySec: 1.3, mix: 0.18 },
      ],
    },
  },
  reviewFocus: [
    'The groove feels relaxed and behind straight house tempo, with a shuffled shaker pocket.',
    'Bass is deep and rounded while the kick still reads clearly on each beat.',
    'Chord stabs loop memorably without crowding the bass or creating low-mid mud.',
    'The hook is simple and repeatable, with section changes driven by added percussion and stabs.',
  ],
});
