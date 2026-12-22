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

  return (
    <section aria-label="Tweaks and macros" className="flex flex-col gap-2">
      <div>
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
          {getSoundEngine(engineId ?? 'synth')?.shortName ?? 'Sound'} macros
        </h3>
        <p className="mt-1 text-[11px] leading-relaxed text-studio-muted">
          Macro controls scale the engine, envelope, and space around the base sound.
        </p>
      </div>
      <div className="rounded-md border border-studio-border bg-studio-elevated p-2">
        <RackKnobBank
          knobs={knobs}
          columns={3}
          accentVar={accentVar}
          themeKey={themeKey}
          onChange={(id, value) =>
            updateTrackMacros(trackId, { [id]: value } as Partial<SynthMacros>)
          }
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
      </div>
    </section>
  );
}
