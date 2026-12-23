'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconArrowDown,
  IconArrowUp,
  IconGripVertical,
  IconPlus,
  IconPower,
  IconTrash,
} from '@tabler/icons-react';
import type { TrackEffect } from '@velodeck/shared';
import {
  FaceplateKnob,
  FaceplateSegmented,
  RackCompressorCurve,
  RackEffectScope,
  RackEqCurve,
  RackFilterCurve,
  RackSaturationCurve,
} from '@velodeck/studio-stage';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@velodeck/ui/components/dropdown-menu';
import { cn } from '@velodeck/ui/lib/utils';
import {
  getTrackEffectReduction,
  useStudioStore,
} from '@/stores/use-studio-store';
import {
  EFFECT_CATEGORIES,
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
        height={62}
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
  if (effect.type === 'saturation') {
    return (
      <RackSaturationCurve
        mode={effect.mode}
        drive={effect.drive}
        accentVar={accentVar}
        themeKey={themeKey}
        height={58}
        ariaLabel={`${effect.mode} transfer curve`}
      />
    );
  }
  if (effect.type === 'eq') {
    return (
      <RackEqCurve
        lowGainDb={effect.lowGainDb}
        midGainDb={effect.midGainDb}
        midFreqHz={effect.midFreqHz}
        highGainDb={effect.highGainDb}
        accentVar={accentVar}
        themeKey={themeKey}
        height={58}
        ariaLabel="EQ frequency response"
      />
    );
  }
  if (effect.type === 'compressor') {
    return (
      <RackCompressorCurve
        thresholdDb={effect.thresholdDb}
        ratio={effect.ratio}
        makeupDb={effect.makeupDb}
        accentVar={accentVar}
        themeKey={themeKey}
        height={58}
        ariaLabel="Compressor transfer curve"
      />
    );
  }
  if (effect.type === 'phaser') {
    return (
      <RackEffectScope
        kind="phaser"
        rateHz={effect.rateHz}
        depth={effect.depth}
        feedback={effect.feedback}
        accentVar={accentVar}
        themeKey={themeKey}
        height={58}
        ariaLabel={`${effect.mode} modulation scope`}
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
    case 'saturation':
      return `${effect.mode === 'distortion' ? 'Distortion' : 'Saturation'} · ${formatPercent(effect.drive)} drive`;
    case 'eq':
      return `L ${effect.lowGainDb.toFixed(1)} dB · M ${effect.midGainDb.toFixed(1)} dB · H ${effect.highGainDb.toFixed(1)} dB`;
    case 'compressor':
      return `${effect.thresholdDb.toFixed(0)} dB · ${effect.ratio.toFixed(1)}:1`;
    case 'phaser':
      return `${effect.mode === 'flanger' ? 'Flanger' : 'Phaser'} · ${effect.rateHz.toFixed(2)} Hz`;
    default:
      return '';
  }
}

function CompressorReductionMeter({
  trackId,
  effectIndex,
  accentVar,
}: {
  trackId: string;
  effectIndex: number;
  accentVar: string;
}) {
  const isPlaying = useStudioStore((state) => state.isPlaying);
  const [reductionDb, setReductionDb] = useState(0);

  useEffect(() => {
    if (!isPlaying) {
      setReductionDb(0);
      return;
    }
    let raf = 0;
    let lastSample = 0;
    const tick = (time: number) => {
      if (time - lastSample >= 50) {
        lastSample = time;
        const next = getTrackEffectReduction(trackId, effectIndex);
        setReductionDb((current) =>
          Math.abs(current - next) < 0.05 ? current : next,
        );
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [effectIndex, isPlaying, trackId]);

  const clamped = Math.max(-24, Math.min(0, reductionDb));
  const width = `${Math.min(100, Math.abs(clamped) * (100 / 24))}%`;
  return (
    <div className="flex items-center gap-2 rounded-md border border-studio-border/60 bg-studio-bg/45 px-2 py-1.5">
      <span className="shrink-0 font-mono text-[8px] font-semibold uppercase tracking-[0.1em] text-studio-muted">
        GR
      </span>
      <div
        role="meter"
        aria-label="Compressor gain reduction"
        aria-valuemin={-24}
        aria-valuemax={0}
        aria-valuenow={Number(clamped.toFixed(1))}
        aria-valuetext={`${Math.abs(reductionDb).toFixed(1)} dB gain reduction`}
        className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-sm bg-studio-bg"
      >
        <div
          className="absolute inset-y-0 right-0 rounded-sm transition-[width] duration-75 motion-reduce:transition-none"
          style={{
            width,
            backgroundColor: `var(${accentVar})`,
          }}
        />
      </div>
      <span className="w-12 shrink-0 text-right font-mono text-[8px] tabular-nums text-studio-fg/85">
        {reductionDb <= -0.05 ? `${reductionDb.toFixed(1)} dB` : '0.0 dB'}
      </span>
    </div>
  );
}

export function RackEffectsPanel({
  trackId,
  effects,
  accentVar,
  themeKey,
}: RackEffectsPanelProps) {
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
  const effectGroups = useMemo(
    () =>
      EFFECT_CATEGORIES.map((category) => ({
        category,
        definitions: EFFECT_DEFINITIONS.filter(
          (definition) => definition.category === category,
        ),
      })).filter((group) => group.definitions.length > 0),
    [],
  );

  useEffect(() => {
    if (dragIndex !== null && dragIndex >= effects.length) {
      setDragIndex(null);
      setOverIndex(null);
      dragRef.current = null;
    }
  }, [dragIndex, effects.length]);

  function addEffect(type: EffectType) {
    addTrackEffect(trackId, type);
  }

  function moveEffect(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= effects.length) return;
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
    moveTrackEffect(trackId, from, over);
  }

  return (
    <section aria-label="Track effects" className="flex flex-col gap-2">
      {effects.length > 0 && (
        <ol className="flex flex-col gap-2">
          {effects.map((effect, index) => {
            const definition = getEffectDefinition(effect.type);
            const knobs = buildEffectKnobs(effect).filter((knob) => knob.id !== 'mix');
            const dragging = dragIndex === index;
            const dropTarget =
              dragIndex !== null && overIndex === index && !dragging;
            return (
              <li
                key={`${effect.type}-${index}`}
                data-effect-index={index}
                className={cn(
                  'overflow-hidden rounded-md border border-studio-border bg-studio-bg/55 transition-colors',
                  effect.enabled ? '' : 'opacity-60',
                  dragging && 'opacity-45',
                  dropTarget && 'border-primary/70 ring-1 ring-primary/50',
                )}
              >
                <div className="flex items-center gap-0.5 border-b border-studio-border/55 px-1.5 py-1">
                  <button
                    type="button"
                    aria-label={`Drag ${definition.name} to reorder`}
                    title="Drag to reorder"
                    className="grid size-11 shrink-0 cursor-grab place-items-center rounded text-studio-muted hover:text-studio-fg active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:size-6"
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
                      if (
                        !Number.isInteger(target) ||
                        target < 0 ||
                        target >= effects.length
                      ) {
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

                  <button
                    type="button"
                    onClick={() =>
                      updateTrackEffect(trackId, index, {
                        enabled: !effect.enabled,
                      })
                    }
                    aria-label={`${effect.enabled ? 'Disable' : 'Enable'} ${definition.name}`}
                    aria-pressed={effect.enabled}
                    title={`${effect.enabled ? 'Bypass' : 'Enable'} ${definition.name}`}
                    className={cn(
                      'grid size-11 shrink-0 place-items-center rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:size-6',
                      effect.enabled
                        ? 'text-primary'
                        : 'text-studio-muted hover:text-studio-fg',
                    )}
                  >
                    <IconPower className="size-3.5" aria-hidden="true" />
                  </button>

                  <div className="min-w-0 flex-1 px-1">
                    <p className="truncate text-[11px] font-semibold leading-tight text-studio-fg">
                      {definition.name}
                    </p>
                    <p className="truncate font-mono text-[8px] leading-tight text-studio-muted">
                      {effectSummary(effect)}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveEffect(index, -1)}
                    aria-label={`Move ${definition.name} earlier`}
                    title="Move earlier"
                    className="grid size-11 shrink-0 place-items-center rounded text-studio-muted transition-colors hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:opacity-25 lg:size-6"
                  >
                    <IconArrowUp className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={index === effects.length - 1}
                    onClick={() => moveEffect(index, 1)}
                    aria-label={`Move ${definition.name} later`}
                    title="Move later"
                    className="grid size-11 shrink-0 place-items-center rounded text-studio-muted transition-colors hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:opacity-25 lg:size-6"
                  >
                    <IconArrowDown className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTrackEffect(trackId, index)}
                    aria-label={`Remove ${definition.name}`}
                    title="Remove effect"
                    className="grid size-11 shrink-0 place-items-center rounded text-studio-muted transition-colors hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:size-6"
                  >
                    <IconTrash className="size-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex flex-col gap-2 px-2.5 py-2.5">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    {effect.type === 'filter' && (
                      <FaceplateSegmented
                        options={[
                          { value: 'lowpass', label: 'LP', title: 'Low-pass' },
                          { value: 'highpass', label: 'HP', title: 'High-pass' },
                          { value: 'bandpass', label: 'BP', title: 'Band-pass' },
                        ]}
                        value={effect.mode}
                        onChange={(mode) =>
                          updateTrackEffect(trackId, index, {
                            mode,
                          } as unknown as Partial<Omit<TrackEffect, 'type'>>)
                        }
                        accentVar={accentVar}
                        ariaLabel="Filter effect mode"
                        className="max-w-[150px]"
                      />
                    )}
                    {effect.type === 'saturation' && (
                      <FaceplateSegmented
                        options={[
                          {
                            value: 'saturation',
                            label: 'Saturation',
                            title: 'Soft saturation',
                          },
                          {
                            value: 'distortion',
                            label: 'Distortion',
                            title: 'Harder distortion',
                          },
                        ]}
                        value={effect.mode}
                        onChange={(mode) =>
                          updateTrackEffect(trackId, index, {
                            mode,
                          } as unknown as Partial<Omit<TrackEffect, 'type'>>)
                        }
                        accentVar={accentVar}
                        ariaLabel="Saturation mode"
                        className="max-w-[190px]"
                      />
                    )}
                    {effect.type === 'phaser' && (
                      <FaceplateSegmented
                        options={[
                          {
                            value: 'phaser',
                            label: 'Phaser',
                            title: 'Allpass phaser',
                          },
                          {
                            value: 'flanger',
                            label: 'Flanger',
                            title: 'Modulated short delay',
                          },
                        ]}
                        value={effect.mode}
                        onChange={(mode) =>
                          updateTrackEffect(trackId, index, {
                            mode,
                          } as unknown as Partial<Omit<TrackEffect, 'type'>>)
                        }
                        accentVar={accentVar}
                        ariaLabel="Phaser mode"
                        className="max-w-[170px]"
                      />
                    )}
                    <EffectScope
                      effect={effect}
                      accentVar={accentVar}
                      themeKey={themeKey}
                    />
                    {effect.type === 'compressor' && (
                      <CompressorReductionMeter
                        trackId={trackId}
                        effectIndex={index}
                        accentVar={accentVar}
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-start gap-x-0.5 gap-y-1.5">
                    {knobs.map((knob) => (
                      <FaceplateKnob
                        key={knob.id}
                        label={knob.label}
                        value={knob.value}
                        min={knob.min}
                        max={knob.max}
                        step={knob.step}
                        defaultValue={knob.defaultValue}
                        format={knob.format}
                        curve={knob.curve}
                        size={40}
                        accentVar={accentVar}
                        ariaLabel={`${definition.name} ${knob.label}`}
                        onChange={(value) =>
                          updateTrackEffect(trackId, index, {
                            [knob.id]: value,
                          } as Partial<Omit<TrackEffect, 'type'>>)
                        }
                        onEditStart={() => beginEditHistory()}
                        onEditEnd={() => endEditHistory()}
                      />
                    ))}
                    <div
                      aria-hidden="true"
                      className="mx-0.5 h-9 w-px self-center bg-studio-border/60"
                    />
                    <FaceplateKnob
                      label="Mix"
                      value={effect.mix}
                      min={0}
                      max={1}
                      step={0.01}
                      defaultValue={definition.defaults.mix}
                      format={formatPercent}
                      size={40}
                      accentVar={accentVar}
                      ariaLabel={`${definition.name} mix`}
                      onChange={(mix) =>
                        updateTrackEffect(trackId, index, { mix })
                      }
                      onEditStart={() => beginEditHistory()}
                      onEditEnd={() => endEditHistory()}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            'flex h-11 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-studio-border bg-transparent px-2 text-[11px] font-medium text-studio-muted transition-colors hover:border-primary/50 hover:bg-studio-elevated hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:h-9',
            effects.length === 0 && 'h-14 lg:h-12',
          )}
          aria-label="Add a track effect"
        >
          <IconPlus className="size-3.5" aria-hidden="true" />
          {effects.length === 0
            ? 'Add an effect to shape this track'
            : 'Add effect'}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="left"
          align="start"
          className="max-h-80 w-60 overflow-y-auto border border-studio-border bg-studio-card p-1 text-studio-fg shadow-xl"
        >
          {effectGroups.map((group) => (
            <DropdownMenuGroup key={group.category}>
              <DropdownMenuLabel className="px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
                {group.category}
              </DropdownMenuLabel>
              {group.definitions.map((definition) => (
                <DropdownMenuItem
                  key={definition.type}
                  onClick={() => addEffect(definition.type)}
                  className="min-h-11 flex-col items-start gap-0.5 px-2 py-1.5 text-xs lg:min-h-0"
                >
                  <span className="font-medium">{definition.name}</span>
                  <span className="text-[10px] text-studio-muted">
                    {definition.description}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </section>
  );
}
