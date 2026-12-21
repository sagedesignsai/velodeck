import { describe, expect, it } from 'vitest';
import { buildOriginalBeatStems, type OriginalBeatPlan } from './midi';

const plan: OriginalBeatPlan = {
  title: 'After Hours',
  bpm: 86,
  musicalKey: 'F',
  scale: 'minor',
  groove: 'lofi_hip_hop',
  swing: 0.14,
  chordProgression: ['Fm7', 'Dbmaj7', 'Abmaj7', 'Eb7'],
  motifDegrees: [0, 2, 4, 3, 1],
  structure: [
    { section: 'intro', bars: 4, energy: 0.28 },
    { section: 'verse', bars: 8, energy: 0.62 },
    { section: 'hook', bars: 8, energy: 0.88 },
    { section: 'outro', bars: 4, energy: 0.3 },
  ],
};

describe('buildOriginalBeatStems', () => {
  it('builds four sound-designed stems across the complete arrangement', () => {
    const stems = buildOriginalBeatStems(plan);

    expect(stems.map((stem) => stem.trackRole)).toEqual([
      'drums',
      'bass',
      'chords',
      'melody',
    ]);
    for (const stem of stems) {
      expect(stem.bars).toBe(24);
      expect(stem.previewNotes.length).toBeGreaterThan(20);
      expect(stem.trackName).not.toBe('');
      expect(stem.volume).toBeGreaterThan(0);
      expect(stem.effects.length).toBeGreaterThan(0);
    }
    expect(stems[0]?.drumKit).toBeDefined();
    expect(stems[1]?.synthPatch).toBeDefined();
    expect(stems[2]?.synthPatch).toBeDefined();
    expect(stems[3]?.synthPatch).toBeDefined();
  });

  it('varies the groove and includes expressive note events', () => {
    const stems = buildOriginalBeatStems(plan);
    const drums = stems[0]!.previewNotes;
    const melody = stems[3]!.previewNotes;

    const notesPerBar = Array.from({ length: 24 }, (_, bar) =>
      drums.filter((note) => note.startBeat >= bar * 4 && note.startBeat < (bar + 1) * 4).length,
    );
    expect(new Set(notesPerBar).size).toBeGreaterThan(1);
    expect(melody.some((note) => note.roll !== undefined)).toBe(true);
    expect(melody.some((note) => note.pan !== undefined)).toBe(true);
    expect(new Set(melody.map((note) => note.pitch)).size).toBeGreaterThan(3);
  });

  it('rejects arrangements outside the supported length', () => {
    expect(() =>
      buildOriginalBeatStems({
        ...plan,
        structure: [{ section: 'loop', bars: 4, energy: 0.5 }],
      }),
    ).toThrow(/8–32 bars/);
  });
});
