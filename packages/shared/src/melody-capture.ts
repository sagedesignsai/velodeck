import type { PreviewNote } from './schemas/midi';

export interface CapturedMidiEvent {
  midiNote: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
}

export interface CaptureCommitOptions {
  quantize: boolean;
  gridBeats?: number;
  clipLengthBeats: number;
  maxDurationBeats?: number;
}

export function wrapBeat(beat: number, length: number): number {
  if (!Number.isFinite(length) || length <= 0) return 0;
  const wrapped = ((beat % length) + length) % length;
  return Math.abs(wrapped - length) < 1e-9 ? 0 : wrapped;
}

export function quantizeBeat(beat: number, gridBeats: number): number {
  if (!Number.isFinite(gridBeats) || gridBeats <= 0) return beat;
  return Math.round(beat / gridBeats) * gridBeats;
}

/**
 * Converts buffered live-capture events into clip notes. Optionally quantizes
 * starts while keeping each note's performed length (clamped to the clip end).
 */
export function capturedNotesToPreviewNotes(
  events: readonly CapturedMidiEvent[],
  options: CaptureCommitOptions,
): PreviewNote[] {
  const grid = options.gridBeats ?? 0.25;
  const clipLength = Math.max(0.0625, options.clipLengthBeats);
  return events.map((event) => {
    const rawStart = options.quantize
      ? quantizeBeat(event.startBeat, grid)
      : event.startBeat;
    const startBeat = wrapBeat(rawStart, clipLength);
    const durationBeats = Math.min(
      Math.max(0.0625, event.durationBeats),
      Math.max(0.0625, options.maxDurationBeats ?? clipLength - startBeat),
    );
    return {
      pitch: Math.max(0, Math.min(127, Math.round(event.midiNote))),
      startBeat,
      durationBeats,
      velocity: Math.max(1, Math.min(127, Math.round(event.velocity))),
    };
  });
}
