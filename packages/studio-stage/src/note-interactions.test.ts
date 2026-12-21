import { describe, expect, it } from 'vitest';
import {
  findNoteHit,
  moveNoteTarget,
  noteRenderWidth,
  notesEqual,
  resizeNoteDuration,
  snapBeat,
  velocityFromLaneY,
  type NoteLike,
} from './note-interactions';

const grid = {
  minPitch: 24,
  maxPitch: 84,
  rowHeight: 14,
  keysWidth: 60,
  gridHeight: 400,
  pxPerBeat: 40,
  scrollX: 0,
  scrollY: 0,
};

function makeNote(overrides: Partial<NoteLike> = {}): NoteLike {
  return {
    pitch: 60,
    startBeat: 2,
    durationBeats: 1,
    velocity: 100,
    ...overrides,
  };
}

// Pitch 60 sits on row 24: y = 24 * 14 + 5 = 341.
const NOTE_Y = 84 - 60;
const ROW_Y = NOTE_Y * 14 + 5;

describe('findNoteHit', () => {
  it('hits the body of a note', () => {
    const notes = [makeNote()];
    const hit = findNoteHit(notes, 150, ROW_Y, grid);
    expect(hit?.index).toBe(0);
    expect(hit?.edge).toBe('body');
  });

  it('hits the right edge for resizing', () => {
    const notes = [makeNote()];
    const endX = 60 + 2 * 40 + noteRenderWidth(1, 40);
    const hit = findNoteHit(notes, endX - 3, ROW_Y, grid);
    expect(hit?.edge).toBe('resize');
  });

  it('keeps very short notes movable but not edge-resizable', () => {
    const notes = [makeNote({ durationBeats: 0.125 })];
    const width = noteRenderWidth(0.125, 40);
    expect(width).toBeLessThan(8);
    const hit = findNoteHit(notes, 60 + 2 * 40 + width - 1, ROW_Y, grid);
    expect(hit?.edge).toBe('body');
  });

  it('prefers the topmost overlapping note', () => {
    const notes = [makeNote(), makeNote({ velocity: 80 })];
    const hit = findNoteHit(notes, 150, ROW_Y, grid);
    expect(hit?.index).toBe(1);
  });

  it('ignores the piano keys, velocity lane, and empty space', () => {
    const notes = [makeNote()];
    expect(findNoteHit(notes, 30, ROW_Y, grid)).toBeNull();
    expect(findNoteHit(notes, 150, grid.gridHeight + 5, grid)).toBeNull();
    expect(findNoteHit(notes, 130, ROW_Y, grid)).toBeNull();
  });
});

describe('moveNoteTarget', () => {
  const bounds = {
    minPitch: 24,
    maxPitch: 84,
    totalBeats: 16,
    snap: 0.25,
  };

  it('snaps time and preserves the grab offset', () => {
    const target = moveNoteTarget(makeNote(), 3.1, 0.5, 60, 60, bounds);
    expect(target).toEqual({ startBeat: 2.5, pitch: 60 });
  });

  it('moves pitch by the pointer delta', () => {
    const target = moveNoteTarget(makeNote(), 2, 0, 62, 60, bounds);
    expect(target.pitch).toBe(62);
  });

  it('clamps start and pitch to bounds', () => {
    expect(
      moveNoteTarget(makeNote(), 100, 0, 200, 60, bounds),
    ).toEqual({ startBeat: 15, pitch: 84 });
    expect(
      moveNoteTarget(makeNote(), -10, 0, -100, 60, bounds),
    ).toEqual({ startBeat: 0, pitch: 24 });
  });

  it('does not allow the note to extend past the loop end', () => {
    const target = moveNoteTarget(
      makeNote({ startBeat: 15.5, durationBeats: 1 }),
      20,
      0,
      60,
      60,
      bounds,
    );
    expect(target.startBeat).toBe(15);
  });
});

describe('resizeNoteDuration', () => {
  const bounds = { totalBeats: 16, snap: 0.25 };

  it('snaps duration to the grid', () => {
    expect(resizeNoteDuration(makeNote(), 4.1, bounds)).toBe(2);
  });

  it('enforces the minimum duration and loop end', () => {
    expect(resizeNoteDuration(makeNote(), 0, bounds)).toBe(0.25);
    expect(resizeNoteDuration(makeNote(), 100, bounds)).toBe(14);
  });
});

describe('velocityFromLaneY', () => {
  it('maps the top of the lane to 127 and the bottom to 15', () => {
    expect(velocityFromLaneY(400, 400, 44)).toBe(127);
    expect(velocityFromLaneY(444, 400, 44)).toBe(15);
    expect(velocityFromLaneY(422, 400, 44)).toBe(64);
  });
});

describe('notesEqual', () => {
  it('detects identical and changed note lists', () => {
    const a = [makeNote()];
    expect(notesEqual(a, [makeNote()])).toBe(true);
    expect(notesEqual(a, [makeNote({ velocity: 99 })])).toBe(false);
    expect(notesEqual(a, [])).toBe(false);
  });
});

describe('snapBeat', () => {
  it('rounds to the nearest step', () => {
    expect(snapBeat(0.37)).toBe(0.25);
    expect(snapBeat(0.4)).toBe(0.5);
  });
});
