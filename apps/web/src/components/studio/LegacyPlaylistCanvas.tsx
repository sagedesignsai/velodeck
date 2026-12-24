'use client';

import { useEffect, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { Copy, ExternalLink, Trash2 } from 'lucide-react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@velodeck/ui/components/context-menu';
import { getArrangementClipPatternNotes } from '@velodeck/shared';
import { subscribePlayhead, useStudioStore } from '@/stores/use-studio-store';
import {
  ARRANGE_RULER_HEIGHT,
  ARRANGE_TRACK_ROW_HEIGHT,
  getThemeColor,
  TRACK_COLOR_MAP,
} from '@velodeck/studio-stage';

const ROW_HEIGHT = ARRANGE_TRACK_ROW_HEIGHT;
const HEADER_HEIGHT = ARRANGE_RULER_HEIGHT;

interface LegacyPlaylistCanvasProps {
  onOpenTrack?: (trackId: string) => void;
}

export function LegacyPlaylistCanvas({ onOpenTrack }: LegacyPlaylistCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 800, height: 300 });
  const [contextTarget, setContextTarget] = useState<{
    trackId: string;
    clipId: string | null;
  } | null>(null);

  const tracks = useStudioStore((s) => s.tracks);
  const { resolvedTheme } = useTheme();
  const loopBars = useStudioStore((s) => s.loopBars);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const selectTrack = useStudioStore((s) => s.selectTrack);
  const selectClip = useStudioStore((s) => s.selectClip);
  const seekToBeat = useStudioStore((s) => s.seekToBeat);
  const duplicateClip = useStudioStore((s) => s.duplicateClip);
  const deleteClip = useStudioStore((s) => s.deleteClip);
  const duplicateTrack = useStudioStore((s) => s.duplicateTrack);
  const deleteTrack = useStudioStore((s) => s.deleteTrack);
  const arrangementBeats = tracks.reduce(
    (end, track) =>
      Math.max(
        end,
        track.bars * 4,
        ...(track.arrangementClips ?? []).map(
          (clip) => clip.startBeat + clip.lengthBeats,
        ),
      ),
    loopBars * 4,
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // 60fps GPU-accelerated playhead without React re-renders
  useEffect(() => {
    const totalBeats = Math.max(
      arrangementBeats,
      ...tracks.flatMap((track) =>
        (track.arrangementClips ?? []).map(
          (clip) => clip.startBeat + clip.lengthBeats,
        ),
      ),
    );
    return subscribePlayhead((beat) => {
      const el = playheadRef.current;
      if (!el) return;
      const width = Math.max(size.width, 320);
      const x = (beat / totalBeats) * width;
      el.style.transform = `translate3d(${x}px, 0, 0)`;
    });
  }, [arrangementBeats, size.width]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = Math.max(size.width, 320);
    const height = Math.max(size.height, HEADER_HEIGHT + tracks.length * ROW_HEIGHT);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    const themeColor = (name: string) => getThemeColor(canvas, name);

    // Background
    ctx.fillStyle = themeColor('--studio-bg');
    ctx.fillRect(0, 0, width, height);

    // Bar ruler header
    ctx.fillStyle = themeColor('--studio-card');
    ctx.fillRect(0, 0, width, HEADER_HEIGHT);
    ctx.strokeStyle = themeColor('--studio-border');
    ctx.beginPath();
    ctx.moveTo(0, HEADER_HEIGHT);
    ctx.lineTo(width, HEADER_HEIGHT);
    ctx.stroke();

    const totalBeats = arrangementBeats;
    const pxPerBeat = width / totalBeats;

    for (let beat = 0; beat <= totalBeats; beat++) {
      const x = Math.round(beat * pxPerBeat) + 0.5;
      const isBar = beat % 4 === 0;
      ctx.strokeStyle = isBar ? themeColor('--studio-border') : themeColor('--studio-grid-subtle');
      ctx.beginPath();
      ctx.moveTo(x, isBar ? 0 : HEADER_HEIGHT);
      ctx.lineTo(x, height);
      ctx.stroke();

      if (isBar && beat < totalBeats) {
        ctx.fillStyle = themeColor('--studio-muted');
        ctx.font = '600 10px ui-monospace, monospace';
        ctx.fillText(`${beat / 4 + 1}`, x + 6, 17);
      }
    }

    tracks.forEach((track, idx) => {
      const y = HEADER_HEIGHT + idx * ROW_HEIGHT;
      const color = themeColor(TRACK_COLOR_MAP[track.role].cssVar);
      const isSelected = track.id === selectedTrackId;

      if (isSelected) {
        ctx.fillStyle = themeColor('--studio-fg');
        ctx.globalAlpha = 0.03;
        ctx.fillRect(0, y, width, ROW_HEIGHT);
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = themeColor('--studio-border');
      ctx.beginPath();
      ctx.moveTo(0, y + ROW_HEIGHT);
      ctx.lineTo(width, y + ROW_HEIGHT);
      ctx.stroke();

      const clips = track.arrangementClips ?? [
        {
          id: `${track.id}-clip-1`,
          startBeat: 0,
          lengthBeats: track.bars * 4,
          sourceStartBeat: 0,
        },
      ];

      clips.forEach((clip, clipIndex) => {
        const clipWidth = Math.max(8, clip.lengthBeats * pxPerBeat - 4);
        const clipX = clip.startBeat * pxPerBeat + 2;
        const clipY = y + 6;
        const clipH = ROW_HEIGHT - 12;

        ctx.fillStyle = track.muted ? themeColor('--studio-muted') : color;
        ctx.globalAlpha = track.muted ? 0.2 : 0.15;
        ctx.strokeStyle = isSelected ? themeColor('--studio-fg') : color;
        ctx.lineWidth = isSelected ? 1.5 : 1;
        ctx.beginPath();
        ctx.roundRect(clipX, clipY, clipWidth, clipH, 6);
        ctx.fill();
        ctx.globalAlpha = isSelected ? 1 : 0.67;
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.fillStyle = track.muted ? themeColor('--studio-muted') : color;
        ctx.font = '600 10px Inter, sans-serif';
        ctx.fillText(
          clips.length > 1 ? `${track.name} · ${clipIndex + 1}` : track.name,
          clipX + 8,
          clipY + 13,
        );

        const clipNotes = getArrangementClipPatternNotes(track.notes, clip);
        if (clipNotes.length > 0) {
          const pitches = clipNotes.map((n) => n.pitch);
          const minP = Math.min(...pitches);
          const maxP = Math.max(...pitches, minP + 1);
          const noteAreaTop = clipY + 18;
          const noteAreaH = clipH - 22;

          ctx.fillStyle = track.muted ? themeColor('--studio-muted') : color;
          for (const n of clipNotes) {
            const nx = clipX + n.startBeat * pxPerBeat;
            const nw = Math.max(2, n.durationBeats * pxPerBeat - 1);
            const normY = 1 - (n.pitch - minP) / (maxP - minP);
            const ny = noteAreaTop + normY * Math.max(4, noteAreaH - 3);
            ctx.fillRect(nx, ny, nw, 2.5);
          }
        }
      });
    });
  }, [tracks, arrangementBeats, selectedTrackId, size, resolvedTheme]);

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <div
            ref={containerRef}
            className="relative flex-1 overflow-auto bg-studio-bg select-none"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = e.clientX - rect.left + e.currentTarget.scrollLeft;
              const relY = e.clientY - rect.top + e.currentTarget.scrollTop;

              if (relY <= HEADER_HEIGHT) {
                const width = Math.max(size.width, 320);
                const beat = Math.floor(((relX / width) * arrangementBeats) * 4) / 4;
                seekToBeat(beat);
                return;
              }

              const idx = Math.floor((relY - HEADER_HEIGHT) / ROW_HEIGHT);
              const clickedTrack = tracks[idx];
              if (clickedTrack) selectTrack(clickedTrack.id);
            }}
            onContextMenu={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = e.clientX - rect.left + e.currentTarget.scrollLeft;
              const relY = e.clientY - rect.top + e.currentTarget.scrollTop;
              if (relY <= HEADER_HEIGHT) return;

              const idx = Math.floor((relY - HEADER_HEIGHT) / ROW_HEIGHT);
              const clickedTrack = tracks[idx];
              if (!clickedTrack) return;
              const beat = (relX / Math.max(size.width, 320)) * arrangementBeats;
              const clip = (clickedTrack.arrangementClips ?? []).find(
                (item) => beat >= item.startBeat && beat < item.startBeat + item.lengthBeats,
              );
              selectTrack(clickedTrack.id);
              selectClip(clip?.id ?? null);
              setContextTarget({ trackId: clickedTrack.id, clipId: clip?.id ?? null });
            }}
            onDoubleClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relY = e.clientY - rect.top + e.currentTarget.scrollTop;
              if (relY <= HEADER_HEIGHT) return;
              const idx = Math.floor((relY - HEADER_HEIGHT) / ROW_HEIGHT);
              const clickedTrack = tracks[idx];
              if (clickedTrack) onOpenTrack?.(clickedTrack.id);
            }}
          />
        }
      >
        <canvas ref={canvasRef} className="block" />
        <div
          ref={playheadRef}
          className="pointer-events-none absolute top-0 bottom-0 left-0 w-[1.5px] bg-studio-fg will-change-transform"
        />
      </ContextMenuTrigger>
      {contextTarget && (
        <ContextMenuContent className="w-44 border border-studio-border bg-studio-card p-1 text-studio-fg shadow-xl">
          {contextTarget.clipId ? (
            <>
              <ContextMenuItem onClick={() => onOpenTrack?.(contextTarget.trackId)}>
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
                onClick={() => deleteClip(contextTarget.trackId, contextTarget.clipId!)}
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
