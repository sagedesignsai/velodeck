import { describe, expect, it } from 'vitest';
import {
  SCALE_TYPES,
  getScaleMidiNotes,
  getScalePitchClasses,
  isMidiNoteInScale,
  midiNoteName,
  nextScaleMidiNote,
  pitchClassFromName,
  snapToNearestScaleNote,
} from '@velodeck/shared';

describe('music theory scale helpers', () => {
  it('defines all supported scale types with expected intervals', () => {
    expect(SCALE_TYPES).toEqual([
      'major',
      'minor',
      'dorian',
      'phrygian',
      'lydian',
      'mixolydian',
      'pentatonic_minor',
      'pentatonic_major',
      'blues',
    ]);
    expect([...getScalePitchClasses(5, 'minor')].sort((a, b) => a - b)).toEqual([
      0, 1, 3, 5, 7, 8, 10,
    ]);
    expect([...getScalePitchClasses(0, 'blues')].sort((a, b) => a - b)).toEqual([
      0, 3, 5, 6, 7, 10,
    ]);
  });

  it('filters midi notes into the selected scale', () => {
    const fMinor = getScaleMidiNotes(53, 65, 5, 'minor');
    expect(fMinor).toEqual([53, 55, 56, 58, 60, 61, 63, 65]);
    expect(isMidiNoteInScale(53, 5, 'minor')).toBe(true);
    expect(isMidiNoteInScale(54, 5, 'minor')).toBe(false);
    expect(isMidiNoteInScale(59, 5, 'blues')).toBe(true);
    expect(isMidiNoteInScale(61, 5, 'blues')).toBe(false);
  });

  it('snaps out-of-key pitches to the nearest scale note', () => {
    expect(snapToNearestScaleNote(54, 5, 'minor')).toBe(53);
    expect(snapToNearestScaleNote(54, 5, 'minor', 'up')).toBe(55);
    expect(snapToNearestScaleNote(54, 5, 'minor', 'down')).toBe(53);
    expect(snapToNearestScaleNote(53, 5, 'minor')).toBe(53);
  });

  it('steps through adjacent scale degrees', () => {
    expect(nextScaleMidiNote(53, 1, 5, 'minor')).toBe(55);
    expect(nextScaleMidiNote(53, -1, 5, 'minor')).toBe(51);
    expect(nextScaleMidiNote(60, 1, 5, 'minor')).toBe(61);
  });

  it('parses key names and renders flat-friendly note names', () => {
    expect(pitchClassFromName('F')).toBe(5);
    expect(pitchClassFromName('C#')).toBe(1);
    expect(pitchClassFromName('Db')).toBe(1);
    expect(midiNoteName(56, true)).toBe('Ab3');
    expect(midiNoteName(61, true)).toBe('Db4');
  });
});
