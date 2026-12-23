'use client';

import type { StagePad } from '@velodeck/studio-stage';
import { cn } from '@velodeck/ui/lib/utils';
import type { PadPattern } from './drum-pattern';
import { useDrumPadTrigger } from './use-drum-pad-trigger';

interface LegacyDrumPadRackProps {
  pattern?: PadPattern;
  pads: readonly StagePad[];
  trackId: string;
  selectedMidi?: number | null;
  flashPulses?: Readonly<Record<number, number>>;
}

export function LegacyDrumPadRack({
  pattern,
  pads,
  trackId,
  selectedMidi,
  flashPulses,
}: LegacyDrumPadRackProps) {
  const { activeKey, triggerPad } = useDrumPadTrigger(pads, trackId);

  return (
    <div className="h-full min-h-0 w-full bg-studio-bg p-2 sm:p-3">
      <div className="grid h-full w-full auto-rows-fr grid-cols-4 gap-2 sm:gap-3">
        {pads.map((pad) => {
          const isLit = activeKey === pad.key;
          const isSelected =
            selectedMidi != null && pad.midi === selectedMidi;
          const hits = pattern?.hitsByMidi[pad.midi] ?? [];
          const totalBeats = pattern?.totalBeats ?? 0;
          const pulse = flashPulses?.[pad.midi] ?? 0;
          const tint = pad.tint ?? 'var(--track-drums)';
          const dimmed = Boolean(pad.disabled || pad.muted);
          return (
            <button
              key={pad.key}
              type="button"
              aria-label={`${pad.label}, key ${pad.key}`}
              aria-pressed={isSelected}
              title={`${pad.label} · key ${pad.key} · MIDI ${pad.midi}`}
              onPointerDown={() => triggerPad(pad.key, pad.midi)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  triggerPad(pad.key, pad.midi);
                }
              }}
              className={cn(
                'relative flex min-h-0 flex-col justify-between overflow-hidden rounded-md border p-2.5 text-left transition-colors select-none sm:p-4',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                dimmed && 'opacity-55',
              )}
              style={{
                borderColor:
                  isSelected || isLit
                    ? `color-mix(in oklch, ${tint} 72%, transparent)`
                    : `color-mix(in oklch, ${tint} 26%, var(--studio-border))`,
                backgroundColor: isSelected
                  ? `color-mix(in oklch, ${tint} 20%, var(--studio-bg))`
                  : isLit
                    ? `color-mix(in oklch, ${tint} 14%, var(--studio-bg))`
                    : `color-mix(in oklch, ${tint} 7%, var(--studio-bg))`,
                boxShadow: isSelected
                  ? `inset 0 0 0 1px color-mix(in oklch, ${tint} 28%, transparent), 0 0 14px color-mix(in oklch, ${tint} 16%, transparent)`
                  : undefined,
              }}
            >
              {pulse > 0 && (
                <span
                  key={pulse}
                  aria-hidden="true"
                  className="drum-pad-flash pointer-events-none absolute inset-0 rounded-md"
                  style={{
                    backgroundColor: `color-mix(in oklch, ${tint} 48%, transparent)`,
                  }}
                />
              )}
              <span
                className="relative font-mono text-xs font-bold sm:text-sm"
                style={{ color: tint }}
              >
                {pad.key}
              </span>
              {hits.length > 0 && totalBeats > 0 && (
                <span className="relative block h-1.5 w-full overflow-hidden rounded-full bg-studio-bg/60">
                  {hits.map((hit, index) => (
                    <span
                      key={index}
                      className="absolute inset-y-0 rounded-full"
                      style={{
                        left: `${Math.min(100, (hit.beat / totalBeats) * 100)}%`,
                        width: `max(3px, ${Math.max(0, (hit.durationBeats / totalBeats) * 100)}%)`,
                        opacity: 0.35 + (hit.velocity / 127) * 0.65,
                        backgroundColor: hit.selected ? 'var(--studio-fg)' : tint,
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
              <span className="relative truncate text-sm font-semibold text-studio-fg sm:text-base">
                {pad.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
