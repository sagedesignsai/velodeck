import type { PreviewNote, RollRate } from './schemas/midi';

export const ROLL_RATES: readonly RollRate[] = [
  '1/8',
  '1/16',
  '1/32',
  '1/64',
  '1/8T',
  '1/16T',
  '1/32T',
  '1/64T',
];

/** Beats between each roll hit (triplets divide by 3 instead of 2). */
export const ROLL_STEP_BEATS: Record<RollRate, number> = {
  '1/8': 0.5,
  '1/16': 0.25,
  '1/32': 0.125,
  '1/64': 0.0625,
  '1/8T': 1 / 3,
  '1/16T': 1 / 6,
  '1/32T': 1 / 12,
  '1/64T': 1 / 24,
};

export const ROLL_RATE_LABELS: Record<RollRate, string> = {
  '1/8': '1/8',
  '1/16': '1/16',
  '1/32': '1/32',
  '1/64': '1/64',
  '1/8T': '1/8 triplet',
  '1/16T': '1/16 triplet',
  '1/32T': '1/32 triplet',
  '1/64T': '1/64 triplet',
};

export const MAX_NOTE_HITS = 64;
const LEGACY_MAX_REPEAT = 8;

/**
 * Offsets (in beats from note start) of every roll hit. Hits land on the
 * subdivision grid from the start and stop before the note ends.
 */
export function rollHitOffsets(
  durationBeats: number,
  rate: RollRate,
): number[] {
  const step = ROLL_STEP_BEATS[rate];
  const duration = Math.max(0.0001, durationBeats);
  const count = Math.max(
    1,
    Math.min(MAX_NOTE_HITS, Math.ceil(duration / step - 1e-9)),
  );
  return Array.from({ length: count }, (_, index) => index * step).filter(
    (offset) => offset === 0 || offset < duration - 1e-9,
  );
}

export function getRollHitCount(
  durationBeats: number,
  rate: RollRate,
): number {
  return rollHitOffsets(durationBeats, rate).length;
}

/**
 * Hit offsets for any note: musical roll subdivision when present, otherwise
 * the legacy evenly-spaced `repeat` count.
 */
export function getNoteHitOffsets(
  note: Pick<PreviewNote, 'durationBeats' | 'roll' | 'repeat'>,
): number[] {
  if (note.roll) return rollHitOffsets(note.durationBeats, note.roll);
  const count = Math.max(
    1,
    Math.min(LEGACY_MAX_REPEAT, Math.round(note.repeat ?? 1)),
  );
  return Array.from(
    { length: count },
    (_, index) => (index * note.durationBeats) / count,
  );
}

export function getNoteHitCount(
  note: Pick<PreviewNote, 'durationBeats' | 'roll' | 'repeat'>,
): number {
  return getNoteHitOffsets(note).length;
}

/** Best-effort mapping from legacy repeat counts to a roll subdivision. */
export function inferRollRate(
  durationBeats: number,
  repeat: number | undefined,
): RollRate | null {
  const count = Math.round(repeat ?? 1);
  if (count <= 1) return null;
  let best: RollRate | null = null;
  let bestDelta = Infinity;
  for (const rate of ROLL_RATES) {
    const hits = getRollHitCount(durationBeats, rate);
    if (hits !== count) continue;
    const idealStep = durationBeats / count;
    const delta = Math.abs(ROLL_STEP_BEATS[rate] - idealStep);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = rate;
    }
  }
  return best;
}
