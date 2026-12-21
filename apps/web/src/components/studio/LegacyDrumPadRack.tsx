'use client';

import { cn } from '@velodeck/ui/lib/utils';
import { PAD_LAYOUT } from './drum-pad-layout';
import type { PadPattern } from './drum-pattern';
import { useDrumPadTrigger } from './use-drum-pad-trigger';

interface LegacyDrumPadRackProps {
  pattern?: PadPattern;
}

export function LegacyDrumPadRack({ pattern }: LegacyDrumPadRackProps) {
  const { activeKey, triggerPad } = useDrumPadTrigger();

  return (
    <div className="h-full min-h-0 w-full bg-studio-bg p-2 sm:p-3">
      <div className="grid h-full w-full grid-cols-4 grid-rows-4 gap-2 sm:gap-3">
        {PAD_LAYOUT.map((pad) => {
          const isLit = activeKey === pad.key;
          const hits = pattern?.hitsByMidi[pad.midi] ?? [];
          const totalBeats = pattern?.totalBeats ?? 0;
          return (
            <button
              key={pad.key}
              type="button"
              aria-label={`${pad.label}, key ${pad.key}`}
              onPointerDown={() => triggerPad(pad.key, pad.midi)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  triggerPad(pad.key, pad.midi);
                }
              }}
              className={cn(
                'flex min-h-0 flex-col justify-between rounded-xl border p-2.5 text-left transition-colors select-none sm:p-4',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                isLit
                  ? 'border-track-drums bg-track-drums/25'
                  : 'border-studio-border bg-studio-elevated hover:border-track-drums/60 hover:bg-studio-elevated/80',
              )}
            >
              <span className="font-mono text-xs font-bold text-track-drums sm:text-sm">
                {pad.key}
              </span>
              {hits.length > 0 && totalBeats > 0 && (
                <span className="relative block h-1.5 w-full overflow-hidden rounded-full bg-studio-bg/60">
                  {hits.map((hit, index) => (
                    <span
                      key={index}
                      className={cn(
                        'absolute inset-y-0 rounded-full',
                        hit.selected ? 'bg-studio-fg' : 'bg-track-drums',
                      )}
                      style={{
                        left: `${Math.min(100, (hit.beat / totalBeats) * 100)}%`,
                        width: `max(3px, ${Math.max(0, (hit.durationBeats / totalBeats) * 100)}%)`,
                        opacity: 0.35 + (hit.velocity / 127) * 0.65,
                      }}
                    >
                      {(hit.hitOffsets ?? []).slice(1).map((offset, tick) => (
                        <span
                          key={tick}
                          className="absolute inset-y-0 w-px bg-studio-bg/90"
                          style={{
                            left: `${Math.min(
                              100,
                              (offset / Math.max(hit.durationBeats, 1e-4)) * 100,
                            )}%`,
                          }}
                        />
                      ))}
                    </span>
                  ))}
                </span>
              )}
              <span className="truncate text-sm font-semibold text-studio-fg sm:text-base">
                {pad.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
