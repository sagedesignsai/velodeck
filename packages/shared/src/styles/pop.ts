import { StyleProfileSchema } from '../schemas/style';
import {
  DRUM_MIX_REVERB,
  createBassPatch,
  createDrumKit,
  createKeysPatch,
  createPluckPatch,
} from './sound-helpers';

/**
 * Contemporary pop profile: bright piano/synth harmony, punchy backbeat,
 * bouncy bass, and a hook-forward melody with a clear verse-chorus lift. This
 * is separate from the South African Afropop profile, which centres local
 * percussion and Afro-soul harmony.
 */
export const POP_PROFILE = StyleProfileSchema.parse({
  id: 'pop',
  version: 1,
  label: 'Pop',
  description:
    'Bright contemporary pop instrumental with punchy backbeat, piano/synth chord colour, bouncy bass, and a repeatable hook built for a clear verse-chorus lift.',
  bpm: { min: 100, max: 124, default: 112 },
  defaultKey: 'C',
  defaultScale: 'major',
  preferredScales: ['major', 'mixolydian', 'dorian', 'minor'],
  swing: 0.02,
  progression: [
    { degree: 0, quality: 'maj9' },
    { degree: 4, quality: 'add9' },
    { degree: 5, quality: 'm7' },
    { degree: 3, quality: 'maj9' },
  ],
  sections: [
    { section: 'intro', bars: 4, energy: 0.34 },
    { section: 'verse', bars: 8, energy: 0.62 },
    { section: 'chorus', bars: 8, energy: 0.92 },
    { section: 'bridge', bars: 4, energy: 0.52 },
    { section: 'chorus', bars: 8, energy: 0.96 },
  ],
  drums: {
    layers: [
      {
        voice: 'kick',
        pitch: 36,
        steps: [0.94, 0, 0, 0, 0, 0, 0, 0, 0.9, 0, 0, 0, 0, 0, 0.82, 0],
        velocity: 0.94,
        durationBeats: 0.26,
        minEnergy: 0,
      },
      {
        voice: 'snare',
        pitch: 38,
        steps: [0, 0, 0, 0, 0.88, 0, 0, 0, 0, 0, 0, 0, 0.92, 0, 0, 0],
        velocity: 0.86,
        durationBeats: 0.15,
        minEnergy: 0.34,
      },
      {
        voice: 'clap',
        pitch: 39,
        steps: [0, 0, 0, 0, 0.7, 0, 0, 0, 0, 0, 0, 0, 0.74, 0, 0, 0],
        velocity: 0.8,
        durationBeats: 0.15,
        minEnergy: 0.42,
      },
      {
        voice: 'closedHat',
        pitch: 42,
        steps: [0.52, 0.26, 0.44, 0.28, 0.52, 0.26, 0.46, 0.28, 0.54, 0.26, 0.44, 0.28, 0.54, 0.28, 0.46, 0.3],
        velocity: 0.72,
        durationBeats: 0.1,
        minEnergy: 0.24,
      },
      {
        voice: 'openHat',
        pitch: 46,
        steps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.62, 0],
        velocity: 0.7,
        durationBeats: 0.26,
        minEnergy: 0.64,
      },
      {
        voice: 'perc',
        pitch: 51,
        steps: [0, 0, 0.3, 0, 0, 0, 0.28, 0, 0, 0, 0.32, 0, 0, 0, 0.3, 0],
        velocity: 0.56,
        durationBeats: 0.1,
        minEnergy: 0.56,
      },
    ],
    fills: [
      { voice: 'snare', pitch: 38, step: 14, velocity: 0.44, durationBeats: 0.1, minEnergy: 0.8 },
      { voice: 'clap', pitch: 39, step: 15, velocity: 0.46, durationBeats: 0.1, minEnergy: 0.86 },
    ],
  },
  bass: {
    rootOctave: 1,
    cells: [
      { step: 0, lengthSteps: 4, tone: 'root', velocity: 0.9, minEnergy: 0 },
      { step: 6, lengthSteps: 2, tone: 'fifth', velocity: 0.76, minEnergy: 0.36 },
      { step: 10, lengthSteps: 3, tone: 'root', velocity: 0.82, minEnergy: 0.34 },
      { step: 14, lengthSteps: 1, tone: 'octave', velocity: 0.64, minEnergy: 0.66 },
    ],
  },
  chords: {
    octave: 3,
    hits: [
      { step: 0, lengthSteps: 8, velocity: 0.74, minEnergy: 0 },
      { step: 8, lengthSteps: 6, velocity: 0.66, minEnergy: 0.42 },
      { step: 12, lengthSteps: 3, velocity: 0.62, minEnergy: 0.72 },
    ],
  },
  melody: {
    octave: 5,
    phraseBars: 4,
    cells: [
      { step: 0, lengthSteps: 2, degree: 0, velocity: 0.68, minEnergy: 0.32 },
      { step: 2, lengthSteps: 2, degree: 2, velocity: 0.7, minEnergy: 0.32 },
      { step: 4, lengthSteps: 3, degree: 4, velocity: 0.78, minEnergy: 0.36 },
      { step: 8, lengthSteps: 2, degree: 3, velocity: 0.7, minEnergy: 0.44 },
      { step: 10, lengthSteps: 2, degree: 2, velocity: 0.68, minEnergy: 0.56 },
      { step: 12, lengthSteps: 3, degree: 5, velocity: 0.78, minEnergy: 0.58 },
      { step: 14, lengthSteps: 1, degree: 7, velocity: 0.66, minEnergy: 0.86 },
    ],
  },
  sounds: {
    drums: createDrumKit({
      kitName: 'Pop_Radio_Kit_v1',
      kickHz: 55,
      kickDecayMs: 210,
    }),
    bass: createBassPatch({
      patchName: 'Pop_Bounce_Bass_v1',
      cutoffHz: 560,
      resonance: 1.1,
      decayMs: 280,
      drive: 0.14,
      subGain: 0.32,
    }),
    chords: createKeysPatch({
      patchName: 'Pop_Bright_Piano_v1',
      cutoffHz: 2600,
      resonance: 0.9,
      decayMs: 520,
      sustain: 0.34,
      waveform: 'triangle',
      reverbMix: 0.22,
      upperGain: 0.28,
    }),
    melody: createPluckPatch({
      patchName: 'Pop_Lead_Pluck_v1',
      cutoffHz: 3600,
      resonance: 1.3,
      decayMs: 220,
      waveform: 'triangle',
      delayMix: 0.22,
      reverbMix: 0.18,
    }),
  },
  mix: {
    drums: {
      trackName: 'Pop Radio Drums',
      fileName: '01_Pop_Drums.mid',
      volume: 0.84,
      effects: [DRUM_MIX_REVERB(0.08)],
    },
    bass: {
      trackName: 'Pop Bounce Bass',
      fileName: '02_Pop_Bass.mid',
      volume: 0.78,
      effects: [
        {
          type: 'filter',
          enabled: true,
          mode: 'lowpass',
          cutoffHz: 900,
          resonance: 0.9,
          mix: 0.3,
        },
      ],
    },
    chords: {
      trackName: 'Pop Bright Piano Keys',
      fileName: '03_Pop_Chords.mid',
      volume: 0.6,
      effects: [
        {
          type: 'chorus',
          enabled: true,
          rateHz: 0.4,
          depthMs: 6,
          mix: 0.12,
        },
        { type: 'reverb', enabled: true, decaySec: 1.5, mix: 0.2 },
      ],
    },
    melody: {
      trackName: 'Pop Lead Hook',
      fileName: '04_Pop_Hook.mid',
      volume: 0.5,
      effects: [
        {
          type: 'delay',
          enabled: true,
          timeMs: 268,
          feedback: 0.24,
          mix: 0.22,
        },
        { type: 'reverb', enabled: true, decaySec: 1.3, mix: 0.16 },
      ],
    },
  },
  reviewFocus: [
    'The verse-to-chorus lift is obvious through added layers and a fuller hook, not just louder volume.',
    'Snare, clap, hats, and the bouncy kick create a tight modern pop backbeat.',
    'Bright piano/synth chords support the hook without harsh highs or low-mid mud.',
    'The bass is rounded and controlled, and the lead hook is short, memorable, and clearly phrased.',
  ],
});
