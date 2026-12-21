import { describe, expect, it } from 'vitest';
import {
  capturedNotesToPreviewNotes,
  quantizeBeat,
  wrapBeat,
} from '@velodeck/shared';

describe('melody capture helpers', () => {
  it('wraps and quantizes beats safely', () => {
    expect(wrapBeat(-0.25, 4)).toBe(3.75);
    expect(wrapBeat(4, 4)).toBe(0);
    expect(quantizeBeat(0.31, 0.25)).toBe(0.25);
    expect(quantizeBeat(0.38, 0.25)).toBe(0.5);
  });

  it('quantizes starts while preserving performed note lengths', () => {
    const notes = capturedNotesToPreviewNotes(
      [
        { midiNote: 53, startBeat: 0.28, durationBeats: 0.8, velocity: 97 },
        { midiNote: 56, startBeat: 0.52, durationBeats: 1.5, velocity: 88 },
      ],
      { quantize: true, gridBeats: 0.25, clipLengthBeats: 4 },
    );

    expect(notes).toEqual([
      { pitch: 53, startBeat: 0.25, durationBeats: 0.8, velocity: 97 },
      { pitch: 56, startBeat: 0.5, durationBeats: 1.5, velocity: 88 },
    ]);
  });

  it('can preserve raw timing and clamps long notes to the clip end', () => {
    const notes = capturedNotesToPreviewNotes(
      [{ midiNote: 60, startBeat: 3.6, durationBeats: 2, velocity: 100 }],
      { quantize: false, clipLengthBeats: 4 },
    );
    expect(notes[0]?.startBeat).toBeCloseTo(3.6);
    expect(notes[0]?.durationBeats).toBeCloseTo(0.4);
  });
});
