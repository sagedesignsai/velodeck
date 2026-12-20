'use client';

import dynamic from 'next/dynamic';
import { useStudioStageVariant } from '@/hooks/use-studio-stage-variant';
import { LegacyPianoRollCanvas } from './LegacyPianoRollCanvas';

const PixiPianoRollCanvas = dynamic(
  () => import('./PixiPianoRollCanvas').then((mod) => mod.PixiPianoRollCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-studio-bg text-xs text-studio-muted">
        Loading stage…
      </div>
    ),
  },
);

interface PianoRollCanvasProps {
  onAskAiEditBars: (trackId: string, barStart: number, barEnd: number) => void;
}

export function PianoRollCanvas(props: PianoRollCanvasProps) {
  const variant = useStudioStageVariant();
  if (variant === 'pixi') {
    return <PixiPianoRollCanvas {...props} />;
  }
  return <LegacyPianoRollCanvas {...props} />;
}
