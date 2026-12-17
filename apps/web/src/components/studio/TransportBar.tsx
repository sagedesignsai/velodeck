'use client';

import {
  Play,
  Square,
  SkipBack,
  Sparkles,
  PanelBottom,
  RotateCcw,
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
  const currentBeat = useStudioStore((s) => s.currentBeat);
  const masterVolume = useStudioStore((s) => s.masterVolume);
  const checkpoints = useStudioStore((s) => s.checkpoints);
  const togglePlay = useStudioStore((s) => s.togglePlay);
  const toggleRecord = useStudioStore((s) => s.toggleRecord);
  const stop = useStudioStore((s) => s.stop);
  const setMasterVolume = useStudioStore((s) => s.setMasterVolume);
  const restoreCheckpoint = useStudioStore((s) => s.restoreCheckpoint);

  const latestCheckpoint = checkpoints[checkpoints.length - 1];
  const barNum = Math.floor(currentBeat / 4) + 1;
  const beatNum = Math.floor(currentBeat % 4) + 1;

  return (
    <footer className="flex h-12 shrink-0 items-center justify-between gap-3 border-t border-studio-border bg-studio-card px-3">
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          variant={editorOpen ? 'secondary' : 'ghost'}
          className="h-8 gap-1.5 text-xs"
          onClick={onToggleEditor}
        >
          <PanelBottom className="size-3.5" />
          <span className="hidden sm:inline">Keys / Pads</span>
        </Button>

        <Button
          size="sm"
          variant={aiOpen ? 'secondary' : 'ghost'}
          className={cn('h-8 gap-1.5 text-xs', aiOpen && 'text-[#EC4899]')}
          onClick={onToggleAi}
        >
          <Sparkles className="size-3.5 text-[#EC4899]" />
          <span className="hidden sm:inline">AI Chat</span>
        </Button>

        <Button
          size="sm"
          variant="ghost"
          className="h-8 gap-1.5 text-xs lg:hidden"
          onClick={onToggleMobileRack}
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
          aria-label="Toggle Pad Recording"
        >
          <Circle className={cn('size-3.5', isRecording && 'fill-current')} />
        </Button>

        <Button
          size="icon"
          variant="ghost"
          className="size-8"
          onClick={stop}
          aria-label="Rewind"
        >
          <SkipBack className="size-4" />
        </Button>

        <Button
          size="icon"
          className={cn(
            'size-9 rounded-full font-bold',
            isPlaying
              ? 'bg-[#F59E0B] text-black hover:bg-[#F59E0B]/90'
              : 'bg-[#22C55E] text-black hover:bg-[#22C55E]/90',
          )}
          onClick={togglePlay}
          aria-label={isPlaying ? 'Stop' : 'Play'}
        >
          {isPlaying ? <Square className="size-4" /> : <Play className="size-4" />}
        </Button>

        <div className="hidden items-center gap-2 rounded-md border border-studio-border bg-studio-bg px-2.5 py-1 font-mono text-xs sm:flex">
          <span className="text-studio-fg">
            {barNum}:{beatNum}
          </span>
          <span className="text-studio-muted">|</span>
          <span className="text-studio-muted">{bpm} BPM</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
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
          >
            <RotateCcw className="size-3" />
            <span className="hidden sm:inline">Undo AI</span>
          </Button>
        )}
      </div>
    </footer>
  );
}
