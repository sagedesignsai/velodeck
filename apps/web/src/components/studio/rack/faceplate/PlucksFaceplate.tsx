'use client';

import type { SandboxTrackPreset } from '@velodeck/shared';
import { FaceplateSection } from '@velodeck/studio-stage';
import { useStudioStore } from '@/stores/use-studio-store';
import { FaceplateHeader } from './FaceplateHeader';
import { MacroPanel } from './MacroPanel';
import { SamplerZoneEditor } from './SamplerZoneEditor';
import { EnvelopeSection, FilterSection } from './ToneSections';

interface PlucksFaceplateProps {
  track: SandboxTrackPreset;
  accentVar: string;
  themeKey?: string;
}

export function PlucksFaceplate({
  track,
  accentVar,
  themeKey,
}: PlucksFaceplateProps) {
  const updateTrackSamplerPatch = useStudioStore(
    (state) => state.updateTrackSamplerPatch,
  );
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

  const patch = track.samplerPatch;
  if (!patch) return null;

  return (
    <div
      className="rack-faceplate"
      style={{ ['--rack-accent' as string]: `var(${accentVar})` }}
    >
      <FaceplateHeader
        label="Pluck Voice"
        title="Sample pluck designer"
        signal={['WAVE', 'SHAPE', 'FILTER', 'OUT']}
        accentVar={accentVar}
      />

      <FaceplateSection
        kicker="Sample"
        title="Pluck Source & Zones"
        accentVar={accentVar}
      >
        <SamplerZoneEditor
          track={track}
          patch={patch}
          accentVar={accentVar}
          themeKey={themeKey}
          variant="plucks"
        />
      </FaceplateSection>

      <EnvelopeSection
        envelope={patch.envelope}
        macros={patch.macros}
        accentVar={accentVar}
        themeKey={themeKey}
        kicker="Pluck"
        title="Pluck Shape"
        ariaLabel="Pluck amplitude envelope curve. Drag the handles to adjust attack, decay, sustain, and release."
        onEnvelopeChange={(next) => updateTrackSamplerPatch(track.id, { envelope: next })}
        onEditStart={() => beginEditHistory()}
        onEditEnd={() => endEditHistory()}
      />

      <FilterSection
        filter={patch.filter}
        macros={patch.macros}
        accentVar={accentVar}
        themeKey={themeKey}
        kicker="Tone"
        title="Pluck Filter"
        ariaLabel="Pluck filter response curve. Drag to adjust cutoff and resonance."
        onFilterChange={(next) => updateTrackSamplerPatch(track.id, { filter: next })}
        onEditStart={() => beginEditHistory()}
        onEditEnd={() => endEditHistory()}
      />

      <MacroPanel
        trackId={track.id}
        macros={patch.macros}
        engineId="plucks"
        accentVar={accentVar}
        kicker="Output"
        title="Macros"
      />
    </div>
  );
}
