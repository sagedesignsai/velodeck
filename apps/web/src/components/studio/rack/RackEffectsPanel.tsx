'use client';

import { useEffect, useState } from 'react';
import {
  IconArrowDown,
  IconArrowUp,
  IconChevronDown,
  IconPlus,
  IconPower,
  IconTrash,
} from '@tabler/icons-react';
import type { TrackEffect } from '@velodeck/shared';
import {
  RackEffectScope,
  RackFilterCurve,
  RackKnobBank,
} from '@velodeck/studio-stage';
import { Button } from '@velodeck/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@velodeck/ui/components/dropdown-menu';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';
import {
  EFFECT_DEFINITIONS,
  getEffectDefinition,
  type EffectType,
} from '../effect-controls';
import { buildEffectKnobs } from './rack-controls';

interface RackEffectsPanelProps {
  trackId: string;
  effects: TrackEffect[];
  accentVar: string;
  themeKey?: string;
}

function EffectScope({
  effect,
  accentVar,
  themeKey,
}: {
  effect: TrackEffect;
  accentVar: string;
  themeKey?: string;
}) {
  if (effect.type === 'filter') {
    return (
      <RackFilterCurve
        mode={effect.mode}
        cutoffHz={effect.cutoffHz}
        resonance={effect.resonance}
        accentVar={accentVar}
        themeKey={themeKey}
        height={64}
        ariaLabel="Filter effect response curve"
      />
    );
  }
  if (effect.type === 'delay') {
    return (
      <RackEffectScope
        kind="delay"
        timeMs={effect.timeMs}
        feedback={effect.feedback}
        accentVar={accentVar}
        themeKey={themeKey}
        height={56}
        ariaLabel="Delay repeat taps"
      />
    );
  }
  if (effect.type === 'tapeEcho') {
    return (
      <RackEffectScope
        kind="tapeEcho"
        timeMs={effect.timeMs}
        feedback={effect.feedback}
        toneHz={effect.toneHz}
        accentVar={accentVar}
        themeKey={themeKey}
        height={56}
        ariaLabel="Tape echo repeats"
      />
    );
  }
  if (effect.type === 'reverb') {
    return (
      <RackEffectScope
        kind="reverb"
        decaySec={effect.decaySec}
        accentVar={accentVar}
        themeKey={themeKey}
        height={56}
        ariaLabel="Reverb decay tail"
      />
    );
  }
  return (
    <RackEffectScope
      kind="chorus"
      rateHz={effect.rateHz}
      depthMs={effect.depthMs}
      accentVar={accentVar}
      themeKey={themeKey}
      height={56}
      ariaLabel="Chorus modulation wave"
    />
  );
}

