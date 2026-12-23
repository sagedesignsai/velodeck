'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconPlayerPlay } from '@tabler/icons-react';
import {
  BUILT_IN_SAMPLES,
  SOUND_ENGINE_PRESETS,
  resolveSamplerZones,
  type DrumKitPatch,
  type DrumPadConfig,
  type DrumVoiceType,
  type ResolvedSamplerZone,
  type SamplerPatch,
  type SandboxTrackPreset,
} from '@velodeck/shared';
import {
  FaceplateButton,
  FaceplateKnob,
  FaceplateSection,
  RackDecayCurve,
  RackSamplerWaveform,
} from '@velodeck/studio-stage';
import { cn } from '@velodeck/ui/lib/utils';
import { getSampleWaveform, loadSampleWaveform } from '@/lib/sampler-samples';
import { useStudioStore } from '@/stores/use-studio-store';
import {
  defaultPadPitch,
  effectivePadPitch,
  formatHz,
  formatMs,
  formatPercent,
} from '../rack-controls';
import { FaceplateHeader } from './FaceplateHeader';
import { MacroPanel } from './MacroPanel';
import { EnvelopeSection, FilterSection } from './ToneSections';
import { formatNoteName, formatSignedSemitones } from './faceplate-utils';

interface DrumFaceplateProps {
  track: SandboxTrackPreset;
  accentVar: string;
  themeKey?: string;
}

const DRUM_PACK_PRESETS = SOUND_ENGINE_PRESETS.filter(
  (preset) =>
    preset.engineId === 'drums_percussion' &&
    Boolean(preset.drumKit ?? preset.samplerPatch),
);

const PAD_TINTS: Record<DrumVoiceType, string> = {
  kick: 'oklch(0.72 0.18 55)',
  snare: 'oklch(0.72 0.18 25)',
  clap: 'oklch(0.72 0.16 345)',
  closedHat: 'oklch(0.78 0.14 195)',
  openHat: 'oklch(0.78 0.14 210)',
  perc: 'oklch(0.74 0.15 145)',
  logDrum: 'oklch(0.72 0.16 290)',
  tom: 'oklch(0.74 0.14 95)',
  rim: 'oklch(0.74 0.12 235)',
};

const SAMPLE_PAD_LABELS: Record<string, string> = {
  'drum-kick-amapiano': 'Kick',
  'drum-snare-tight': 'Snare',
  'drum-clap-club': 'Clap',
  'drum-hat-closed': 'C.Hat',
  'drum-hat-open': 'O.Hat',
  'perc-shaker-amapiano': 'Shaker',
  'perc-rim-click': 'Rim',
  'perc-log-drum': 'Log Drum',
  'perc-tom-low': 'Low Tom',
  'perc-conga-afro': 'Conga',
};

function sampleName(sampleId: string): string {
  return (
    BUILT_IN_SAMPLES.find((item) => item.asset.id === sampleId)?.asset.name ??
    sampleId
  );
}

function sampleCredit(sampleId: string): string {
  const asset = BUILT_IN_SAMPLES.find(
    (item) => item.asset.id === sampleId,
  )?.asset;
  if (!asset) return 'Uploaded sample. Keep its credit with the project.';
  const attribution = asset.attribution;
  return `${attribution.creditText ?? attribution.author} (${attribution.license})`;
}

function inferSampleVoice(sampleId: string): DrumVoiceType {
  const id = sampleId.toLowerCase();
  if (id.includes('kick')) return 'kick';
  if (id.includes('clap')) return 'clap';
  if (id.includes('snare')) return 'snare';
  if (id.includes('open') && id.includes('hat')) return 'openHat';
  if (id.includes('hat')) return 'closedHat';
  if (id.includes('log')) return 'logDrum';
  if (id.includes('tom')) return 'tom';
  if (id.includes('rim')) return 'rim';
  return 'perc';
}

function padLabelForSample(sampleId: string): string {
  const known = SAMPLE_PAD_LABELS[sampleId];
  if (known) return known;
  const name = sampleName(sampleId);
  return name.length > 12 ? `${name.slice(0, 11)}…` : name;
}

