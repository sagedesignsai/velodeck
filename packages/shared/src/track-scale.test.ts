import { describe, expect, it } from 'vitest';
import type { SandboxTrackPreset } from './presets/demo-amapiano';
import { getCaptureTargetTrack, resolveTrackScale } from './track-scale';

const tracks = [
  { id: 'drums', role: 'drums' },
  {
    id: 'chords',
    role: 'chords',
    scaleOverride: { musicalKey: 'D', scale: 'minor' },
  },
  { id: 'melody', role: 'melody' },
] as unknown as SandboxTrackPreset[];

describe('track scale helpers', () => {
  it('prefers a track scale override and otherwise uses project settings', () => {
    expect(resolveTrackScale(tracks[1], 'C', 'major')).toEqual({
      musicalKey: 'D',
      scale: 'minor',
      isOverride: true,
    });
    expect(resolveTrackScale(tracks[2], 'C', 'major')).toEqual({
      musicalKey: 'C',
      scale: 'major',
      isOverride: false,
    });
  });

  it('selects the selected non-drum track or the first melodic track', () => {
    expect(getCaptureTargetTrack(tracks, 'melody')?.id).toBe('melody');
    expect(getCaptureTargetTrack(tracks, 'drums')?.id).toBe('chords');
    expect(getCaptureTargetTrack([tracks[0]!], 'drums')?.id).toBe('drums');
  });
});
