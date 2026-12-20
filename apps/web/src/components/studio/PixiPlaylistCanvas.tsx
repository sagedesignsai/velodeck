'use client';

import { useMemo } from 'react';
import { useTheme } from 'next-themes';
import { ArrangeStage, type ArrangeTrack } from '@velodeck/studio-stage';
import { subscribePlayhead, useStudioStore } from '@/stores/use-studio-store';
import { TRACK_COLOR_MAP } from './track-colors';

interface PixiPlaylistCanvasProps {
  onOpenTrack?: (trackId: string) => void;
}

export function PixiPlaylistCanvas({ onOpenTrack }: PixiPlaylistCanvasProps) {
  const { resolvedTheme } = useTheme();
  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const loopBars = useStudioStore((s) => s.loopBars);
  const selectTrack = useStudioStore((s) => s.selectTrack);
  const seekToBeat = useStudioStore((s) => s.seekToBeat);

  const stageTracks = useMemo<ArrangeTrack[]>(
    () =>
      tracks.map((track) => ({
        id: track.id,
        name: track.name,
        notes: track.notes,
        bars: track.bars,
        muted: track.muted,
        solo: track.solo,
        accentVar: TRACK_COLOR_MAP[track.role].cssVar,
      })),
    [tracks],
  );

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-studio-bg">
      <ArrangeStage
        tracks={stageTracks}
        selectedTrackId={selectedTrackId}
        loopBars={loopBars}
        themeKey={resolvedTheme ?? 'dark'}
        subscribePlayhead={subscribePlayhead}
        onSelectTrack={selectTrack}
        onSeekBeat={seekToBeat}
        onOpenTrack={(trackId) => {
          selectTrack(trackId);
          onOpenTrack?.(trackId);
        }}
      />
    </div>
  );
}
