'use client';

import {
  Play,
  Square,
  SkipBack,
  Sparkles,
  PanelBottom,
  RotateCcw,
  Undo2,
  Redo2,
  Volume2,
  Sliders,
  Circle,
} from 'lucide-react';
import { Button } from '@velodeck/ui/components/button';
import { Slider } from '@velodeck/ui/components/slider';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';

interface TransportBarProps {
  editorOpen: boolean;
  onToggleEditor: () => void;
  aiOpen: boolean;
  onToggleAi: () => void;
  onToggleMobileRack: () => void;
}

export function TransportBar({
  editorOpen,
  onToggleEditor,
  aiOpen,
  onToggleAi,
  onToggleMobileRack,
}: TransportBarProps) {
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const isRecording = useStudioStore((s) => s.isRecording);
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
  const setMasterVolume = useStudioStore((s) => s.setMasterVolume);
  const restoreCheckpoint = useStudioStore((s) => s.restoreCheckpoint);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);

  const latestCheckpoint = checkpoints[checkpoints.length - 1];
  const barNum = Math.floor(currentBeat / 4) + 1;
  const beatNum = Math.floor(currentBeat % 4) + 1;

  return (
    <footer
      aria-label="Transport"
      className="flex h-12 shrink-0 items-center justify-between gap-3 border-t border-studio-border bg-studio-card px-3"
    >
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          variant={editorOpen ? 'secondary' : 'ghost'}
          className={cn(
            'h-8 gap-1.5 text-xs',
            editorOpen && 'ring-1 ring-inset ring-studio-border',
          )}
          onClick={onToggleEditor}
          aria-pressed={editorOpen}
          title={editorOpen ? 'Return to Arrange' : 'Open Shape editor'}
        >
          <PanelBottom className="size-3.5" />
          <span className="hidden sm:inline">Keys / Pads</span>
        </Button>

        <Button
          size="sm"
          variant={aiOpen ? 'secondary' : 'ghost'}
          className={cn(
            'h-8 gap-1.5 text-xs',
            aiOpen && 'text-primary ring-1 ring-inset ring-studio-border',
          )}
          onClick={onToggleAi}
          aria-pressed={aiOpen}
          aria-keyshortcuts="Control+J Meta+J"
          title="Toggle AI Co-Producer (Ctrl/Cmd+J)"
        >
          <Sparkles className="size-3.5 text-primary" />
          <span className="hidden sm:inline">AI Chat</span>
        </Button>

        <Button
          size="sm"
          variant="ghost"
          className="h-8 gap-1.5 text-xs lg:hidden"
          onClick={onToggleMobileRack}
          title="Open studio rack"
        >
          <Sliders className="size-3.5" />
          <span className="hidden sm:inline">Rack</span>
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <Button
          size="icon"
          variant={isRecording ? 'destructive' : 'ghost'}
          className="size-8"
          onClick={toggleRecord}
          aria-label="Toggle live recording into the active clip"
          aria-pressed={isRecording}
          title="Record drum pads or in-key pads into the active clip"
        >
          <Circle className={cn('size-3.5', isRecording && 'fill-current')} />
        </Button>

        <Button
          size="icon"
          variant="ghost"
          className="size-8"
          onClick={stop}
          aria-label="Stop and return to start"
          title="Stop and return to start"
        >
          <SkipBack className="size-4" />
        </Button>

        <Button
          size="icon"
          variant={isPlaying ? 'secondary' : 'default'}
          className="size-9 rounded-full font-bold"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Stop' : 'Play'}
          aria-keyshortcuts="Space"
          title={isPlaying ? 'Stop (Space)' : 'Play (Space)'}
        >
          {isPlaying ? <Square className="size-4" /> : <Play className="size-4" />}
        </Button>

        <div
          role="group"
          aria-label="Playback position"
          className="hidden items-center gap-2 rounded-md border border-studio-border bg-studio-bg px-2.5 py-1 font-mono text-xs sm:flex"
        >
          <span className="tabular-nums text-studio-fg">
            {barNum}:{beatNum}
          </span>
          <span aria-hidden="true" className="text-studio-muted">|</span>
          <span className="tabular-nums text-studio-muted">{bpm} BPM</span>
          <span aria-hidden="true" className="hidden text-studio-muted md:inline">|</span>
          <span className="hidden tabular-nums text-studio-muted md:inline">
            {loopBars} bars
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          size="icon"
          variant="ghost"
          className="size-8"
          onClick={undo}
          disabled={!canUndo}
          aria-label="Undo edit"
          aria-keyshortcuts="Control+Z Meta+Z"
          title="Undo (Ctrl/Cmd+Z)"
        >
          <Undo2 className="size-4" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="size-8"
          onClick={redo}
          disabled={!canRedo}
          aria-label="Redo edit"
          aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
          title="Redo (Ctrl/Cmd+Shift+Z)"
        >
          <Redo2 className="size-4" />
        </Button>
        <div className="hidden items-center gap-1.5 md:flex">
          <Volume2 className="size-3.5 text-studio-muted" />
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
            className="h-8 gap-1 border-studio-border text-xs"
            onClick={() => restoreCheckpoint(latestCheckpoint.id)}
            title={`Restore checkpoint: ${latestCheckpoint.label}`}
          >
            <RotateCcw className="size-3" />
            <span className="hidden sm:inline">Restore AI</span>
          </Button>
        )}
      </div>
    </footer>
  );
}
