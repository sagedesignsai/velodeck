import { describe, expect, it } from 'vitest';
import { expandArrangementNotes } from './midi-export.js';

describe('expandArrangementNotes', () => {
  it('offsets note patterns into each arrangement clip and crops trimmed source ranges', () => {
    const notes = [
      { pitch: 36, startBeat: 0, durationBeats: 0.5, velocity: 100 },
      { pitch: 38, startBeat: 1, durationBeats: 0.5, velocity: 90 },
      { pitch: 42, startBeat: 2, durationBeats: 0.5, velocity: 80 },
      { pitch: 46, startBeat: 3, durationBeats: 0.5, velocity: 70 },
    ];

    expect(
      expandArrangementNotes(notes, [
        {
          id: 'clip-a',
          startBeat: 8,
          lengthBeats: 4,
          sourceStartBeat: 0,
        },
        {
          id: 'clip-b',
          startBeat: 16,
          lengthBeats: 2,
          sourceStartBeat: 1,
        },
      ]),
    ).toEqual([
      { ...notes[0]!, startBeat: 8 },
      { ...notes[1]!, startBeat: 9 },
      { ...notes[2]!, startBeat: 10 },
      { ...notes[3]!, startBeat: 11 },
      { ...notes[1]!, startBeat: 16 },
      { ...notes[2]!, startBeat: 17 },
    ]);
  });

  it('returns no notes for an explicitly empty arrangement', () => {
    const notes = [
      { pitch: 36, startBeat: 0, durationBeats: 0.5, velocity: 100 },
    ];

    expect(expandArrangementNotes(notes, [])).toEqual([]);
  });

  it('uses independent clip patterns when present', () => {
    const trackNotes = [
      { pitch: 36, startBeat: 0, durationBeats: 0.5, velocity: 100 },
    ];
    const clipNotes = [
      { pitch: 42, startBeat: 0.5, durationBeats: 0.25, velocity: 80 },
    ];

    expect(
      expandArrangementNotes(trackNotes, [
        {
          id: 'clip-independent',
          startBeat: 8,
          lengthBeats: 4,
          sourceStartBeat: 0,
          notes: clipNotes,
        },
      ]),
    ).toEqual([{ ...clipNotes[0]!, startBeat: 8.5 }]);
  });
});