export function RackEffectsPanel({
  trackId,
  effects,
  accentVar,
  themeKey,
}: RackEffectsPanelProps) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);
  const addTrackEffect = useStudioStore((state) => state.addTrackEffect);
  const updateTrackEffect = useStudioStore((state) => state.updateTrackEffect);
  const removeTrackEffect = useStudioStore((state) => state.removeTrackEffect);
  const moveTrackEffect = useStudioStore((state) => state.moveTrackEffect);
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

  useEffect(() => {
    if (expandedIndex !== null && expandedIndex >= effects.length) {
      setExpandedIndex(effects.length > 0 ? effects.length - 1 : null);
    }
  }, [effects.length, expandedIndex]);

  function addEffect(type: EffectType) {
    addTrackEffect(trackId, type);
    setExpandedIndex(effects.length);
  }

  function moveEffect(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= effects.length) return;
    if (expandedIndex === index) {
      setExpandedIndex(target);
    } else if (expandedIndex === target) {
      setExpandedIndex(index);
    }
    moveTrackEffect(trackId, index, target);
  }

  return (
    <section aria-label="Track effects" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
          Track effects
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger
            className="inline-flex h-7 items-center gap-1 border border-studio-border bg-studio-bg px-2 text-[11px] text-studio-fg transition-colors hover:bg-studio-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
            aria-label="Add a track effect"
          >
            <IconPlus className="size-3.5" aria-hidden="true" />
            Add
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="left"
            align="start"
            className="w-52 border border-studio-border bg-studio-card p-1 text-studio-fg shadow-xl"
          >
            {EFFECT_DEFINITIONS.map((definition) => (
              <DropdownMenuItem
                key={definition.type}
                onClick={() => addEffect(definition.type)}
                className="gap-2 px-2 py-2 text-xs"
              >
                <span className="font-medium">{definition.name}</span>
                <span className="text-[10px] text-studio-muted">
                  {definition.description}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {effects.length === 0 ? (
        <p className="border border-dashed border-studio-border px-3 py-4 text-center text-[11px] text-studio-muted">
          Add an effect to shape this track.
        </p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {effects.map((effect, index) => {
            const definition = getEffectDefinition(effect.type);
            const expanded = expandedIndex === index;
            const knobs = buildEffectKnobs(effect);
            const columns = knobs.length === 4 ? 2 : Math.max(2, knobs.length);
            return (
              <li
                key={`${effect.type}-${index}`}
                className={cn(
                  'border border-studio-border bg-studio-bg transition-colors',
                  effect.enabled ? '' : 'opacity-60',
                )}
              >
                <div className="flex items-center gap-1 px-1.5 py-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() =>
                      updateTrackEffect(trackId, index, { enabled: !effect.enabled })
                    }
                    aria-label={`${effect.enabled ? 'Disable' : 'Enable'} ${definition.name}`}
                    aria-pressed={effect.enabled}
                    title={`${effect.enabled ? 'Disable' : 'Enable'} ${definition.name}`}
                    className={effect.enabled ? 'text-primary' : 'text-studio-muted'}
                  >
                    <IconPower className="size-3.5" aria-hidden="true" />
                  </Button>

                  <button
                    type="button"
                    onClick={() => setExpandedIndex(expanded ? null : index)}
                    aria-expanded={expanded}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                  >
                    <span className="truncate text-[11px] font-semibold text-studio-fg">
                      {definition.name}
                    </span>
                    <IconChevronDown
                      className={cn(
                        'size-3.5 shrink-0 text-studio-muted transition-transform',
                        expanded && 'rotate-180',
                      )}
                      aria-hidden="true"
                    />
                  </button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={index === 0}
                    onClick={() => moveEffect(index, -1)}
                    aria-label={`Move ${definition.name} earlier`}
                    title="Move earlier"
                  >
                    <IconArrowUp className="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={index === effects.length - 1}
                    onClick={() => moveEffect(index, 1)}
                    aria-label={`Move ${definition.name} later`}
                    title="Move later"
                  >
                    <IconArrowDown className="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => {
                      removeTrackEffect(trackId, index);
                      setExpandedIndex((current) => {
                        if (current === null) return null;
                        if (current === index) return null;
                        return current > index ? current - 1 : current;
                      });
                    }}
                    aria-label={`Remove ${definition.name}`}
                    title="Remove effect"
                    className="text-studio-muted hover:text-destructive"
                  >
                    <IconTrash className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>

                {expanded && (
                  <div className="flex flex-col gap-2 border-t border-studio-border px-2.5 py-2.5">
                    {definition.type === 'filter' && effect.type === 'filter' && (
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-medium text-studio-muted">
                          Mode
                        </span>
                        <div className="grid grid-cols-3 gap-1">
                          {(['lowpass', 'highpass', 'bandpass'] as const).map((mode) => {
                            const active = effect.mode === mode;
                            return (
                              <button
                                key={mode}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  updateTrackEffect(trackId, index, {
                                    mode,
                                  } as unknown as Partial<Omit<TrackEffect, 'type'>>)
                                }
                                className={cn(
                                  'border px-2 py-1 text-[10px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                                  active
                                    ? 'border-primary/70 bg-studio-elevated text-studio-fg'
                                    : 'border-studio-border bg-studio-bg text-studio-muted hover:text-studio-fg',
                                )}
                              >
                                {mode === 'lowpass'
                                  ? 'Low-pass'
                                  : mode === 'highpass'
                                    ? 'High-pass'
                                    : 'Band-pass'}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <EffectScope
                      effect={effect}
                      accentVar={accentVar}
                      themeKey={themeKey}
                    />

                    <RackKnobBank
                      knobs={knobs}
                      columns={columns}
                      accentVar={accentVar}
                      themeKey={themeKey}
                      onChange={(id, value) =>
                        updateTrackEffect(trackId, index, {
                          [id]: value,
                        } as Partial<Omit<TrackEffect, 'type'>>)
                      }
                      onEditStart={() => beginEditHistory()}
                      onEditEnd={() => endEditHistory()}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
