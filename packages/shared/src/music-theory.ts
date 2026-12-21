export const PITCH_CLASS_NAMES = [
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

export const PITCH_CLASS_NAMES_FLAT = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'Gb',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
] as const;

export type PitchClass = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export interface ScaleDefinition {
  label: string;
  intervals: readonly number[];
}

export const SCALE_DEFINITIONS = {
  major: { label: 'Major', intervals: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: 'Minor', intervals: [0, 2, 3, 5, 7, 8, 10] },
  dorian: { label: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { label: 'Phrygian', intervals: [0, 1, 3, 5, 7, 8, 10] },
  lydian: { label: 'Lydian', intervals: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian: { label: 'Mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10] },
  pentatonic_minor: {
    label: 'Minor Pentatonic',
    intervals: [0, 3, 5, 7, 10],
  },
  pentatonic_major: {
    label: 'Major Pentatonic',
    intervals: [0, 2, 4, 7, 9],
  },
  blues: { label: 'Blues', intervals: [0, 3, 5, 6, 7, 10] },
} as const satisfies Record<string, ScaleDefinition>;

export type ScaleType = keyof typeof SCALE_DEFINITIONS;

export const SCALE_TYPES = Object.keys(SCALE_DEFINITIONS) as ScaleType[];

const SCALE_ALIASES: Record<string, ScaleType> = {
  major: 'major',
  ionian: 'major',
  minor: 'minor',
  natural_minor: 'minor',
  aeolian: 'minor',
  dorian: 'dorian',
  phrygian: 'phrygian',
  lydian: 'lydian',
  mixolydian: 'mixolydian',
  pentatonic_minor: 'pentatonic_minor',
  minor_pentatonic: 'pentatonic_minor',
  pentatonicmajor: 'pentatonic_major',
  major_pentatonic: 'pentatonic_major',
  pentatonic_major: 'pentatonic_major',
  blues: 'blues',
  blues_scale: 'blues',
};

const NOTE_TO_PITCH_CLASS: Record<string, PitchClass> = {
  C: 0,
  'B#': 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  'E#': 5,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

const FLAT_KEY_ROOTS = new Set([5, 10, 3, 8, 1, 6]);

export function normalizeScaleType(scale: string): ScaleType {
  const key = scale.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return SCALE_ALIASES[key] ?? 'minor';
}

export function getScaleIntervals(scale: string): readonly number[] {
  return SCALE_DEFINITIONS[normalizeScaleType(scale)].intervals;
}

export function getScaleLabel(scale: string): string {
  return SCALE_DEFINITIONS[normalizeScaleType(scale)].label;
}

export function pitchClassFromName(name: string): PitchClass {
  const trimmed = name.trim();
  const exact = NOTE_TO_PITCH_CLASS[trimmed] ?? NOTE_TO_PITCH_CLASS[trimmed[0]?.toUpperCase() + trimmed.slice(1)];
  return exact ?? 0;
}

export function pitchClassName(
  pitchClass: number,
  preferFlats = false,
): string {
  const index = ((Math.round(pitchClass) % 12) + 12) % 12;
  return preferFlats
    ? PITCH_CLASS_NAMES_FLAT[index]!
    : PITCH_CLASS_NAMES[index]!;
}

export function midiNoteName(midi: number, preferFlats = false): string {
  const value = Math.round(midi);
  const octave = Math.floor(value / 12) - 1;
  return `${pitchClassName(value, preferFlats)}${octave}`;
}

export function prefersFlatsForRoot(root: number): boolean {
  return FLAT_KEY_ROOTS.has(((root % 12) + 12) % 12);
}

export function getScalePitchClasses(
  root: number,
  scale: string,
): Set<number> {
  const rootPc = ((Math.round(root) % 12) + 12) % 12;
  return new Set(
    getScaleIntervals(scale).map((interval) => (rootPc + interval) % 12),
  );
}

export function isMidiNoteInScale(
  midiNote: number,
  root: number,
  scaleOrIntervals: string | readonly number[],
): boolean {
  const intervals =
    typeof scaleOrIntervals === 'string'
      ? getScaleIntervals(scaleOrIntervals)
      : scaleOrIntervals;
  const rootPc = ((Math.round(root) % 12) + 12) % 12;
  const pitch = ((Math.round(midiNote) % 12) + 12) % 12;
  return intervals.includes((pitch - rootPc + 12) % 12);
}

export function getScaleMidiNotes(
  minMidi: number,
  maxMidi: number,
  root: number,
  scaleOrIntervals: string | readonly number[],
): number[] {
  const low = Math.max(0, Math.min(127, Math.ceil(minMidi)));
  const high = Math.max(0, Math.min(127, Math.floor(maxMidi)));
  const notes: number[] = [];
  for (let midi = low; midi <= high; midi++) {
    if (isMidiNoteInScale(midi, root, scaleOrIntervals)) notes.push(midi);
  }
  return notes;
}

export function snapToNearestScaleNote(
  midiNote: number,
  root: number,
  scaleOrIntervals: string | readonly number[],
  direction: 'nearest' | 'up' | 'down' = 'nearest',
): number {
  const rounded = Math.round(midiNote);
  if (isMidiNoteInScale(rounded, root, scaleOrIntervals)) return rounded;
  for (let distance = 1; distance <= 6; distance++) {
    const down = rounded - distance;
    const up = rounded + distance;
    const downValid = down >= 0 && isMidiNoteInScale(down, root, scaleOrIntervals);
    const upValid = up <= 127 && isMidiNoteInScale(up, root, scaleOrIntervals);
    if (downValid && upValid) {
      return direction === 'up' ? up : down;
    }
    if (downValid) return down;
    if (upValid) return up;
  }
  return rounded;
}

export function nextScaleMidiNote(
  midiNote: number,
  direction: 1 | -1,
  root: number,
  scaleOrIntervals: string | readonly number[],
): number {
  const start = Math.round(midiNote);
  for (let step = 1; step <= 12; step++) {
    const candidate = start + step * direction;
    if (candidate < 0 || candidate > 127) return start;
    if (isMidiNoteInScale(candidate, root, scaleOrIntervals)) {
      return candidate;
    }
  }
  return start;
}

export function isRootMidiNote(midiNote: number, root: number): boolean {
  return (
    ((Math.round(midiNote) % 12) + 12) % 12 ===
    ((Math.round(root) % 12) + 12) % 12
  );
}
