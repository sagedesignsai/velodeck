'use client';

import {
  getSoundEngine,
  type SynthMacros,
  type SoundEngineId,
} from '@velodeck/shared';
import { RackKnobBank, type RackKnobSpec } from '@velodeck/studio-stage';
import { useStudioStore } from '@/stores/use-studio-store';
import { formatPercent, MACRO_DEFAULTS } from './rack-controls';

interface RackTweaksPanelProps {
  trackId: string;
  macros: SynthMacros;
  accentVar: string;
  themeKey?: string;
  engineId?: SoundEngineId;
}

export function RackTweaksPanel({
  trackId,
  macros,
  accentVar,
  themeKey,
  engineId,
}: RackTweaksPanelProps) {
  const updateTrackMacros = useStudioStore((state) => state.updateTrackMacros);
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);
  const macroDefinitions = getSoundEngine(engineId ?? 'synth')?.macros;
  const macroLabel = (key: keyof SynthMacros, fallback: string) =>
    macroDefinitions?.find((item) => item.key === key)?.label ?? fallback;

  const knobs: RackKnobSpec[] = [
    {
      id: 'cutoff',
      label: macroLabel('cutoff', 'Cutoff'),
      value: macros.cutoff,
      min: 0,
      max: 1,
      step: 0.01,
      defaultValue: MACRO_DEFAULTS.cutoff,
      format: formatPercent,
    },
    {
      id: 'punch',
      label: macroLabel('punch', 'Punch'),
      value: macros.punch,
      min: 0,
      max: 1,
      step: 0.01,
      defaultValue: MACRO_DEFAULTS.punch,
      format: formatPercent,
    },
    {
      id: 'decay',
      label: macroLabel('decay', 'Decay'),
      value: macros.decay,
      min: 0,
      max: 1,
      step: 0.01,
      defaultValue: MACRO_DEFAULTS.decay,
      format: formatPercent,
    },
    {
      id: 'drive',
      label: macroLabel('drive', 'Drive'),
      value: macros.drive,
      min: 0,
      max: 1,
      step: 0.01,
      defaultValue: MACRO_DEFAULTS.drive,
      format: formatPercent,
    },
    {
      id: 'space',
      label: macroLabel('space', 'Space'),
      value: macros.space,
      min: 0,
      max: 1,
      step: 0.01,
      defaultValue: MACRO_DEFAULTS.space,
      format: formatPercent,
    },
  ];

  const macrosAreDefault = (Object.keys(MACRO_DEFAULTS) as Array<keyof SynthMacros>).every(
    (key) => Math.abs(macros[key] - MACRO_DEFAULTS[key]) < 0.005,
  );

  function resetMacros() {
    beginEditHistory();
    updateTrackMacros(trackId, { ...MACRO_DEFAULTS });
    endEditHistory();
  }

  return (
    <section
      aria-label="Track macros"
      className="flex flex-col border-b border-studio-border bg-studio-elevated/60 px-2 pb-1 pt-1.5"
    >
      <div className="flex items-center justify-between px-1">
        <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-studio-muted">
          Macros
        </span>
        <button
          type="button"
          onClick={resetMacros}
          disabled={macrosAreDefault}
          title="Reset all macros"
          className="min-h-8 rounded px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide text-studio-muted transition-colors hover:text-studio-fg disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:min-h-0 lg:px-1"
        >
          Reset
        </button>
      </div>
      <RackKnobBank
        knobs={knobs}
        columns={5}
        accentVar={accentVar}
        themeKey={themeKey}
        onChange={(id, value) =>
          updateTrackMacros(trackId, { [id]: value } as Partial<SynthMacros>)
        }
        onEditStart={() => beginEditHistory()}
        onEditEnd={() => endEditHistory()}
      />
    </section>
  );
}
