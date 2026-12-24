'use client';

import { useState } from 'react';
import {
  IconArrowDown,
  IconArrowUp,
  IconChevronDown,
  IconPlus,
  IconPower,
  IconTrash,
} from '@tabler/icons-react';
import type { TrackEffect } from '@velodeck/shared';
import { Button } from '@velodeck/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@velodeck/ui/components/dropdown-menu';
import { Slider } from '@velodeck/ui/components/slider';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';
import {
  EFFECT_DEFINITIONS,
  getEffectDefinition,
  type EffectType,
} from '@velodeck/studio-stage';

interface TrackEffectsRackProps {
  trackId: string;
  effects: TrackEffect[];
  accentColor: string;
}

interface EffectControlsProps {
  effect: TrackEffect;
  onPatch: (patch: Partial<Omit<TrackEffect, 'type'>>) => void;
}

function EffectControls({ effect, onPatch }: EffectControlsProps) {
  const definition = getEffectDefinition(effect.type);
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

  return (
    <div className="flex flex-col gap-3 border-t border-studio-border px-3 py-3">
      {definition.type === 'filter' && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[10px] font-medium text-studio-muted">Mode</span>
          <div className="grid grid-cols-3 gap-1">
            {(['lowpass', 'highpass', 'bandpass'] as const).map((mode) => {
              const active = effect.type === 'filter' && effect.mode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onPatch({
                      mode,
                    } as unknown as Partial<Omit<TrackEffect, 'type'>>)
                  }
                  className={cn(
                    'border px-2 py-1.5 text-[10px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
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
      {definition.controls.map((control) => {
        const value = Number((effect as Record<string, unknown>)[control.key] ?? 0);
        return (
          <label key={control.key} className="flex flex-col gap-1.5">
            <span className="flex items-center justify-between gap-2 text-[10px]">
              <span className="font-medium text-studio-muted">{control.label}</span>
              <span className="font-mono tabular-nums text-studio-fg">
                {control.format(value)}
              </span>
            </span>
            <Slider
              value={[value]}
              min={control.min}
              max={control.max}
              step={control.step}
              onPointerDown={beginEditHistory}
              onPointerUp={endEditHistory}
              onPointerCancel={endEditHistory}
              onValueChange={(values) => {
                const next = Array.isArray(values) ? values[0] : values;
                if (typeof next === 'number') {
                  onPatch({ [control.key]: next } as Partial<Omit<TrackEffect, 'type'>>);
                }
              }}
              aria-label={`${definition.name} ${control.label}`}
            />
          </label>
        );
      })}
    </div>
  );
}

export function TrackEffectsRack({ trackId, effects, accentColor }: TrackEffectsRackProps) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);
  const addTrackEffect = useStudioStore((state) => state.addTrackEffect);
  const updateTrackEffect = useStudioStore((state) => state.updateTrackEffect);
  const removeTrackEffect = useStudioStore((state) => state.removeTrackEffect);
  const moveTrackEffect = useStudioStore((state) => state.moveTrackEffect);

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
    <div className="flex flex-col gap-2">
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
                    onClick={() => updateTrackEffect(trackId, index, { enabled: !effect.enabled })}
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
                  <div style={{ borderTopColor: accentColor }}>
                    <EffectControls
                      effect={effect}
                      onPatch={(patch) => updateTrackEffect(trackId, index, patch)}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
