'use client';

import { useEffect, useRef, useState } from 'react';
import { Grid, Piano } from 'lucide-react';
import { getArrangementClipPatternNotes } from '@velodeck/shared';
import { Badge } from '@velodeck/ui/components/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@velodeck/ui/components/tabs';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';
import { PianoRollCanvas } from './PianoRollCanvas';
import { DrumPadRack } from './DrumPadRack';
import { TRACK_COLOR_MAP } from './track-colors';

type ShapeTab = 'piano-roll' | 'drum-pads';

interface ShapeLensProps {
  onAskAiEditBars: (trackId: string, barStart: number, barEnd: number) => void;
}

export function ShapeLens({ onAskAiEditBars }: ShapeLensProps) {
  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);

  const activeTrack = tracks.find((track) => track.id === selectedTrackId) ?? tracks[0];
  const activeClip = activeTrack?.arrangementClips?.find(
    (clip) => clip.id === selectedClipId,
  );
  const activeNotes = activeTrack
    ? activeClip
      ? getArrangementClipPatternNotes(activeTrack.notes, activeClip)
      : activeTrack.notes
    : [];
  const color = activeTrack
    ? TRACK_COLOR_MAP[activeTrack.role]
    : TRACK_COLOR_MAP.drums;

  const [tab, setTab] = useState<ShapeTab>(() =>
    activeTrack?.role === 'drums' ? 'drum-pads' : 'piano-roll',
  );
  const lastTrackIdRef = useRef<string | null>(activeTrack?.id ?? null);

  useEffect(() => {
    const nextId = activeTrack?.id ?? null;
    if (lastTrackIdRef.current === nextId) return;
    lastTrackIdRef.current = nextId;
    if (activeTrack) {
      setTab(activeTrack.role === 'drums' ? 'drum-pads' : 'piano-roll');
    }
  }, [activeTrack]);

  return (
    <section
      aria-label="Shape editor"
      className="flex h-full min-h-0 flex-col bg-studio-card"
    >
      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value as ShapeTab)}
        className="flex h-full min-h-0 flex-col gap-0"
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-studio-border px-3 py-1.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-studio-muted">
              Shape
            </span>
            <span aria-hidden="true" className="h-4 w-px bg-studio-border" />
            {activeTrack ? (
              <div className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn('size-2 shrink-0 rounded-full', color.bgClass)}
                />
                <span className="truncate text-xs font-medium text-studio-fg">
                  {activeTrack.name}
                </span>
                <Badge
                  variant="outline"
                  className={cn('hidden text-[10px] sm:inline-flex', color.badgeClass)}
                >
                  {activeTrack.role}
                </Badge>
                <span className="hidden text-[11px] text-studio-muted md:inline">
                  {activeNotes.length} notes ·{' '}
                  {activeClip
                    ? `${Math.max(1, Math.ceil(activeClip.lengthBeats / 4))} bars`
                    : `${activeTrack.bars} bars`}
                </span>
              </div>
            ) : (
              <span className="text-xs text-studio-muted">No track selected</span>
            )}
          </div>

          <TabsList className="h-8 bg-studio-bg">
            <TabsTrigger value="piano-roll" className="gap-1.5 px-3 text-xs">
              <Piano className="size-3.5" />
              Piano Roll
            </TabsTrigger>
            <TabsTrigger value="drum-pads" className="gap-1.5 px-3 text-xs">
              <Grid className="size-3.5" />
              16-Pad Drum Rack
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="piano-roll" className="mt-0 min-h-0 flex-1 overflow-hidden">
          <PianoRollCanvas onAskAiEditBars={onAskAiEditBars} />
        </TabsContent>
        <TabsContent value="drum-pads" className="mt-0 min-h-0 flex-1 overflow-hidden">
          <DrumPadRack />
        </TabsContent>
      </Tabs>
    </section>
  );
}
