'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import {
  BUILT_IN_SAMPLES,
  type EnvelopeConfig,
  type FilterConfig,
  type OscillatorConfig,
  type SamplerZone,
  type SandboxTrackPreset,
} from '@velodeck/shared';
import { resolveEffectivePatch } from '@velodeck/audio-engine';
import {
  RackDecayCurve,
  RackEnvelopeCurve,
  RackFilterCurve,
  RackKnobBank,
  RackSamplerWaveform,
  RackWaveform,
  type RackKnobSpec,
} from '@velodeck/studio-stage';
import { cn } from '@velodeck/ui/lib/utils';
import { getSampleWaveform, loadSampleWaveform } from '@/lib/sampler-samples';
import { useStudioStore } from '@/stores/use-studio-store';
import {
  defaultPadPitch,
  effectivePadPitch,
  formatCents,
  formatHz,
  formatMs,
  formatOctave,
  formatPercent,
  OSCILLATOR_WAVEFORMS,
  SYNTH_ENVELOPE_DEFAULTS,
  SYNTH_FILTER_DEFAULTS,
} from './rack-controls';

export type SoundEngineSection = 'source' | 'filter' | 'envelope' | 'all';

interface SoundEnginePanelProps {
  track: SandboxTrackPreset;
  accentVar: string;
  themeKey?: string;
  onBrowse: () => void;
  section?: SoundEngineSection;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function rawCutoffForEffective(effectiveCutoff: number, macroCutoff: number): number {
  const multiplier = 0.25 + macroCutoff * 2.5;
  return Math.round(clampNumber(effectiveCutoff / multiplier, 40, 18000));
}

const FILTER_MODES: Array<{ value: FilterConfig['type']; label: string }> = [
  { value: 'lowpass', label: 'LP' },
  { value: 'highpass', label: 'HP' },
  { value: 'bandpass', label: 'BP' },
];

function RackModule({
  title,
  meta,
  children,
}: {
  title?: string;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 rounded-md border border-studio-border bg-studio-elevated p-2.5">
      {(title || meta) && (
        <div className="flex items-center justify-between gap-2">
          {title ? (
            <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
              {title}
            </h3>
          ) : (
            <span />
          )}
          {meta}
        </div>
      )}
      {children}
    </section>
  );
}

export function SoundEnginePanel({
  track,
  accentVar,
  themeKey,
  onBrowse,
  section = 'all',
}: SoundEnginePanelProps) {
  const [selectedOsc, setSelectedOsc] = useState(0);
  const [selectedPad, setSelectedPad] = useState(0);
  const showSource = section === 'source' || section === 'all';
  const showFilter = section === 'filter' || section === 'all';
  const showEnvelope = section === 'envelope' || section === 'all';

  const isPlaying = useStudioStore((state) => state.isPlaying);
  const updateTrackSynthPatch = useStudioStore((state) => state.updateTrackSynthPatch);
  const updateTrackSamplerPatch = useStudioStore((state) => state.updateTrackSamplerPatch);
  const updateTrackSamplerZone = useStudioStore((state) => state.updateTrackSamplerZone);
  const updateTrackDrumPad = useStudioStore((state) => state.updateTrackDrumPad);
  const auditionPad = useStudioStore((state) => state.auditionPad);
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

  const samplerSampleId = track.samplerPatch?.sampleId;
  const [waveform, setWaveform] = useState<{
    peaks: number[];
    durationSec: number;
  } | null>(null);

  useEffect(() => {
    if (!samplerSampleId || !showSource) {
      setWaveform(null);
      return;
    }
    let cancelled = false;
    const cached = getSampleWaveform(samplerSampleId);
    if (cached) {
      setWaveform(cached);
      return;
    }
    setWaveform(null);
    void loadSampleWaveform(samplerSampleId).then((data) => {
      if (!cancelled) setWaveform(data);
    });
    return () => {
      cancelled = true;
    };
  }, [samplerSampleId, showSource]);

  const oscillatorCount = track.synthPatch?.oscillators.length ?? 0;
  const padCount = track.drumKit?.pads.length ?? 0;

  useEffect(() => {
    if (oscillatorCount > 0 && selectedOsc >= oscillatorCount) {
      setSelectedOsc(oscillatorCount - 1);
    }
  }, [oscillatorCount, selectedOsc]);

  useEffect(() => {
    if (padCount > 0 && selectedPad >= padCount) {
      setSelectedPad(padCount - 1);
    }
  }, [padCount, selectedPad]);

  if (track.synthPatch) {
    const patch = track.synthPatch;
    const oscillators = patch.oscillators;
    const safeOscIndex = Math.max(0, Math.min(selectedOsc, oscillators.length - 1));
    const oscillator = oscillators[safeOscIndex]!;
    const resolved = resolveEffectivePatch(patch);

    function updateOscillator(patchOsc: Partial<OscillatorConfig>) {
      const nextOscillators = oscillators.map((item, index) =>
        index === safeOscIndex ? { ...item, ...patchOsc } : item,
      );
      updateTrackSynthPatch(track.id, { oscillators: nextOscillators });
    }

    function addOscillator() {
      if (oscillators.length >= 4) return;
      const nextOscillators: OscillatorConfig[] = [
        ...oscillators,
        {
          type: 'sawtooth',
          detuneCents: 0,
          octaveOffset: 0,
          gain: 0.5,
        },
      ];
      updateTrackSynthPatch(track.id, { oscillators: nextOscillators });
      setSelectedOsc(nextOscillators.length - 1);
    }

    function removeOscillator() {
      if (oscillators.length <= 1) return;
      const nextOscillators = oscillators.filter((_, index) => index !== safeOscIndex);
      updateTrackSynthPatch(track.id, { oscillators: nextOscillators });
      setSelectedOsc(Math.max(0, safeOscIndex - 1));
    }

    const oscKnobs: RackKnobSpec[] = [
      {
        id: 'octave',
        label: 'Octave',
        value: oscillator.octaveOffset,
        min: -3,
        max: 3,
        step: 1,
        defaultValue: 0,
        format: formatOctave,
      },
      {
        id: 'detune',
        label: 'Detune',
        value: oscillator.detuneCents,
        min: -100,
        max: 100,
        step: 1,
        defaultValue: 0,
        format: formatCents,
      },
      {
        id: 'gain',
        label: 'Gain',
        value: oscillator.gain,
        min: 0,
        max: 1,
        step: 0.01,
        defaultValue: 0.8,
        format: formatPercent,
      },
    ];

    const filterKnobs: RackKnobSpec[] = [
      {
        id: 'cutoffHz',
        label: 'Cutoff',
        value: patch.filter.cutoffHz,
        min: 40,
        max: 18000,
        step: 10,
        defaultValue: SYNTH_FILTER_DEFAULTS.cutoffHz,
        format: formatHz,
        curve: 'log',
      },
      {
        id: 'resonance',
        label: 'Resonance',
        value: patch.filter.resonance,
        min: 0.1,
        max: 20,
        step: 0.1,
        defaultValue: SYNTH_FILTER_DEFAULTS.resonance,
        format: (value) => value.toFixed(1),
      },
    ];

    const envelopeKnobs: RackKnobSpec[] = [
      {
        id: 'attackMs',
        label: 'Attack',
        value: patch.envelope.attackMs,
        min: 1,
        max: 4000,
        step: 5,
        defaultValue: SYNTH_ENVELOPE_DEFAULTS.attackMs,
        format: formatMs,
      },
      {
        id: 'decayMs',
        label: 'Decay',
        value: patch.envelope.decayMs,
        min: 1,
        max: 6000,
        step: 5,
        defaultValue: SYNTH_ENVELOPE_DEFAULTS.decayMs,
        format: formatMs,
      },
      {
        id: 'sustain',
        label: 'Sustain',
        value: patch.envelope.sustain,
        min: 0,
        max: 1,
        step: 0.01,
        defaultValue: SYNTH_ENVELOPE_DEFAULTS.sustain,
        format: formatPercent,
      },
      {
        id: 'releaseMs',
        label: 'Release',
        value: patch.envelope.releaseMs,
        min: 5,
        max: 8000,
        step: 5,
        defaultValue: SYNTH_ENVELOPE_DEFAULTS.releaseMs,
        format: formatMs,
      },
    ];

    const attackScale = Math.max(0.2, 1.5 - patch.macros.punch);
    const decayScale = 0.35 + patch.macros.decay * 1.4;

    return (
      <div className="flex flex-col gap-2.5">
        {showSource && (
        <RackModule
          title="Oscillators"
          meta={
            <div className="flex items-center gap-1">
              {oscillators.map((_, index) => (
                <button
                  key={index}
                  type="button"
                  aria-pressed={index === safeOscIndex}
                  onClick={() => setSelectedOsc(index)}
                  className={cn(
                    'rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                    index === safeOscIndex
                      ? 'border-primary/70 bg-studio-bg text-studio-fg'
                      : 'border-studio-border bg-studio-bg/60 text-studio-muted hover:text-studio-fg',
                  )}
                >
                  Osc {index + 1}
                </button>
              ))}
              <button
                type="button"
                aria-label="Add oscillator"
                title="Add oscillator"
                disabled={oscillators.length >= 4}
                onClick={addOscillator}
                className="grid size-5 place-items-center rounded border border-studio-border bg-studio-bg text-studio-muted transition-colors hover:text-studio-fg disabled:opacity-35"
              >
                <IconPlus className="size-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Remove selected oscillator"
                title="Remove selected oscillator"
                disabled={oscillators.length <= 1}
                onClick={removeOscillator}
                className="grid size-5 place-items-center rounded border border-studio-border bg-studio-bg text-studio-muted transition-colors hover:text-destructive disabled:opacity-35"
              >
                <IconTrash className="size-3" aria-hidden="true" />
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Oscillator waveform">
            {OSCILLATOR_WAVEFORMS.map((waveform) => {
              const active = oscillator.type === waveform.value;
              return (
                <button
                  key={waveform.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateOscillator({ type: waveform.value })}
                  className={cn(
                    'rounded border px-1 py-1 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                    active
                      ? 'border-primary/70 bg-studio-bg text-studio-fg'
                      : 'border-studio-border bg-studio-bg/50 text-studio-muted hover:text-studio-fg',
                  )}
                >
                  {waveform.label}
                </button>
              );
            })}
          </div>
          <RackWaveform
            type={oscillator.type}
            gain={oscillator.gain}
            detuneCents={oscillator.detuneCents}
            playing={isPlaying}
            accentVar={accentVar}
            themeKey={themeKey}
            height={68}
            ariaLabel={`Oscillator ${safeOscIndex + 1} ${oscillator.type} waveform`}
          />
          <RackKnobBank
            knobs={oscKnobs}
            columns={3}
            accentVar={accentVar}
            themeKey={themeKey}
            onChange={(id, value) => {
              if (id === 'octave') updateOscillator({ octaveOffset: Math.round(value) });
              else if (id === 'detune') updateOscillator({ detuneCents: Math.round(value) });
              else if (id === 'gain') updateOscillator({ gain: value });
            }}
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
        </RackModule>
        )}

        {showFilter && (
        <RackModule
          title={section === 'filter' ? undefined : 'Filter'}
          meta={
            <div className="grid grid-cols-3 gap-0.5" role="group" aria-label="Filter mode">
              {FILTER_MODES.map((mode) => {
                const active = patch.filter.type === mode.value;
                return (
                  <button
                    key={mode.value}
                    type="button"
                    aria-pressed={active}
                    title={mode.value}
                    onClick={() =>
                      updateTrackSynthPatch(track.id, {
                        filter: { type: mode.value },
                      })
                    }
                    className={cn(
                      'rounded border px-1.5 py-0.5 text-[9px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                      active
                        ? 'border-primary/70 bg-studio-bg text-studio-fg'
                        : 'border-studio-border bg-studio-bg/60 text-studio-muted hover:text-studio-fg',
                    )}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          }
        >
          <RackFilterCurve
            mode={patch.filter.type}
            cutoffHz={resolved.effectiveCutoff}
            resonance={patch.filter.resonance}
            accentVar={accentVar}
            themeKey={themeKey}
            height={72}
            ariaLabel="Filter response curve. Drag to adjust cutoff and resonance."
            onChange={(next) =>
              updateTrackSynthPatch(track.id, {
                filter: {
                  cutoffHz: rawCutoffForEffective(next.cutoffHz, patch.macros.cutoff),
                  resonance: next.resonance,
                } as Partial<FilterConfig>,
              })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <RackKnobBank
            knobs={filterKnobs}
            columns={2}
            accentVar={accentVar}
            themeKey={themeKey}
            onChange={(id, value) =>
              updateTrackSynthPatch(track.id, {
                filter: { [id]: value } as Partial<FilterConfig>,
              })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
        </RackModule>
        )}

        {showEnvelope && (
        <RackModule title={section === 'envelope' ? undefined : 'Envelope'}>
          <RackEnvelopeCurve
            attackMs={resolved.attackSec * 1000}
            decayMs={resolved.decaySec * 1000}
            sustain={resolved.sustain}
            releaseMs={resolved.releaseSec * 1000}
            accentVar={accentVar}
            themeKey={themeKey}
            height={68}
            ariaLabel="Amplitude envelope curve. Drag the handles to adjust attack, decay, sustain, and release."
            onChange={(next) =>
              updateTrackSynthPatch(track.id, {
                envelope: {
                  attackMs: Math.round(
                    clampNumber(next.attackMs / attackScale, 1, 4000),
                  ),
                  decayMs: Math.round(
                    clampNumber(next.decayMs / decayScale, 1, 6000),
                  ),
                  sustain: next.sustain,
                  releaseMs: Math.round(
                    clampNumber(next.releaseMs / decayScale, 5, 8000),
                  ),
                } as Partial<EnvelopeConfig>,
              })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <RackKnobBank
            knobs={envelopeKnobs}
            columns={2}
            accentVar={accentVar}
            themeKey={themeKey}
            onChange={(id, value) =>
              updateTrackSynthPatch(track.id, {
                envelope: { [id]: value } as Partial<EnvelopeConfig>,
              })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
        </RackModule>
        )}
      </div>
    );
  }

  if (track.samplerPatch) {
    const patch = track.samplerPatch;
    const resolved = resolveEffectivePatch(patch);
    const builtIn = BUILT_IN_SAMPLES.find((item) => item.asset.id === patch.sampleId);
    const sampleLabel = builtIn?.asset.name ?? patch.patchName;
    const loop = patch.loop ?? { enabled: false, startSec: 0 };

    const sampleKnobs: RackKnobSpec[] = [
      {
        id: 'rootNote',
        label: 'Root',
        value: patch.rootNote,
        min: 0,
        max: 127,
        step: 1,
        defaultValue: 60,
        format: (value) => `Note ${Math.round(value)}`,
      },
      {
        id: 'gain',
        label: 'Gain',
        value: patch.gain,
        min: 0,
        max: 2,
        step: 0.01,
        defaultValue: 1,
        format: formatPercent,
      },
    ];

    const filterKnobs: RackKnobSpec[] = [
      {
        id: 'cutoffHz',
        label: 'Cutoff',
        value: patch.filter.cutoffHz,
        min: 40,
        max: 18000,
        step: 10,
        defaultValue: SYNTH_FILTER_DEFAULTS.cutoffHz,
        format: formatHz,
        curve: 'log',
      },
      {
        id: 'resonance',
        label: 'Resonance',
        value: patch.filter.resonance,
        min: 0.1,
        max: 20,
        step: 0.1,
        defaultValue: SYNTH_FILTER_DEFAULTS.resonance,
        format: (value) => value.toFixed(1),
      },
    ];

    const envelopeKnobs: RackKnobSpec[] = [
      {
        id: 'attackMs',
        label: 'Attack',
        value: patch.envelope.attackMs,
        min: 1,
        max: 4000,
        step: 5,
        defaultValue: SYNTH_ENVELOPE_DEFAULTS.attackMs,
        format: formatMs,
      },
      {
        id: 'decayMs',
        label: 'Decay',
        value: patch.envelope.decayMs,
        min: 1,
        max: 6000,
        step: 5,
        defaultValue: SYNTH_ENVELOPE_DEFAULTS.decayMs,
        format: formatMs,
      },
      {
        id: 'sustain',
        label: 'Sustain',
        value: patch.envelope.sustain,
        min: 0,
        max: 1,
        step: 0.01,
        defaultValue: SYNTH_ENVELOPE_DEFAULTS.sustain,
        format: formatPercent,
      },
      {
        id: 'releaseMs',
        label: 'Release',
        value: patch.envelope.releaseMs,
        min: 5,
        max: 8000,
        step: 5,
        defaultValue: SYNTH_ENVELOPE_DEFAULTS.releaseMs,
        format: formatMs,
      },
    ];

    const attackScale = Math.max(0.2, 1.5 - patch.macros.punch);
    const decayScale = 0.35 + patch.macros.decay * 1.4;

    return (
      <div className="flex flex-col gap-2.5">
        {showSource && (
        <RackModule
          title="Sample"
          meta={
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-pressed={patch.keyTrack}
                onClick={() =>
                  updateTrackSamplerPatch(track.id, { keyTrack: !patch.keyTrack })
                }
                className={cn(
                  'rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                  patch.keyTrack
                    ? 'border-primary/70 bg-studio-bg text-studio-fg'
                    : 'border-studio-border bg-studio-bg/60 text-studio-muted hover:text-studio-fg',
                )}
              >
                Key track
              </button>
              <button
                type="button"
                aria-pressed={loop.enabled}
                onClick={() =>
                  updateTrackSamplerPatch(track.id, { loop: { enabled: !loop.enabled } })
                }
                className={cn(
                  'rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                  loop.enabled
                    ? 'border-primary/70 bg-studio-bg text-studio-fg'
                    : 'border-studio-border bg-studio-bg/60 text-studio-muted hover:text-studio-fg',
                )}
              >
                Loop
              </button>
            </div>
          }
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px] font-medium text-studio-fg">
              {sampleLabel}
            </span>
            <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.14em] text-studio-muted">
              {patch.keyTrack ? 'Key tracked' : 'Fixed pitch'}
            </span>
          </div>
          <RackSamplerWaveform
            peaks={waveform?.peaks ?? null}
            durationSec={waveform?.durationSec ?? Math.max(1, patch.startSec + 1)}
            startSec={patch.startSec}
            endSec={patch.endSec}
            loop={loop}
            playing={isPlaying}
            accentVar={accentVar}
            themeKey={themeKey}
            height={112}
            ariaLabel={`${sampleLabel} waveform. Start ${patch.startSec.toFixed(2)} seconds.${loop.enabled ? ` Loop from ${loop.startSec.toFixed(2)} to ${(loop.endSec ?? waveform?.durationSec ?? 1).toFixed(2)} seconds.` : ''} Drag the markers to adjust playback.`}
            onStartSecChange={(sec) =>
              updateTrackSamplerPatch(track.id, { startSec: sec })
            }
            onLoopChange={(range) =>
              updateTrackSamplerPatch(track.id, { loop: range })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <RackKnobBank
            knobs={sampleKnobs}
            columns={2}
            accentVar={accentVar}
            themeKey={themeKey}
            onChange={(id, value) => {
              if (id === 'rootNote') {
                updateTrackSamplerPatch(track.id, { rootNote: Math.round(value) });
              } else if (id === 'gain') {
                updateTrackSamplerPatch(track.id, { gain: value });
              }
            }}
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <p className="text-[10px] leading-relaxed text-studio-muted">
            {builtIn
              ? `${builtIn.asset.attribution.creditText ?? builtIn.asset.attribution.author} (${builtIn.asset.attribution.license})`
              : 'Uploaded sample. Keep its credit with the project.'}
          </p>
          {patch.zones && patch.zones.length > 0 && (
            <details className="rounded border border-studio-border bg-studio-bg/50">
              <summary className="cursor-pointer px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-studio-muted">
                Advanced zones · {patch.zones.length}
              </summary>
              <div className="flex flex-col gap-2 border-t border-studio-border p-2">
                <p className="text-[9px] leading-relaxed text-studio-muted">
                  Each zone maps a sample to a key and velocity range. Leave the
                  default map untouched for curated presets.
                </p>
                {patch.zones.map((zone, index) => {
                  const keyRange = zone.keyRange ?? { low: 0, high: 127 };
                  const velocityRange = zone.velocityRange ?? { low: 1, high: 127 };
                  const updateZone = (next: Partial<SamplerZone>) =>
                    updateTrackSamplerZone(track.id, zone.id, next);
                  const numberField = (
                    label: string,
                    value: number,
                    min: number,
                    max: number,
                    onChange: (next: number) => void,
                  ) => (
                    <label className="flex min-w-0 flex-col gap-1 text-[8px] text-studio-muted">
                      {label}
                      <input
                        type="number"
                        min={min}
                        max={max}
                        value={value}
                        aria-label={`${zone.id} ${label}`}
                        onChange={(event) => {
                          const parsed = Number(event.currentTarget.value);
                          if (Number.isFinite(parsed)) onChange(Math.max(min, Math.min(max, Math.round(parsed))));
                        }}
                        className="h-7 w-full rounded border border-studio-border bg-studio-bg px-1.5 font-mono text-[10px] text-studio-fg"
                      />
                    </label>
                  );
                  return (
                    <div
                      key={zone.id}
                      className="rounded border border-studio-border/70 bg-studio-elevated/50 p-2"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="truncate text-[9px] font-semibold text-studio-fg">
                          {zone.id || `Zone ${index + 1}`}
                        </span>
                        <span className="max-w-[55%] truncate font-mono text-[8px] text-studio-muted">
                          {zone.sampleId}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {numberField('Key low', keyRange.low, 0, 127, (low) =>
                          updateZone({ keyRange: { ...keyRange, low: Math.min(low, keyRange.high) } }),
                        )}
                        {numberField('Key high', keyRange.high, 0, 127, (high) =>
                          updateZone({ keyRange: { ...keyRange, high: Math.max(high, keyRange.low) } }),
                        )}
                        {numberField('Vel low', velocityRange.low, 1, 127, (low) =>
                          updateZone({ velocityRange: { ...velocityRange, low: Math.min(low, velocityRange.high) } }),
                        )}
                        {numberField('Vel high', velocityRange.high, 1, 127, (high) =>
                          updateZone({ velocityRange: { ...velocityRange, high: Math.max(high, velocityRange.low) } }),
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </details>
          )}
        </RackModule>
        )}

        {showFilter && (
        <RackModule
          title={section === 'filter' ? undefined : 'Filter'}
          meta={
            <div className="grid grid-cols-3 gap-0.5" role="group" aria-label="Filter mode">
              {FILTER_MODES.map((mode) => {
                const active = patch.filter.type === mode.value;
                return (
                  <button
                    key={mode.value}
                    type="button"
                    aria-pressed={active}
                    title={mode.value}
                    onClick={() =>
                      updateTrackSamplerPatch(track.id, {
                        filter: { type: mode.value },
                      })
                    }
                    className={cn(
                      'rounded border px-1.5 py-0.5 text-[9px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                      active
                        ? 'border-primary/70 bg-studio-bg text-studio-fg'
                        : 'border-studio-border bg-studio-bg/60 text-studio-muted hover:text-studio-fg',
                    )}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          }
        >
          <RackFilterCurve
            mode={patch.filter.type}
            cutoffHz={resolved.effectiveCutoff}
            resonance={patch.filter.resonance}
            accentVar={accentVar}
            themeKey={themeKey}
            height={72}
            ariaLabel="Sampler filter response curve. Drag to adjust cutoff and resonance."
            onChange={(next) =>
              updateTrackSamplerPatch(track.id, {
                filter: {
                  cutoffHz: rawCutoffForEffective(next.cutoffHz, patch.macros.cutoff),
                  resonance: next.resonance,
                } as Partial<FilterConfig>,
              })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <RackKnobBank
            knobs={filterKnobs}
            columns={2}
            accentVar={accentVar}
            themeKey={themeKey}
            onChange={(id, value) =>
              updateTrackSamplerPatch(track.id, {
                filter: { [id]: value } as Partial<FilterConfig>,
              })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
        </RackModule>
        )}

        {showEnvelope && (
        <RackModule title={section === 'envelope' ? undefined : 'Envelope'}>
          <RackEnvelopeCurve
            attackMs={resolved.attackSec * 1000}
            decayMs={resolved.decaySec * 1000}
            sustain={resolved.sustain}
            releaseMs={resolved.releaseSec * 1000}
            accentVar={accentVar}
            themeKey={themeKey}
            height={68}
            ariaLabel="Sampler amplitude envelope curve. Drag the handles to adjust attack, decay, sustain, and release."
            onChange={(next) =>
              updateTrackSamplerPatch(track.id, {
                envelope: {
                  attackMs: Math.round(
                    clampNumber(next.attackMs / attackScale, 1, 4000),
                  ),
                  decayMs: Math.round(
                    clampNumber(next.decayMs / decayScale, 1, 6000),
                  ),
                  sustain: next.sustain,
                  releaseMs: Math.round(
                    clampNumber(next.releaseMs / decayScale, 5, 8000),
                  ),
                } as Partial<EnvelopeConfig>,
              })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <RackKnobBank
            knobs={envelopeKnobs}
            columns={2}
            accentVar={accentVar}
            themeKey={themeKey}
            onChange={(id, value) =>
              updateTrackSamplerPatch(track.id, {
                envelope: { [id]: value } as Partial<EnvelopeConfig>,
              })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
        </RackModule>
        )}
      </div>
    );
  }

  if (track.drumKit) {
    if (!showSource) return null;
    const kit = track.drumKit;
    const pads = kit.pads;
    const safePadIndex = Math.max(0, Math.min(selectedPad, pads.length - 1));
    const pad = pads[safePadIndex]!;
    const effectiveDecay = pad.decayMs * (0.5 + kit.macros.decay);

    const padKnobs: RackKnobSpec[] = [
      {
        id: 'pitchHz',
        label: 'Pitch',
        value: effectivePadPitch(pad),
        min: 30,
        max: 8000,
        step: 1,
        defaultValue: defaultPadPitch(pad.voice),
        format: formatHz,
        curve: 'log',
      },
      {
        id: 'decayMs',
        label: 'Decay',
        value: pad.decayMs,
        min: 15,
        max: 1500,
        step: 1,
        defaultValue: 180,
        format: formatMs,
      },
      {
        id: 'tone',
        label: 'Tone',
        value: pad.tone,
        min: 0,
        max: 1,
        step: 0.01,
        defaultValue: 0.5,
        format: formatPercent,
      },
    ];

    return (
      <div className="flex flex-col gap-2.5">
        <RackModule
          title="Kit pads"
          meta={
            <span className="text-[10px] text-studio-muted">{pads.length} pads</span>
          }
        >
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Kit pads">
            {pads.map((kitPad, index) => {
              const active = index === safePadIndex;
              return (
                <button
                  key={`${kitPad.midiNote}-${index}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedPad(index);
                    auditionPad(track.id, kitPad.midiNote, 108);
                  }}
                  className={cn(
                    'truncate rounded border px-1 py-1.5 text-[9px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                    active
                      ? 'border-primary/70 bg-studio-bg text-studio-fg'
                      : 'border-studio-border bg-studio-bg/50 text-studio-muted hover:text-studio-fg',
                  )}
                >
                  {kitPad.label}
                </button>
              );
            })}
          </div>
        </RackModule>

        <RackModule
          title={`Pad · ${pad.label}`}
          meta={
            <span className="text-[10px] uppercase tracking-wide text-studio-muted">
              {pad.voice}
            </span>
          }
        >
          <RackDecayCurve
            decayMs={effectiveDecay}
            tone={pad.tone}
            accentVar={accentVar}
            themeKey={themeKey}
            height={64}
            ariaLabel={`${pad.label} decay shape`}
          />
          <RackKnobBank
            knobs={padKnobs}
            columns={3}
            accentVar={accentVar}
            themeKey={themeKey}
            onChange={(id, value) => {
              if (id === 'pitchHz') {
                updateTrackDrumPad(track.id, safePadIndex, { pitchHz: value });
              } else if (id === 'decayMs') {
                updateTrackDrumPad(track.id, safePadIndex, { decayMs: value });
              } else if (id === 'tone') {
                updateTrackDrumPad(track.id, safePadIndex, { tone: value });
              }
            }}
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <p className="text-[10px] leading-relaxed text-studio-muted">
            Select a pad to audition. Macro decay scales the final tail.
          </p>
        </RackModule>
      </div>
    );
  }

  if (!showSource) return null;

  return (
    <section className="flex flex-col items-center gap-2 rounded-md border border-dashed border-studio-border px-3 py-6 text-center">
      <p className="text-[11px] leading-relaxed text-studio-muted">
        No editable engine on this track yet.
      </p>
      <button
        type="button"
        onClick={onBrowse}
        className="rounded border border-studio-border bg-studio-elevated px-2.5 py-1 text-[11px] font-medium text-studio-fg transition-colors hover:bg-studio-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
      >
        Browse sounds
      </button>
    </section>
  );
}
