'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import {
  BUILT_IN_SAMPLES,
  SYNTH_WAVETABLES,
  type EnvelopeConfig,
  type SandboxTrackPreset,
  type SoundEngineId,
  type SynthFilterConfig,
  type SynthLfoConfig,
  type SynthMacros,
  type SynthModRoute,
  type SynthOscillatorConfig,
} from '@velodeck/shared';
import {
  FaceplateButton,
  FaceplateFader,
  FaceplateKnob,
  FaceplateSection,
  FaceplateSegmented,
  FaceplateSelect,
  FaceplateSlider,
  FaceplateToggle,
  RackEnvelopeCurve,
  RackFilterCurve,
  RackSynthWaveform,
} from '@velodeck/studio-stage';
import { useStudioStore } from '@/stores/use-studio-store';
import {
  formatCents,
  formatHz,
  formatMs,
  formatOctave,
  formatPercent,
  SYNTH_ENVELOPE_DEFAULTS,
  SYNTH_FILTER_DEFAULTS,
} from '../rack-controls';
import { FaceplateHeader } from './FaceplateHeader';
import { MacroPanel } from './MacroPanel';
import {
  clampNumber,
  formatSignedSemitones,
  rawCutoffForEffective,
} from './faceplate-utils';
import {
  SYNTH_ANALOG_WAVEFORMS,
  SYNTH_BASIC_WAVEFORMS,
  SYNTH_CARRIER_WAVEFORMS,
  SYNTH_FILTER_TYPES,
  SYNTH_LFO_SYNC_DIVISIONS,
  SYNTH_LFO_WAVEFORMS,
  SYNTH_MOD_DESTINATIONS,
  SYNTH_MOD_SOURCES,
  SYNTH_OSC_MODES,
  SYNTH_VOICE_MODES,
  SYNTH_WAVETABLE_OPTIONS,
  formatBendRange,
  formatPan,
  formatRateHz,
  formatRatio,
  formatSignedPercent,
} from './synth-utils';

interface SynthFaceplateProps {
  track: SandboxTrackPreset;
  accentVar: string;
  themeKey?: string;
  engineId?: SoundEngineId;
}

const SAMPLE_LAYER_OPTIONS = BUILT_IN_SAMPLES.map(({ asset }) => ({
  value: asset.id,
  label: asset.name,
}));