function useSampleWaveform(sampleId: string | undefined) {
  const [waveform, setWaveform] = useState<{
    peaks: number[];
    durationSec: number;
  } | null>(null);

  useEffect(() => {
    if (!sampleId) {
      setWaveform(null);
      return;
    }
    let cancelled = false;
    const cached = getSampleWaveform(sampleId);
    if (cached) {
      setWaveform(cached);
      return;
    }
    setWaveform(null);
    void loadSampleWaveform(sampleId).then((data) => {
      if (!cancelled) setWaveform(data);
    });
    return () => {
      cancelled = true;
    };
  }, [sampleId]);

  return waveform;
}

interface PadView {
  key: string;
  note: number;
  label: string;
  subtitle: string;
  voice: DrumVoiceType;
}

function padTint(voice: DrumVoiceType): string {
  return PAD_TINTS[voice] ?? PAD_TINTS.perc;
}

function DrumPadGrid({
  pads,
  selectedIndex,
  accentVar,
  onSelect,
}: {
  pads: PadView[];
  selectedIndex: number;
  accentVar: string;
  onSelect: (index: number) => void;
}) {
  return (
    <div
      className="grid grid-cols-4 gap-1.5"
      role="group"
      aria-label="Drum kit pads"
    >
      {pads.map((pad, index) => {
        const selected = index === selectedIndex;
        const tint = padTint(pad.voice);
        return (
          <button
            key={pad.key}
            type="button"
            aria-pressed={selected}
            aria-label={`${pad.label} pad, note ${pad.note}`}
            title={`${pad.label} · note ${pad.note}`}
            onClick={() => onSelect(index)}
            className="relative flex min-h-[50px] flex-col items-start justify-between overflow-hidden rounded-md border px-2 py-1.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
            style={{
              borderColor: selected
                ? `color-mix(in oklch, ${tint} 72%, transparent)`
                : `color-mix(in oklch, ${tint} 26%, var(--studio-border))`,
              backgroundColor: selected
                ? `color-mix(in oklch, ${tint} 20%, var(--studio-bg))`
                : `color-mix(in oklch, ${tint} 7%, var(--studio-bg))`,
              boxShadow: selected
                ? `inset 0 0 0 1px color-mix(in oklch, ${tint} 28%, transparent), 0 0 14px color-mix(in oklch, ${tint} 16%, transparent)`
                : undefined,
            }}
          >
            <span className="flex w-full items-center justify-between gap-1">
              <span className="truncate text-[10px] font-semibold leading-tight text-studio-fg">
                {pad.label}
              </span>
              <span className="shrink-0 font-mono text-[7px] tabular-nums text-studio-muted">
                {pad.note}
              </span>
            </span>
            <span className="flex w-full items-center justify-between gap-1">
              <span className="truncate text-[7px] font-semibold uppercase tracking-[0.1em] text-studio-muted">
                {pad.subtitle}
              </span>
              <span
                aria-hidden="true"
                className="size-1.5 shrink-0 rounded-full"
                style={{
                  backgroundColor: tint,
                  boxShadow: selected
                    ? `0 0 6px color-mix(in oklch, ${tint} 70%, transparent)`
                    : undefined,
                }}
              />
            </span>
            {selected && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[2px]"
                style={{ backgroundColor: `color-mix(in oklch, var(${accentVar}) 78%, transparent)` }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

function DrumPackSelector({
  track,
  accentVar,
}: {
  track: SandboxTrackPreset;
  accentVar: string;
}) {
  const applySoundPreset = useStudioStore((state) => state.applySoundPreset);
  const currentPresetId =
    track.drumKit?.presetId ?? track.samplerPatch?.presetId ?? null;

  return (
    <FaceplateSection
      kicker="Kit"
      title="Drum Packs"
      accentVar={accentVar}
      meta={
        <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-studio-muted">
          {DRUM_PACK_PRESETS.length} kits
        </span>
      }
      bodyClassName="flex flex-col gap-2"
    >
      <div className="flex gap-1 overflow-x-auto pb-0.5">
        {DRUM_PACK_PRESETS.map((preset) => {
          const active = preset.id === currentPresetId;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active}
              title={preset.description}
              onClick={() => applySoundPreset(track.id, preset)}
              className={cn(
                'min-h-8 shrink-0 rounded-md border px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.05em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:min-h-7',
                active
                  ? 'text-studio-fg'
                  : 'border-studio-border bg-studio-bg/50 text-studio-muted hover:text-studio-fg',
              )}
              style={
                active
                  ? {
                      borderColor: `color-mix(in oklch, var(${accentVar}) 48%, transparent)`,
                      backgroundColor: `color-mix(in oklch, var(${accentVar}) 14%, transparent)`,
                    }
                  : undefined
              }
            >
              {preset.name.replace(/ Kit$/, '')}
            </button>
          );
        })}
      </div>
    </FaceplateSection>
  );
}

function SynthDrumEditor({
  track,
  kit,
  selectedPad,
  accentVar,
  themeKey,
}: {
  track: SandboxTrackPreset;
  kit: DrumKitPatch;
  selectedPad: number;
  accentVar: string;
  themeKey?: string;
}) {
  const updateTrackDrumPad = useStudioStore(
    (state) => state.updateTrackDrumPad,
  );
  const auditionPad = useStudioStore((state) => state.auditionPad);
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

  const pad = kit.pads[selectedPad] ?? kit.pads[0];
  if (!pad) return null;
  const padIndex = Math.max(0, kit.pads.indexOf(pad));
  const effectiveDecay = pad.decayMs * (0.5 + kit.macros.decay);

  return (
    <FaceplateSection
      kicker="Pad"
      title={pad.label}
      accentVar={accentVar}
      meta={
        <div className="flex items-center gap-1">
          <span className="rounded-sm bg-studio-bg/70 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-studio-muted">
            {pad.voice} · {pad.midiNote}
          </span>
          <FaceplateButton
            onClick={() => auditionPad(track.id, pad.midiNote, 108)}
            title={`Audition ${pad.label}`}
            ariaLabel={`Audition ${pad.label}`}
            accentVar={accentVar}
            className="min-h-7 w-7 px-0"
          >
            <IconPlayerPlay className="size-3" aria-hidden="true" />
          </FaceplateButton>
        </div>
      }
      bodyClassName="flex flex-col gap-2.5"
    >
      <RackDecayCurve
        decayMs={effectiveDecay}
        tone={pad.tone}
        accentVar={accentVar}
        themeKey={themeKey}
        height={64}
        ariaLabel={`${pad.label} decay shape`}
      />
      <div className="flex items-start justify-around gap-2">
        <FaceplateKnob
          label="Tune"
          value={effectivePadPitch(pad)}
          min={30}
          max={8000}
          step={1}
          defaultValue={defaultPadPitch(pad.voice)}
          format={formatHz}
          curve="log"
          size={50}
          accentVar={accentVar}
          ariaLabel={`${pad.label} pitch`}
          onChange={(pitchHz) =>
            updateTrackDrumPad(track.id, padIndex, { pitchHz })
          }
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <FaceplateKnob
          label="Decay"
          value={pad.decayMs}
          min={15}
          max={1500}
          step={1}
          defaultValue={180}
          format={formatMs}
          size={50}
          accentVar={accentVar}
          ariaLabel={`${pad.label} decay`}
          onChange={(decayMs) =>
            updateTrackDrumPad(track.id, padIndex, {
              decayMs: Math.round(decayMs),
            })
          }
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <FaceplateKnob
          label="Tone"
          value={pad.tone}
          min={0}
          max={1}
          step={0.01}
          defaultValue={0.5}
          format={formatPercent}
          size={50}
          accentVar={accentVar}
          ariaLabel={`${pad.label} tone`}
          onChange={(tone) =>
            updateTrackDrumPad(track.id, padIndex, { tone })
          }
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
      </div>
      <p className="text-[9px] leading-relaxed text-studio-muted">
        Synth voice. The kit Decay macro scales the final tail.
      </p>
    </FaceplateSection>
  );
}

function SamplerDrumEditor({
  track,
  patch,
  zone,
  accentVar,
  themeKey,
}: {
  track: SandboxTrackPreset;
  patch: SamplerPatch;
  zone: ResolvedSamplerZone | undefined;
  accentVar: string;
  themeKey?: string;
}) {
  const isPlaying = useStudioStore((state) => state.isPlaying);
  const updateTrackSamplerZone = useStudioStore(
    (state) => state.updateTrackSamplerZone,
  );
  const updateTrackSamplerPatch = useStudioStore(
    (state) => state.updateTrackSamplerPatch,
  );
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);
  const waveform = useSampleWaveform(zone?.sampleId);

  const filterSection = (
    <FilterSection
      filter={patch.filter}
      macros={patch.macros}
      accentVar={accentVar}
      themeKey={themeKey}
      kicker="Kit Tone"
      title="Kit Filter"
      ariaLabel="Drum kit filter response curve. Drag to adjust cutoff and resonance."
      onFilterChange={(next) => updateTrackSamplerPatch(track.id, { filter: next })}
      onEditStart={() => beginEditHistory()}
      onEditEnd={() => endEditHistory()}
    />
  );

  const envelopeSection = (
    <EnvelopeSection
      envelope={patch.envelope}
      macros={patch.macros}
      accentVar={accentVar}
      themeKey={themeKey}
      kicker="Kit Shape"
      title="Kit Envelope"
      ariaLabel="Drum kit amplitude envelope curve. Drag the handles to adjust attack, decay, sustain, and release."
      onEnvelopeChange={(next) =>
        updateTrackSamplerPatch(track.id, { envelope: next })
      }
      onEditStart={() => beginEditHistory()}
      onEditEnd={() => endEditHistory()}
    />
  );

  if (!zone) {
    return (
      <>
        <p className="px-3 py-4 text-[10px] text-studio-muted">
          This drum kit has no pads mapped yet.
        </p>
        {filterSection}
        {envelopeSection}
      </>
    );
  }

  const loop = zone.loop ?? { enabled: false, startSec: 0 };
  const label = padLabelForSample(zone.sampleId);

  function updateZone(patchNext: Parameters<typeof updateTrackSamplerZone>[2]) {
    if (!zone) return;
    updateTrackSamplerZone(track.id, zone.id, patchNext);
  }

  function toggleLoop() {
    updateZone({
      loop: {
        enabled: !loop.enabled,
        startSec: loop.startSec ?? 0,
        ...(loop.endSec !== undefined ? { endSec: loop.endSec } : {}),
      },
    });
  }

  function changeLoop(range: { startSec?: number; endSec?: number }) {
    updateZone({
      loop: {
        enabled: loop.enabled,
        startSec: range.startSec ?? loop.startSec ?? 0,
        ...(range.endSec !== undefined
          ? { endSec: range.endSec }
          : loop.endSec !== undefined
            ? { endSec: loop.endSec }
            : {}),
      },
    });
  }

  return (
    <>
      <FaceplateSection
        kicker="Pad"
        title={label}
        accentVar={accentVar}
        meta={
          <span className="rounded-sm bg-studio-bg/70 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-studio-muted">
            sample · note {zone.keyRange.low}
          </span>
        }
        bodyClassName="flex flex-col gap-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[10px] text-studio-muted">
              {sampleName(zone.sampleId)}
            </p>
            <p
              className="truncate text-[8px] text-studio-muted/80"
              title={sampleCredit(zone.sampleId)}
            >
              {sampleCredit(zone.sampleId)}
            </p>
          </div>
          <FaceplateButton
            onClick={toggleLoop}
            active={loop.enabled}
            accentVar={accentVar}
            title="Loop this pad sample"
            ariaPressed={loop.enabled}
            className="min-h-8 shrink-0 px-2 text-[9px] uppercase tracking-[0.06em] lg:min-h-7"
          >
            Loop
          </FaceplateButton>
        </div>
        <RackSamplerWaveform
          peaks={waveform?.peaks ?? null}
          durationSec={waveform?.durationSec ?? Math.max(1, zone.startSec + 1)}
          startSec={zone.startSec}
          endSec={zone.endSec}
          loop={loop}
          playing={isPlaying}
          accentVar={accentVar}
          themeKey={themeKey}
          height={88}
          ariaLabel={`${label} waveform. Drag the markers to adjust start${loop.enabled ? ' and loop points' : ''}.`}
          onStartSecChange={(startSec) =>
            updateZone({
              startSec: Math.max(0, Math.min(120, startSec)),
            })
          }
          onLoopChange={changeLoop}
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <div className="flex items-start justify-around gap-2">
          <FaceplateKnob
            label="Tune"
            value={zone.tuneSemitones}
            min={-48}
            max={48}
            step={1}
            defaultValue={0}
            format={formatSignedSemitones}
            size={46}
            accentVar={accentVar}
            ariaLabel={`${label} tune semitones`}
            onChange={(tuneSemitones) =>
              updateZone({ tuneSemitones: Math.round(tuneSemitones) })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <FaceplateKnob
            label="Level"
            value={zone.gain}
            min={0}
            max={2}
            step={0.01}
            defaultValue={1}
            format={formatPercent}
            size={46}
            accentVar={accentVar}
            ariaLabel={`${label} level`}
            onChange={(gain) => updateZone({ gain })}
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
        </div>
      </FaceplateSection>
      {filterSection}
      {envelopeSection}
    </>
  );
}

export function DrumFaceplate({
  track,
  accentVar,
  themeKey,
}: DrumFaceplateProps) {
  const auditionPad = useStudioStore((state) => state.auditionPad);
  const [selectedPad, setSelectedPad] = useState(0);

  const kit = track.drumKit;
  const samplerPatch = track.samplerPatch;
  const zones = useMemo(
    () => (samplerPatch ? resolveSamplerZones(samplerPatch) : []),
    [samplerPatch],
  );

  const pads: PadView[] = useMemo(() => {
    if (kit) {
      return kit.pads.map((pad: DrumPadConfig, index) => ({
        key: `${pad.midiNote}-${index}`,
        note: pad.midiNote,
        label: pad.label,
        subtitle: pad.voice,
        voice: pad.voice,
      }));
    }
    return zones.map((zone) => {
      const voice = inferSampleVoice(zone.sampleId);
      return {
        key: zone.id,
        note: zone.keyRange.low,
        label: padLabelForSample(zone.sampleId),
        subtitle: formatNoteName(zone.rootNote),
        voice,
      };
    });
  }, [kit, zones]);

  useEffect(() => {
    if (pads.length === 0) {
      setSelectedPad(0);
      return;
    }
    if (selectedPad >= pads.length) setSelectedPad(pads.length - 1);
  }, [pads.length, selectedPad]);

  const safePadIndex = Math.max(0, Math.min(selectedPad, pads.length - 1));
  const selectedZone = zones[safePadIndex];
  const macros = kit?.macros ?? samplerPatch?.macros;

  const isSampleKit = Boolean(samplerPatch && !kit);
  const headerTitle = isSampleKit
    ? `${pads.length}-pad sample kit`
    : `${pads.length}-pad synth drum machine`;

  return (
    <div
      className="rack-faceplate"
      style={{ ['--rack-accent' as string]: `var(${accentVar})` }}
    >
      <FaceplateHeader
        label="Drum Machine"
        title={headerTitle}
        signal={['PACK', 'PADS', 'OUTPUT']}
        accentVar={accentVar}
      />

      <DrumPackSelector track={track} accentVar={accentVar} />

      <FaceplateSection
        kicker="Performance"
        title="Pads"
        accentVar={accentVar}
        meta={
          <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-studio-muted">
            tap to audition
          </span>
        }
      >
        {pads.length > 0 ? (
          <DrumPadGrid
            pads={pads}
            selectedIndex={safePadIndex}
            accentVar={accentVar}
            onSelect={(index) => {
              setSelectedPad(index);
              const pad = pads[index];
              if (pad) auditionPad(track.id, pad.note, 108);
            }}
          />
        ) : (
          <p className="text-[10px] text-studio-muted">No pads in this kit.</p>
        )}
      </FaceplateSection>

      {kit ? (
        <SynthDrumEditor
          track={track}
          kit={kit}
          selectedPad={safePadIndex}
          accentVar={accentVar}
          themeKey={themeKey}
        />
      ) : samplerPatch ? (
        <SamplerDrumEditor
          track={track}
          patch={samplerPatch}
          zone={selectedZone}
          accentVar={accentVar}
          themeKey={themeKey}
        />
      ) : null}

      {macros && (
        <MacroPanel
          trackId={track.id}
          macros={macros}
          engineId="drums_percussion"
          accentVar={accentVar}
          kicker="Kit"
          title="Macros"
        />
      )}
    </div>
  );
}
