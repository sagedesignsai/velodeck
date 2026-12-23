'use client';

import { IconPower } from '@tabler/icons-react';
import type {
  SandboxTrackPreset,
  SendBuses,
  SendBusId,
  TrackEffect,
} from '@velodeck/shared';
import { FaceplateKnob } from '@velodeck/studio-stage';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';
import { getEffectDefinition } from '../effect-controls';
import {
  buildEffectKnobs,
  formatMs,
  formatPercent,
} from './rack-controls';

interface SendsStripProps {
  track: SandboxTrackPreset;
  sendBuses: SendBuses;
  accentVar: string;
}

const BUS_IDS: readonly SendBusId[] = ['a', 'b'];

function formatPan(value: number): string {
  if (Math.abs(value) < 0.005) return 'C';
  const amount = Math.round(Math.abs(value) * 100);
  return `${value < 0 ? 'L' : 'R'} ${amount}`;
}

function returnSummary(effect: TrackEffect): string {
  switch (effect.type) {
    case 'reverb':
      return `${effect.decaySec.toFixed(1)} s`;
    case 'delay':
    case 'tapeEcho':
      return `${formatMs(effect.timeMs)} · ${formatPercent(effect.feedback)} fb`;
    case 'chorus':
      return `${effect.rateHz.toFixed(2)} Hz`;
    case 'phaser':
      return `${effect.rateHz.toFixed(2)} Hz · ${formatPercent(effect.depth)}`;
    case 'compressor':
      return `${effect.thresholdDb.toFixed(0)} dB · ${effect.ratio.toFixed(1)}:1`;
    case 'eq':
      return `${effect.midFreqHz >= 1000 ? `${(effect.midFreqHz / 1000).toFixed(1)} kHz` : `${Math.round(effect.midFreqHz)} Hz`}`;
    case 'saturation':
      return `${formatPercent(effect.drive)} drive`;
    case 'filter':
      return `${Math.round(effect.cutoffHz)} Hz`;
    default:
      return '';
  }
}

export function SendsStrip({ track, sendBuses, accentVar }: SendsStripProps) {
  const setTrackSend = useStudioStore((state) => state.setTrackSend);
  const updateSendBus = useStudioStore((state) => state.updateSendBus);
  const updateSendBusEffect = useStudioStore((state) => state.updateSendBusEffect);
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-2 gap-2">
        {BUS_IDS.map((busId) => {
          const bus = sendBuses[busId];
          const definition = getEffectDefinition(bus.effect.type);
          return (
            <div
              key={busId}
              className="flex min-w-0 items-center gap-2 rounded-md border border-studio-border/60 bg-studio-bg/45 px-2 py-1.5"
            >
              <FaceplateKnob
                label={`Send ${busId.toUpperCase()}`}
                value={track.sends?.[busId] ?? 0}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0}
                format={formatPercent}
                size={44}
                accentVar={accentVar}
                ariaLabel={`${track.name} send to bus ${busId.toUpperCase()} ${definition.name}`}
                onChange={(value) => setTrackSend(track.id, busId, value)}
                onEditStart={() => beginEditHistory()}
                onEditEnd={() => endEditHistory()}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[9px] font-semibold uppercase tracking-[0.08em] text-studio-fg">
                  {busId.toUpperCase()} · {definition.name}
                </p>
                <p className="truncate font-mono text-[8px] uppercase tracking-[0.06em] text-studio-muted">
                  {bus.enabled ? 'Return active' : 'Return bypassed'}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {BUS_IDS.map((busId) => {
        const bus = sendBuses[busId];
        const definition = getEffectDefinition(bus.effect.type);
        const effectKnobs = buildEffectKnobs(bus.effect).filter(
          (knob) => knob.id !== 'mix',
        );
        return (
          <div
            key={busId}
            className={cn(
              'flex flex-col gap-1.5 rounded-md border border-studio-border/60 bg-studio-bg/45 p-2',
              !bus.enabled && 'opacity-60',
            )}
          >
            <div className="flex items-center gap-1.5">
              <span
                className="grid size-4 shrink-0 place-items-center rounded-sm border font-mono text-[8px] font-bold"
                style={{
                  color: `var(${accentVar})`,
                  borderColor: `color-mix(in oklch, var(${accentVar}) 35%, transparent)`,
                }}
              >
                {busId.toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 truncate text-[10px] font-semibold text-studio-fg">
                {definition.name} Return
              </span>
              <span className="hidden shrink-0 font-mono text-[8px] text-studio-muted sm:inline">
                {returnSummary(bus.effect)}
              </span>
              <button
                type="button"
                onClick={() =>
                  updateSendBus(busId, { enabled: !bus.enabled })
                }
                aria-label={`${bus.enabled ? 'Bypass' : 'Enable'} ${definition.name} return`}
                aria-pressed={bus.enabled}
                title={`${bus.enabled ? 'Bypass' : 'Enable'} ${definition.name} return`}
                className={cn(
                  'grid size-11 shrink-0 place-items-center rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:size-7',
                  bus.enabled
                    ? 'text-primary hover:text-studio-fg'
                    : 'text-studio-muted hover:text-studio-fg',
                )}
              >
                <IconPower className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-start gap-x-0.5 gap-y-1">
              {effectKnobs.map((knob) => (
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
                  size={38}
                  accentVar={accentVar}
                  ariaLabel={`${definition.name} return ${knob.label}`}
                  onChange={(value) =>
                    updateSendBusEffect(busId, {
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
                label="Level"
                value={bus.level}
                min={0}
                max={1.5}
                step={0.01}
                defaultValue={busId === 'a' ? 0.8 : 0.75}
                format={formatPercent}
                size={38}
                accentVar={accentVar}
                ariaLabel={`${definition.name} return level`}
                onChange={(level) => updateSendBus(busId, { level })}
                onEditStart={() => beginEditHistory()}
                onEditEnd={() => endEditHistory()}
              />
              <FaceplateKnob
                label="Pan"
                value={bus.pan}
                min={-1}
                max={1}
                step={0.01}
                defaultValue={0}
                bipolar
                format={formatPan}
                size={38}
                accentVar={accentVar}
                ariaLabel={`${definition.name} return pan`}
                onChange={(pan) => updateSendBus(busId, { pan })}
                onEditStart={() => beginEditHistory()}
                onEditEnd={() => endEditHistory()}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
