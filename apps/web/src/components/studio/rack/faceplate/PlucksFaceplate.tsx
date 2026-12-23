'use client';

import { resolveSamplerZones, type SandboxTrackPreset } from '@velodeck/shared';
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
  const zones = resolveSamplerZones(patch);

  return (
    <div
      className="rack-faceplate"
      style={{ ['--rack-accent' as string]: `var(${accentVar})` }}
    >
      <FaceplateHeader
        label="Pluck Sampler"
        title={`${patch.patchName} · ${zones.length}-zone pluck`}
        signal={['WAVE', 'SHAPE', 'TONE', 'OUT']}
        accentVar={accentVar}
      />

      <FaceplateSection
        kicker="Source"
        title="Pluck Wave & Zones"
        accentVar={accentVar}
        meta={
          <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-studio-muted">
            {zones.length} {zones.length === 1 ? 'zone' : 'zones'}
          </span>
        }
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
        title="Amp Shape"
        controlStyle="faders"
        ariaLabel="Pluck amplitude envelope curve. Drag the handles or faders to adjust attack, decay, sustain, and release."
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
        title="Tone & Damp"
        cutoffLabel="Tone"
        resonanceLabel="Reso"
        ariaLabel="Pluck tone and damp filter response curve. Drag to adjust cutoff and resonance; switch mode for high-pass damping."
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
