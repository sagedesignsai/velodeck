import type {
  DrumPadConfig,
  DrumVoiceType,
  TrackEffect,
  Waveform,
} from '@velodeck/shared';
import type { RackKnobSpec } from '@velodeck/studio-stage';
import { getEffectDefinition } from '../effect-controls';

export const OSCILLATOR_WAVEFORMS: Array<{ value: Waveform; label: string }> = [
  { value: 'sine', label: 'Sine' },
  { value: 'triangle', label: 'Tri' },
  { value: 'sawtooth', label: 'Saw' },
  { value: 'square', label: 'Sqr' },
];

export const MACRO_DEFAULTS = {
  cutoff: 0.65,
  punch: 0.5,
  decay: 0.5,
  drive: 0.2,
  space: 0.25,
} as const;

export const SYNTH_FILTER_DEFAULTS = {
  cutoffHz: 2400,
  resonance: 1.2,
};

export const SYNTH_ENVELOPE_DEFAULTS = {
  attackMs: 10,
  decayMs: 250,
  sustain: 0.6,
  releaseMs: 220,
};

export function formatHz(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(1)} kHz`;
  return `${Math.round(value)} Hz`;
}

export function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function formatMs(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(2)} s`;
  return `${Math.round(value)} ms`;
}

export function formatCents(value: number): string {
  const rounded = Math.round(value);
  return `${rounded > 0 ? '+' : ''}${rounded} ct`;
}

export function formatOctave(value: number): string {
  const rounded = Math.round(value);
  return `${rounded > 0 ? '+' : ''}${rounded} oct`;
}

export function defaultPadPitch(voice: DrumVoiceType): number {
  switch (voice) {
    case 'kick':
      return 52;
    case 'logDrum':
      return 82;
    case 'snare':
      return 190;
    case 'clap':
      return 1400;
    case 'closedHat':
    case 'openHat':
      return 6500;
    default:
      return 320;
  }
}

export function effectivePadPitch(pad: DrumPadConfig): number {
  return pad.source.kind === 'synth'
    ? pad.source.pitchHz ?? defaultPadPitch(pad.source.voice)
    : defaultPadPitch('perc');
}

export function buildEffectKnobs(effect: TrackEffect): RackKnobSpec[] {
  const definition = getEffectDefinition(effect.type);
  const values = effect as unknown as Record<string, unknown>;
  const defaults = definition.defaults as unknown as Record<string, unknown>;
  return definition.controls.map((control) => {
    const rawValue = Number(values[control.key] ?? control.min);
    const rawDefault = Number(defaults[control.key] ?? control.min);
    const lowerKey = control.key.toLowerCase();
    const curve =
      lowerKey === 'cutoffhz' ||
      lowerKey === 'tonehz' ||
      lowerKey === 'midfreqhz'
        ? ('log' as const)
        : ('linear' as const);
    return {
      id: control.key,
      label: control.label,
      value: rawValue,
      min: control.min,
      max: control.max,
      step: control.step,
      defaultValue: rawDefault,
      format: control.format,
      curve,
    };
  });
}
