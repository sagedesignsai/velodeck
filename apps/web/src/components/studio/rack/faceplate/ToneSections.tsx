'use client';

import type {
  EnvelopeConfig,
  FilterConfig,
  SynthMacros,
} from '@velodeck/shared';
import {
  FaceplateFader,
  FaceplateKnob,
  FaceplateSection,
  FaceplateSegmented,
  RackEnvelopeCurve,
  RackFilterCurve,
} from '@velodeck/studio-stage';
import {
  formatHz,
  formatMs,
  formatPercent,
  SYNTH_ENVELOPE_DEFAULTS,
  SYNTH_FILTER_DEFAULTS,
} from '../rack-controls';
import {
  clampNumber,
  FILTER_MODES,
  rawCutoffForEffective,
} from './faceplate-utils';

interface FilterSectionProps {
  filter: FilterConfig;
  macros: SynthMacros;
  accentVar: string;
  themeKey?: string;
  kicker?: string;
  title?: string;
  cutoffLabel?: string;
  resonanceLabel?: string;
  ariaLabel?: string;
  onFilterChange: (next: Partial<FilterConfig>) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
}

export function FilterSection({
  filter,
  macros,
  accentVar,
  themeKey,
  kicker = 'Tone',
  title = 'Filter',
  cutoffLabel = 'Cutoff',
  resonanceLabel = 'Resonance',
  ariaLabel = 'Filter response curve. Drag to adjust cutoff and resonance.',
  onFilterChange,
  onEditStart,
  onEditEnd,
}: FilterSectionProps) {
  const cutoffMultiplier = 0.25 + macros.cutoff * 2.5;
  const effectiveCutoff = clampNumber(filter.cutoffHz * cutoffMultiplier, 40, 18000);

  return (
    <FaceplateSection
      kicker={kicker}
      title={title}
      accentVar={accentVar}
      meta={
        <FaceplateSegmented
          options={FILTER_MODES}
          value={filter.type}
          onChange={(type) => onFilterChange({ type })}
          accentVar={accentVar}
          ariaLabel="Filter mode"
          className="w-[112px]"
        />
      }
      bodyClassName="flex flex-col gap-2.5"
    >
      <RackFilterCurve
        mode={filter.type}
        cutoffHz={effectiveCutoff}
        resonance={filter.resonance}
        accentVar={accentVar}
        themeKey={themeKey}
        height={76}
        ariaLabel={ariaLabel}
        onChange={(next) =>
          onFilterChange({
            cutoffHz: rawCutoffForEffective(next.cutoffHz, macros.cutoff),
            resonance: next.resonance,
          })
        }
        onEditStart={onEditStart}
        onEditEnd={onEditEnd}
      />
      <div className="flex items-start justify-around gap-2">
        <FaceplateKnob
          label={cutoffLabel}
          value={filter.cutoffHz}
          min={40}
          max={18000}
          step={10}
          defaultValue={SYNTH_FILTER_DEFAULTS.cutoffHz}
          format={formatHz}
          curve="log"
          size={50}
          accentVar={accentVar}
          onChange={(cutoffHz) => onFilterChange({ cutoffHz })}
          onEditStart={onEditStart}
          onEditEnd={onEditEnd}
        />
        <FaceplateKnob
          label={resonanceLabel}
          value={filter.resonance}
          min={0.1}
          max={20}
          step={0.1}
          defaultValue={SYNTH_FILTER_DEFAULTS.resonance}
          format={(value) => value.toFixed(1)}
          size={50}
          accentVar={accentVar}
          onChange={(resonance) => onFilterChange({ resonance })}
          onEditStart={onEditStart}
          onEditEnd={onEditEnd}
        />
      </div>
    </FaceplateSection>
  );
}

interface EnvelopeSectionProps {
  envelope: EnvelopeConfig;
  macros: SynthMacros;
  accentVar: string;
  themeKey?: string;
  kicker?: string;
  title?: string;
  controlStyle?: 'knobs' | 'faders';
  ariaLabel?: string;
  onEnvelopeChange: (next: Partial<EnvelopeConfig>) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
}

export function EnvelopeSection({
  envelope,
  macros,
  accentVar,
  themeKey,
  kicker = 'Shape',
  title = 'Amp Envelope',
  controlStyle = 'knobs',
  ariaLabel = 'Amplitude envelope curve. Drag the handles to adjust attack, decay, sustain, and release.',
  onEnvelopeChange,
  onEditStart,
  onEditEnd,
}: EnvelopeSectionProps) {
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
      <RackEnvelopeCurve
        attackMs={effectiveAttackMs}
        decayMs={effectiveDecayMs}
        sustain={envelope.sustain}
        releaseMs={effectiveReleaseMs}
        accentVar={accentVar}
        themeKey={themeKey}
        height={70}
        ariaLabel={ariaLabel}
        onChange={(next) =>
          onEnvelopeChange({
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
      {controlStyle === 'faders' ? (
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
            ariaLabel="Envelope attack"
            onChange={(attackMs) =>
              onEnvelopeChange({ attackMs: Math.round(attackMs) })
            }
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
            ariaLabel="Envelope decay"
            onChange={(decayMs) =>
              onEnvelopeChange({ decayMs: Math.round(decayMs) })
            }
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
            ariaLabel="Envelope sustain"
            onChange={(sustain) => onEnvelopeChange({ sustain })}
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
            ariaLabel="Envelope release"
            onChange={(releaseMs) =>
              onEnvelopeChange({ releaseMs: Math.round(releaseMs) })
            }
            onEditStart={onEditStart}
            onEditEnd={onEditEnd}
          />
        </div>
      ) : (
        <div className="flex items-start justify-between gap-0.5">
          <FaceplateKnob
            label="Attack"
            value={envelope.attackMs}
            min={1}
            max={4000}
            step={5}
            defaultValue={SYNTH_ENVELOPE_DEFAULTS.attackMs}
            format={formatMs}
            curve="log"
            size={44}
            accentVar={accentVar}
            onChange={(attackMs) =>
              onEnvelopeChange({ attackMs: Math.round(attackMs) })
            }
            onEditStart={onEditStart}
            onEditEnd={onEditEnd}
          />
          <FaceplateKnob
            label="Decay"
            value={envelope.decayMs}
            min={1}
            max={6000}
            step={5}
            defaultValue={SYNTH_ENVELOPE_DEFAULTS.decayMs}
            format={formatMs}
            curve="log"
            size={44}
            accentVar={accentVar}
            onChange={(decayMs) =>
              onEnvelopeChange({ decayMs: Math.round(decayMs) })
            }
            onEditStart={onEditStart}
            onEditEnd={onEditEnd}
          />
          <FaceplateKnob
            label="Sustain"
            value={envelope.sustain}
            min={0}
            max={1}
            step={0.01}
            defaultValue={SYNTH_ENVELOPE_DEFAULTS.sustain}
            format={formatPercent}
            size={44}
            accentVar={accentVar}
            onChange={(sustain) => onEnvelopeChange({ sustain })}
            onEditStart={onEditStart}
            onEditEnd={onEditEnd}
          />
          <FaceplateKnob
            label="Release"
            value={envelope.releaseMs}
            min={5}
            max={8000}
            step={5}
            defaultValue={SYNTH_ENVELOPE_DEFAULTS.releaseMs}
            format={formatMs}
            curve="log"
            size={44}
            accentVar={accentVar}
            onChange={(releaseMs) =>
              onEnvelopeChange({ releaseMs: Math.round(releaseMs) })
            }
            onEditStart={onEditStart}
            onEditEnd={onEditEnd}
          />
        </div>
      )}
    </FaceplateSection>
  );
}
