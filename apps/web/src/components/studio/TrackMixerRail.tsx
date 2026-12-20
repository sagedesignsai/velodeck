'use client';

import { Drum, Music, Piano, Plus, Waves } from 'lucide-react';
import type { TrackRole } from '@velodeck/shared';
import { Slider } from '@velodeck/ui/components/slider';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';
import { TRACK_COLOR_MAP } from './track-colors';

function TrackRoleIcon({ role }: { role: TrackRole }) {
  switch (role) {
    case 'drums':
      return <Drum className="size-3.5" />;
    case 'bass':
      return <Waves className="size-3.5" />;
    case 'chords':
      return <Piano className="size-3.5" />;
    default:
      return <Music className="size-3.5" />;
  }
}

interface TrackMixerRailProps {
  onAddTrack?: () => void;
}

export function TrackMixerRail({ onAddTrack }: TrackMixerRailProps) {
  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const selectTrack = useStudioStore((s) => s.selectTrack);
  const toggleMute = useStudioStore((s) => s.toggleMute);
  const toggleSolo = useStudioStore((s) => s.toggleSolo);
  const setTrackVolume = useStudioStore((s) => s.setTrackVolume);
  const beginEditHistory = useStudioStore((s) => s.beginEditHistory);
  const endEditHistory = useStudioStore((s) => s.endEditHistory);

  return (
    <aside
      aria-label="Track mixer"
      className="flex w-[188px] shrink-0 flex-col border-r border-studio-border bg-studio-card select-none sm:w-[210px]"
    >
      <div className="flex h-7 items-center justify-between border-b border-studio-border px-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
        <span>Tracks</span>
        <span className="font-mono tracking-normal">
          {String(tracks.length).padStart(2, '0')} · M / S
        </span>
      </div>

      <div className="flex flex-1 flex-col divide-y divide-studio-border overflow-y-auto">
        {tracks.map((track, index) => {
          const color = TRACK_COLOR_MAP[track.role];
          const isSelected = track.id === selectedTrackId;

          return (
            <div
              key={track.id}
              onClick={() => selectTrack(track.id)}
              className={cn(
                'relative flex h-[64px] cursor-pointer flex-col justify-between px-2.5 py-2 transition-colors',
                isSelected ? 'bg-studio-elevated' : 'hover:bg-studio-elevated/50',
              )}
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-1"
                style={{ backgroundColor: `var(${color.cssVar})` }}
              />

              <div className="flex items-center justify-between gap-1.5 pl-1">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    selectTrack(track.id);
                  }}
                  aria-pressed={isSelected}
                  className="flex min-w-0 flex-1 items-center gap-1.5 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                >
                  <span className="font-mono text-[9px] tabular-nums text-studio-muted/70">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className={color.textClass}>
                    <TrackRoleIcon role={track.role} />
                  </span>
                  <span className="truncate text-xs font-medium text-studio-fg">
                    {track.name}
                  </span>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Mute ${track.name}`}
                    aria-pressed={track.muted}
                    title={track.muted ? `Unmute ${track.name}` : `Mute ${track.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleMute(track.id);
                    }}
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                      track.muted
                        ? 'bg-muted text-muted-foreground'
                        : 'bg-studio-bg text-studio-muted hover:text-studio-fg',
                    )}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    aria-label={`Solo ${track.name}`}
                    aria-pressed={track.solo}
                    title={track.solo ? `Unsolo ${track.name}` : `Solo ${track.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSolo(track.id);
                    }}
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                      track.solo
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-studio-bg text-studio-muted hover:text-studio-fg',
                    )}
                  >
                    S
                  </button>
                </div>
              </div>

              <div
                className="flex items-center gap-2 pl-1"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="min-w-0 flex-1">
                  <Slider
                    value={[Math.round(track.volume * 100)]}
                    max={100}
                    step={1}
                    onPointerDown={beginEditHistory}
                    onPointerUp={endEditHistory}
                    onPointerCancel={endEditHistory}
                    onValueChange={(vals) => {
                      const v = Array.isArray(vals) ? vals[0] : vals;
                      if (typeof v === 'number') setTrackVolume(track.id, v / 100);
                    }}
                    aria-label={`${track.name} volume`}
                  />
                </div>
                <span className="w-7 shrink-0 text-right font-mono text-[10px] tabular-nums text-studio-muted">
                  {Math.round(track.volume * 100)}
                </span>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => onAddTrack?.()}
          className="flex h-10 shrink-0 items-center gap-1.5 px-3 text-xs font-medium text-studio-muted transition-colors hover:bg-studio-elevated/50 hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/70"
        >
          <Plus className="size-3.5" />
          <span>Add track via AI</span>
        </button>
      </div>
    </aside>
  );
}
