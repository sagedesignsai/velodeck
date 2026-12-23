import type { FilterConfig } from '@velodeck/shared';
import { formatHz } from '../rack-controls';

export function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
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

const NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

export function formatNoteName(midiNote: number): string {
  const note = Math.round(clampNumber(midiNote, 0, 127));
  return `${NOTE_NAMES[note % 12]}${Math.floor(note / 12) - 1}`;
}

export function formatSignedSemitones(value: number): string {
  const rounded = Math.round(value);
  return `${rounded > 0 ? '+' : ''}${rounded} st`;
}
