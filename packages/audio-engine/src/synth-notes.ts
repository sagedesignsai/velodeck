import type { PreviewNote, SynthVoiceConfig } from '@velodeck/shared';

/**
 * Applies deterministic voice-mode rules to a synth track's note list before
 * scheduling, shared by the live scheduler and offline renderer so both paths
 * behave identically.
 */
export function prepareSynthNotes(
  notes: readonly PreviewNote[],
  voice: SynthVoiceConfig,
): PreviewNote[] {
  if (notes.length === 0) return [];
  const prepared = notes.map((note) => ({ ...note }));
  const order = prepared
    .map((_, index) => index)
    .sort((left, right) => {
      const a = prepared[left]!;
      const b = prepared[right]!;
      return a.startBeat - b.startBeat || a.pitch - b.pitch || left - right;
    });

  if (voice.mode === 'mono' || voice.mode === 'legato') {
    for (let index = 0; index < order.length - 1; index++) {
      const current = prepared[order[index]!]!;
      const next = prepared[order[index + 1]!]!;
      if (next.startBeat < current.startBeat + current.durationBeats) {
        current.durationBeats = Math.max(
          0.01,
          next.startBeat - current.startBeat,
        );
      }
    }
  }

  if (voice.maxVoices >= 1) {
    const active: number[] = [];
    for (const noteIndex of order) {
      const note = prepared[noteIndex]!;
      for (let position = active.length - 1; position >= 0; position--) {
        const activeNote = prepared[active[position]!]!;
        if (
          activeNote.startBeat + activeNote.durationBeats <=
          note.startBeat + 1e-6
        ) {
          active.splice(position, 1);
        }
      }
      while (active.length >= voice.maxVoices) {
        let oldestPosition = 0;
        for (let position = 1; position < active.length; position++) {
          const candidate = prepared[active[position]!]!;
          const oldest = prepared[active[oldestPosition]!]!;
          if (
            candidate.startBeat < oldest.startBeat ||
            (candidate.startBeat === oldest.startBeat &&
              candidate.pitch < oldest.pitch)
          ) {
            oldestPosition = position;
          }
        }
        const stolenIndex = active[oldestPosition]!;
        const stolen = prepared[stolenIndex]!;
        stolen.durationBeats = Math.max(
          0.01,
          note.startBeat - stolen.startBeat,
        );
        active.splice(oldestPosition, 1);
      }
      active.push(noteIndex);
    }
  }

  return prepared;
}

export interface SynthNoteGlideState {
  lastPitch: number;
  lastEndTime: number;
}

export function resolveSynthNoteExpression(
  voice: SynthVoiceConfig,
  noteTime: number,
  state: SynthNoteGlideState | undefined,
): { glideFromPitch?: number; legato: boolean } {
  const glideFromPitch =
    state && voice.mode !== 'poly' && voice.glideMs > 0.5
      ? state.lastPitch
      : undefined;
  const legato = Boolean(
    state &&
      voice.mode === 'legato' &&
      noteTime < state.lastEndTime - 0.001,
  );
  return { ...(glideFromPitch !== undefined ? { glideFromPitch } : {}), legato };
}
