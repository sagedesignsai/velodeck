'use client';

import {
  getSoundEngine,
  type SoundEngineId,
  type SynthMacros,
} from '@velodeck/shared';
import { FaceplateKnob, FaceplateSection } from '@velodeck/studio-stage';
import { useStudioStore } from '@/stores/use-studio-store';
import { formatPercent, MACRO_DEFAULTS } from '../rack-controls';

interface MacroPanelProps {
  trackId: string;
  macros: SynthMacros;
  engineId?: SoundEngineId;
  accentVar: string;
  kicker?: string;
  title?: string;
}

const MACRO_ORDER: Array<keyof SynthMacros> = [
  'cutoff',
  'punch',
  'decay',
  'drive',
  'space',
];

const FALLBACK_LABELS: Record<keyof SynthMacros, string> = {
  cutoff: 'Tone',
  punch: 'Punch',
  decay: 'Decay',
  drive: 'Drive',
  space: 'Space',
};

export function MacroPanel({
  trackId,
  macros,
  engineId,
  accentVar,
  kicker = 'Output',
  title = 'Macros',
}: MacroPanelProps) {
  const updateTrackMacros = useStudioStore((state) => state.updateTrackMacros);
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);
  const engine = getSoundEngine(engineId ?? 'synth');
  const definitions = engine?.macros ?? [];

  const macroKeys = MACRO_ORDER.filter((key) =>
    definitions.length > 0
      ? definitions.some((definition) => definition.key === key)
      : true,
  );
  const labelFor = (key: keyof SynthMacros) =>
    definitions.find((definition) => definition.key === key)?.label ??
    FALLBACK_LABELS[key];
  const hintFor = (key: keyof SynthMacros) =>
    definitions.find((definition) => definition.key === key)?.hint;

  const macrosAreDefault = macroKeys.every(
    (key) => Math.abs(macros[key] - MACRO_DEFAULTS[key]) < 0.005,
  );

  function resetMacros() {
    beginEditHistory();
    updateTrackMacros(trackId, { ...MACRO_DEFAULTS });
    endEditHistory();
  }

  return (
    <FaceplateSection
      kicker={kicker}
      title={title}
      accentVar={accentVar}
      meta={
        <button
          type="button"
          onClick={resetMacros}
          disabled={macrosAreDefault}
          title="Reset all macros"
          className="min-h-11 rounded px-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-studio-muted transition-colors hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:opacity-35 lg:min-h-7"
        >
          Reset
        </button>
      }
    >
      <div className="flex items-start justify-around gap-1">
        {macroKeys.map((key) => (
          <FaceplateKnob
            key={key}
            label={labelFor(key)}
            value={macros[key]}
            min={0}
            max={1}
            step={0.01}
            defaultValue={MACRO_DEFAULTS[key]}
            format={formatPercent}
            size={44}
            accentVar={accentVar}
            ariaLabel={`${labelFor(key)} macro`}
            onChange={(value) =>
              updateTrackMacros(trackId, { [key]: value } as Partial<SynthMacros>)
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
        ))}
      </div>
      <p className="truncate text-[8px] leading-relaxed text-studio-muted/80">
        {macroKeys
          .map((key) => hintFor(key))
          .filter(Boolean)
          .join(' · ')}
      </p>
    </FaceplateSection>
  );
}
