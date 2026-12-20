'use client';

import { useMemo, useState } from 'react';
import { useTheme } from 'next-themes';
import { Copy, ExternalLink, Trash2 } from 'lucide-react';
import { ArrangeStage, type ArrangeTrack } from '@velodeck/studio-stage';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@velodeck/ui/components/context-menu';
import { subscribePlayhead, useStudioStore } from '@/stores/use-studio-store';
import { TRACK_COLOR_MAP } from './track-colors';

interface PixiPlaylistCanvasProps {
  onOpenTrack?: (trackId: string) => void;
}

export function PixiPlaylistCanvas({ onOpenTrack }: PixiPlaylistCanvasProps) {
  const { resolvedTheme } = useTheme();
  const [contextTarget, setContextTarget] = useState<{
    trackId: string;
    clipId: string | null;
  } | null>(null);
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
  const duplicateTrack = useStudioStore((s) => s.duplicateTrack);
  const deleteTrack = useStudioStore((s) => s.deleteTrack);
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
    <ContextMenu>
      <ContextMenuTrigger
        render={<div className="relative min-h-0 flex-1 overflow-hidden bg-studio-bg" />}
      >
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
          onContextMenu={(trackId, clipId) => setContextTarget({ trackId, clipId })}
          onOpenTrack={(trackId) => {
            selectTrack(trackId);
            onOpenTrack?.(trackId);
          }}
        />
      </ContextMenuTrigger>
      {contextTarget && (
        <ContextMenuContent className="w-44 border border-studio-border bg-studio-card p-1 text-studio-fg shadow-xl">
          {contextTarget.clipId ? (
            <>
              <ContextMenuItem
                onClick={() =>
                  onOpenTrack?.(contextTarget.trackId)
                }
              >
                <ExternalLink className="size-3.5" />
                Open in Shape
              </ContextMenuItem>
              <ContextMenuSeparator className="my-1 bg-studio-border" />
              <ContextMenuItem
                onClick={() =>
                  duplicateClip(contextTarget.trackId, contextTarget.clipId!)
                }
              >
                <Copy className="size-3.5" />
                Duplicate clip
              </ContextMenuItem>
              <ContextMenuItem
                variant="destructive"
                onClick={() =>
                  deleteClip(contextTarget.trackId, contextTarget.clipId!)
                }
              >
                <Trash2 className="size-3.5" />
                Delete clip
              </ContextMenuItem>
            </>
          ) : (
            <>
              <ContextMenuItem onClick={() => duplicateTrack(contextTarget.trackId)}>
                <Copy className="size-3.5" />
                Duplicate track
              </ContextMenuItem>
              <ContextMenuItem
                variant="destructive"
                disabled={tracks.length <= 1}
                onClick={() => deleteTrack(contextTarget.trackId)}
              >
                <Trash2 className="size-3.5" />
                Delete track
              </ContextMenuItem>
            </>
          )}
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}
