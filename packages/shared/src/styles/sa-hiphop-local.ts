import { StyleProfileSchema } from '../schemas/style';
import {
  DRUM_MIX_REVERB,
  createBassPatch,
  createDrumKit,
  createKeysPatch,
  createPluckPatch,
} from './sound-helpers';

/**
 * South African local/vernacular hip-hop profile. Draws on high-level traits
 * discussed around Motswako, Kasi rap, spaza, and local rap: a relaxed bounce,
 * offbeat rim answers, rounded bass, warm loops, and space for vocals.
 */
export const SA_HIPHOP_LOCAL_PROFILE = StyleProfileSchema.parse({
  id: 'sa_hiphop_local',
  version: 1,
  label: 'SA Hip-Hop Local',
  description:
    'Relaxed South African local rap bounce with offbeat rim answers, clap backbeat, rounded bass, warm looping keys, and space for vernacular vocals.',
  bpm: { min: 86, max: 104, default: 96 },
  defaultKey: 'G',
  defaultScale: 'minor',
  preferredScales: ['minor', 'dorian', 'mixolydian', 'major'],
  swing: 0.1,
  progression: [
    { degree: 0, quality: 'm9' },
    { degree: 5, quality: 'maj7' },
    { degree: 2, quality: 'maj7' },
    { degree: 6, quality: '7' },
  ],
  sections: [
    { section: 'intro', bars: 4, energy: 0.32 },
    { section: 'verse', bars: 8, energy: 0.6 },
    { section: 'chorus', bars: 8, energy: 0.9 },
    { section: 'bridge', bars: 4, energy: 0.5 },
    { section: 'chorus', bars: 8, energy: 0.94 },
  ],
  drums: {
    layers: [
      {
        voice: 'kick',
        pitch: 36,
        steps: [0.92, 0, 0, 0, 0, 0, 0, 0.82, 0, 0, 0.86, 0, 0, 0, 0.76, 0],
        velocity: 0.92,
        durationBeats: 0.26,
        minEnergy: 0,
      },
      {
        voice: 'snare',
        pitch: 38,
        steps: [0, 0, 0, 0, 0.82, 0, 0, 0, 0, 0, 0, 0, 0.86, 0, 0, 0],
        velocity: 0.84,
        durationBeats: 0.15,
        minEnergy: 0.36,
      },
      {
        voice: 'clap',
        pitch: 39,
        steps: [0, 0, 0, 0, 0.66, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0, 0],
        velocity: 0.78,
        durationBeats: 0.15,
        minEnergy: 0.44,
      },
      {
        voice: 'rim',
        pitch: 37,
        steps: [0, 0, 0.46, 0, 0, 0, 0.5, 0, 0, 0, 0.46, 0, 0, 0, 0.52, 0],
        velocity: 0.68,
        durationBeats: 0.1,
        minEnergy: 0.54,
      },
      {
        voice: 'closedHat',
        pitch: 42,
        steps: [0.5, 0.26, 0.4, 0.28, 0.52, 0.26, 0.42, 0.28, 0.5, 0.26, 0.42, 0.28, 0.52, 0.28, 0.44, 0.3],
        velocity: 0.68,
        durationBeats: 0.1,
        minEnergy: 0.26,
      },
      {
        voice: 'perc',
        pitch: 51,
        steps: [0, 0, 0, 0, 0, 0, 0, 0.32, 0, 0, 0, 0, 0, 0, 0, 0.34],
        velocity: 0.52,
        durationBeats: 0.1,
        minEnergy: 0.72,
      },
    ],
    fills: [
      { voice: 'rim', pitch: 37, step: 14, velocity: 0.42, durationBeats: 0.1, minEnergy: 0.8 },
      { voice: 'perc', pitch: 51, step: 15, velocity: 0.46, durationBeats: 0.1, minEnergy: 0.86 },
    ],
  },
  bass: {
    rootOctave: 1,
    cells: [
      { step: 0, lengthSteps: 3, tone: 'root', velocity: 0.9, minEnergy: 0 },
      { step: 6, lengthSteps: 2, tone: 'fifth', velocity: 0.78, minEnergy: 0.38 },
      { step: 10, lengthSteps: 3, tone: 'root', velocity: 0.82, minEnergy: 0.34 },
      { step: 14, lengthSteps: 1, tone: 'octave', velocity: 0.64, minEnergy: 0.7 },
    ],
  },
  chords: {
    octave: 3,
    hits: [
      { step: 0, lengthSteps: 6, velocity: 0.72, minEnergy: 0 },
      { step: 8, lengthSteps: 4, velocity: 0.64, minEnergy: 0.44 },
      { step: 12, lengthSteps: 2, velocity: 0.58, minEnergy: 0.7 },
    ],
  },
  melody: {
    octave: 4,
    phraseBars: 4,
    cells: [
      { step: 3, lengthSteps: 2, degree: 0, velocity: 0.64, minEnergy: 0.34 },
      { step: 7, lengthSteps: 2, degree: 2, velocity: 0.68, minEnergy: 0.38 },
      { step: 11, lengthSteps: 2, degree: 4, velocity: 0.74, minEnergy: 0.46 },
      { step: 14, lengthSteps: 1, degree: 3, velocity: 0.62, minEnergy: 0.68 },
      { step: 9, lengthSteps: 2, degree: 5, velocity: 0.68, minEnergy: 0.84 },
    ],
  },
  sounds: {
    drums: createDrumKit({
      kitName: 'SA_Local_Bounce_Kit_v1',
      kickHz: 52,
      kickDecayMs: 220,
    }),
    bass: createBassPatch({
      patchName: 'SA_Local_Round_Bass_v1',
      cutoffHz: 460,
      resonance: 1.15,
      decayMs: 320,
      drive: 0.2,
      subGain: 0.38,
    }),
    chords: createKeysPatch({
      patchName: 'SA_Local_Warm_Loop_Keys_v1',
      cutoffHz: 2000,
      resonance: 1.05,
      decayMs: 560,
      sustain: 0.38,
      reverbMix: 0.24,
    }),
    melody: createPluckPatch({
      patchName: 'SA_Local_Pluck_Hook_v1',
      cutoffHz: 3100,
      resonance: 1.45,
      decayMs: 250,
      waveform: 'triangle',
      delayMix: 0.2,
      reverbMix: 0.18,
    }),
  },
  mix: {
    drums: {
      trackName: 'SA Local Bounce Drums',
      fileName: '01_SA_HipHop_Local_Drums.mid',
      volume: 0.84,
      effects: [DRUM_MIX_REVERB(0.1)],
    },
    bass: {
      trackName: 'SA Local Rounded Bass',
      fileName: '02_SA_HipHop_Local_Bass.mid',
      volume: 0.8,
      effects: [
        {
          type: 'filter',
          enabled: true,
          mode: 'lowpass',
          cutoffHz: 620,
          resonance: 1.05,
          mix: 0.35,
        },
      ],
    },
    chords: {
      trackName: 'SA Local Warm Loop Keys',
      fileName: '03_SA_HipHop_Local_Chords.mid',
      volume: 0.58,
      effects: [
        {
          type: 'chorus',
          enabled: true,
          rateHz: 0.34,
          depthMs: 7,
          mix: 0.14,
        },
        { type: 'reverb', enabled: true, decaySec: 1.5, mix: 0.2 },
      ],
    },
    melody: {
      trackName: 'SA Local Pluck Hook',
      fileName: '04_SA_HipHop_Local_Hook.mid',
      volume: 0.48,
      effects: [
        {
          type: 'delay',
          enabled: true,
          timeMs: 312,
          feedback: 0.24,
          mix: 0.2,
        },
        { type: 'reverb', enabled: true, decaySec: 1.3, mix: 0.16 },
      ],
    },
  },
  reviewFocus: [
    'The groove feels like a relaxed local rap bounce rather than stiff trap or dusty boom bap.',
    'Offbeat rim and clap answers give movement while leaving a clear pocket for vernacular vocals.',
    'The rounded bass locks with the kick and moves without crowding the warm chord loop.',
    'Warm keys and the plucked hook stay repeatable and uncluttered, with section lifts from added layers.',
  ],
});
