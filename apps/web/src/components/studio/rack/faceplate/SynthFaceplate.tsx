'use client';

import { useEffect, useState } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import type { OscillatorConfig, SandboxTrackPreset, SoundEngineId } from '@velodeck/shared';
import {
  FaceplateButton,
  FaceplateKnob,
  FaceplateSection,
  FaceplateSegmented,
  RackWaveform,
} from '@velodeck/studio-stage';
import { useStudioStore } from '@/stores/use-studio-store';
import {
  formatCents,
  formatOctave,
  formatPercent,
  OSCILLATOR_WAVEFORMS,
} from '../rack-controls';
import { FaceplateHeader } from './FaceplateHeader';
import { MacroPanel } from './MacroPanel';
import { EnvelopeSection, FilterSection } from './ToneSections';

interface SynthFaceplateProps {
  track: SandboxTrackPreset;
  accentVar: string;
  themeKey?: string;
  engineId?: SoundEngineId;
}

export function SynthFaceplate({
  track,
  accentVar,
  themeKey,
  engineId = 'synth',
}: SynthFaceplateProps) {
  const isPlaying = useStudioStore((state) => state.isPlaying);
  const updateTrackSynthPatch = useStudioStore((state) => state.updateTrackSynthPatch);
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);
  const [selectedOsc, setSelectedOsc] = useState(0);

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

  function updateOscillator(next: Partial<OscillatorConfig>) {
    const nextOscillators = oscillators.map((item, index) =>
      index === safeOscIndex ? { ...item, ...next } : item,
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

  return (
    <div
      className="rack-faceplate"
      style={{ ['--rack-accent' as string]: `var(${accentVar})` }}
    >
      <FaceplateHeader
        label={engineId === 'plucks' ? 'Pluck Synth' : 'VeloDeck Synth'}
        title={
          engineId === 'plucks'
            ? 'Synth pluck voice · subtractive'
            : 'Subtractive synth voice'
        }
        signal={['OSC', 'FILTER', 'AMP', 'FX']}
        accentVar={accentVar}
      />

      <FaceplateSection
        kicker="Source"
        title="Oscillators"
        accentVar={accentVar}
        meta={
          <div className="flex items-center gap-1">
            {oscillators.map((_, index) => {
              const active = index === safeOscIndex;
              return (
                <button
                  key={index}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedOsc(index)}
                  className={[
                    'min-h-7 rounded border px-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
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
                  Osc {index + 1}
                </button>
              );
            })}
            <FaceplateButton
              onClick={addOscillator}
              disabled={oscillators.length >= 4}
              title="Add oscillator"
              ariaLabel="Add oscillator"
              className="min-h-7 px-1.5"
            >
              <IconPlus className="size-3" aria-hidden="true" />
            </FaceplateButton>
            <FaceplateButton
              onClick={removeOscillator}
              disabled={oscillators.length <= 1}
              title="Remove selected oscillator"
              ariaLabel="Remove selected oscillator"
              className="min-h-7 px-1.5 hover:text-destructive"
            >
              <IconTrash className="size-3" aria-hidden="true" />
            </FaceplateButton>
          </div>
        }
        bodyClassName="flex flex-col gap-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[8px] uppercase tracking-[0.16em] text-studio-muted">
            Osc {String(safeOscIndex + 1).padStart(2, '0')} · {oscillator.type}
          </span>
          <FaceplateSegmented
            options={OSCILLATOR_WAVEFORMS.map((waveform) => ({
              value: waveform.value,
              label: waveform.label,
              title: `${waveform.label} wave`,
            }))}
            value={oscillator.type}
            onChange={(type) => updateOscillator({ type })}
            accentVar={accentVar}
            ariaLabel="Oscillator waveform"
            className="w-[188px]"
          />
        </div>
        <RackWaveform
          type={oscillator.type}
          gain={oscillator.gain}
          detuneCents={oscillator.detuneCents}
          playing={isPlaying}
          accentVar={accentVar}
          themeKey={themeKey}
          height={88}
          ariaLabel={`Oscillator ${safeOscIndex + 1} ${oscillator.type} waveform`}
        />
        <div className="flex items-start justify-around gap-2">
          <FaceplateKnob
            label="Octave"
            value={oscillator.octaveOffset}
            min={-3}
            max={3}
            step={1}
            defaultValue={0}
            format={formatOctave}
            size={50}
            accentVar={accentVar}
            onChange={(value) => updateOscillator({ octaveOffset: Math.round(value) })}
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <FaceplateKnob
            label="Detune"
            value={oscillator.detuneCents}
            min={-100}
            max={100}
            step={1}
            defaultValue={0}
            format={formatCents}
            size={50}
            accentVar={accentVar}
            onChange={(value) => updateOscillator({ detuneCents: Math.round(value) })}
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <FaceplateKnob
            label="Gain"
            value={oscillator.gain}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.8}
            format={formatPercent}
            size={50}
            accentVar={accentVar}
            onChange={(value) => updateOscillator({ gain: value })}
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
        </div>
      </FaceplateSection>

      <FilterSection
        filter={patch.filter}
        macros={patch.macros}
        accentVar={accentVar}
        themeKey={themeKey}
        kicker="Tone"
        title="Filter"
        ariaLabel="Synth filter response curve. Drag to adjust cutoff and resonance."
        onFilterChange={(next) => updateTrackSynthPatch(track.id, { filter: next })}
        onEditStart={() => beginEditHistory()}
        onEditEnd={() => endEditHistory()}
      />

      <EnvelopeSection
        envelope={patch.envelope}
        macros={patch.macros}
        accentVar={accentVar}
        themeKey={themeKey}
        kicker="Shape"
        title="Amp Envelope"
        ariaLabel="Synth amplitude envelope curve. Drag the handles to adjust attack, decay, sustain, and release."
        onEnvelopeChange={(next) => updateTrackSynthPatch(track.id, { envelope: next })}
        onEditStart={() => beginEditHistory()}
        onEditEnd={() => endEditHistory()}
      />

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
