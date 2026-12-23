'use client';

import { useMemo } from 'react';
import { useTheme } from 'next-themes';
import {
  Circle,
  PanelBottom,
  Play,
  Redo2,
  RotateCcw,
  SkipBack,
  Sparkles,
  Square,
  Undo2,
  Volume2,
} from 'lucide-react';
import { expandArrangementNotes } from '@velodeck/audio-engine';
import { TransportStage } from '@velodeck/studio-stage';
import { Button } from '@velodeck/ui/components/button';
import { Slider } from '@velodeck/ui/components/slider';
import { cn } from '@velodeck/ui/lib/utils';
import {
  getMasterLevels,
  subscribePlayhead,
  useStudioStore,
} from '@/stores/use-studio-store';
import { TRACK_COLOR_MAP } from './track-colors';

interface TransportBarProps {
  editorOpen: boolean;
  onToggleEditor: () => void;
  aiOpen: boolean;
  onToggleAi: () => void;
}

export function TransportBar({
  editorOpen,
  onToggleEditor,
  aiOpen,
  onToggleAi,
}: TransportBarProps) {
  const { resolvedTheme } = useTheme();
  const tracks = useStudioStore((s) => s.tracks);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const isRecording = useStudioStore((s) => s.isRecording);
  const isPreparingPlayback = useStudioStore((s) => s.isPreparingPlayback);
  const sampleLoadProgress = useStudioStore((s) => s.sampleLoadProgress);
  const sampleLoadWarning = useStudioStore((s) => s.sampleLoadWarning);
  const audioContextState = useStudioStore((s) => s.audioContextState);
  const unlockAudio = useStudioStore((s) => s.unlockAudio);
  const bpm = useStudioStore((s) => s.bpm);
  const loopBars = useStudioStore((s) => s.loopBars);
  const currentBeat = useStudioStore((s) => s.currentBeat);
  const masterVolume = useStudioStore((s) => s.masterVolume);
  const checkpoints = useStudioStore((s) => s.checkpoints);
  const canUndo = useStudioStore((s) => s.canUndo);
  const canRedo = useStudioStore((s) => s.canRedo);
  const togglePlay = useStudioStore((s) => s.togglePlay);
  const toggleRecord = useStudioStore((s) => s.toggleRecord);
  const stop = useStudioStore((s) => s.stop);
  const seekToBeat = useStudioStore((s) => s.seekToBeat);
  const setMasterVolume = useStudioStore((s) => s.setMasterVolume);
  const restoreCheckpoint = useStudioStore((s) => s.restoreCheckpoint);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);

  const latestCheckpoint = checkpoints[checkpoints.length - 1];
  const barNum = Math.floor(currentBeat / 4) + 1;
  const beatNum = Math.floor(currentBeat % 4) + 1;
  const loadPercent =
    sampleLoadProgress && sampleLoadProgress.total > 0
      ? Math.min(
          100,
          Math.round((sampleLoadProgress.loaded / sampleLoadProgress.total) * 100),
        )
      : 0;
  const audioBlocked =
    audioContextState === 'suspended' || audioContextState === 'interrupted';

  const totalBars = useMemo(() => {
    const arrangementEndBeat = tracks.reduce(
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
    return Math.max(1, Math.ceil(arrangementEndBeat / 4));
  }, [loopBars, tracks]);

  const trackActivity = useMemo(() => {
    const totalBeats = totalBars * 4;
    const binCount = totalBeats;
    return tracks.map((track) => {
      const bins = new Array<number>(binCount).fill(0);
      const notes = expandArrangementNotes(track.notes, track.arrangementClips);
      for (const note of notes) {
        if (note.startBeat < 0 || note.startBeat >= totalBeats) continue;
        const startBin = Math.floor(note.startBeat);
        const endBin = Math.min(
          binCount,
          Math.ceil(note.startBeat + Math.max(0.25, note.durationBeats)),
        );
        const velocity = Math.max(0.1, Math.min(1, note.velocity / 127));
        for (let bin = startBin; bin < Math.max(startBin + 1, endBin); bin++) {
          if (bin >= 0 && bin < binCount) {
            bins[bin] = (bins[bin] ?? 0) + velocity;
          }
        }
      }
      const max = Math.max(1, ...bins);
      return {
        colorVar: TRACK_COLOR_MAP[track.role].cssVar,
        bins: bins.map((value) => Math.min(1, value / max)),
        muted: track.muted,
      };
    });
  }, [totalBars, tracks]);

  return (
    <footer
      aria-label="Transport"
      className="relative shrink-0 border-t border-studio-border bg-studio-card pb-[env(safe-area-inset-bottom)]"
    >
      {isPreparingPlayback && (
        <div
          className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-studio-border"
          role="progressbar"
          aria-label="Loading samples for playback"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={loadPercent}
        >
          <div
            className="h-full bg-primary transition-[width] duration-150"
            style={{ width: `${Math.max(4, loadPercent)}%` }}
          />
        </div>
      )}
      {audioBlocked && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 border-b border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-[10px] text-amber-700 dark:text-amber-300"
        >
          <span>Audio is paused by the browser.</span>
          <button
            type="button"
            onClick={unlockAudio}
            className="font-semibold underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-100"
          >
            Enable audio
          </button>
        </div>
      )}
      {sampleLoadWarning && (
        <div
          role="alert"
          className="border-b border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-[10px] leading-relaxed text-amber-700 dark:text-amber-300"
        >
          {sampleLoadWarning}
        </div>
      )}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 px-2 sm:h-12 sm:grid-cols-[auto_auto_minmax(0,1fr)_auto] sm:gap-x-3 sm:px-3">
        <div className="col-span-3 row-start-1 h-8 min-w-0 border-b border-studio-border/70 sm:col-span-1 sm:col-start-3 sm:h-9 sm:border-b-0 sm:border-x sm:border-studio-border sm:px-2 sm:py-1">
          <TransportStage
            tracks={trackActivity}
            totalBars={totalBars}
            isPlaying={isPlaying}
            themeKey={resolvedTheme ?? 'dark'}
            subscribePlayhead={subscribePlayhead}
            getMeterLevels={getMasterLevels}
            onSeekBeat={seekToBeat}
          />
        </div>

        <div className="col-start-1 row-start-2 flex h-11 items-center gap-1 sm:col-start-1 sm:row-start-1 sm:h-auto sm:gap-1.5">
          <Button
            size="sm"
            variant={editorOpen ? 'secondary' : 'ghost'}
            className={cn(
              'h-9 w-9 gap-1.5 px-0 text-xs sm:h-8 sm:w-auto sm:px-2.5',
              editorOpen && 'ring-1 ring-inset ring-studio-border',
            )}
            onClick={onToggleEditor}
            aria-pressed={editorOpen}
            aria-label={editorOpen ? 'Return to Arrange' : 'Open Shape editor'}
            title={editorOpen ? 'Return to Arrange' : 'Open Shape editor'}
          >
            <PanelBottom className="size-4 sm:size-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Keys / Pads</span>
          </Button>

          <Button
            size="sm"
            variant={aiOpen ? 'secondary' : 'ghost'}
            className={cn(
              'h-9 w-9 gap-1.5 px-0 text-xs sm:hidden',
              aiOpen && 'text-primary ring-1 ring-inset ring-studio-border',
            )}
            onClick={onToggleAi}
            aria-pressed={aiOpen}
            aria-label="Toggle AI Co-Producer"
            title="Toggle AI Co-Producer (Ctrl/Cmd+J)"
          >
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
          </Button>
        </div>

        <div className="col-start-2 row-start-2 flex h-11 items-center justify-center gap-1 sm:col-start-2 sm:row-start-1 sm:h-auto sm:gap-2">
          <Button
            size="icon"
            variant={isRecording ? 'destructive' : 'ghost'}
            className="size-9 sm:size-8"
            onClick={toggleRecord}
            disabled={isPreparingPlayback}
            aria-label="Toggle live recording into the active clip"
            aria-pressed={isRecording}
            title="Record drum pads or in-key pads into the active clip"
          >
            <Circle
              className={cn('size-3.5', isRecording && 'fill-current')}
              aria-hidden="true"
            />
          </Button>

          <Button
            size="icon"
            variant="ghost"
            className="size-9 sm:size-8"
            onClick={stop}
            aria-label="Stop and return to start"
            title="Stop and return to start"
          >
            <SkipBack className="size-4" aria-hidden="true" />
          </Button>

          <Button
            size="icon"
            variant={
              isPreparingPlayback || isPlaying ? 'secondary' : 'default'
            }
            className="size-10 rounded-full font-bold sm:size-9"
            onClick={togglePlay}
            aria-label={
              isPreparingPlayback
                ? 'Cancel preparing playback'
                : isPlaying
                  ? 'Stop'
                  : 'Play'
            }
            aria-keyshortcuts="Space"
            title={
              isPreparingPlayback
                ? 'Cancel preparing playback'
                : isPlaying
                  ? 'Stop (Space)'
                  : 'Play (Space)'
            }
          >
            {isPreparingPlayback ? (
              <span
                className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                aria-hidden="true"
              />
            ) : isPlaying ? (
              <Square className="size-4" aria-hidden="true" />
            ) : (
              <Play className="size-4" aria-hidden="true" />
            )}
          </Button>

          <div
            role="group"
            aria-label="Playback position"
            className="flex h-8 items-center gap-1.5 rounded-md border border-studio-border bg-studio-bg px-1.5 font-mono text-[10px] sm:gap-2 sm:px-2.5 sm:text-xs"
          >
            {isPreparingPlayback ? (
              <span
                role="status"
                className="flex items-center gap-1.5 font-sans text-[10px] font-medium text-studio-muted"
              >
                <span
                  className="size-3 animate-spin rounded-full border-2 border-current border-t-transparent"
                  aria-hidden="true"
                />
                <span>Loading samples</span>
                {sampleLoadProgress && sampleLoadProgress.total > 0 && (
                  <span className="tabular-nums">
                    {sampleLoadProgress.loaded}/{sampleLoadProgress.total}
                  </span>
                )}
              </span>
            ) : (
              <>
                <span className="tabular-nums text-studio-fg">
                  {barNum}:{beatNum}
                </span>
                <span
                  aria-hidden="true"
                  className="hidden text-studio-muted sm:inline"
                >
                  |
                </span>
                <span className="hidden tabular-nums text-studio-muted sm:inline">
                  {bpm} BPM
                </span>
                <span
                  aria-hidden="true"
                  className="hidden text-studio-muted md:inline"
                >
                  |
                </span>
                <span className="hidden tabular-nums text-studio-muted md:inline">
                  {loopBars} bars
                </span>
              </>
            )}
          </div>
        </div>

        <div className="col-start-3 row-start-2 flex h-11 items-center justify-self-end gap-1 sm:col-start-4 sm:row-start-1 sm:h-auto sm:gap-1.5">
          <Button
            size="icon"
            variant="ghost"
            className="size-9 sm:size-8"
            onClick={undo}
            disabled={!canUndo}
            aria-label="Undo edit"
            aria-keyshortcuts="Control+Z Meta+Z"
            title="Undo (Ctrl/Cmd+Z)"
          >
            <Undo2 className="size-4" aria-hidden="true" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="size-9 sm:size-8"
            onClick={redo}
            disabled={!canRedo}
            aria-label="Redo edit"
            aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
            title="Redo (Ctrl/Cmd+Shift+Z)"
          >
            <Redo2 className="size-4" aria-hidden="true" />
          </Button>

          <div className="hidden items-center gap-1.5 lg:flex">
            <Volume2 className="size-3.5 text-studio-muted" aria-hidden="true" />
            <div className="w-20">
              <Slider
                value={[Math.round(masterVolume * 100)]}
                max={100}
                onValueChange={(vals) => {
                  const v = Array.isArray(vals) ? vals[0] : vals;
                  if (typeof v === 'number') setMasterVolume(v / 100);
                }}
                aria-label="Master Volume"
              />
            </div>
          </div>

          {latestCheckpoint && (
            <Button
              size="sm"
              variant="outline"
              className="hidden h-8 gap-1 border-studio-border px-2 text-xs sm:inline-flex xl:gap-1.5"
              onClick={() => restoreCheckpoint(latestCheckpoint.id)}
              title={`Restore checkpoint: ${latestCheckpoint.label}`}
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              <span className="hidden xl:inline">Restore AI</span>
              <span className="sr-only xl:hidden">Restore AI checkpoint</span>
            </Button>
          )}
        </div>
      </div>
    </footer>
  );
}
