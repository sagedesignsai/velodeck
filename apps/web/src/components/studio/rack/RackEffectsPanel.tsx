'use client';

import { useEffect, useRef, useState } from 'react';
import {
  IconArrowDown,
  IconArrowUp,
  IconChevronDown,
  IconGripVertical,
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
import { buildEffectKnobs, formatHz, formatMs, formatPercent } from './rack-controls';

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

function effectSummary(effect: TrackEffect): string {
  switch (effect.type) {
    case 'filter':
      return `${effect.mode === 'lowpass' ? 'LP' : effect.mode === 'highpass' ? 'HP' : 'BP'} · ${formatHz(effect.cutoffHz)}`;
    case 'delay':
      return `${formatMs(effect.timeMs)} · ${formatPercent(effect.feedback)} fb`;
    case 'tapeEcho':
      return `${formatMs(effect.timeMs)} · ${formatPercent(effect.feedback)} fb`;
    case 'reverb':
      return `${effect.decaySec.toFixed(1)} s · ${formatPercent(effect.mix)} mix`;
    case 'chorus':
      return `${effect.rateHz.toFixed(2)} Hz · ${effect.depthMs.toFixed(1)} ms`;
    default:
      return '';
  }
}

export function RackEffectsPanel({
  trackId,
  effects,
  accentVar,
  themeKey,
}: RackEffectsPanelProps) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const dragRef = useRef<{ from: number; over: number; pointerId: number } | null>(
    null,
  );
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

  useEffect(() => {
    if (dragIndex !== null && dragIndex >= effects.length) {
      setDragIndex(null);
      setOverIndex(null);
      dragRef.current = null;
    }
  }, [dragIndex, effects.length]);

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

  function finishDrag(commit: boolean) {
    const drag = dragRef.current;
    dragRef.current = null;
    setDragIndex(null);
    setOverIndex(null);
    if (!drag || !commit) return;
    const { from, over } = drag;
    if (from === over || over < 0 || over >= effects.length) return;
    if (expandedIndex === from) {
      setExpandedIndex(over);
    } else if (expandedIndex !== null) {
      if (from < over && expandedIndex > from && expandedIndex <= over) {
        setExpandedIndex(expandedIndex - 1);
      } else if (from > over && expandedIndex >= over && expandedIndex < from) {
        setExpandedIndex(expandedIndex + 1);
      }
    }
    moveTrackEffect(trackId, from, over);
  }

  return (
    <section aria-label="Track effects" className="flex flex-col gap-2">
      {effects.length > 0 && (
        <ol className="flex flex-col gap-1.5">
          {effects.map((effect, index) => {
            const definition = getEffectDefinition(effect.type);
            const expanded = expandedIndex === index;
            const knobs = buildEffectKnobs(effect).filter((knob) => knob.id !== 'mix');
            const columns = knobs.length === 4 ? 2 : Math.max(2, knobs.length);
            const dragging = dragIndex === index;
            const dropTarget = dragIndex !== null && overIndex === index && !dragging;
            return (
              <li
                key={`${effect.type}-${index}`}
                data-effect-index={index}
                className={cn(
                  'border border-studio-border bg-studio-bg transition-colors',
                  effect.enabled ? '' : 'opacity-60',
                  dragging && 'opacity-50',
                  dropTarget && 'border-primary/70 ring-1 ring-primary/50',
                )}
              >
                <div className="flex items-center gap-0.5 px-1 py-1.5">
                  <button
                    type="button"
                    aria-label={`Drag ${definition.name} to reorder`}
                    title="Drag to reorder"
                    className="grid size-10 shrink-0 cursor-grab place-items-center rounded text-studio-muted hover:text-studio-fg active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:size-5"
                    style={{ touchAction: 'none' }}
                    onPointerDown={(event) => {
                      if (event.button !== 0 && event.pointerType === 'mouse') return;
                      event.preventDefault();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      dragRef.current = {
                        from: index,
                        over: index,
                        pointerId: event.pointerId,
                      };
                      setDragIndex(index);
                      setOverIndex(index);
                    }}
                    onPointerMove={(event) => {
                      const drag = dragRef.current;
                      if (!drag || drag.pointerId !== event.pointerId) return;
                      const element = document.elementFromPoint(
                        event.clientX,
                        event.clientY,
                      );
                      const row = element?.closest<HTMLElement>('[data-effect-index]');
                      if (!row) return;
                      const target = Number(row.dataset.effectIndex);
                      if (!Number.isInteger(target) || target < 0 || target >= effects.length) {
                        return;
                      }
                      if (drag.over !== target) {
                        drag.over = target;
                        setOverIndex(target);
                      }
                    }}
                    onPointerUp={(event) => {
                      const drag = dragRef.current;
                      if (!drag || drag.pointerId !== event.pointerId) return;
                      try {
                        event.currentTarget.releasePointerCapture(event.pointerId);
                      } catch {
                        // Ignore if capture was not set.
                      }
                      finishDrag(true);
                    }}
                    onPointerCancel={(event) => {
                      const drag = dragRef.current;
                      if (!drag || drag.pointerId !== event.pointerId) return;
                      finishDrag(false);
                    }}
                    onLostPointerCapture={() => {
                      if (dragRef.current) finishDrag(true);
                    }}
                  >
                    <IconGripVertical className="size-3.5" aria-hidden="true" />
                  </button>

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
                    className={cn(
                      'size-10 lg:size-6',
                      effect.enabled ? 'text-primary' : 'text-studio-muted',
                    )}
                  >
                    <IconPower className="size-3.5" aria-hidden="true" />
                  </Button>

                  <button
                    type="button"
                    onClick={() => setExpandedIndex(expanded ? null : index)}
                    aria-expanded={expanded}
                    className="flex min-h-10 min-w-0 flex-1 flex-col items-start justify-center gap-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:min-h-0"
                  >
                    <span className="flex w-full items-center gap-1.5">
                      <span className="truncate text-[11px] font-semibold text-studio-fg">
                        {definition.name}
                      </span>
                      <IconChevronDown
                        className={cn(
                          'ml-auto size-3.5 shrink-0 text-studio-muted transition-transform',
                          expanded && 'rotate-180',
                        )}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="truncate font-mono text-[9px] text-studio-muted">
                      {effectSummary(effect)}
                    </span>
                  </button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={index === 0}
                    onClick={() => moveEffect(index, -1)}
                    aria-label={`Move ${definition.name} earlier`}
                    title="Move earlier"
                    className="size-10 lg:size-6"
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
                    className="size-10 lg:size-6"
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
                    className="size-10 text-studio-muted hover:text-destructive lg:size-6"
                  >
                    <IconTrash className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>

                <div className="flex items-center gap-2 border-t border-studio-border/60 px-2 py-1.5">
                  <span className="w-7 shrink-0 text-[9px] font-semibold uppercase tracking-wide text-studio-muted">
                    Mix
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={effect.mix}
                    aria-label={`${definition.name} mix`}
                    onChange={(event) =>
                      updateTrackEffect(trackId, index, {
                        mix: Number(event.currentTarget.value),
                      })
                    }
                    onPointerDown={() => beginEditHistory()}
                    onPointerUp={() => endEditHistory()}
                    onPointerCancel={() => endEditHistory()}
                    onLostPointerCapture={() => endEditHistory()}
                    className="h-8 min-w-0 flex-1 accent-[var(--primary)] lg:h-4"
                  />
                  <span className="w-8 shrink-0 text-right font-mono text-[9px] text-studio-muted">
                    {formatPercent(effect.mix)}
                  </span>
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

                    {knobs.length > 0 && (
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
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            'flex h-9 w-full items-center justify-center gap-1.5 border border-dashed border-studio-border bg-transparent px-2 text-[11px] font-medium text-studio-muted transition-colors hover:border-primary/50 hover:bg-studio-elevated hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
            effects.length === 0 && 'h-12',
          )}
          aria-label="Add a track effect"
        >
          <IconPlus className="size-3.5" aria-hidden="true" />
          {effects.length === 0 ? 'Add an effect to shape this track' : 'Add effect'}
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
    </section>
  );
}
