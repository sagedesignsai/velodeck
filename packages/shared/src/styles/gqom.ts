import { StyleProfileSchema } from '../schemas/style';
import {
  DRUM_MIX_REVERB,
  createBassPatch,
  createDrumKit,
  createKeysPatch,
  createPluckPatch,
} from './sound-helpers';

/**
 * Gqom profile: Durban's minimal, raw, bass-heavy club sound. The kick grid is
 * deliberately broken rather than four-on-the-floor, with tom/rim weight.
 */
export const GQOM_PROFILE = StyleProfileSchema.parse({
  id: 'gqom',
  version: 1,
  label: 'Gqom',
  description:
    'Dark, minimal Durban club groove with a broken kick grid, heavy tom and rim hits, deep sub pulses, and sparse minor stabs.',
  bpm: { min: 118, max: 130, default: 124 },
  defaultKey: 'D',
  defaultScale: 'minor',
  preferredScales: ['minor', 'phrygian', 'dorian'],
  swing: 0.03,
  progression: [
    { degree: 0, quality: 'm7' },
    { degree: 5, quality: 'maj7' },
    { degree: 3, quality: 'm7' },
    { degree: 4, quality: 'm7' },
  ],
  sections: [
    { section: 'intro', bars: 4, energy: 0.36 },
    { section: 'verse', bars: 8, energy: 0.64 },
    { section: 'chorus', bars: 8, energy: 0.92 },
    { section: 'bridge', bars: 4, energy: 0.54 },
    { section: 'chorus', bars: 8, energy: 0.96 },
  ],
  drums: {
    layers: [
      {
        voice: 'kick',
        pitch: 36,
        steps: [0.94, 0, 0, 0, 0, 0, 0.84, 0, 0, 0, 0, 0.9, 0, 0, 0, 0],
        velocity: 0.95,
        durationBeats: 0.24,
        minEnergy: 0,
      },
      {
        voice: 'tom',
        pitch: 45,
        steps: [0, 0, 0.44, 0, 0, 0, 0, 0.56, 0, 0, 0.5, 0, 0, 0, 0.62, 0],
        velocity: 0.8,
        durationBeats: 0.2,
        minEnergy: 0.4,
      },
      {
        voice: 'rim',
        pitch: 37,
        steps: [0, 0, 0, 0, 0.68, 0, 0, 0, 0, 0, 0, 0, 0.72, 0, 0, 0],
        velocity: 0.78,
        durationBeats: 0.1,
        minEnergy: 0.45,
      },
      {
        voice: 'closedHat',
        pitch: 42,
        steps: [0, 0, 0.4, 0, 0, 0.46, 0, 0.42, 0, 0, 0.46, 0, 0, 0.44, 0, 0.54],
        velocity: 0.66,
        durationBeats: 0.1,
        minEnergy: 0.34,
      },
      {
        voice: 'clap',
        pitch: 39,
        steps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0, 0, 0],
        velocity: 0.7,
        durationBeats: 0.15,
        minEnergy: 0.7,
      },
      {
        voice: 'perc',
        pitch: 51,
        steps: [0, 0, 0, 0.3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.34, 0],
        velocity: 0.52,
        durationBeats: 0.1,
        minEnergy: 0.76,
      },
    ],
    fills: [
      {
        voice: 'tom',
        pitch: 45,
        step: 13,
        velocity: 0.5,
        durationBeats: 0.13,
        minEnergy: 0.78,
      },
      {
        voice: 'tom',
        pitch: 45,
        step: 14,
        velocity: 0.58,
        durationBeats: 0.13,
        minEnergy: 0.82,
      },
      {
        voice: 'tom',
        pitch: 45,
        step: 15,
        velocity: 0.66,
        durationBeats: 0.13,
        minEnergy: 0.86,
      },
    ],
  },
  bass: {
    rootOctave: 1,
    cells: [
      { step: 0, lengthSteps: 4, tone: 'root', velocity: 0.92, minEnergy: 0 },
      { step: 6, lengthSteps: 4, tone: 'root', velocity: 0.86, minEnergy: 0.34 },
      { step: 11, lengthSteps: 4, tone: 'fifth', velocity: 0.88, minEnergy: 0.45 },
      { step: 15, lengthSteps: 1, tone: 'octave', velocity: 0.68, minEnergy: 0.74 },
    ],
  },
  chords: {
    octave: 3,
    hits: [
      { step: 0, lengthSteps: 3, velocity: 0.62, minEnergy: 0 },
      { step: 6, lengthSteps: 2, velocity: 0.58, minEnergy: 0.52 },
      { step: 11, lengthSteps: 4, velocity: 0.64, minEnergy: 0.74 },
    ],
  },
  melody: {
    octave: 4,
    phraseBars: 4,
    cells: [
      { step: 3, lengthSteps: 2, degree: 0, velocity: 0.6, minEnergy: 0.44 },
      { step: 9, lengthSteps: 2, degree: 2, velocity: 0.64, minEnergy: 0.56 },
      { step: 13, lengthSteps: 2, degree: 4, velocity: 0.7, minEnergy: 0.82 },
    ],
  },
  sounds: {
    drums: createDrumKit({
      kitName: 'Gqom_Club_Kit_v1',
      kickHz: 48,
      kickDecayMs: 250,
      pads: [
        { midiNote: 36, label: 'Kick', voice: 'kick', pitchHz: 48, decayMs: 250, tone: 0.5 },
        { midiNote: 37, label: 'Rim', voice: 'rim', pitchHz: 430, decayMs: 55, tone: 0.72 },
        { midiNote: 39, label: 'Clap', voice: 'clap', decayMs: 155, tone: 0.72 },
        { midiNote: 42, label: 'Hat', voice: 'closedHat', decayMs: 62, tone: 0.8 },
        { midiNote: 45, label: 'Tom', voice: 'tom', pitchHz: 105, decayMs: 230, tone: 0.42 },
        { midiNote: 51, label: 'Perc', voice: 'perc', decayMs: 100, tone: 0.6 },
      ],
    }),
    bass: createBassPatch({
      patchName: 'Gqom_Sub_Pulse_v1',
      cutoffHz: 360,
      resonance: 2.0,
      decayMs: 360,
      drive: 0.38,
      pitchEnvSemitones: 16,
      pitchEnvDecayMs: 55,
      subGain: 0.44,
    }),
    chords: createKeysPatch({
      patchName: 'Gqom_Dark_Minor_Stab_v1',
      cutoffHz: 1350,
      resonance: 1.4,
      decayMs: 360,
      sustain: 0.22,
      waveform: 'sawtooth',
      reverbMix: 0.18,
      upperGain: 0.16,
    }),
    melody: createPluckPatch({
      patchName: 'Gqom_Sparse_Hook_v1',
      cutoffHz: 2850,
      resonance: 1.7,
      decayMs: 270,
      waveform: 'square',
      delayMix: 0.28,
      reverbMix: 0.24,
    }),
  },
  mix: {
    drums: {
      trackName: 'Gqom Tom & Rim Kit',
      fileName: '01_Gqom_Drums.mid',
      volume: 0.88,
      effects: [DRUM_MIX_REVERB(0.1)],
    },
    bass: {
      trackName: 'Gqom Sub Bass',
      fileName: '02_Gqom_Bass.mid',
      volume: 0.84,
      effects: [
        {
          type: 'filter',
          enabled: true,
          mode: 'lowpass',
          cutoffHz: 520,
          resonance: 1.2,
          mix: 0.4,
        },
      ],
    },
    chords: {
      trackName: 'Gqom Dark Stabs',
      fileName: '03_Gqom_Chords.mid',
      volume: 0.48,
      effects: [
        { type: 'reverb', enabled: true, decaySec: 1.35, mix: 0.18 },
      ],
    },
    melody: {
      trackName: 'Gqom Sparse Hook',
      fileName: '04_Gqom_Motif.mid',
      volume: 0.42,
      effects: [
        {
          type: 'delay',
          enabled: true,
          timeMs: 242,
          feedback: 0.34,
          mix: 0.24,
        },
        { type: 'reverb', enabled: true, decaySec: 1.2, mix: 0.18 },
      ],
    },
  },
  reviewFocus: [
    'The kick pattern feels intentionally broken or 3-step rather than four-on-the-floor.',
    'Tom and rim hits carry audible weight and space without turning the mix muddy.',
    'Sub bass is heavy and controlled, with clear pitch movement and no obvious clipping.',
    'The hook is sparse and hypnotic, leaving space for the rhythm and low end.',
  ],
});
