'use client';

import { useState } from 'react';
import { GripVertical, Send, Play, Square } from 'lucide-react';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import { Checkbox } from '@velodeck/ui/components/checkbox';
import { Input } from '@velodeck/ui/components/input';
import { useStudioStore } from '@/stores/use-studio-store';
import { TRACK_COLOR_MAP } from '@/components/studio/track-colors';

export default function CompanionHudPage() {
  const [quickPrompt, setQuickPrompt] = useState('');
  const title = useStudioStore((s) => s.title);
  const bpm = useStudioStore((s) => s.bpm);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const tracks = useStudioStore((s) => s.tracks);
  const guideSteps = useStudioStore((s) => s.guideSteps);
  const togglePlay = useStudioStore((s) => s.togglePlay);
  const toggleGuideStep = useStudioStore((s) => s.toggleGuideStep);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[360px] flex-col border-x border-studio-border bg-studio-bg text-studio-fg">
      <header className="flex h-11 items-center justify-between border-b border-studio-border bg-studio-card px-3">
        <div className="flex items-center gap-2 min-w-0">
          <img src="/icon.svg" alt="VeloDeck" className="size-5 rounded" />
          <span className="truncate text-xs font-semibold">{title}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge variant="outline" className="font-mono text-[10px] border-studio-border">
            {bpm} BPM
          </Badge>
          <Button
            size="icon"
            className="size-7 bg-[#22C55E] text-black hover:bg-[#22C55E]/90"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Stop' : 'Play'}
          >
            {isPlaying ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
          </Button>
        </div>
      </header>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3">
        <section className="flex flex-col gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
            Drag-Out Stems
          </span>
          <div className="flex flex-col gap-1.5">
            {tracks.map((trk) => {
              const color = TRACK_COLOR_MAP[trk.role];
              return (
                <div
                  key={trk.id}
                  draggable
                  className="flex cursor-grab items-center justify-between rounded-md border border-studio-border bg-studio-card px-2.5 py-2 active:cursor-grabbing"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <GripVertical className="size-3.5 text-studio-muted" />
                    <span className="truncate text-xs font-medium">
                      {trk.fileName}
                    </span>
                  </div>
                  <Badge variant="outline" className={color.badgeClass}>
                    {trk.role}
                  </Badge>
                </div>
              );
            })}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
            DAW Flight-Deck
          </span>
          <div className="flex flex-col gap-1.5">
            {guideSteps.map((step) => (
              <label
                key={step.id}
                className="flex cursor-pointer items-start gap-2 rounded-md border border-studio-border bg-studio-card p-2 text-xs"
              >
                <Checkbox
                  checked={step.completed}
                  onCheckedChange={() => toggleGuideStep(step.id)}
                />
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold">{step.stockPlugin}</span>
                  <span className="text-[11px] text-studio-muted">
                    {step.placementInstruction}
                  </span>
                </div>
              </label>
            ))}
          </div>
        </section>
      </div>

      <form
        className="flex items-center gap-1.5 border-t border-studio-border bg-studio-card p-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          setQuickPrompt('');
        }}
      >
        <Input
          value={quickPrompt}
          onChange={(e) => setQuickPrompt(e.target.value)}
          placeholder="Quick AI tweak..."
          className="h-8 border-studio-border bg-studio-bg text-xs"
        />
        <Button size="icon" type="submit" className="size-8 shrink-0">
          <Send className="size-3.5" />
        </Button>
      </form>
    </div>
  );
}
