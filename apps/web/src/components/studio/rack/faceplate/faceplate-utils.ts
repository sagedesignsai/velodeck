import { midiNoteName, type FilterConfig } from '@velodeck/shared';
import { clamp, formatHz } from '@velodeck/studio-stage';

export function clampNumber(value: number, min: number, max: number): number {
  return clamp(value, min, max);
}

export function rawCutoffForEffective(
  effectiveCutoff: number,
  macroCutoff: number,
): number {
  const multiplier = 0.25 + macroCutoff * 2.5;
  return Math.round(clampNumber(effectiveCutoff / multiplier, 40, 18000));
}

export const FILTER_MODES: Array<{
  value: FilterConfig['type'];
  label: string;
  title: string;
}> = [
  { value: 'lowpass', label: 'LP', title: 'Low-pass filter' },
  { value: 'highpass', label: 'HP', title: 'High-pass filter' },
  { value: 'bandpass', label: 'BP', title: 'Band-pass filter' },
];

export function formatFilterSummary(filter: FilterConfig): string {
  const label =
    filter.type === 'lowpass'
      ? 'Low-pass'
      : filter.type === 'highpass'
        ? 'High-pass'
        : 'Band-pass';
  return `${label} · ${formatHz(filter.cutoffHz)}`;
}

export function formatNoteName(midiNote: number): string {
  return midiNoteName(clamp(Math.round(midiNote), 0, 127));
}

export function formatSignedSemitones(value: number): string {
  const rounded = Math.round(value);
  return `${rounded > 0 ? '+' : ''}${rounded} st`;
}
