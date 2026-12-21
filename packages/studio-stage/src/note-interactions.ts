export type NoteRollRate =
  | '1/8'
  | '1/16'
  | '1/32'
  | '1/64'
  | '1/8T'
  | '1/16T'
  | '1/32T'
  | '1/64T';

export interface NoteLike {
  pitch: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
  repeat?: number;
  roll?: NoteRollRate;
  pan?: number;
  tune?: number;
}

export interface NoteBounds {
  minPitch: number;
  maxPitch: number;
  totalBeats: number;
  snap?: number;
}

export interface NoteHitConfig {
  minPitch: number;
  maxPitch: number;
  rowHeight: number;
  keysWidth: number;
  gridHeight: number;
  pxPerBeat: number;
  scrollX: number;
  scrollY: number;
  /** Optional visible pitch order (top row first) for folded scale rows. */
  pitches?: readonly number[];
}

export interface NoteHit<T extends NoteLike = NoteLike> {
  index: number;
  edge: 'body' | 'resize';
  note: T;
}

export const DEFAULT_SNAP_BEATS = 0.25;
export const RESIZE_HIT_PX = 8;
export const MIN_RESIZE_NOTE_PX = 8;
export const MIN_NOTE_RENDER_WIDTH = 6;

export function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function snapBeat(value: number, step = DEFAULT_SNAP_BEATS): number {
  return Math.round(value / step) * step;
}

export function noteRenderWidth(
  durationBeats: number,
  pxPerBeat: number,
): number {
  return Math.max(MIN_NOTE_RENDER_WIDTH, durationBeats * pxPerBeat - 1);
}

export function findNoteHit<T extends NoteLike>(
  notes: readonly T[],
  x: number,
  y: number,
  config: NoteHitConfig,
): NoteHit<T> | null {
  if (x < config.keysWidth || y < 0 || y >= config.gridHeight) return null;
  const row = Math.floor((y + config.scrollY) / config.rowHeight);
  const pitch = config.pitches ? config.pitches[row] : config.maxPitch - row;
  if (pitch == null || pitch < config.minPitch || pitch > config.maxPitch) return null;

  for (let index = notes.length - 1; index >= 0; index--) {
    const note = notes[index]!;
    if (note.pitch !== pitch) continue;
    const startX =
      config.keysWidth + note.startBeat * config.pxPerBeat - config.scrollX;
    const width = noteRenderWidth(note.durationBeats, config.pxPerBeat);
    const endX = startX + width;
    if (x >= startX - 2 && x <= endX + 2) {
      const edgeZone = Math.min(RESIZE_HIT_PX, width * 0.45);
      const canResize = width >= MIN_RESIZE_NOTE_PX && x >= endX - edgeZone;
      return { index, edge: canResize ? 'resize' : 'body', note };
    }
  }
  return null;
}

export function moveNoteTarget(
  original: NoteLike,
  rawBeat: number,
  grabOffsetBeats: number,
  pointerPitch: number,
  startPointerPitch: number,
  bounds: NoteBounds,
): { startBeat: number; pitch: number } {
  const snap = bounds.snap ?? DEFAULT_SNAP_BEATS;
  const maxStart = Math.max(0, bounds.totalBeats - original.durationBeats);
  const startBeat = clampValue(
    snapBeat(rawBeat - grabOffsetBeats, snap),
    0,
    maxStart,
  );
  const pitch = clampValue(
    original.pitch + (pointerPitch - startPointerPitch),
    bounds.minPitch,
    bounds.maxPitch,
  );
  return { startBeat, pitch };
}

export function resizeNoteDuration(
  original: NoteLike,
  rawBeat: number,
  bounds: Pick<NoteBounds, 'totalBeats' | 'snap'>,
): number {
  const snap = bounds.snap ?? DEFAULT_SNAP_BEATS;
  const minDuration = snap;
  const maxDuration = Math.max(minDuration, bounds.totalBeats - original.startBeat);
  return clampValue(
    snapBeat(rawBeat - original.startBeat, snap),
    minDuration,
    maxDuration,
  );
}

export function velocityFromLaneY(
  y: number,
  gridHeight: number,
  velocityHeight: number,
): number {
  const relative = clampValue((y - gridHeight) / velocityHeight, 0, 1);
  return clampValue(Math.round((1 - relative) * 127), 15, 127);
}

export function notesEqual(
  a: readonly NoteLike[],
  b: readonly NoteLike[],
): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index++) {
    const left = a[index]!;
    const right = b[index]!;
    if (
      left.pitch !== right.pitch ||
      left.startBeat !== right.startBeat ||
      left.durationBeats !== right.durationBeats ||
      left.velocity !== right.velocity ||
      (left.repeat ?? 1) !== (right.repeat ?? 1) ||
      (left.roll ?? '') !== (right.roll ?? '') ||
      (left.pan ?? 0) !== (right.pan ?? 0) ||
      (left.tune ?? 0) !== (right.tune ?? 0)
    ) {
      return false;
    }
  }
  return true;
}
