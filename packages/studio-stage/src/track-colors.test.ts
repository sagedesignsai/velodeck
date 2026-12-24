import { describe, expect, it } from 'vitest';
import { TRACK_COLOR_MAP } from './track-colors';

describe('TRACK_COLOR_MAP', () => {
  it('maps every track role to its CSS variable and classes', () => {
    expect(Object.keys(TRACK_COLOR_MAP).sort()).toEqual([
      'bass',
      'chords',
      'drums',
      'fx',
      'melody',
    ]);
    expect(TRACK_COLOR_MAP.drums).toMatchObject({
      cssVar: '--track-drums',
      textClass: 'text-track-drums',
      bgClass: 'bg-track-drums',
    });
    expect(TRACK_COLOR_MAP.fx.cssVar).toBe('--track-fx');
  });
});
