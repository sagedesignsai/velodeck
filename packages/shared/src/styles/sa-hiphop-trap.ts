import { StyleProfileSchema } from '../schemas/style';
import {
  DRUM_MIX_REVERB,
  createBassPatch,
  createDrumKit,
  createKeysPatch,
  createPluckPatch,
} from './sound-helpers';

/**
 * South African hip-hop trap / ATM profile. The pattern encodes high-level
 * publicly discussed traits (half-time snare, rolling hats, tuned 808, sparse
 * dark harmony) rather than any artist's recording.
 */
export const SA_HIPHOP_TRAP_PROFILE = StyleProfileSchema.parse({
  id: 'sa_hiphop_trap',
  version: 1,
  label: 'SA Hip-Hop Trap',
  description:
    'Dark half-time South African trap/ATM pocket with a beat-three snare, rolling hats, tuned 808 bass, sparse minor keys, and a distant bell motif.',
  bpm: { min: 130, max: 150, default: 140 },
  defaultKey: 'D',
  defaultScale: 'minor',
  preferredScales: ['minor', 'phrygian', 'dorian'],
  swing: 0.02,
  progression: [
    { degree: 0, quality: 'm7' },
    { degree: 5, quality: 'maj7' },
    { degree: 2, quality: 'maj7' },
    { degree: 6, quality: '7' },
  ],
  sections: [
    { section: 'intro', bars: 4, energy: 0.3 },
    { section: 'verse', bars: 8, energy: 0.62 },
    { section: 'chorus', bars: 8, energy: 0.92 },
    { section: 'bridge', bars: 4, energy: 0.5 },
    { section: 'chorus', bars: 8, energy: 0.96 },
  ],
  drums: {
    layers: [
      {
        voice: 'kick',
        pitch: 36,
        steps: [0.96, 0, 0, 0, 0, 0, 0, 0.82, 0, 0, 0.88, 0, 0, 0, 0, 0],
        velocity: 0.95,
        durationBeats: 0.24,
        minEnergy: 0,
      },
      {
        voice: 'snare',
        pitch: 38,
        steps: [0, 0, 0, 0, 0, 0, 0, 0, 0.94, 0, 0, 0, 0, 0, 0, 0],
        velocity: 0.9,
        durationBeats: 0.18,
        minEnergy: 0.36,
      },
      {
        voice: 'clap',
        pitch: 39,
        steps: [0, 0, 0, 0, 0, 0, 0, 0, 0.72, 0, 0, 0, 0, 0, 0, 0],
        velocity: 0.82,
        durationBeats: 0.16,
        minEnergy: 0.58,
      },
      {
        voice: 'closedHat',
        pitch: 42,
        steps: [0.56, 0.28, 0.44, 0.26, 0.56, 0.28, 0.46, 0.28, 0.58, 0.3, 0.46, 0.28, 0.56, 0.3, 0.48, 0.34],
        velocity: 0.76,
        durationBeats: 0.1,
        minEnergy: 0.22,
      },
      {
        voice: 'rim',
        pitch: 37,
        steps: [0, 0, 0, 0, 0, 0, 0.46, 0, 0, 0, 0, 0.54, 0, 0, 0, 0],
        velocity: 0.66,
        durationBeats: 0.1,
        minEnergy: 0.5,
      },
      {
        voice: 'openHat',
        pitch: 46,
        steps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.62, 0],
        velocity: 0.7,
        durationBeats: 0.24,
        minEnergy: 0.64,
      },
    ],
    fills: [
      { voice: 'closedHat', pitch: 42, step: 13, velocity: 0.42, durationBeats: 0.09, minEnergy: 0.78 },
      { voice: 'closedHat', pitch: 42, step: 14, velocity: 0.52, durationBeats: 0.09, minEnergy: 0.82 },
      { voice: 'closedHat', pitch: 42, step: 15, velocity: 0.64, durationBeats: 0.09, minEnergy: 0.86 },
      { voice: 'tom', pitch: 45, step: 14, velocity: 0.5, durationBeats: 0.16, minEnergy: 0.88 },
    ],
  },
  bass: {
    rootOctave: 1,
    cells: [
      { step: 0, lengthSteps: 6, tone: 'root', velocity: 0.92, minEnergy: 0 },
      { step: 6, lengthSteps: 2, tone: 'root', velocity: 0.78, minEnergy: 0.44 },
      { step: 10, lengthSteps: 4, tone: 'fifth', velocity: 0.84, minEnergy: 0.36 },
      { step: 14, lengthSteps: 2, tone: 'octave', velocity: 0.7, minEnergy: 0.72 },
    ],
  },
  chords: {
    octave: 3,
    hits: [
      { step: 0, lengthSteps: 4, velocity: 0.64, minEnergy: 0 },
      { step: 6, lengthSteps: 2, velocity: 0.56, minEnergy: 0.46 },
      { step: 10, lengthSteps: 3, velocity: 0.62, minEnergy: 0.72 },
    ],
  },
  melody: {
    octave: 5,
    phraseBars: 4,
    cells: [
      { step: 0, lengthSteps: 3, degree: 0, velocity: 0.66, minEnergy: 0.32 },
      { step: 6, lengthSteps: 2, degree: 4, velocity: 0.72, minEnergy: 0.38 },
      { step: 10, lengthSteps: 3, degree: 2, velocity: 0.68, minEnergy: 0.48 },
      { step: 14, lengthSteps: 2, degree: 5, velocity: 0.64, minEnergy: 0.84 },
    ],
  },
  sounds: {
    drums: createDrumKit({
      kitName: 'SA_Trap_HalfTime_Kit_v1',
      kickHz: 48,
      kickDecayMs: 260,
    }),
    bass: createBassPatch({
      patchName: 'SA_Trap_808_Bass_v1',
      cutoffHz: 340,
      resonance: 1.5,
      decayMs: 620,
      drive: 0.32,
      pitchEnvSemitones: 12,
      pitchEnvDecayMs: 65,
      subGain: 0.46,
    }),
    chords: createKeysPatch({
      patchName: 'SA_Trap_Dark_Keys_v1',
      cutoffHz: 1650,
      resonance: 1.2,
      decayMs: 340,
      sustain: 0.2,
      waveform: 'triangle',
      reverbMix: 0.18,
      upperGain: 0.18,
    }),
    melody: createPluckPatch({
      patchName: 'SA_Trap_Bell_Motif_v1',
      cutoffHz: 3050,
      resonance: 1.6,
      decayMs: 360,
      waveform: 'sine',
      delayMix: 0.28,
      reverbMix: 0.22,
    }),
  },
  mix: {
    drums: {
      trackName: 'SA Trap Half-Time Drums',
      fileName: '01_SA_HipHop_Trap_Drums.mid',
      volume: 0.86,
      effects: [DRUM_MIX_REVERB(0.08)],
    },
    bass: {
      trackName: 'SA Trap 808 Bass',
      fileName: '02_SA_HipHop_Trap_808.mid',
      volume: 0.84,
      effects: [
        {
          type: 'filter',
          enabled: true,
          mode: 'lowpass',
          cutoffHz: 520,
          resonance: 1.2,
          mix: 0.35,
        },
      ],
    },
    chords: {
      trackName: 'SA Trap Dark Keys',
      fileName: '03_SA_HipHop_Trap_Chords.mid',
      volume: 0.48,
      effects: [
        {
          type: 'filter',
          enabled: true,
          mode: 'highpass',
          cutoffHz: 160,
          resonance: 0.7,
          mix: 0.5,
        },
        { type: 'reverb', enabled: true, decaySec: 1.4, mix: 0.18 },
      ],
    },
    melody: {
      trackName: 'SA Trap Bell Motif',
      fileName: '04_SA_HipHop_Trap_Motif.mid',
      volume: 0.42,
      effects: [
        {
          type: 'delay',
          enabled: true,
          timeMs: 214,
          feedback: 0.32,
          mix: 0.24,
        },
        { type: 'reverb', enabled: true, decaySec: 1.25, mix: 0.18 },
      ],
    },
  },
  reviewFocus: [
    'The snare or clap lands as a clear half-time backbeat on beat three, leaving room above the 808.',
    'The tuned 808 glides and answers the kick without clipping or masking the hats.',
    'Hats and rolls add movement in the chorus while rests keep the groove from feeling crowded.',
    'Sparse dark keys and the bell motif stay in the mid/high space without competing with a rap vocal.',
  ],
});
