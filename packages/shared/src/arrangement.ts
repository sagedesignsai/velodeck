import type { ArrangementClip, PreviewNote } from './schemas/midi';

/**
 * Returns a clip's visible note pattern in clip-local beat coordinates.
 * Older projects without clip-local notes continue to read from track notes.
 */
export function getArrangementClipPatternNotes(
  trackNotes: readonly PreviewNote[],
  clip: ArrangementClip,
): PreviewNote[] {
  const sourceNotes = clip.notes ?? trackNotes;
  const sourceEndBeat = clip.sourceStartBeat + clip.lengthBeats;

  return sourceNotes
    .filter(
      (note) =>
        note.startBeat >= clip.sourceStartBeat &&
        note.startBeat < sourceEndBeat,
    )
    .map((note) => ({
      ...note,
      startBeat: note.startBeat - clip.sourceStartBeat,
    }));
}
