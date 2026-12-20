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
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const loopBars = useStudioStore((s) => s.loopBars);
  const selectTrack = useStudioStore((s) => s.selectTrack);
  const selectClip = useStudioStore((s) => s.selectClip);
  const moveClip = useStudioStore((s) => s.moveClip);
  const trimClip = useStudioStore((s) => s.trimClip);
  const duplicateClip = useStudioStore((s) => s.duplicateClip);
  const deleteClip = useStudioStore((s) => s.deleteClip);
  const seekToBeat = useStudioStore((s) => s.seekToBeat);

  const stageTracks = useMemo<ArrangeTrack[]>(
    () =>
      tracks.map((track) => ({
        id: track.id,
        name: track.name,
        notes: track.notes,
        bars: track.bars,
        clips: (track.arrangementClips ?? []).map((clip) => ({
          ...clip,
          sourceStartBeat: clip.sourceStartBeat ?? 0,
          notes: clip.notes ?? track.notes,
        })),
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
        selectedClipId={selectedClipId}
        loopBars={loopBars}
        themeKey={resolvedTheme ?? 'dark'}
        subscribePlayhead={subscribePlayhead}
        onSelectTrack={selectTrack}
        onSelectClip={selectClip}
        onSeekBeat={seekToBeat}
        onMoveClip={moveClip}
        onTrimClip={trimClip}
        onDuplicateClip={duplicateClip}
        onDeleteClip={deleteClip}
        onOpenTrack={(trackId) => {
          selectTrack(trackId);
          onOpenTrack?.(trackId);
        }}
      />
    </div>
  );
}
