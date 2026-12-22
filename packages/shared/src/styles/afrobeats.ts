import { StyleProfileSchema } from '../schemas/style';
import {
  DRUM_MIX_REVERB,
  createBassPatch,
  createDrumKit,
  createKeysPatch,
  createPluckPatch,
} from './sound-helpers';

/**
 * Afrobeats / Afrofusion profile. High-level traits from public overviews of
 * the West African pop umbrella: a 3-2 clave-style percussion motif, syncopated
 * kick, bouncy bass, bright plucked hooks, warm extended chords, and call-and-
 * response phrasing. It is intentionally distinct from SA Afropop and Amapiano.
 */
export const AFROBEATS_PROFILE = StyleProfileSchema.parse({
  id: 'afrobeats',
  version: 1,
  label: 'Afrobeats / Afrofusion',
  description:
    'West African Afrobeats/Afrofusion groove with clave-style percussion, syncopated kick and clap, bouncy bass, warm extended keys, and a bright plucked hook.',
  bpm: { min: 98, max: 114, default: 106 },
  defaultKey: 'G',
  defaultScale: 'major',
  preferredScales: ['major', 'dorian', 'mixolydian', 'minor'],
  swing: 0.06,
  progression: [
    { degree: 1, quality: 'm7' },
    { degree: 4, quality: '7' },
    { degree: 0, quality: 'maj7' },
    { degree: 5, quality: 'm7' },
  ],
  sections: [
    { section: 'intro', bars: 4, energy: 0.34 },
    { section: 'verse', bars: 8, energy: 0.62 },
    { section: 'chorus', bars: 8, energy: 0.92 },
    { section: 'bridge', bars: 4, energy: 0.52 },
    { section: 'chorus', bars: 8, energy: 0.95 },
  ],
  drums: {
    layers: [
      {
        voice: 'kick',
        pitch: 36,
        steps: [0.94, 0, 0, 0, 0, 0, 0.84, 0, 0.9, 0, 0, 0, 0, 0, 0, 0],
        velocity: 0.92,
        durationBeats: 0.25,
        minEnergy: 0,
      },
      {
        voice: 'rim',
        pitch: 37,
        steps: [0.7, 0, 0, 0.5, 0, 0, 0.62, 0, 0, 0, 0.56, 0, 0.64, 0, 0, 0],
        velocity: 0.76,
        durationBeats: 0.1,
        minEnergy: 0.26,
      },
      {
        voice: 'snare',
        pitch: 38,
        steps: [0, 0, 0, 0, 0.78, 0, 0, 0, 0, 0, 0, 0, 0.82, 0, 0, 0],
        velocity: 0.8,
        durationBeats: 0.15,
        minEnergy: 0.4,
      },
      {
        voice: 'clap',
        pitch: 39,
        steps: [0, 0, 0, 0, 0.64, 0, 0, 0, 0, 0, 0, 0, 0.68, 0, 0, 0],
        velocity: 0.76,
        durationBeats: 0.15,
        minEnergy: 0.58,
      },
      {
        voice: 'closedHat',
        pitch: 42,
        steps: [0.5, 0.26, 0.42, 0.28, 0.5, 0.26, 0.44, 0.28, 0.52, 0.26, 0.44, 0.28, 0.52, 0.28, 0.46, 0.3],
        velocity: 0.68,
        durationBeats: 0.1,
        minEnergy: 0.24,
      },
      {
        voice: 'perc',
        pitch: 51,
        steps: [0, 0.36, 0, 0.4, 0, 0.34, 0, 0.44, 0, 0.36, 0, 0.4, 0, 0.34, 0, 0.46],
        velocity: 0.62,
        durationBeats: 0.1,
        minEnergy: 0.34,
      },
      {
        voice: 'openHat',
        pitch: 46,
        steps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.58, 0],
        velocity: 0.66,
        durationBeats: 0.24,
        minEnergy: 0.66,
      },
    ],
    fills: [
      { voice: 'rim', pitch: 37, step: 14, velocity: 0.44, durationBeats: 0.1, minEnergy: 0.8 },
      { voice: 'perc', pitch: 51, step: 15, velocity: 0.5, durationBeats: 0.1, minEnergy: 0.86 },
    ],
  },
  bass: {
    rootOctave: 1,
    cells: [
      { step: 0, lengthSteps: 3, tone: 'root', velocity: 0.9, minEnergy: 0 },
      { step: 4, lengthSteps: 2, tone: 'fifth', velocity: 0.78, minEnergy: 0.36 },
      { step: 7, lengthSteps: 2, tone: 'root', velocity: 0.84, minEnergy: 0.38 },
      { step: 10, lengthSteps: 3, tone: 'fifth', velocity: 0.8, minEnergy: 0.42 },
      { step: 14, lengthSteps: 2, tone: 'octave', velocity: 0.68, minEnergy: 0.7 },
    ],
  },
  chords: {
    octave: 3,
    hits: [
      { step: 0, lengthSteps: 4, velocity: 0.74, minEnergy: 0 },
      { step: 6, lengthSteps: 2, velocity: 0.64, minEnergy: 0.42 },
      { step: 10, lengthSteps: 4, velocity: 0.68, minEnergy: 0.68 },
    ],
  },
  melody: {
    octave: 5,
    phraseBars: 4,
    cells: [
      { step: 0, lengthSteps: 2, degree: 0, velocity: 0.68, minEnergy: 0.3 },
      { step: 3, lengthSteps: 2, degree: 2, velocity: 0.72, minEnergy: 0.32 },
      { step: 6, lengthSteps: 3, degree: 4, velocity: 0.78, minEnergy: 0.36 },
      { step: 10, lengthSteps: 2, degree: 3, velocity: 0.68, minEnergy: 0.48 },
      { step: 12, lengthSteps: 2, degree: 5, velocity: 0.74, minEnergy: 0.58 },
      { step: 14, lengthSteps: 1, degree: 2, velocity: 0.64, minEnergy: 0.84 },
    ],
  },
  sounds: {
    drums: createDrumKit({
      kitName: 'Afrobeats_Clave_Perc_Kit_v1',
      kickHz: 54,
      kickDecayMs: 220,
    }),
    bass: createBassPatch({
      patchName: 'Afrobeats_Bounce_Bass_v1',
      cutoffHz: 500,
      resonance: 1.2,
      decayMs: 310,
      drive: 0.18,
      subGain: 0.36,
    }),
    chords: createKeysPatch({
      patchName: 'Afrobeats_Warm_Keys_v1',
      cutoffHz: 2200,
      resonance: 1.05,
      decayMs: 480,
      sustain: 0.32,
      waveform: 'triangle',
      reverbMix: 0.22,
    }),
    melody: createPluckPatch({
      patchName: 'Afrobeats_Bright_Pluck_v1',
      cutoffHz: 3200,
      resonance: 1.4,
      decayMs: 230,
      waveform: 'triangle',
      delayMix: 0.22,
      reverbMix: 0.2,
    }),
  },
  mix: {
    drums: {
      trackName: 'Afrobeats Clave Percussion',
      fileName: '01_Afrobeats_Drums.mid',
      volume: 0.84,
      effects: [DRUM_MIX_REVERB(0.11)],
    },
    bass: {
      trackName: 'Afrobeats Bounce Bass',
      fileName: '02_Afrobeats_Bass.mid',
      volume: 0.78,
      effects: [
        {
          type: 'filter',
          enabled: true,
          mode: 'lowpass',
          cutoffHz: 800,
          resonance: 0.95,
          mix: 0.35,
        },
      ],
    },
    chords: {
      trackName: 'Afrobeats Warm Keys',
      fileName: '03_Afrobeats_Chords.mid',
      volume: 0.58,
      effects: [
        {
          type: 'chorus',
          enabled: true,
          rateHz: 0.38,
          depthMs: 7,
          mix: 0.12,
        },
        { type: 'reverb', enabled: true, decaySec: 1.5, mix: 0.2 },
      ],
    },
    melody: {
      trackName: 'Afrobeats Bright Pluck Hook',
      fileName: '04_Afrobeats_Hook.mid',
      volume: 0.5,
      effects: [
        {
          type: 'delay',
          enabled: true,
          timeMs: 283,
          feedback: 0.26,
          mix: 0.2,
        },
        { type: 'reverb', enabled: true, decaySec: 1.3, mix: 0.16 },
      ],
    },
  },
  reviewFocus: [
    'Clave-style rim and shaker percussion create a recognizable 3-2 Afrobeats bounce against the kick.',
    'The kick and clap are syncopated and danceable without flattening into four-on-the-floor house or Amapiano.',
    'Bright plucked phrases answer the groove and leave space for a lead vocal or hook.',
    'Bass and warm extended keys feel rounded and buoyant, with clear highs and no low-mid clutter.',
  ],
});
