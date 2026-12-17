import { describe, expect, it } from 'vitest';
import { VIBE_STARTERS, getVibeStarterPreset } from '@velodeck/shared';

const SCALE_PITCH_CLASSES: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

describe('Vibe starter arrangements', () => {
  it('provides a distinct four-stem arrangement and DAW guide for every starter', () => {
    expect(new Set(VIBE_STARTERS.map((starter) => starter.id)).size).toBe(VIBE_STARTERS.length);

    for (const starter of VIBE_STARTERS) {
      expect(starter.tracks).toHaveLength(4);
      expect(starter.tracks.map((track) => track.role).sort()).toEqual([
        'bass',
        'chords',
        'drums',
        'melody',
      ]);
      expect(starter.guideSteps.map((step) => step.trackRole).sort()).toEqual([
        'bass',
        'chords',
        'drums',
        'melody',
      ]);

      for (const track of starter.tracks) {
        expect(track.bars).toBe(4);
        expect(track.notes.length).toBeGreaterThan(0);
        expect(track.notes.every((note) => note.startBeat + note.durationBeats <= 16)).toBe(true);
        expect(track.role === 'drums' ? track.drumKit : track.synthPatch).toBeDefined();
      }

      expect(getVibeStarterPreset(starter.id)).toBe(starter);
    }
  });

  it('keeps every pitched stem inside the advertised major or natural-minor scale', () => {
    for (const starter of VIBE_STARTERS) {
      const pitchClass = starter.musicalKey === 'F' ? 5 : starter.musicalKey === 'D' ? 2 : starter.musicalKey === 'A' ? 9 : 0;
      const scale = SCALE_PITCH_CLASSES[starter.scale];
      expect(scale, `${starter.title} has an unsupported test scale`).toBeDefined();

      for (const track of starter.tracks.filter((candidate) => candidate.role !== 'drums')) {
        for (const note of track.notes) {
          expect(
            scale!.includes((note.pitch - pitchClass + 12) % 12),
            `${starter.title} ${track.name} contains out-of-key MIDI pitch ${note.pitch}`,
          ).toBe(true);
        }
      }
    }
  });
});