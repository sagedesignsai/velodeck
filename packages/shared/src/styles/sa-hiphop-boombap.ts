import { StyleProfileSchema } from '../schemas/style';
import {
  DRUM_MIX_REVERB,
  createBassPatch,
  createDrumKit,
  createKeysPatch,
  createPluckPatch,
} from './sound-helpers';

/**
 * South African boom bap profile: swung, dusty kick-snare pocket, warm jazz
 * extensions, rounded upright-style bass, and a short looped lead. Traits are
 * high-level production conventions, not transcriptions of any record.
 */
export const SA_HIPHOP_BOOMBAP_PROFILE = StyleProfileSchema.parse({
  id: 'sa_hiphop_boombap',
  version: 1,
  label: 'SA Hip-Hop Boom Bap',
  description:
    'Swung South African boom bap pocket with a dusty kick-snare backbeat, warm Rhodes extensions, rounded upright bass, and a looped melodic motif.',
  bpm: { min: 84, max: 98, default: 90 },
  defaultKey: 'A',
  defaultScale: 'minor',
  preferredScales: ['minor', 'dorian', 'major', 'mixolydian'],
  swing: 0.12,
  progression: [
    { degree: 0, quality: 'm9' },
    { degree: 5, quality: 'maj7' },
    { degree: 3, quality: 'm7' },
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
        steps: [0.94, 0, 0, 0, 0, 0, 0.84, 0, 0.9, 0, 0, 0, 0, 0, 0.78, 0],
        velocity: 0.94,
        durationBeats: 0.26,
        minEnergy: 0,
      },
      {
        voice: 'snare',
        pitch: 38,
        steps: [0, 0, 0, 0, 0.9, 0, 0, 0, 0, 0, 0, 0, 0.94, 0, 0, 0],
        velocity: 0.9,
        durationBeats: 0.16,
        minEnergy: 0.34,
      },
      {
        voice: 'closedHat',
        pitch: 42,
        steps: [0.54, 0, 0.34, 0, 0.52, 0, 0.36, 0, 0.56, 0, 0.34, 0, 0.54, 0, 0.38, 0],
        velocity: 0.72,
        durationBeats: 0.11,
        minEnergy: 0.24,
      },
      {
        voice: 'openHat',
        pitch: 46,
        steps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.54, 0],
        velocity: 0.66,
        durationBeats: 0.26,
        minEnergy: 0.66,
      },
      {
        voice: 'perc',
        pitch: 51,
        steps: [0, 0, 0.28, 0, 0, 0, 0.26, 0, 0, 0, 0.3, 0, 0, 0, 0.28, 0],
        velocity: 0.54,
        durationBeats: 0.1,
        minEnergy: 0.6,
      },
    ],
    fills: [
      { voice: 'snare', pitch: 38, step: 14, velocity: 0.42, durationBeats: 0.1, minEnergy: 0.78 },
      { voice: 'snare', pitch: 38, step: 15, velocity: 0.54, durationBeats: 0.1, minEnergy: 0.84 },
    ],
  },
  bass: {
    rootOctave: 1,
    cells: [
      { step: 0, lengthSteps: 4, tone: 'root', velocity: 0.9, minEnergy: 0 },
      { step: 6, lengthSteps: 2, tone: 'fifth', velocity: 0.76, minEnergy: 0.38 },
      { step: 8, lengthSteps: 3, tone: 'root', velocity: 0.84, minEnergy: 0.34 },
      { step: 12, lengthSteps: 2, tone: 'third', velocity: 0.72, minEnergy: 0.52 },
      { step: 14, lengthSteps: 1, tone: 'fifth', velocity: 0.6, minEnergy: 0.76 },
    ],
  },
  chords: {
    octave: 3,
    hits: [
      { step: 0, lengthSteps: 8, velocity: 0.74, minEnergy: 0 },
      { step: 8, lengthSteps: 6, velocity: 0.66, minEnergy: 0.42 },
      { step: 11, lengthSteps: 2, velocity: 0.58, minEnergy: 0.72 },
    ],
  },
  melody: {
    octave: 4,
    phraseBars: 4,
    cells: [
      { step: 2, lengthSteps: 2, degree: 0, velocity: 0.66, minEnergy: 0.32 },
      { step: 5, lengthSteps: 2, degree: 2, velocity: 0.7, minEnergy: 0.36 },
      { step: 9, lengthSteps: 3, degree: 4, velocity: 0.76, minEnergy: 0.42 },
      { step: 12, lengthSteps: 2, degree: 3, velocity: 0.66, minEnergy: 0.54 },
      { step: 14, lengthSteps: 1, degree: 5, velocity: 0.64, minEnergy: 0.82 },
    ],
  },
  sounds: {
    drums: createDrumKit({
      kitName: 'SA_BoomBap_Dusty_Kit_v1',
      kickHz: 50,
      kickDecayMs: 230,
    }),
    bass: createBassPatch({
      patchName: 'SA_BoomBap_Upright_Bass_v1',
      cutoffHz: 520,
      resonance: 1.0,
      decayMs: 360,
      drive: 0.18,
      subGain: 0.36,
    }),
    chords: createKeysPatch({
      patchName: 'SA_BoomBap_Rhodes_v1',
      cutoffHz: 1850,
      resonance: 1.05,
      decayMs: 650,
      sustain: 0.42,
      reverbMix: 0.22,
    }),
    melody: createPluckPatch({
      patchName: 'SA_BoomBap_Tape_Lead_v1',
      cutoffHz: 2700,
      resonance: 1.4,
      decayMs: 260,
      waveform: 'triangle',
      delayMix: 0.18,
      reverbMix: 0.18,
    }),
  },
  mix: {
    drums: {
      trackName: 'SA Boom Bap Dusty Drums',
      fileName: '01_SA_HipHop_BoomBap_Drums.mid',
      volume: 0.86,
      effects: [DRUM_MIX_REVERB(0.08)],
    },
    bass: {
      trackName: 'SA Boom Bap Upright Bass',
      fileName: '02_SA_HipHop_BoomBap_Bass.mid',
      volume: 0.78,
      effects: [
        {
          type: 'filter',
          enabled: true,
          mode: 'lowpass',
          cutoffHz: 750,
          resonance: 1.0,
          mix: 0.35,
        },
      ],
    },
    chords: {
      trackName: 'SA Boom Bap Rhodes',
      fileName: '03_SA_HipHop_BoomBap_Chords.mid',
      volume: 0.6,
      effects: [
        {
          type: 'chorus',
          enabled: true,
          rateHz: 0.3,
          depthMs: 7,
          mix: 0.14,
        },
        { type: 'reverb', enabled: true, decaySec: 1.5, mix: 0.2 },
      ],
    },
    melody: {
      trackName: 'SA Boom Bap Tape Lead',
      fileName: '04_SA_HipHop_BoomBap_Motif.mid',
      volume: 0.46,
      effects: [
        {
          type: 'delay',
          enabled: true,
          timeMs: 333,
          feedback: 0.24,
          mix: 0.18,
        },
        { type: 'reverb', enabled: true, decaySec: 1.3, mix: 0.16 },
      ],
    },
  },
  reviewFocus: [
    'The swung kick and snare lock into a clear boom-bap pocket with the snare on beats two and four.',
    'Drums stay dusty and warm but still punch through without smearing the bass transients.',
    'Warm bass and Rhodes extensions leave a clear centre for a rap vocal and do not turn muddy.',
    'The short looped motif and chord extensions feel musical while staying restrained and repeatable.',
  ],
});
