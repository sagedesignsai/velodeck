'use client';

import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Button } from '@velodeck/ui/components/button';
import { Input } from '@velodeck/ui/components/input';
import { cn } from '@velodeck/ui/lib/utils';
import { clampStudioBpm } from '@/lib/session-options';
import { useStudioStore } from '@/stores/use-studio-store';

interface TempoControlProps {
  className?: string;
}

export function TempoControl({ className }: TempoControlProps) {
  const bpm = useStudioStore((s) => s.bpm);
  const setBpm = useStudioStore((s) => s.setBpm);
  const [draft, setDraft] = useState(String(bpm));

  useEffect(() => {
    setDraft(String(bpm));
  }, [bpm]);

  function step(delta: number) {
    const next = clampStudioBpm(useStudioStore.getState().bpm + delta);
    setBpm(next);
    setDraft(String(next));
  }

  function commit(raw: string) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed)) {
      setBpm(parsed);
      setDraft(String(clampStudioBpm(parsed)));
    } else {
      setDraft(String(bpm));
    }
  }

  return (
    <div
      role="group"
      aria-label="Tempo"
      className={cn(
        'inline-flex items-center gap-0.5 rounded-md border border-studio-border bg-studio-elevated px-1 py-0.5',
        className,
      )}
    >
      <Button
        variant="ghost"
        size="icon"
        className="size-7"
        onClick={() => step(-1)}
        aria-label="Decrease BPM"
        title="Decrease tempo"
      >
        <Minus className="size-3" />
      </Button>
      <label className="flex items-center gap-1 rounded-md px-1 focus-within:bg-studio-bg/60">
        <span className="sr-only">Tempo in BPM</span>
        <Input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={draft}
          maxLength={3}
          onChange={(event) => {
            setDraft(event.target.value.replace(/\D/g, '').slice(0, 3));
          }}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              setDraft(String(bpm));
              event.currentTarget.blur();
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              step(1);
            } else if (event.key === 'ArrowDown') {
              event.preventDefault();
              step(-1);
            }
          }}
          aria-label="Tempo in BPM"
          title="Type a tempo or use the arrow keys"
          className="h-6 w-9 border-0 bg-transparent px-0 text-center font-mono text-xs font-semibold tabular-nums shadow-none focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent"
        />
        <span aria-hidden="true" className="text-[10px] font-medium text-studio-muted">
          BPM
        </span>
      </label>
      <Button
        variant="ghost"
        size="icon"
        className="size-7"
        onClick={() => step(1)}
        aria-label="Increase BPM"
        title="Increase tempo"
      >
        <Plus className="size-3" />
      </Button>
    </div>
  );
}