function LfoShapePreview({
  waveform,
  phase,
  accentVar,
}: {
  waveform: SynthLfoConfig['waveform'];
  phase: number;
  accentVar: string;
}) {
  const points = Array.from({ length: 65 }, (_, index) => {
    const t = index / 64;
    const cycle = ((t * 2 + phase) % 1 + 1) % 1;
    let value: number;
    switch (waveform) {
      case 'sine':
        value = Math.sin(2 * Math.PI * cycle);
        break;
      case 'triangle':
        value = 2 * Math.abs(2 * (cycle - Math.floor(cycle + 0.5))) - 1;
        break;
      case 'sawtooth':
        value = 2 * (cycle - Math.floor(cycle + 0.5));
        break;
      case 'square':
        value = cycle < 0.5 ? 1 : -1;
        break;
      default: {
        const step = Math.floor(t * 8 + phase * 8);
        let seed = Math.imul(step + 17, 0x45d9f3b) >>> 0;
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        value = ((seed >>> 0) / 0xffffffff) * 2 - 1;
      }
    }
    return `${(t * 100).toFixed(1)},${(18 - value * 14).toFixed(1)}`;
  });
  return (
    <svg
      viewBox="0 0 100 36"
      preserveAspectRatio="none"
      className="h-9 w-full rounded-md border border-studio-border bg-studio-bg/70"
      aria-hidden="true"
    >
      <line
        x1="0"
        y1="18"
        x2="100"
        y2="18"
        stroke="var(--studio-border)"
        strokeWidth="0.4"
      />
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke={`var(${accentVar})`}
        strokeWidth="1.4"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

interface SynthEnvelopeSectionProps {
  kicker?: string;
  title: string;
  envelope: EnvelopeConfig;
  macros: SynthMacros;
  accentVar: string;
  themeKey?: string;
  ariaLabel: string;
  extraControls?: ReactNode;
  onChange: (next: Partial<EnvelopeConfig>) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
}

function SynthEnvelopeSection({
  kicker,
  title,
  envelope,
  macros,
  accentVar,
  themeKey,
  ariaLabel,
  extraControls,
  onChange,
  onEditStart,
  onEditEnd,
}: SynthEnvelopeSectionProps) {
  const attackScale = Math.max(0.2, 1.5 - macros.punch);
  const decayScale = 0.35 + macros.decay * 1.4;
  const effectiveAttackMs = envelope.attackMs * attackScale;
  const effectiveDecayMs = envelope.decayMs * decayScale;
  const effectiveReleaseMs = envelope.releaseMs * decayScale;

  return (
    <FaceplateSection
      kicker={kicker}
      title={title}
      accentVar={accentVar}
      bodyClassName="flex flex-col gap-2.5"
    >
      {extraControls}
      <RackEnvelopeCurve
        attackMs={effectiveAttackMs}
        decayMs={effectiveDecayMs}
        sustain={envelope.sustain}
        releaseMs={effectiveReleaseMs}
        accentVar={accentVar}
        themeKey={themeKey}
        height={72}
        ariaLabel={ariaLabel}
        onChange={(next) =>
          onChange({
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
          })
        }
        onEditStart={onEditStart}
        onEditEnd={onEditEnd}
      />
      <div className="flex items-start justify-around gap-1">
        <FaceplateFader
          label="Attack"
          value={envelope.attackMs}
          min={1}
          max={4000}
          step={5}
          defaultValue={SYNTH_ENVELOPE_DEFAULTS.attackMs}
          format={formatMs}
          curve="log"
          height={78}
          accentVar={accentVar}
          onChange={(attackMs) => onChange({ attackMs: Math.round(attackMs) })}
          onEditStart={onEditStart}
          onEditEnd={onEditEnd}
        />
        <FaceplateFader
          label="Decay"
          value={envelope.decayMs}
          min={1}
          max={6000}
          step={5}
          defaultValue={SYNTH_ENVELOPE_DEFAULTS.decayMs}
          format={formatMs}
          curve="log"
          height={78}
          accentVar={accentVar}
          onChange={(decayMs) => onChange({ decayMs: Math.round(decayMs) })}
          onEditStart={onEditStart}
          onEditEnd={onEditEnd}
        />
        <FaceplateFader
          label="Sustain"
          value={envelope.sustain}
          min={0}
          max={1}
          step={0.01}
          defaultValue={SYNTH_ENVELOPE_DEFAULTS.sustain}
          format={formatPercent}
          height={78}
          accentVar={accentVar}
          onChange={(sustain) => onChange({ sustain })}
          onEditStart={onEditStart}
          onEditEnd={onEditEnd}
        />
        <FaceplateFader
          label="Release"
          value={envelope.releaseMs}
          min={5}
          max={8000}
          step={5}
          defaultValue={SYNTH_ENVELOPE_DEFAULTS.releaseMs}
          format={formatMs}
          curve="log"
          height={78}
          accentVar={accentVar}
          onChange={(releaseMs) =>
            onChange({ releaseMs: Math.round(releaseMs) })
          }
          onEditStart={onEditStart}
          onEditEnd={onEditEnd}
        />
      </div>
    </FaceplateSection>
  );
}

function nextOscillatorId(oscillators: readonly SynthOscillatorConfig[]): string {
  const ids = new Set(oscillators.map((item) => item.id));
  let number = oscillators.length + 1;
  while (ids.has(`osc-${number}`)) number += 1;
  return `osc-${number}`;
}

function nextRouteId(routes: readonly SynthModRoute[]): string {
  const ids = new Set(routes.map((item) => item.id));
  let number = routes.length + 1;
  while (ids.has(`route-${number}`)) number += 1;
  return `route-${number}`;
}

function formatUnison(value: number): string {
  const voices = Math.round(value);
  return `${voices} ${voices === 1 ? 'voice' : 'voices'}`;
}

export function SynthFaceplate({
  track,
  accentVar,
  themeKey,
  engineId = 'synth',
}: SynthFaceplateProps) {
  const isPlaying = useStudioStore((state) => state.isPlaying);
  const updateTrackSynthPatch = useStudioStore(
    (state) => state.updateTrackSynthPatch,
  );
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);
  const [selectedOsc, setSelectedOsc] = useState(0);
  const [selectedFilter, setSelectedFilter] = useState(0);
  const [selectedLfo, setSelectedLfo] = useState(0);

  const patch = track.synthPatch;
  const oscillatorCount = patch?.oscillators.length ?? 0;

  useEffect(() => {
    if (oscillatorCount > 0 && selectedOsc >= oscillatorCount) {
      setSelectedOsc(oscillatorCount - 1);
    }
  }, [oscillatorCount, selectedOsc]);

  if (!patch) return null;

  const oscillators = patch.oscillators;
  const safeOscIndex = Math.max(0, Math.min(selectedOsc, oscillators.length - 1));
  const oscillator = oscillators[safeOscIndex]!;
  const safeFilterIndex = Math.max(
    0,
    Math.min(selectedFilter, patch.filters.length - 1),
  );
  const filter = patch.filters[safeFilterIndex]!;
  const safeLfoIndex = Math.max(0, Math.min(selectedLfo, patch.lfos.length - 1));
  const lfo = patch.lfos[safeLfoIndex]!;
  const cutoffMultiplier = 0.25 + patch.macros.cutoff * 2.5;
  const effectiveFilterCutoff = clampNumber(
    filter.cutoffHz * cutoffMultiplier,
    40,
    18000,
  );

  function updateOscillator(
    index: number,
    next: Partial<SynthOscillatorConfig>,
  ) {
    const nextOscillators = oscillators.map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...next } : item,
    );
    updateTrackSynthPatch(track.id, { oscillators: nextOscillators });
  }

  function changeOscillatorMode(index: number, mode: SynthOscillatorConfig['mode']) {
    const current = oscillators[index]!;
    updateOscillator(index, {
      mode,
      ...(mode === 'fm' && current.waveform === 'noise'
        ? { waveform: 'sine' as const }
        : {}),
    });
  }

  function setPitchEnvEnabled(index: number, enabled: boolean) {
    const nextOscillators = oscillators.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      if (enabled) {
        return {
          ...item,
          pitchEnv: item.pitchEnv ?? { startSemitones: 12, decayMs: 120 },
        };
      }
      const rest = { ...item };
      delete rest.pitchEnv;
      return rest;
    });
    updateTrackSynthPatch(track.id, { oscillators: nextOscillators });
  }

  function addOscillator() {
    if (oscillators.length >= 3) return;
    const nextOscillators: SynthOscillatorConfig[] = [
      ...oscillators,
      {
        id: nextOscillatorId(oscillators),
        enabled: true,
        mode: 'analog',
        waveform: 'sawtooth',
        wavetableId: 'warm-saw',
        wtPosition: 0.35,
        fm: { ratio: 2, index: 2, feedback: 0 },
        octaveOffset: 0,
        semitoneOffset: 0,
        detuneCents: 0,
        gain: 0.5,
        pan: 0,
        unisonVoices: 1,
        unisonSpread: 0.25,
      },
    ];
    updateTrackSynthPatch(track.id, { oscillators: nextOscillators });
    setSelectedOsc(nextOscillators.length - 1);
  }

  function removeOscillator() {
    if (oscillators.length <= 1) return;
    const nextOscillators = oscillators.filter(
      (_, index) => index !== safeOscIndex,
    );
    updateTrackSynthPatch(track.id, { oscillators: nextOscillators });
    setSelectedOsc(Math.max(0, safeOscIndex - 1));
  }

  function updateFilter(index: number, next: Partial<SynthFilterConfig>) {
    const nextFilters = patch!.filters.map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...next } : item,
    );
    updateTrackSynthPatch(track.id, { filters: nextFilters });
  }

  function updateLfo(index: number, next: Partial<SynthLfoConfig>) {
    const nextLfos = patch!.lfos.map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...next } : item,
    );
    updateTrackSynthPatch(track.id, { lfos: nextLfos });
  }

  function addModRoute() {
    if (patch!.modMatrix.length >= 16) return;
    const route: SynthModRoute = {
      id: nextRouteId(patch!.modMatrix),
      source: 'lfo1',
      destination: 'filter1Cutoff',
      amount: 0.5,
    };
    updateTrackSynthPatch(track.id, {
      modMatrix: [...patch!.modMatrix, route],
    });
  }

  function updateModRoute(id: string, next: Partial<SynthModRoute>) {
    updateTrackSynthPatch(track.id, {
      modMatrix: patch!.modMatrix.map((route) =>
        route.id === id ? { ...route, ...next } : route,
      ),
    });
  }

  function removeModRoute(id: string) {
    updateTrackSynthPatch(track.id, {
      modMatrix: patch!.modMatrix.filter((route) => route.id !== id),
    });
  }

  const waveOptions =
    oscillator.mode === 'fm'
      ? SYNTH_CARRIER_WAVEFORMS
      : SYNTH_ANALOG_WAVEFORMS;
  const selectedWavetable =
    SYNTH_WAVETABLES.find((table) => table.id === oscillator.wavetableId) ??
    SYNTH_WAVETABLES[0]!;

  return (
    <div
      className="rack-faceplate"
      style={{ ['--rack-accent' as string]: `var(${accentVar})` }}
    >
      <FaceplateHeader
        label={engineId === 'plucks' ? 'Pluck Synth' : 'VeloDeck Synth'}
        title={
          engineId === 'plucks'
            ? 'Polyvalent pluck synth · dual filter · mod matrix'
            : 'Polyvalent synth · dual filter · mod matrix'
        }
        signal={['OSC', 'FILTER', 'MOD', 'VOICE', 'FX']}
        accentVar={accentVar}
      />

      <FaceplateSection
        kicker="Source"
        title="Oscillators"
        accentVar={accentVar}
        meta={
          <div className="flex items-center gap-1">
            {oscillators.map((item, index) => {
              const active = index === safeOscIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  title={`${item.id}${item.enabled ? '' : ' (disabled)'}`}
                  onClick={() => setSelectedOsc(index)}
                  className={[
                    'relative min-h-11 rounded border px-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:min-h-7',
                    active
                      ? 'border-primary/60 bg-studio-bg text-studio-fg'
                      : 'border-studio-border bg-studio-bg/60 text-studio-muted hover:text-studio-fg',
                  ].join(' ')}
                  style={
                    active
                      ? {
                          borderColor: `color-mix(in oklch, var(${accentVar}) 48%, transparent)`,
                          backgroundColor: `color-mix(in oklch, var(${accentVar}) 14%, transparent)`,
                        }
                      : undefined
                  }
                >
                  {index + 1}
                  {!item.enabled && (
                    <span className="absolute right-0.5 top-0.5 size-1 rounded-full bg-studio-muted" />
                  )}
                </button>
              );
            })}
            <FaceplateButton
              onClick={addOscillator}
              disabled={oscillators.length >= 3}
              title="Add oscillator (max 3 + sub/noise)"
              ariaLabel="Add oscillator"
              accentVar={accentVar}
              className="min-h-11 px-1.5 lg:min-h-7"
            >
              <IconPlus className="size-3" aria-hidden="true" />
            </FaceplateButton>
            <FaceplateButton
              onClick={removeOscillator}
              disabled={oscillators.length <= 1}
              title="Remove selected oscillator"
              ariaLabel="Remove selected oscillator"
              accentVar={accentVar}
              className="min-h-11 px-1.5 hover:text-destructive lg:min-h-7"
            >
              <IconTrash className="size-3" aria-hidden="true" />
            </FaceplateButton>
          </div>
        }
        bodyClassName="flex flex-col gap-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FaceplateToggle
            label={oscillator.enabled ? 'On' : 'Off'}
            checked={oscillator.enabled}
            onChange={(enabled) =>
              updateOscillator(safeOscIndex, { enabled })
            }
            accentVar={accentVar}
            title="Enable or bypass this oscillator"
          />
          <FaceplateSegmented
            options={SYNTH_OSC_MODES}
            value={oscillator.mode}
            onChange={(mode) => changeOscillatorMode(safeOscIndex, mode)}
            accentVar={accentVar}
            ariaLabel="Oscillator mode"
            className="min-w-[170px] flex-1"
          />
          <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-studio-muted">
            OSC {safeOscIndex + 1} · {oscillator.mode}
          </span>
        </div>

        {oscillator.mode !== 'wavetable' && (
          <FaceplateSegmented
            options={waveOptions}
            value={
              waveOptions.some((option) => option.value === oscillator.waveform)
                ? oscillator.waveform
                : 'sine'
            }
            onChange={(waveform) =>
              updateOscillator(safeOscIndex, { waveform })
            }
            accentVar={accentVar}
            ariaLabel="Oscillator waveform"
            className="w-full"
          />
        )}

        {oscillator.mode === 'wavetable' && (
          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <FaceplateSelect
              label="Wavetable"
              options={SYNTH_WAVETABLE_OPTIONS}
              value={oscillator.wavetableId}
              onChange={(wavetableId) =>
                updateOscillator(safeOscIndex, { wavetableId })
              }
              accentVar={accentVar}
              ariaLabel="Wavetable"
            />
            <FaceplateKnob
              label="WT Pos"
              value={oscillator.wtPosition}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.35}
              format={formatPercent}
              size={46}
              accentVar={accentVar}
              ariaLabel="Wavetable position"
              onChange={(wtPosition) =>
                updateOscillator(safeOscIndex, { wtPosition })
              }
              onEditStart={beginEditHistory}
              onEditEnd={endEditHistory}
            />
          </div>
        )}
        {oscillator.mode === 'wavetable' && (
          <p className="text-[9px] leading-relaxed text-studio-muted">
            {selectedWavetable.name}: {selectedWavetable.description}
          </p>
        )}

        <RackSynthWaveform
          mode={oscillator.mode}
          waveform={oscillator.waveform}
          gain={oscillator.gain}
          fmRatio={oscillator.fm.ratio}
          fmIndex={oscillator.fm.index}
          wavetableId={oscillator.wavetableId}
          wtPosition={oscillator.wtPosition}
          playing={isPlaying}
          accentVar={accentVar}
          themeKey={themeKey}
          height={84}
          ariaLabel={`Oscillator ${safeOscIndex + 1} ${oscillator.mode} waveform display`}
        />

        {oscillator.mode === 'fm' && (
          <div className="flex items-start justify-around gap-2">
            <FaceplateKnob
              label="Ratio"
              value={oscillator.fm.ratio}
              min={0.25}
              max={16}
              step={0.01}
              defaultValue={2}
              format={formatRatio}
              curve="log"
              size={48}
              accentVar={accentVar}
              ariaLabel="FM ratio"
              onChange={(ratio) =>
                updateOscillator(safeOscIndex, {
                  fm: { ...oscillator.fm, ratio },
                })
              }
              onEditStart={beginEditHistory}
              onEditEnd={endEditHistory}
            />
            <FaceplateKnob
              label="Index"
              value={oscillator.fm.index}
              min={0}
              max={12}
              step={0.1}
              defaultValue={2}
              format={(value) => value.toFixed(1)}
              size={48}
              accentVar={accentVar}
              ariaLabel="FM index"
              onChange={(index) =>
                updateOscillator(safeOscIndex, {
                  fm: { ...oscillator.fm, index },
                })
              }
              onEditStart={beginEditHistory}
              onEditEnd={endEditHistory}
            />
            <FaceplateKnob
              label="Feedback"
              value={oscillator.fm.feedback}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0}
              format={formatPercent}
              size={48}
              accentVar={accentVar}
              ariaLabel="FM feedback"
              onChange={(feedback) =>
                updateOscillator(safeOscIndex, {
                  fm: { ...oscillator.fm, feedback },
                })
              }
              onEditStart={beginEditHistory}
              onEditEnd={endEditHistory}
            />
          </div>
        )}

        <div className="flex items-start justify-around gap-1.5">
          <FaceplateKnob
            label="Octave"
            value={oscillator.octaveOffset}
            min={-3}
            max={3}
            step={1}
            defaultValue={0}
            format={formatOctave}
            size={46}
            accentVar={accentVar}
            ariaLabel="Oscillator octave"
            onChange={(value) =>
              updateOscillator(safeOscIndex, { octaveOffset: Math.round(value) })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Semi"
            value={oscillator.semitoneOffset}
            min={-12}
            max={12}
            step={1}
            defaultValue={0}
            format={formatSignedSemitones}
            size={46}
            accentVar={accentVar}
            ariaLabel="Oscillator semitone offset"
            onChange={(value) =>
              updateOscillator(safeOscIndex, {
                semitoneOffset: Math.round(value),
              })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Detune"
            value={oscillator.detuneCents}
            min={-100}
            max={100}
            step={1}
            defaultValue={0}
            format={formatCents}
            size={46}
            accentVar={accentVar}
            ariaLabel="Oscillator detune cents"
            onChange={(value) =>
              updateOscillator(safeOscIndex, { detuneCents: Math.round(value) })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Level"
            value={oscillator.gain}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.8}
            format={formatPercent}
            size={46}
            accentVar={accentVar}
            ariaLabel="Oscillator level"
            onChange={(gain) => updateOscillator(safeOscIndex, { gain })}
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
        </div>

        <div className="flex items-start justify-around gap-1.5">
          <FaceplateKnob
            label="Pan"
            value={oscillator.pan}
            min={-1}
            max={1}
            step={0.01}
            defaultValue={0}
            format={formatPan}
            bipolar
            size={46}
            accentVar={accentVar}
            ariaLabel="Oscillator pan"
            onChange={(pan) => updateOscillator(safeOscIndex, { pan })}
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Unison"
            value={oscillator.unisonVoices}
            min={1}
            max={5}
            step={1}
            defaultValue={1}
            format={formatUnison}
            size={46}
            accentVar={accentVar}
            ariaLabel="Unison voices"
            onChange={(value) =>
              updateOscillator(safeOscIndex, {
                unisonVoices: Math.round(value),
              })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Spread"
            value={oscillator.unisonSpread}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.25}
            format={formatPercent}
            size={46}
            accentVar={accentVar}
            ariaLabel="Unison spread"
            onChange={(unisonSpread) =>
              updateOscillator(safeOscIndex, { unisonSpread })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <FaceplateToggle
            label="Pitch Env"
            checked={Boolean(oscillator.pitchEnv)}
            onChange={(checked) => setPitchEnvEnabled(safeOscIndex, checked)}
            accentVar={accentVar}
            title="Add a per-oscillator pitch envelope"
          />
          {oscillator.pitchEnv && (
            <>
              <FaceplateKnob
                label="Start"
                value={oscillator.pitchEnv.startSemitones}
                min={-48}
                max={48}
                step={1}
                defaultValue={12}
                format={formatSignedSemitones}
                size={42}
                accentVar={accentVar}
                ariaLabel="Pitch envelope start semitones"
                onChange={(startSemitones) =>
                  updateOscillator(safeOscIndex, {
                    pitchEnv: {
                      ...oscillator.pitchEnv!,
                      startSemitones: Math.round(startSemitones),
                    },
                  })
                }
                onEditStart={beginEditHistory}
                onEditEnd={endEditHistory}
              />
              <FaceplateKnob
                label="Decay"
                value={oscillator.pitchEnv.decayMs}
                min={1}
                max={2000}
                step={5}
                defaultValue={120}
                format={formatMs}
                curve="log"
                size={42}
                accentVar={accentVar}
                ariaLabel="Pitch envelope decay"
                onChange={(decayMs) =>
                  updateOscillator(safeOscIndex, {
                    pitchEnv: {
                      ...oscillator.pitchEnv!,
                      decayMs: Math.round(decayMs),
                    },
                  })
                }
                onEditStart={beginEditHistory}
                onEditEnd={endEditHistory}
              />
            </>
          )}
        </div>
      </FaceplateSection>

      <FaceplateSection
        kicker="Source"
        title="Sub & Noise"
        accentVar={accentVar}
        bodyClassName="flex flex-col gap-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FaceplateToggle
              label="Sub"
              checked={patch.sub.enabled}
              onChange={(enabled) =>
                updateTrackSynthPatch(track.id, { sub: { enabled } })
              }
              accentVar={accentVar}
              title="Enable sub oscillator"
            />
            <FaceplateSegmented
              options={SYNTH_BASIC_WAVEFORMS}
              value={patch.sub.waveform}
              onChange={(waveform) =>
                updateTrackSynthPatch(track.id, { sub: { waveform } })
              }
              accentVar={accentVar}
              ariaLabel="Sub oscillator waveform"
              className="w-[132px]"
              disabled={!patch.sub.enabled}
            />
            <FaceplateSegmented
              options={[
                { value: '-1', label: '-1 Oct' },
                { value: '-2', label: '-2 Oct' },
              ]}
              value={String(patch.sub.octave)}
              onChange={(value) =>
                updateTrackSynthPatch(track.id, {
                  sub: { octave: value === '-2' ? -2 : -1 },
                })
              }
              accentVar={accentVar}
              ariaLabel="Sub oscillator octave"
              className="w-[112px]"
              disabled={!patch.sub.enabled}
            />
          </div>
          <FaceplateKnob
            label="Sub Level"
            value={patch.sub.gain}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.3}
            format={formatPercent}
            size={44}
            disabled={!patch.sub.enabled}
            accentVar={accentVar}
            ariaLabel="Sub oscillator gain"
            onChange={(gain) =>
              updateTrackSynthPatch(track.id, { sub: { gain } })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-studio-border/40 pt-2">
          <FaceplateToggle
            label="Noise"
            checked={patch.noise.enabled}
            onChange={(enabled) =>
              updateTrackSynthPatch(track.id, { noise: { enabled } })
            }
            accentVar={accentVar}
            title="Enable noise generator"
          />
          <div className="flex items-start gap-2">
            <FaceplateKnob
              label="Noise Level"
              value={patch.noise.gain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.12}
              format={formatPercent}
              size={44}
              disabled={!patch.noise.enabled}
              accentVar={accentVar}
              ariaLabel="Noise gain"
              onChange={(gain) =>
                updateTrackSynthPatch(track.id, { noise: { gain } })
              }
              onEditStart={beginEditHistory}
              onEditEnd={endEditHistory}
            />
            <FaceplateKnob
              label="Colour"
              value={patch.noise.color}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.5}
              format={(value) => (value < 0.34 ? 'Dark' : value > 0.66 ? 'Bright' : 'Mid')}
              size={44}
              disabled={!patch.noise.enabled}
              accentVar={accentVar}
              ariaLabel="Noise colour"
              onChange={(color) =>
                updateTrackSynthPatch(track.id, { noise: { color } })
              }
              onEditStart={beginEditHistory}
              onEditEnd={endEditHistory}
            />
          </div>
        </div>
      </FaceplateSection>

      <FaceplateSection
        kicker="Hybrid"
        title="Sample Layer"
        accentVar={accentVar}
        bodyClassName="flex flex-col gap-2.5"
        meta={
          <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-studio-muted">
            {patch.sampleLayer?.enabled ? 'ACTIVE' : 'OFF'}
          </span>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FaceplateToggle
            label="Sample"
            checked={Boolean(patch.sampleLayer?.enabled)}
            onChange={(enabled) =>
              updateTrackSynthPatch(track.id, {
                sampleLayer: {
                  enabled,
                  sampleId:
                    patch.sampleLayer?.sampleId ?? 'public-bowed-cymbal',
                },
              })
            }
            accentVar={accentVar}
            title="Layer a recorded sample alongside the synth oscillators"
          />
          <FaceplateToggle
            label="Loop"
            checked={Boolean(patch.sampleLayer?.loop)}
            onChange={(loop) =>
              updateTrackSynthPatch(track.id, {
                sampleLayer: {
                  enabled: patch.sampleLayer?.enabled ?? false,
                  sampleId:
                    patch.sampleLayer?.sampleId ?? 'public-bowed-cymbal',
                  loop,
                },
              })
            }
            accentVar={accentVar}
            title="Loop the sample layer between its loop markers"
          />
        </div>
        <FaceplateSelect
          label="Source sample"
          options={SAMPLE_LAYER_OPTIONS}
          value={patch.sampleLayer?.sampleId ?? 'public-bowed-cymbal'}
          onChange={(sampleId) =>
            updateTrackSynthPatch(track.id, {
              sampleLayer: {
                enabled: patch.sampleLayer?.enabled ?? true,
                sampleId,
              },
            })
          }
          accentVar={accentVar}
          ariaLabel="Synth sample layer source"
        />
        <div className="flex flex-wrap items-center gap-2">
          <FaceplateKnob
            label="Layer Level"
            value={patch.sampleLayer?.gain ?? 0.3}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.3}
            format={formatPercent}
            size={44}
            disabled={!patch.sampleLayer?.enabled}
            accentVar={accentVar}
            ariaLabel="Synth sample layer gain"
            onChange={(gain) =>
              updateTrackSynthPatch(track.id, {
                sampleLayer: {
                  enabled: patch.sampleLayer?.enabled ?? false,
                  sampleId:
                    patch.sampleLayer?.sampleId ?? 'public-bowed-cymbal',
                  gain,
                },
              })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Tune"
            value={patch.sampleLayer?.tuneSemitones ?? 0}
            min={-24}
            max={24}
            step={1}
            defaultValue={0}
            format={formatSignedSemitones}
            bipolar
            size={44}
            disabled={!patch.sampleLayer?.enabled}
            accentVar={accentVar}
            ariaLabel="Synth sample layer tuning"
            onChange={(tuneSemitones) =>
              updateTrackSynthPatch(track.id, {
                sampleLayer: {
                  enabled: patch.sampleLayer?.enabled ?? false,
                  sampleId:
                    patch.sampleLayer?.sampleId ?? 'public-bowed-cymbal',
                  tuneSemitones: Math.round(tuneSemitones),
                },
              })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Pan"
            value={patch.sampleLayer?.pan ?? 0}
            min={-1}
            max={1}
            step={0.01}
            defaultValue={0}
            format={formatPan}
            bipolar
            size={44}
            disabled={!patch.sampleLayer?.enabled}
            accentVar={accentVar}
            ariaLabel="Synth sample layer pan"
            onChange={(pan) =>
              updateTrackSynthPatch(track.id, {
                sampleLayer: {
                  enabled: patch.sampleLayer?.enabled ?? false,
                  sampleId:
                    patch.sampleLayer?.sampleId ?? 'public-bowed-cymbal',
                  pan,
                },
              })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
        </div>
      </FaceplateSection>

      <FaceplateSection
        kicker="Tone"
        title="Filters"
        accentVar={accentVar}
        meta={
          <div className="flex items-center gap-1">
            {patch.filters.map((item, index) => {
              const active = index === safeFilterIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedFilter(index)}
                  className={[
                    'relative min-h-11 rounded border px-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:min-h-7',
                    active
                      ? 'border-primary/60 bg-studio-bg text-studio-fg'
                      : 'border-studio-border bg-studio-bg/60 text-studio-muted hover:text-studio-fg',
                  ].join(' ')}
                  style={
                    active
                      ? {
                          borderColor: `color-mix(in oklch, var(${accentVar}) 48%, transparent)`,
                          backgroundColor: `color-mix(in oklch, var(${accentVar}) 14%, transparent)`,
                        }
                      : undefined
                  }
                >
                  F{index + 1}
                  {!item.enabled && (
                    <span className="absolute right-0.5 top-0.5 size-1 rounded-full bg-studio-muted" />
                  )}
                </button>
              );
            })}
          </div>
        }
        bodyClassName="flex flex-col gap-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FaceplateToggle
            label={`Filter ${safeFilterIndex + 1} ${filter.enabled ? 'On' : 'Off'}`}
            checked={filter.enabled}
            onChange={(enabled) => updateFilter(safeFilterIndex, { enabled })}
            accentVar={accentVar}
            title="Enable or bypass this filter"
          />
          <FaceplateSegmented
            options={[
              { value: 'serial', label: 'Serial', title: 'Filter 1 into Filter 2' },
              { value: 'parallel', label: 'Parallel', title: 'Filter 1 and 2 in parallel' },
            ]}
            value={patch.filterRouting}
            onChange={(filterRouting) =>
              updateTrackSynthPatch(track.id, { filterRouting })
            }
            accentVar={accentVar}
            ariaLabel="Filter routing"
            className="w-[152px]"
          />
        </div>

        <RackFilterCurve
          mode={filter.type}
          cutoffHz={effectiveFilterCutoff}
          resonance={filter.resonance}
          accentVar={accentVar}
          themeKey={themeKey}
          height={76}
          ariaLabel={`Filter ${safeFilterIndex + 1} response curve. Drag to adjust cutoff and resonance.`}
          onChange={(next) =>
            updateFilter(safeFilterIndex, {
              cutoffHz: rawCutoffForEffective(
                next.cutoffHz,
                patch.macros.cutoff,
              ),
              resonance: next.resonance,
            })
          }
          onEditStart={beginEditHistory}
          onEditEnd={endEditHistory}
        />

        <FaceplateSegmented
          options={SYNTH_FILTER_TYPES}
          value={filter.type}
          onChange={(type) => updateFilter(safeFilterIndex, { type })}
          accentVar={accentVar}
          ariaLabel="Filter type"
          className="w-full"
        />

        <div className="flex items-start justify-around gap-1.5">
          <FaceplateKnob
            label="Cutoff"
            value={filter.cutoffHz}
            min={40}
            max={18000}
            step={10}
            defaultValue={SYNTH_FILTER_DEFAULTS.cutoffHz}
            format={formatHz}
            curve="log"
            size={48}
            accentVar={accentVar}
            ariaLabel="Filter cutoff"
            onChange={(cutoffHz) =>
              updateFilter(safeFilterIndex, { cutoffHz })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Resonance"
            value={filter.resonance}
            min={0.1}
            max={20}
            step={0.1}
            defaultValue={SYNTH_FILTER_DEFAULTS.resonance}
            format={(value) => value.toFixed(1)}
            size={48}
            accentVar={accentVar}
            ariaLabel="Filter resonance"
            onChange={(resonance) =>
              updateFilter(safeFilterIndex, { resonance })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Key Trk"
            value={filter.keyTrack}
            min={-1}
            max={1}
            step={0.01}
            defaultValue={0}
            format={formatSignedPercent}
            bipolar
            size={48}
            accentVar={accentVar}
            ariaLabel="Filter key tracking"
            onChange={(keyTrack) =>
              updateFilter(safeFilterIndex, { keyTrack })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Drive"
            value={filter.drive}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0}
            format={formatPercent}
            size={48}
            accentVar={accentVar}
            ariaLabel="Filter drive"
            onChange={(drive) => updateFilter(safeFilterIndex, { drive })}
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
        </div>
        {!filter.enabled && (
          <p className="text-[9px] text-studio-muted">
            Filter {safeFilterIndex + 1} is bypassed in the audio engine.
          </p>
        )}
      </FaceplateSection>

      <SynthEnvelopeSection
        kicker="Shape"
        title="Amp Envelope"
        envelope={patch.envelope}
        macros={patch.macros}
        accentVar={accentVar}
        themeKey={themeKey}
        ariaLabel="Synth amplitude envelope curve. Drag the handles to adjust attack, decay, sustain, and release."
        onChange={(next) =>
          updateTrackSynthPatch(track.id, { envelope: next })
        }
        onEditStart={beginEditHistory}
        onEditEnd={endEditHistory}
      />

      <SynthEnvelopeSection
        kicker="Mod"
        title="Filter Envelope"
        envelope={patch.modEnvelope}
        macros={patch.macros}
        accentVar={accentVar}
        themeKey={themeKey}
        ariaLabel="Filter modulation envelope curve. Drag the handles to adjust attack, decay, sustain, and release."
        extraControls={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[8px] font-semibold uppercase tracking-[0.08em] text-studio-muted">
                Target
              </span>
              <FaceplateSegmented
                options={[
                  { value: 'filter1', label: 'Filter 1' },
                  { value: 'filter2', label: 'Filter 2' },
                ]}
                value={patch.modEnvelope.destination}
                onChange={(destination) =>
                  updateTrackSynthPatch(track.id, {
                    modEnvelope: { destination },
                  })
                }
                accentVar={accentVar}
                ariaLabel="Filter envelope destination"
                className="w-[148px]"
              />
            </div>
            <FaceplateKnob
              label="Amount"
              value={patch.modEnvelope.amount}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.45}
              format={formatPercent}
              size={44}
              accentVar={accentVar}
              ariaLabel="Filter envelope amount"
              onChange={(amount) =>
                updateTrackSynthPatch(track.id, { modEnvelope: { amount } })
              }
              onEditStart={beginEditHistory}
              onEditEnd={endEditHistory}
            />
          </div>
        }
        onChange={(next) =>
          updateTrackSynthPatch(track.id, { modEnvelope: next })
        }
        onEditStart={beginEditHistory}
        onEditEnd={endEditHistory}
      />

      <FaceplateSection
        kicker="Modulation"
        title="LFOs"
        accentVar={accentVar}
        meta={
          <div className="flex items-center gap-1">
            {patch.lfos.map((item, index) => {
              const active = index === safeLfoIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedLfo(index)}
                  className={[
                    'min-h-11 rounded border px-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:min-h-7',
                    active
                      ? 'border-primary/60 bg-studio-bg text-studio-fg'
                      : 'border-studio-border bg-studio-bg/60 text-studio-muted hover:text-studio-fg',
                  ].join(' ')}
                  style={
                    active
                      ? {
                          borderColor: `color-mix(in oklch, var(${accentVar}) 48%, transparent)`,
                          backgroundColor: `color-mix(in oklch, var(${accentVar}) 14%, transparent)`,
                        }
                      : undefined
                  }
                >
                  LFO {index + 1}
                </button>
              );
            })}
          </div>
        }
        bodyClassName="flex flex-col gap-2.5"
      >
        <LfoShapePreview
          waveform={lfo.waveform}
          phase={lfo.phase}
          accentVar={accentVar}
        />
        <FaceplateSegmented
          options={SYNTH_LFO_WAVEFORMS}
          value={lfo.waveform}
          onChange={(waveform) => updateLfo(safeLfoIndex, { waveform })}
          accentVar={accentVar}
          ariaLabel="LFO waveform"
          className="w-full"
        />
        <div className="flex flex-wrap items-center gap-2">
          <FaceplateToggle
            label="Sync"
            checked={lfo.sync}
            onChange={(sync) => updateLfo(safeLfoIndex, { sync })}
            accentVar={accentVar}
            title="Sync LFO rate to project tempo"
          />
          <FaceplateToggle
            label="Retrigger"
            checked={lfo.retrigger}
            onChange={(retrigger) => updateLfo(safeLfoIndex, { retrigger })}
            accentVar={accentVar}
            title="Retrigger LFO phase on each note"
          />
        </div>
        {lfo.sync ? (
          <FaceplateSegmented
            options={SYNTH_LFO_SYNC_DIVISIONS}
            value={lfo.syncDivision}
            onChange={(syncDivision) =>
              updateLfo(safeLfoIndex, { syncDivision })
            }
            accentVar={accentVar}
            ariaLabel="LFO tempo division"
            className="w-full"
          />
        ) : null}
        <div className="flex items-start justify-around gap-2">
          {!lfo.sync && (
            <FaceplateKnob
              label="Rate"
              value={lfo.rateHz}
              min={0.05}
              max={20}
              step={0.01}
              defaultValue={safeLfoIndex === 0 ? 1 : 0.35}
              format={formatRateHz}
              curve="log"
              size={48}
              accentVar={accentVar}
              ariaLabel="LFO rate"
              onChange={(rateHz) => updateLfo(safeLfoIndex, { rateHz })}
              onEditStart={beginEditHistory}
              onEditEnd={endEditHistory}
            />
          )}
          <FaceplateKnob
            label="Amount"
            value={lfo.amount}
            min={0}
            max={1}
            step={0.01}
            defaultValue={safeLfoIndex === 0 ? 0.5 : 0.35}
            format={formatPercent}
            size={48}
            accentVar={accentVar}
            ariaLabel="LFO amount"
            onChange={(amount) => updateLfo(safeLfoIndex, { amount })}
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Phase"
            value={lfo.phase}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0}
            format={formatPercent}
            size={48}
            accentVar={accentVar}
            ariaLabel="LFO phase"
            onChange={(phase) => updateLfo(safeLfoIndex, { phase })}
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
        </div>
      </FaceplateSection>

      <FaceplateSection
        kicker="Modulation"
        title="Mod Matrix"
        accentVar={accentVar}
        meta={
          <FaceplateButton
            onClick={addModRoute}
            disabled={patch.modMatrix.length >= 16}
            accentVar={accentVar}
            title="Add modulation route"
            ariaLabel="Add modulation route"
            className="min-h-11 gap-1 px-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] lg:min-h-7"
          >
            <IconPlus className="size-3" aria-hidden="true" />
            Add
          </FaceplateButton>
        }
        bodyClassName="flex flex-col gap-2"
      >
        {patch.modMatrix.length === 0 ? (
          <p className="rounded-md border border-dashed border-studio-border/80 bg-studio-bg/30 px-2.5 py-3 text-[10px] leading-relaxed text-studio-muted">
            Route an LFO, envelope, velocity, keytrack or macro to any synth
            parameter. LFO amounts are scaled by the LFO panel amount.
          </p>
        ) : (
          patch.modMatrix.map((route) => (
            <div
              key={route.id}
              className="flex flex-col gap-1.5 rounded-md border border-studio-border/70 bg-studio-bg/40 p-2"
            >
              <div className="grid grid-cols-2 gap-1.5">
                <FaceplateSelect
                  options={SYNTH_MOD_SOURCES}
                  value={route.source}
                  onChange={(source) => updateModRoute(route.id, { source })}
                  accentVar={accentVar}
                  ariaLabel="Modulation source"
                />
                <FaceplateSelect
                  options={SYNTH_MOD_DESTINATIONS}
                  value={route.destination}
                  onChange={(destination) =>
                    updateModRoute(route.id, { destination })
                  }
                  accentVar={accentVar}
                  ariaLabel="Modulation destination"
                />
              </div>
              <div className="flex items-end gap-1.5">
                <FaceplateSlider
                  label="Amount"
                  value={route.amount}
                  min={-1}
                  max={1}
                  step={0.01}
                  defaultValue={0.5}
                  format={formatSignedPercent}
                  bipolar
                  accentVar={accentVar}
                  ariaLabel="Modulation route amount"
                  onChange={(amount) =>
                    updateModRoute(route.id, { amount })
                  }
                  onEditStart={beginEditHistory}
                  onEditEnd={endEditHistory}
                  className="min-w-0 flex-1"
                />
                <FaceplateButton
                  onClick={() => removeModRoute(route.id)}
                  accentVar={accentVar}
                  title="Remove modulation route"
                  ariaLabel="Remove modulation route"
                  className="min-h-11 w-11 shrink-0 px-0 hover:text-destructive lg:min-h-8 lg:w-8"
                >
                  <IconTrash className="size-3.5" aria-hidden="true" />
                </FaceplateButton>
              </div>
            </div>
          ))
        )}
      </FaceplateSection>

      <FaceplateSection
        kicker="Performance"
        title="Voice"
        accentVar={accentVar}
        bodyClassName="flex flex-col gap-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[8px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
            Voice Mode
          </span>
          <FaceplateSegmented
            options={SYNTH_VOICE_MODES}
            value={patch.voice.mode}
            onChange={(mode) =>
              updateTrackSynthPatch(track.id, { voice: { mode } })
            }
            accentVar={accentVar}
            ariaLabel="Voice mode"
            className="w-[196px]"
          />
        </div>
        <div className="flex items-start justify-around gap-2">
          <FaceplateKnob
            label="Voices"
            value={patch.voice.maxVoices}
            min={1}
            max={16}
            step={1}
            defaultValue={8}
            format={(value) => String(Math.round(value))}
            size={48}
            accentVar={accentVar}
            ariaLabel="Maximum polyphony"
            onChange={(value) =>
              updateTrackSynthPatch(track.id, {
                voice: { maxVoices: Math.round(value) },
              })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Glide"
            value={patch.voice.glideMs}
            min={0}
            max={2000}
            step={5}
            defaultValue={0}
            format={formatMs}
            size={48}
            accentVar={accentVar}
            ariaLabel="Mono glide time"
            onChange={(glideMs) =>
              updateTrackSynthPatch(track.id, {
                voice: { glideMs: Math.round(glideMs) },
              })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
          <FaceplateKnob
            label="Bend"
            value={patch.voice.pitchBendRange}
            min={0}
            max={24}
            step={1}
            defaultValue={2}
            format={formatBendRange}
            size={48}
            accentVar={accentVar}
            ariaLabel="Pitch bend range"
            onChange={(value) =>
              updateTrackSynthPatch(track.id, {
                voice: { pitchBendRange: Math.round(value) },
              })
            }
            onEditStart={beginEditHistory}
            onEditEnd={endEditHistory}
          />
        </div>
        <p className="text-[9px] leading-relaxed text-studio-muted">
          Mono and Legato glide between consecutive notes; polyphony caps
          voices deterministically in live and offline renders.
        </p>
      </FaceplateSection>

      <MacroPanel
        trackId={track.id}
        macros={patch.macros}
        engineId={engineId}
        accentVar={accentVar}
        kicker="Output"
        title="Macros"
      />
    </div>
  );
}
