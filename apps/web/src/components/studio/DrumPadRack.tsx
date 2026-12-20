'use client';

import dynamic from 'next/dynamic';
import { useStudioStageVariant } from '@/hooks/use-studio-stage-variant';
import { LegacyDrumPadRack } from './LegacyDrumPadRack';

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

export function DrumPadRack() {
  const variant = useStudioStageVariant();
  if (variant === 'pixi') {
    return <PixiDrumPadRack />;
  }
  return <LegacyDrumPadRack />;
}
