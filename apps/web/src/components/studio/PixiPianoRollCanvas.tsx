'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { Pencil, Eraser, BoxSelect, Sparkles, Lock } from 'lucide-react';
import { getArrangementClipPatternNotes } from '@velodeck/shared';
import { Button } from '@velodeck/ui/components/button';
import { cn } from '@velodeck/ui/lib/utils';
import { PianoRollStage, type StageEditorTool } from '@velodeck/studio-stage';
import {
  subscribePlayhead,
  useStudioStore,
} from '@/stores/use-studio-store';
import { TRACK_COLOR_MAP } from './track-colors';

interface PixiPianoRollCanvasProps {
  onAskAiEditBars: (trackId: string, barStart: number, barEnd: number) => void;
}

export function PixiPianoRollCanvas({ onAskAiEditBars }: PixiPianoRollCanvasProps) {
  const [tool, setTool] = useState<StageEditorTool>('draw');
  const [scaleLock, setScaleLock] = useState(true);
  const [lassoBars, setLassoBars] = useState<[number, number] | null>(null);
  const { resolvedTheme } = useTheme();

  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const loopBars = useStudioStore((s) => s.loopBars);
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const replaceTrackNotes = useStudioStore((s) => s.replaceTrackNotes);
  const replaceArrangementClipNotes = useStudioStore(
    (s) => s.replaceArrangementClipNotes,
  );
  const auditionPad = useStudioStore((s) => s.auditionPad);

  const activeTrack = tracks.find((t) => t.id === selectedTrackId) ?? tracks[0];
  const activeClip = activeTrack?.arrangementClips?.find(
    (clip) => clip.id === selectedClipId,
  );
  const activeNotes = activeTrack
    ? activeClip
      ? getArrangementClipPatternNotes(activeTrack.notes, activeClip)
      : activeTrack.notes
    : [];
  const editorLoopBars = activeClip
    ? Math.max(1, Math.ceil(activeClip.lengthBeats / 4))
    : loopBars;

  useEffect(() => {
    setLassoBars(null);
  }, [selectedTrackId, selectedClipId]);

  if (!activeTrack) {
    return (
      <div className="flex h-full items-center justify-center bg-studio-bg text-xs text-studio-muted">
        Select a track to edit notes.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        role="toolbar"
        aria-label="Piano roll tools"
        className="flex h-10 shrink-0 items-center justify-between border-b border-studio-border bg-studio-card px-3"
      >
        <div className="flex items-center gap-1.5">
          <Button
            size="xs"
            variant={tool === 'draw' ? 'secondary' : 'ghost'}
            aria-pressed={tool === 'draw'}
            title="Draw notes"
            onClick={() => {
              setTool('draw');
              setLassoBars(null);
            }}
          >
            <Pencil className="size-3" />
            Draw
          </Button>
          <Button
            size="xs"
            variant={tool === 'erase' ? 'secondary' : 'ghost'}
            aria-pressed={tool === 'erase'}
            title="Erase notes"
            onClick={() => {
              setTool('erase');
              setLassoBars(null);
            }}
          >
            <Eraser className="size-3" />
            Erase
          </Button>
          <Button
            size="xs"
            variant={tool === 'lasso' ? 'secondary' : 'ghost'}
            className={cn(tool === 'lasso' && 'text-primary')}
            aria-pressed={tool === 'lasso'}
            title="Select bars for AI edits"
            onClick={() => setTool('lasso')}
          >
            <BoxSelect className="size-3" />
            Select Bars
          </Button>
          <Button
            size="xs"
            variant={scaleLock ? 'secondary' : 'ghost'}
            className={cn(scaleLock && 'text-primary')}
            aria-pressed={scaleLock}
            title="Lock drawing to the session scale"
            onClick={() => setScaleLock((v) => !v)}
          >
            <Lock className="size-3" />
            Scale Lock ({musicalKey} {scale})
          </Button>
        </div>

        {lassoBars ? (
          <Button
            size="xs"
            className="font-semibold"
            onClick={() => onAskAiEditBars(activeTrack.id, lassoBars[0], lassoBars[1])}
          >
            <Sparkles className="size-3" />
            Ask AI to Edit Bars {lassoBars[0]}–{lassoBars[1]}
          </Button>
        ) : (
          <span className="hidden text-[10px] text-studio-muted lg:block">
            Drag to move · edge to resize · arrows edit selected · [ ] resize · scroll to pan · ⌘/Ctrl + scroll to zoom
          </span>
        )}
      </div>

      <div className="relative min-h-0 flex-1">
        <PianoRollStage
          notes={activeNotes}
          accentVar={TRACK_COLOR_MAP[activeTrack.role].cssVar}
          drumMode={activeTrack.role === 'drums'}
          loopBars={editorLoopBars}
          musicalKey={musicalKey}
          scale={scale}
          tool={tool}
          scaleLock={scaleLock}
          lassoBars={lassoBars}
          themeKey={resolvedTheme ?? 'dark'}
          autoCenterKey={selectedTrackId}
          subscribePlayhead={subscribePlayhead}
          onNotesChange={(notes) =>
            activeClip
              ? replaceArrangementClipNotes(activeTrack.id, activeClip.id, notes)
              : replaceTrackNotes(activeTrack.id, notes)
          }
          onAudition={(pitch, velocity) => auditionPad(activeTrack.id, pitch, velocity)}
          onLassoChange={setLassoBars}
        />
      </div>
    </div>
  );
}
