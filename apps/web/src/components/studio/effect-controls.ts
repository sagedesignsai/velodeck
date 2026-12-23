import type { TrackEffect } from '@velodeck/shared';

export type EffectType = TrackEffect['type'];

export interface EffectControl {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}

export interface EffectDefinition {
  type: EffectType;
  name: string;
  description: string;
  category: string;
  defaults: TrackEffect;
  controls: EffectControl[];
}

const percent = (value: number) => `${Math.round(value * 100)}%`;
const hz = (value: number) =>
  value >= 1000 ? `${(value / 1000).toFixed(1)} kHz` : `${Math.round(value)} Hz`;
const ms = (value: number) =>
  value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
const db = (value: number) =>
  `${value > 0 ? '+' : ''}${value.toFixed(1)} dB`;

export const EFFECT_CATEGORIES = [
  'Tone',
  'Drive',
  'Dynamics',
  'Modulation',
  'Time & Space',
] as const;

export const EFFECT_DEFINITIONS: EffectDefinition[] = [
  {
    type: 'filter',
    name: 'Filter',
    description: 'Shape brightness and presence.',
    category: 'Tone',
    defaults: {
      type: 'filter',
      enabled: true,
      mode: 'lowpass',
      cutoffHz: 12000,
      resonance: 0.8,
      mix: 1,
    },
    controls: [
      {
        key: 'cutoffHz',
        label: 'Cutoff',
        min: 40,
        max: 18000,
        step: 10,
        format: hz,
      },
      {
        key: 'resonance',
        label: 'Resonance',
        min: 0.1,
        max: 20,
        step: 0.1,
        format: (value) => value.toFixed(1),
      },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01, format: percent },
    ],
  },
  {
    type: 'eq',
    name: 'EQ',
    description: 'Three-band low / mid / high tone shaping.',
    category: 'Tone',
    defaults: {
      type: 'eq',
      enabled: true,
      lowGainDb: 0,
      midGainDb: 0,
      midFreqHz: 1000,
      highGainDb: 0,
      mix: 1,
    },
    controls: [
      {
        key: 'lowGainDb',
        label: 'Low',
        min: -18,
        max: 18,
        step: 0.1,
        format: db,
      },
      {
        key: 'midGainDb',
        label: 'Mid',
        min: -18,
        max: 18,
        step: 0.1,
        format: db,
      },
      {
        key: 'midFreqHz',
        label: 'Mid Freq',
        min: 150,
        max: 8000,
        step: 10,
        format: hz,
      },
      {
        key: 'highGainDb',
        label: 'High',
        min: -18,
        max: 18,
        step: 0.1,
        format: db,
      },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01, format: percent },
    ],
  },
  {
    type: 'saturation',
    name: 'Saturation',
    description: 'Drive, tone and mix coloring from warmth to distortion.',
    category: 'Drive',
    defaults: {
      type: 'saturation',
      enabled: true,
      mode: 'saturation',
      drive: 0.35,
      tone: 0.65,
      mix: 1,
    },
    controls: [
      { key: 'drive', label: 'Drive', min: 0, max: 1, step: 0.01, format: percent },
      { key: 'tone', label: 'Tone', min: 0, max: 1, step: 0.01, format: percent },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01, format: percent },
    ],
  },
  {
    type: 'compressor',
    name: 'Compressor',
    description: 'Control dynamics with threshold, ratio and makeup.',
    category: 'Dynamics',
    defaults: {
      type: 'compressor',
      enabled: true,
      thresholdDb: -18,
      ratio: 4,
      attackMs: 10,
      releaseMs: 180,
      makeupDb: 0,
      mix: 1,
    },
    controls: [
      {
        key: 'thresholdDb',
        label: 'Thresh',
        min: -60,
        max: 0,
        step: 0.5,
        format: db,
      },
      {
        key: 'ratio',
        label: 'Ratio',
        min: 1,
        max: 20,
        step: 0.1,
        format: (value) => `${value.toFixed(1)}:1`,
      },
      {
        key: 'attackMs',
        label: 'Attack',
        min: 0.1,
        max: 200,
        step: 0.1,
        format: ms,
      },
      {
        key: 'releaseMs',
        label: 'Release',
        min: 10,
        max: 1000,
        step: 5,
        format: ms,
      },
      {
        key: 'makeupDb',
        label: 'Makeup',
        min: 0,
        max: 24,
        step: 0.1,
        format: db,
      },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01, format: percent },
    ],
  },
  {
    type: 'phaser',
    name: 'Phaser / Flanger',
    description: 'Sweeping allpass notches or short modulated flanger.',
    category: 'Modulation',
    defaults: {
      type: 'phaser',
      enabled: true,
      mode: 'phaser',
      rateHz: 0.45,
      depth: 0.6,
      feedback: 0.35,
      mix: 0.35,
    },
    controls: [
      {
        key: 'rateHz',
        label: 'Rate',
        min: 0.05,
        max: 8,
        step: 0.05,
        format: (value) => `${value.toFixed(2)} Hz`,
      },
      { key: 'depth', label: 'Depth', min: 0, max: 1, step: 0.01, format: percent },
      {
        key: 'feedback',
        label: 'Feedback',
        min: 0,
        max: 0.85,
        step: 0.01,
        format: percent,
      },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01, format: percent },
    ],
  },
  {
    type: 'delay',
    name: 'Delay',
    description: 'Add clean rhythmic repeats.',
    category: 'Time & Space',
    defaults: {
      type: 'delay',
      enabled: true,
      timeMs: 280,
      feedback: 0.3,
      mix: 0.2,
    },
    controls: [
      {
        key: 'timeMs',
        label: 'Time',
        min: 20,
        max: 1200,
        step: 5,
        format: ms,
      },
      {
        key: 'feedback',
        label: 'Feedback',
        min: 0,
        max: 0.85,
        step: 0.01,
        format: percent,
      },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01, format: percent },
    ],
  },
  {
    type: 'reverb',
    name: 'Reverb',
    description: 'Place the track in a room.',
    category: 'Time & Space',
    defaults: {
      type: 'reverb',
      enabled: true,
      decaySec: 1.4,
      mix: 0.2,
    },
    controls: [
      {
        key: 'decaySec',
        label: 'Decay',
        min: 0.2,
        max: 6,
        step: 0.1,
        format: (value) => `${value.toFixed(1)} s`,
      },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01, format: percent },
    ],
  },
  {
    type: 'chorus',
    name: 'Chorus',
    description: 'Add width and gentle movement.',
    category: 'Modulation',
    defaults: {
      type: 'chorus',
      enabled: true,
      rateHz: 0.8,
      depthMs: 9,
      mix: 0.25,
    },
    controls: [
      {
        key: 'rateHz',
        label: 'Rate',
        min: 0.05,
        max: 8,
        step: 0.05,
        format: (value) => `${value.toFixed(2)} Hz`,
      },
      {
        key: 'depthMs',
        label: 'Depth',
        min: 1,
        max: 30,
        step: 0.5,
        format: (value) => `${value.toFixed(1)} ms`,
      },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01, format: percent },
    ],
  },
  {
    type: 'tapeEcho',
    name: 'Tape Echo',
    description: 'Warm, degraded repeats.',
    category: 'Time & Space',
    defaults: {
      type: 'tapeEcho',
      enabled: true,
      timeMs: 360,
      feedback: 0.42,
      toneHz: 4800,
      mix: 0.24,
    },
    controls: [
      {
        key: 'timeMs',
        label: 'Time',
        min: 40,
        max: 1200,
        step: 5,
        format: ms,
      },
      {
        key: 'feedback',
        label: 'Feedback',
        min: 0,
        max: 0.8,
        step: 0.01,
        format: percent,
      },
      {
        key: 'toneHz',
        label: 'Tone',
        min: 300,
        max: 12000,
        step: 50,
        format: hz,
      },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01, format: percent },
    ],
  },
];

export function getEffectDefinition(type: EffectType): EffectDefinition {
  return (
    EFFECT_DEFINITIONS.find((definition) => definition.type === type) ??
    EFFECT_DEFINITIONS[0]!
  );
}
