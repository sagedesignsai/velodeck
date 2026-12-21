'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { getArrangementClipPatternNotes } from '@velodeck/shared';
import { PianoRollStage, type StageEditorTool } from '@velodeck/studio-stage';
import {
  getCaptureTargetTrack,
  resolveTrackScale,
} from '@/lib/studio-scale';
import {
  subscribePlayhead,
  useStudioStore,
} from '@/stores/use-studio-store';
import { InKeyPadWorkspace } from './InKeyPadWorkspace';
import { PianoRollToolbar } from './PianoRollToolbar';
import { TRACK_COLOR_MAP } from './track-colors';

interface PixiPianoRollCanvasProps {
  onAskAiEditBars: (trackId: string, barStart: number, barEnd: number) => void;
}

export function PixiPianoRollCanvas({ onAskAiEditBars }: PixiPianoRollCanvasProps) {
  const [tool, setTool] = useState<StageEditorTool>('draw');
  const [foldScale, setFoldScale] = useState(false);
  const [lassoBars, setLassoBars] = useState<[number, number] | null>(null);
  const { resolvedTheme } = useTheme();

  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const loopBars = useStudioStore((s) => s.loopBars);
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const isScaleLocked = useStudioStore((s) => s.isScaleLocked);
  const isInKeyMode = useStudioStore((s) => s.isInKeyMode);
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
  const scaleTrack = isInKeyMode
    ? getCaptureTargetTrack(tracks, selectedTrackId) ?? activeTrack
    : activeTrack;
  const resolvedScale = resolveTrackScale(scaleTrack, musicalKey, scale);

  useEffect(() => {
    setLassoBars(null);
  }, [selectedTrackId, selectedClipId]);

  useEffect(() => {
    if (isInKeyMode) setLassoBars(null);
  }, [isInKeyMode]);

  if (!activeTrack) {
    return (
      <div className="flex h-full items-center justify-center bg-studio-bg text-xs text-studio-muted">
        Select a track to edit notes.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PianoRollToolbar
        activeTrackId={scaleTrack?.id ?? activeTrack.id}
        tool={tool}
        onToolChange={(nextTool) => {
          setTool(nextTool);
          if (nextTool !== 'lasso') setLassoBars(null);
        }}
        lassoBars={lassoBars}
        onAskAiEditBars={onAskAiEditBars}
        foldScale={foldScale}
        onFoldScaleChange={setFoldScale}
      />

      <div className="relative min-h-0 flex-1">
        {isInKeyMode ? (
          <InKeyPadWorkspace />
        ) : (
          <PianoRollStage
            notes={activeNotes}
            accentVar={TRACK_COLOR_MAP[activeTrack.role].cssVar}
            drumMode={activeTrack.role === 'drums'}
            loopBars={editorLoopBars}
            musicalKey={resolvedScale.musicalKey}
            scale={resolvedScale.scale}
            tool={tool}
            scaleLock={isScaleLocked}
            foldScale={foldScale}
            lassoBars={lassoBars}
            themeKey={resolvedTheme ?? 'dark'}
            autoCenterKey={`${selectedTrackId}:${resolvedScale.musicalKey}:${resolvedScale.scale}:${foldScale}:${isScaleLocked}`}
            subscribePlayhead={subscribePlayhead}
            onNotesChange={(notes) =>
              activeClip
                ? replaceArrangementClipNotes(activeTrack.id, activeClip.id, notes)
                : replaceTrackNotes(activeTrack.id, notes)
            }
            onAudition={(pitch, velocity) => auditionPad(activeTrack.id, pitch, velocity)}
            onLassoChange={setLassoBars}
          />
        )}
      </div>
    </div>
  );
}
