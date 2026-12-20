'use client';

import { cn } from '@velodeck/ui/lib/utils';
import { PAD_LAYOUT } from './drum-pad-layout';
import { useDrumPadTrigger } from './use-drum-pad-trigger';

export function LegacyDrumPadRack() {
  const { activeKey, triggerPad } = useDrumPadTrigger();

  return (
    <div className="h-full min-h-0 w-full bg-studio-bg p-2 sm:p-3">
      <div className="grid h-full w-full grid-cols-4 grid-rows-4 gap-2 sm:gap-3">
        {PAD_LAYOUT.map((pad) => {
          const isLit = activeKey === pad.key;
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
