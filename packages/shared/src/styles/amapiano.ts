import { StyleProfileSchema } from '../schemas/style';
import {
  DRUM_MIX_REVERB,
  createBassPatch,
  createDrumKit,
  createKeysPatch,
  createPluckPatch,
} from './sound-helpers';

/**
 * Deterministic Amapiano profile. The patterns describe general genre traits
 * rather than any artist's recording. Sources: public overviews of Amapiano's
 * South African house/kwaito/gqom lineage, piano melodies, and log-drum bass.
 */
export const AMAPIANO_PROFILE = StyleProfileSchema.parse({
  id: 'amapiano',
  version: 1,
  label: 'Amapiano',
  description:
    'Patient South African piano-house groove with a steady four-on-the-floor kick, shaker pocket, syncopated log-drum bass, and open Rhodes-style chords.',
  bpm: { min: 108, max: 118, default: 113 },
  defaultKey: 'F',
  defaultScale: 'minor',
  preferredScales: ['minor', 'dorian', 'phrygian', 'pentatonic_minor'],
  swing: 0.04,
  progression: [
    { degree: 0, quality: 'm9' },
    { degree: 5, quality: 'maj9' },
    { degree: 6, quality: '6' },
    { degree: 4, quality: 'm7' },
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
        steps: [0.95, 0, 0, 0, 0.9, 0, 0, 0, 0.94, 0, 0, 0, 0.9, 0, 0, 0],
        velocity: 0.95,
        durationBeats: 0.28,
        minEnergy: 0,
      },
      {
        voice: 'rim',
        pitch: 37,
        steps: [0, 0, 0, 0.72, 0, 0, 0, 0, 0, 0, 0.78, 0, 0, 0, 0, 0],
        velocity: 0.82,
        durationBeats: 0.14,
        minEnergy: 0.28,
      },
      {
        voice: 'clap',
        pitch: 39,
        steps: [0, 0, 0, 0, 0.66, 0, 0, 0, 0, 0, 0, 0, 0.69, 0, 0, 0],
        velocity: 0.78,
        durationBeats: 0.15,
        minEnergy: 0.45,
      },
      {
        voice: 'closedHat',
        pitch: 42,
        steps: [0, 0.3, 0.66, 0, 0, 0.28, 0.64, 0, 0, 0.32, 0.68, 0, 0, 0.3, 0.7, 0],
        velocity: 0.74,
        durationBeats: 0.11,
        minEnergy: 0.25,
      },
      {
        voice: 'openHat',
        pitch: 46,
        steps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0],
        velocity: 0.72,
        durationBeats: 0.3,
        minEnergy: 0.58,
      },
      {
        voice: 'perc',
        pitch: 51,
        steps: [0, 0, 0, 0, 0, 0, 0, 0.36, 0, 0, 0, 0, 0, 0, 0, 0.3],
        velocity: 0.58,
        durationBeats: 0.12,
        minEnergy: 0.7,
      },
    ],
    fills: [
      {
        voice: 'rim',
        pitch: 37,
        step: 15,
        velocity: 0.42,
        durationBeats: 0.1,
        minEnergy: 0.75,
      },
      {
        voice: 'perc',
        pitch: 51,
        step: 14,
        velocity: 0.44,
        durationBeats: 0.1,
        minEnergy: 0.85,
      },
    ],
  },
  bass: {
    rootOctave: 1,
    cells: [
      { step: 0, lengthSteps: 3, tone: 'root', velocity: 0.9, minEnergy: 0 },
      { step: 6, lengthSteps: 2, tone: 'root', velocity: 0.82, minEnergy: 0.45 },
      { step: 11, lengthSteps: 2, tone: 'octave', velocity: 0.86, minEnergy: 0.36 },
      { step: 14, lengthSteps: 1, tone: 'fifth', velocity: 0.64, minEnergy: 0.68 },
    ],
  },
  chords: {
    octave: 3,
    hits: [
      { step: 0, lengthSteps: 14, velocity: 0.76, minEnergy: 0 },
      { step: 6, lengthSteps: 3, velocity: 0.64, minEnergy: 0.55 },
      { step: 11, lengthSteps: 2, velocity: 0.67, minEnergy: 0.72 },
    ],
  },
  melody: {
    octave: 4,
    phraseBars: 4,
    cells: [
      { step: 2, lengthSteps: 2, degree: 0, velocity: 0.68, minEnergy: 0.35 },
      { step: 6, lengthSteps: 2, degree: 2, velocity: 0.72, minEnergy: 0.35 },
      { step: 10, lengthSteps: 3, degree: 4, velocity: 0.78, minEnergy: 0.4 },
      { step: 12, lengthSteps: 2, degree: 3, velocity: 0.64, minEnergy: 0.72 },
      { step: 7, lengthSteps: 2, degree: 5, velocity: 0.7, minEnergy: 0.86 },
    ],
  },
  sounds: {
    drums: createDrumKit({
      kitName: 'Amapiano_Shaker_Kit_v1',
      kickHz: 52,
    }),
    bass: createBassPatch({
      patchName: 'Sub_Log_Drum_v1',
      cutoffHz: 420,
      resonance: 2.8,
      decayMs: 320,
      drive: 0.35,
      pitchEnvSemitones: 24,
      pitchEnvDecayMs: 65,
      subGain: 0.4,
    }),
    chords: createKeysPatch({
      patchName: 'Dusty_Rhodes_v2',
      cutoffHz: 1850,
      resonance: 1.1,
      decayMs: 650,
      sustain: 0.45,
      reverbMix: 0.28,
    }),
    melody: createPluckPatch({
      patchName: 'Glass_Pluck_v1',
      cutoffHz: 3200,
      resonance: 1.8,
      decayMs: 240,
      delayMix: 0.25,
      reverbMix: 0.22,
    }),
  },
  mix: {
    drums: {
      trackName: 'Amapiano Shaker Drums',
      fileName: '01_Amapiano_Drums.mid',
      volume: 0.86,
      effects: [DRUM_MIX_REVERB(0.1)],
    },
    bass: {
      trackName: 'Log Drum Bass',
      fileName: '02_Amapiano_LogBass.mid',
      volume: 0.82,
      effects: [
        {
          type: 'filter',
          enabled: true,
          mode: 'lowpass',
          cutoffHz: 620,
          resonance: 1.1,
          mix: 0.45,
        },
      ],
    },
    chords: {
      trackName: 'Amapiano Rhodes Chords',
      fileName: '03_Amapiano_Chords.mid',
      volume: 0.61,
      effects: [
        {
          type: 'chorus',
          enabled: true,
          rateHz: 0.32,
          depthMs: 8,
          mix: 0.16,
        },
        { type: 'reverb', enabled: true, decaySec: 1.8, mix: 0.24 },
      ],
    },
    melody: {
      trackName: 'Amapiano Pluck Motif',
      fileName: '04_Amapiano_Motif.mid',
      volume: 0.47,
      effects: [
        {
          type: 'delay',
          enabled: true,
          timeMs: 265,
          feedback: 0.3,
          mix: 0.22,
        },
        { type: 'reverb', enabled: true, decaySec: 1.5, mix: 0.18 },
      ],
    },
  },
  reviewFocus: [
    'Four-on-the-floor kick stays steady while the log-drum bass answers with audible pitch bounce and rests.',
    'Shaker and rim create a light syncopated pocket without crowding the low end or chords.',
    'Rhodes-style chords sound open and voiced with seventh/ninth colour rather than dense low mud.',
    'The excerpt has section contrast through added percussion and chord stabs, not just louder volume.',
  ],
});
