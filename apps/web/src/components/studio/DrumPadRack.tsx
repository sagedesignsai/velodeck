'use client';

import dynamic from 'next/dynamic';
import type { StagePad } from '@velodeck/studio-stage';
import { useStudioStageVariant } from '@/hooks/use-studio-stage-variant';
import { LegacyDrumPadRack } from './LegacyDrumPadRack';
import type { PadPattern } from './drum-pattern';

const PixiDrumPadRack = dynamic(
  () => import('./PixiDrumPadRack').then((mod) => mod.PixiDrumPadRack),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-studio-bg text-xs text-studio-muted">
        Loading pads…
      </div>
    ),
  },
);

interface DrumPadRackProps {
  pattern?: PadPattern;
  pads: readonly StagePad[];
  trackId: string;
  selectedMidi?: number | null;
  flashPulses?: Readonly<Record<number, number>>;
}

export function DrumPadRack({
  pattern,
  pads,
  trackId,
  selectedMidi,
  flashPulses,
}: DrumPadRackProps) {
  const variant = useStudioStageVariant();
  if (variant === 'pixi') {
    return (
      <PixiDrumPadRack
        pattern={pattern}
        pads={pads}
        trackId={trackId}
        selectedMidi={selectedMidi}
        flashPulses={flashPulses}
      />
    );
  }
  return (
    <LegacyDrumPadRack
      pattern={pattern}
      pads={pads}
      trackId={trackId}
      selectedMidi={selectedMidi}
      flashPulses={flashPulses}
    />
  );
}
