'use client';

import dynamic from 'next/dynamic';
import { useStudioStageVariant } from '@/hooks/use-studio-stage-variant';
import { LegacyPlaylistCanvas } from './LegacyPlaylistCanvas';

const PixiPlaylistCanvas = dynamic(
  () => import('./PixiPlaylistCanvas').then((mod) => mod.PixiPlaylistCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center bg-studio-bg text-xs text-studio-muted">
        Loading stage…
      </div>
    ),
  },
);

interface PlaylistCanvasProps {
  onOpenTrack?: (trackId: string) => void;
}

export function PlaylistCanvas(props: PlaylistCanvasProps) {
  const variant = useStudioStageVariant();
  if (variant === 'pixi') {
    return <PixiPlaylistCanvas {...props} />;
  }
  return <LegacyPlaylistCanvas {...props} />;
}
