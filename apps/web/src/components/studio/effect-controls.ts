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
  defaults: TrackEffect;
  controls: EffectControl[];
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

export const EFFECT_DEFINITIONS: EffectDefinition[] = [
  {
    type: 'filter',
    name: 'Filter',
    description: 'Shape brightness and presence.',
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
        format: (value) =>
          value >= 1000 ? `${(value / 1000).toFixed(1)} kHz` : `${Math.round(value)} Hz`,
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
    type: 'delay',
    name: 'Delay',
    description: 'Add clean rhythmic repeats.',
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
        format: (value) => `${Math.round(value)} ms`,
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
        format: (value) => `${Math.round(value)} ms`,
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
        format: (value) =>
          value >= 1000 ? `${(value / 1000).toFixed(1)} kHz` : `${Math.round(value)} Hz`,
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
