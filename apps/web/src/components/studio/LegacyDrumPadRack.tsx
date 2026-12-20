'use client';

import { cn } from '@velodeck/ui/lib/utils';
import { PAD_LAYOUT } from './drum-pad-layout';
import { useDrumPadTrigger } from './use-drum-pad-trigger';

export function LegacyDrumPadRack() {
  const { activeKey, triggerPad } = useDrumPadTrigger();

  return (
    <div className="flex h-full items-center justify-center bg-studio-bg p-3">
      <div className="grid w-full max-w-xl grid-cols-4 gap-2">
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
                'flex h-12 flex-col justify-between rounded-lg border p-2 text-left transition-all select-none',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                isLit
                  ? 'border-track-drums bg-track-drums/25 scale-[0.98]'
                  : 'border-studio-border bg-studio-elevated hover:border-track-drums/60',
              )}
            >
              <span className="font-mono text-[10px] font-bold text-track-drums">
                {pad.key}
              </span>
              <span className="truncate text-xs font-medium text-studio-fg">
                {pad.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
