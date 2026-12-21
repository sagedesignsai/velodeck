'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import type {
  EnvelopeConfig,
  FilterConfig,
  OscillatorConfig,
  SandboxTrackPreset,
} from '@velodeck/shared';
import { resolveEffectivePatch } from '@velodeck/audio-engine';
import {
  RackDecayCurve,
  RackEnvelopeCurve,
  RackFilterCurve,
  RackKnobBank,
  RackWaveform,
  type RackKnobSpec,
} from '@velodeck/studio-stage';
import { cn } from '@velodeck/ui/lib/utils';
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

interface SoundEnginePanelProps {
  track: SandboxTrackPreset;
  accentVar: string;
  themeKey?: string;
  onBrowse: () => void;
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
  title: string;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 rounded-md border border-studio-border bg-studio-elevated p-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
          {title}
        </h3>
        {meta}
      </div>
      {children}
    </section>
  );
}

export function SoundEnginePanel({
  track,
  accentVar,
  themeKey,
  onBrowse,
}: SoundEnginePanelProps) {
  const [selectedOsc, setSelectedOsc] = useState(0);
  const [selectedPad, setSelectedPad] = useState(0);

  const isPlaying = useStudioStore((state) => state.isPlaying);
  const updateTrackSynthPatch = useStudioStore((state) => state.updateTrackSynthPatch);
  const updateTrackDrumPad = useStudioStore((state) => state.updateTrackDrumPad);
  const auditionPad = useStudioStore((state) => state.auditionPad);
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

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

    return (
      <div className="flex flex-col gap-2.5">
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

        <RackModule
          title="Filter"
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
            ariaLabel="Filter response curve"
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

        <RackModule title="Envelope">
          <RackEnvelopeCurve
            attackMs={resolved.attackSec * 1000}
            decayMs={resolved.decaySec * 1000}
            sustain={resolved.sustain}
            releaseMs={resolved.releaseSec * 1000}
            accentVar={accentVar}
            themeKey={themeKey}
            height={68}
            ariaLabel="Amplitude envelope curve"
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
      </div>
    );
  }

  if (track.drumKit) {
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
