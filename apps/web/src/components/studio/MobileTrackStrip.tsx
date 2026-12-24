'use client';

import { SlidersHorizontal } from 'lucide-react';
import { getSoundEngine, resolveTrackSound } from '@velodeck/shared';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';
import { TRACK_COLOR_MAP } from '@velodeck/studio-stage';

interface MobileTrackStripProps {
  onOpenMixer: () => void;
}

export function MobileTrackStrip({ onOpenMixer }: MobileTrackStripProps) {
  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const selectTrack = useStudioStore((s) => s.selectTrack);
  const toggleMute = useStudioStore((s) => s.toggleMute);

  return (
    <div
      role="region"
      aria-label="Tracks"
      className="flex h-14 shrink-0 items-center gap-1.5 border-b border-studio-border bg-studio-card px-2 md:hidden"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-1.5">
        {tracks.map((track, index) => {
          const color = TRACK_COLOR_MAP[track.role];
          const selected = track.id === selectedTrackId;
          const sound = resolveTrackSound(track);
          const engine = getSoundEngine(sound.engineId);
          return (
            <div
              key={track.id}
              className={cn(
                'flex h-11 shrink-0 items-center overflow-hidden rounded-md border bg-studio-bg',
                selected ? 'border-primary/60' : 'border-studio-border',
              )}
            >
              <button
                type="button"
                aria-pressed={selected}
                aria-label={`Select ${track.name}, ${sound.engineName}, ${
                  sound.isCustom ? 'custom patch' : sound.presetName
                }`}
                onClick={() => selectTrack(track.id)}
                className="flex h-full min-w-0 items-center gap-1.5 pl-2 pr-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/70"
              >
                <span className="font-mono text-[9px] tabular-nums text-studio-muted/70">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className={cn('h-5 w-1 rounded-full', color.bgClass)} />
                <span className="flex min-w-0 flex-col items-start leading-none">
                  <span className="max-w-[96px] truncate text-[11px] font-medium text-studio-fg">
                    {track.name}
                  </span>
                  <span className="mt-1 flex max-w-[108px] items-center gap-1 font-mono text-[7px] uppercase tracking-[0.05em] text-studio-muted">
                    <span
                      className={cn(
                        'shrink-0 font-semibold',
                        engine?.accentClass ?? 'text-studio-muted',
                      )}
                    >
                      {engine?.shortName ?? sound.engineId}
                    </span>
                    <span className="min-w-0 truncate normal-case tracking-normal">
                      {sound.isCustom ? 'Custom' : sound.presetName}
                    </span>
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleMute(track.id)}
                aria-pressed={track.muted}
                aria-label={track.muted ? `Unmute ${track.name}` : `Mute ${track.name}`}
                title={track.muted ? `Unmute ${track.name}` : `Mute ${track.name}`}
                className={cn(
                  'grid h-full min-w-11 place-items-center border-l border-studio-border text-[10px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/70',
                  track.muted
                    ? 'bg-muted text-muted-foreground'
                    : 'text-studio-muted hover:text-studio-fg',
                )}
              >
                M
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onOpenMixer}
        aria-label="Open full track mixer"
        title="Tracks and mixer"
        className="grid size-11 shrink-0 place-items-center rounded-md border border-studio-border bg-studio-elevated text-studio-muted transition-colors hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
      >
        <SlidersHorizontal className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
