'use client';

import {
  resolveSamplerZones,
  type SandboxTrackPreset,
  type SoundEngineId,
} from '@velodeck/shared';
import { FaceplateSection } from '@velodeck/studio-stage';
import { useStudioStore } from '@/stores/use-studio-store';
import { FaceplateHeader } from './FaceplateHeader';
import { MacroPanel } from './MacroPanel';
import { SamplerZoneEditor } from './SamplerZoneEditor';
import { EnvelopeSection, FilterSection } from './ToneSections';

interface KeysFaceplateProps {
  track: SandboxTrackPreset;
  accentVar: string;
  themeKey?: string;
  engineId?: SoundEngineId;
}

export function KeysFaceplate({
  track,
  accentVar,
  themeKey,
  engineId = 'piano_keys',
}: KeysFaceplateProps) {
  const updateTrackSamplerPatch = useStudioStore(
    (state) => state.updateTrackSamplerPatch,
  );
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

  const patch = track.samplerPatch;
  if (!patch) return null;
  const zones = resolveSamplerZones(patch);
  const sourceCount = new Set(zones.map((zone) => zone.sampleId)).size;
  const faceplateLabel = engineId === 'piano_keys' ? 'Keys Sampler' : 'Sample Instrument';

  return (
    <div
      className="rack-faceplate"
      style={{ ['--rack-accent' as string]: `var(${accentVar})` }}
    >
      <FaceplateHeader
        label={faceplateLabel}
        title={`${patch.patchName} · ${zones.length}-zone map`}
        signal={['ZONES', 'KEYS', 'FILTER', 'AMP', 'FX']}
        accentVar={accentVar}
      />

      <FaceplateSection
        kicker="Sample Map"
        title="Zone Editor"
        accentVar={accentVar}
        meta={
          <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-studio-muted">
            {zones.length} {zones.length === 1 ? 'zone' : 'zones'} · {sourceCount} src
          </span>
        }
      >
        <SamplerZoneEditor
          track={track}
          patch={patch}
          accentVar={accentVar}
          themeKey={themeKey}
          variant="keys"
        />
      </FaceplateSection>

      <FilterSection
        filter={patch.filter}
        macros={patch.macros}
        accentVar={accentVar}
        themeKey={themeKey}
        kicker="Tone"
        title="Instrument Filter"
        ariaLabel={`${faceplateLabel} filter response curve. Drag to adjust cutoff and resonance.`}
        onFilterChange={(next) => updateTrackSamplerPatch(track.id, { filter: next })}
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
        ariaLabel={`${faceplateLabel} amplitude envelope curve. Drag the handles to adjust attack, decay, sustain, and release.`}
        onEnvelopeChange={(next) => updateTrackSamplerPatch(track.id, { envelope: next })}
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
