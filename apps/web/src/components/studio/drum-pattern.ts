import type { PadPatternHit } from '@velodeck/studio-stage';

export interface PadPattern {
  totalBeats: number;
  hitsByMidi: Record<number, PadPatternHit[]>;
}
