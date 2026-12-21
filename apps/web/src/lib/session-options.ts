export const STUDIO_MUSICAL_KEYS = [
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
] as const;

export const STUDIO_SCALE_OPTIONS = [
  { value: 'major', label: 'Major' },
  { value: 'minor', label: 'Minor' },
  { value: 'dorian', label: 'Dorian' },
  { value: 'phrygian', label: 'Phrygian' },
  { value: 'lydian', label: 'Lydian' },
  { value: 'mixolydian', label: 'Mixolydian' },
  { value: 'pentatonic_minor', label: 'Minor Pentatonic' },
  { value: 'pentatonic_major', label: 'Major Pentatonic' },
  { value: 'blues', label: 'Blues' },
] as const;

export const STUDIO_LOOP_BAR_OPTIONS = [1, 2, 4, 8, 16] as const;

export const STUDIO_MIN_BPM = 40;
export const STUDIO_MAX_BPM = 240;
export const STUDIO_MAX_TITLE_LENGTH = 80;

export function clampStudioBpm(value: number): number {
  return Math.max(STUDIO_MIN_BPM, Math.min(STUDIO_MAX_BPM, Math.round(value)));
}
