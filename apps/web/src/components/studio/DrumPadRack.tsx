'use client';

import dynamic from 'next/dynamic';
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
}

export function DrumPadRack({ pattern }: DrumPadRackProps) {
  const variant = useStudioStageVariant();
  if (variant === 'pixi') {
    return <PixiDrumPadRack pattern={pattern} />;
  }
  return <LegacyDrumPadRack pattern={pattern} />;
}
