'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { IconPlayerPlay, IconUpload } from '@tabler/icons-react';
import {
  BUILT_IN_SAMPLES,
  DEFAULT_DRUM_BUS,
  DRUM_PACK_PRESETS,
  type DrumBusConfig,
  type DrumKitPatch,
  type DrumPadConfig,
  type DrumSampleSource,
  type DrumSynthSource,
  type DrumVoiceType,
  type SampleAsset,
  type SandboxTrackPreset,
} from '@velodeck/shared';
import {
  FaceplateButton,
  FaceplateKnob,
  FaceplateSection,
  FaceplateSegmented,
  FaceplateSelect,
  FaceplateToggle,
  RackDecayCurve,
  RackSamplerWaveform,
} from '@velodeck/studio-stage';
import { cn } from '@velodeck/ui/lib/utils';
import { getAuthHeaders } from '@/lib/auth-client';
import { getSampleWaveform, loadSampleWaveform } from '@/lib/sampler-samples';
import { useStudioStore } from '@/stores/use-studio-store';
import { SampleUploadDialog } from '../../SampleUploadDialog';
import {
  DRUM_PAD_KEYS,
  padTint,
  padVoice,
  resolveSelectedDrumPadMidi,
} from '../../drum-pad-layout';
import { useDrumPlaybackFlash } from '../../use-drum-playback-flash';
import {
  defaultPadPitch,
  formatHz,
  formatMs,
  formatPercent,
} from '../rack-controls';
import { FaceplateHeader } from './FaceplateHeader';
import { MacroPanel } from './MacroPanel';
import { formatNoteName, formatSignedSemitones } from './faceplate-utils';

interface DrumFaceplateProps {
  track: SandboxTrackPreset;
  accentVar: string;
  themeKey?: string;
}

const DEFAULT_SAMPLE_FOR_VOICE: Record<DrumVoiceType, string> = {
  kick: 'drum-kick-amapiano',
  snare: 'drum-snare-tight',
  clap: 'drum-clap-club',
  closedHat: 'drum-hat-closed',
  openHat: 'drum-hat-open',
  perc: 'perc-conga-afro',
  logDrum: 'perc-log-drum',
  tom: 'perc-tom-low',
  rim: 'perc-rim-click',
};

const SOURCE_OPTIONS = [
  { value: 'synth', label: 'Synth', title: 'Synthesized drum voice' },
  { value: 'sample', label: 'Sample', title: 'One-shot sample pad' },
] as const;

function formatPan(value: number): string {
  if (Math.abs(value) < 0.005) return 'C';
  const amount = Math.round(Math.abs(value) * 100);
  return `${value < 0 ? 'L' : 'R'} ${amount}`;
}

function sampleAssetFromBuiltIn(sampleId: string): SampleAsset | undefined {
  return BUILT_IN_SAMPLES.find((item) => item.asset.id === sampleId)?.asset;
}

function sampleNameFor(
  sampleId: string,
  sampleAssets: readonly SampleAsset[],
): string {
  return (
    sampleAssets.find((item) => item.id === sampleId)?.name ??
    sampleAssetFromBuiltIn(sampleId)?.name ??
    sampleId
  );
}

function sampleCreditFor(
  sampleId: string,
  sampleAssets: readonly SampleAsset[],
): string {
  const asset =
    sampleAssets.find((item) => item.id === sampleId) ??
    sampleAssetFromBuiltIn(sampleId);
  if (!asset) return 'Uploaded sample. Keep its credit with the project.';
  const attribution = asset.attribution;
  return `${attribution.creditText ?? attribution.author} (${attribution.license})`;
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

function useSampleAssets() {
  const [assets, setAssets] = useState<SampleAsset[]>(() =>
    BUILT_IN_SAMPLES.map((item) => item.asset),
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch('/api/samples', {
          headers: { ...getAuthHeaders() },
        });
        if (!response.ok) return;
        const data = (await response.json()) as { samples?: SampleAsset[] };
        if (cancelled || !Array.isArray(data.samples)) return;
        setAssets((current) => {
          const byId = new Map(current.map((item) => [item.id, item]));
          for (const asset of data.samples!) byId.set(asset.id, asset);
          return [...byId.values()];
        });
      } catch {
        // Built-in one-shots remain available when the sample list cannot load.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const addAsset = (asset: SampleAsset) => {
    setAssets((current) =>
      current.some((item) => item.id === asset.id)
        ? current
        : [...current, asset],
    );
  };

  return { assets, addAsset };
}

interface PadView {
  pad: DrumPadConfig;
  middleNote: number;
  label: string;
  key: string;
  voice: DrumVoiceType;
  subtitle: string;
}

function DrumPadGrid({
  pads,
  selectedIndex,
  flashPulses,
  onSelect,
}: {
  pads: PadView[];
  selectedIndex: number;
  flashPulses: Readonly<Record<number, number>>;
  onSelect: (index: number) => void;
}) {
  const [manualPulses, setManualPulses] = useState<Record<number, number>>({});
  return (
    <div
      className="grid grid-cols-4 gap-1.5"
      role="group"
      aria-label="Drum kit pads"
    >
      {pads.map(({ pad, middleNote, label, key, voice, subtitle }, index) => {
        const selected = index === selectedIndex;
        const tint = padTint(voice);
        const pulse =
          (flashPulses[middleNote] ?? 0) + (manualPulses[middleNote] ?? 0);
        return (
          <button
            key={pad.id}
            type="button"
            aria-pressed={selected}
            aria-label={`${label} pad, key ${key}, note ${middleNote}, ${
              pad.source.kind === 'sample' ? 'sample' : voice
            }${pad.mute ? ', muted' : ''}${pad.solo ? ', solo' : ''}`}
            title={`${label} · key ${key} · note ${middleNote} · ${subtitle}${
              pad.mute ? ' · Muted' : ''
            }${pad.solo ? ' · Solo' : ''}`}
            onClick={() => {
              setManualPulses((current) => ({
                ...current,
                [middleNote]: (current[middleNote] ?? 0) + 1,
              }));
              onSelect(index);
            }}
            className={cn(
              'relative flex min-h-[54px] flex-col items-start justify-between overflow-hidden rounded-md border px-2 py-1.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
              !pad.enabled && 'opacity-40',
            )}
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
            {pulse > 0 && (
              <span
                key={pulse}
                aria-hidden="true"
                className="drum-pad-flash pointer-events-none absolute inset-0 rounded-md"
                style={{
                  backgroundColor: `color-mix(in oklch, ${tint} 48%, transparent)`,
                }}
              />
            )}
            <span className="relative flex w-full items-center justify-between gap-1">
              <span className="flex min-w-0 items-center gap-1">
                <span
                  className="shrink-0 rounded-sm bg-studio-bg/75 px-1 font-mono text-[7px] font-bold leading-[1.35]"
                  style={{ color: tint }}
                >
                  {key}
                </span>
                <span className="truncate text-[10px] font-semibold leading-tight text-studio-fg">
                  {label}
                </span>
              </span>
              <span className="shrink-0 font-mono text-[7px] tabular-nums text-studio-muted">
                {middleNote}
              </span>
            </span>
            <span className="relative flex w-full items-center justify-between gap-1">
              <span className="truncate text-[7px] font-semibold uppercase tracking-[0.1em] text-studio-muted">
                {subtitle}
              </span>
              <span className="flex shrink-0 items-center gap-0.5">
                {pad.mute && (
                  <span className="rounded-sm bg-studio-bg/80 px-1 font-mono text-[7px] font-bold text-studio-muted">
                    M
                  </span>
                )}
                {pad.solo && (
                  <span
                    className="rounded-sm px-1 font-mono text-[7px] font-bold text-studio-fg"
                    style={{
                      backgroundColor: `color-mix(in oklch, ${tint} 32%, var(--studio-bg))`,
                    }}
                  >
                    S
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full"
                  style={{
                    backgroundColor: tint,
                    boxShadow: selected
                      ? `0 0 6px color-mix(in oklch, ${tint} 70%, transparent)`
                      : undefined,
                  }}
                />
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function DrumPackSelector({
  track,
  kit,
  accentVar,
}: {
  track: SandboxTrackPreset;
  kit: DrumKitPatch;
  accentVar: string;
}) {
  const applySoundPreset = useStudioStore((state) => state.applySoundPreset);
  const activePack = DRUM_PACK_PRESETS.find(
    (pack) =>
      pack.id === kit.presetId ||
      (kit.packId !== 'custom' && pack.drumKit.packId === kit.packId),
  );

  return (
    <FaceplateSection
      kicker="Kit"
      title="Drum Packs"
      accentVar={accentVar}
      meta={
        <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-studio-muted">
          {DRUM_PACK_PRESETS.length} packs
        </span>
      }
      bodyClassName="flex flex-col gap-2"
    >
      <div className="grid grid-cols-5 gap-1">
        {DRUM_PACK_PRESETS.map((pack) => {
          const active = pack.id === activePack?.id;
          return (
            <button
              key={pack.id}
              type="button"
              aria-pressed={active}
              title={pack.description}
              onClick={() =>
                applySoundPreset(track.id, {
                  drumKit: structuredClone(pack.drumKit),
                })
              }
              className={cn(
                'min-h-11 truncate rounded-md border px-1 py-1 text-[8.5px] font-semibold uppercase tracking-[0.04em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:min-h-7',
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
              {pack.drumKit.packName}
            </button>
          );
        })}
      </div>
      <p className="truncate text-[8px] leading-relaxed text-studio-muted/85">
        {kit.packName} · {kit.kitName} · {kit.pads.length} pads · hybrid
        samples/synth
      </p>
    </FaceplateSection>
  );
}

function PadEditor({
  track,
  kit,
  pad,
  padIndex,
  accentVar,
  themeKey,
  sampleAssets,
  onSampleAdded,
}: {
  track: SandboxTrackPreset;
  kit: DrumKitPatch;
  pad: DrumPadConfig;
  padIndex: number;
  accentVar: string;
  themeKey?: string;
  sampleAssets: readonly SampleAsset[];
  onSampleAdded: (asset: SampleAsset) => void;
}) {
  const updateTrackDrumPad = useStudioStore(
    (state) => state.updateTrackDrumPad,
  );
  const auditionPad = useStudioStore((state) => state.auditionPad);
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);
  const isPlaying = useStudioStore((state) => state.isPlaying);
  const [uploadOpen, setUploadOpen] = useState(false);

  const sampleSource = pad.source.kind === 'sample' ? pad.source : null;
  const synthSource = pad.source.kind === 'synth' ? pad.source : null;
  const waveform = useSampleWaveform(sampleSource?.sampleId);
  const voice = padVoice(pad);
  const effectiveDecay = pad.source.decayMs * (0.5 + kit.macros.decay);

  function updatePad(patch: Parameters<typeof updateTrackDrumPad>[2]) {
    updateTrackDrumPad(track.id, padIndex, patch);
  }

  function switchSource(kind: 'synth' | 'sample') {
    if (kind === pad.source.kind) return;
    if (kind === 'sample') {
      updatePad({
        source: {
          kind: 'sample',
          sampleId: DEFAULT_SAMPLE_FOR_VOICE[voice],
          tuneSemitones: 0,
          decayMs: 500,
          tone: 0.5,
        },
      });
      return;
    }
    const fallbackPitch = defaultPadPitch(voice);
    updatePad({
      source: {
        kind: 'synth',
        voice,
        ...(voice === 'kick' ||
        voice === 'logDrum' ||
        voice === 'tom' ||
        voice === 'snare' ||
        voice === 'rim' ||
        voice === 'perc'
          ? { pitchHz: fallbackPitch }
          : {}),
        decayMs: 180,
        tone: 0.5,
      },
    });
  }

  function patchSynth(next: Partial<DrumSynthSource>) {
    if (!synthSource) return;
    updatePad({ source: { ...synthSource, ...next } });
  }

  function patchSample(next: Partial<DrumSampleSource>) {
    if (!sampleSource) return;
    updatePad({ source: { ...sampleSource, ...next } });
  }

  const sampleOptions = useMemo(() => {
    const options = sampleAssets.map((asset) => ({
      value: asset.id,
      label: asset.name,
    }));
    if (
      sampleSource &&
      !options.some((option) => option.value === sampleSource.sampleId)
    ) {
      options.unshift({
        value: sampleSource.sampleId,
        label: sampleSource.sampleId,
      });
    }
    return options;
  }, [sampleAssets, sampleSource]);

  const synthPitch = synthSource
    ? synthSource.pitchHz ?? defaultPadPitch(synthSource.voice)
    : defaultPadPitch('perc');

  return (
    <FaceplateSection
      kicker="Pad"
      title={pad.label}
      accentVar={accentVar}
      meta={
        <div className="flex items-center gap-1">
          <span className="rounded-sm bg-studio-bg/70 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-studio-muted">
            {pad.source.kind === 'sample' ? 'sample' : synthSource?.voice} ·{' '}
            {pad.midiNote}
          </span>
          <FaceplateButton
            onClick={() => auditionPad(track.id, pad.midiNote, 108)}
            title={`Audition ${pad.label}`}
            ariaLabel={`Audition ${pad.label}`}
            accentVar={accentVar}
            className="min-h-11 w-11 px-0 lg:min-h-7 lg:w-7"
          >
            <IconPlayerPlay className="size-3" aria-hidden="true" />
          </FaceplateButton>
        </div>
      }
      bodyClassName="flex flex-col gap-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <FaceplateSegmented
          options={SOURCE_OPTIONS}
          value={pad.source.kind}
          onChange={switchSource}
          accentVar={accentVar}
          ariaLabel="Pad source"
          className="w-[132px]"
        />
        <FaceplateToggle
          label="Enabled"
          checked={pad.enabled}
          onChange={(enabled) => updatePad({ enabled })}
          accentVar={accentVar}
          title="Enable or disable this pad in playback and audition"
        />
      </div>

      {sampleSource ? (
        <>
          <div className="flex items-end gap-1.5">
            <FaceplateSelect
              label="Sample"
              options={sampleOptions}
              value={sampleSource.sampleId}
              onChange={(sampleId) => patchSample({ sampleId })}
              accentVar={accentVar}
              ariaLabel={`${pad.label} sample`}
              className="min-w-0 flex-1"
            />
            <FaceplateButton
              onClick={() => setUploadOpen(true)}
              title="Upload a sample for this pad"
              accentVar={accentVar}
              className="min-h-11 shrink-0 gap-1 px-2 text-[9px] uppercase tracking-[0.05em] lg:min-h-7"
            >
              <IconUpload className="size-3" aria-hidden="true" />
              Upload
            </FaceplateButton>
          </div>
          <p
            className="truncate text-[8px] text-studio-muted/80"
            title={sampleCreditFor(sampleSource.sampleId, sampleAssets)}
          >
            {sampleNameFor(sampleSource.sampleId, sampleAssets)} ·{' '}
            {sampleCreditFor(sampleSource.sampleId, sampleAssets)}
          </p>
          <RackSamplerWaveform
            peaks={waveform?.peaks ?? null}
            durationSec={waveform?.durationSec ?? Math.max(0.25, effectiveDecay / 1000)}
            startSec={0}
            playing={isPlaying}
            accentVar={accentVar}
            themeKey={themeKey}
            height={82}
            ariaLabel={`${pad.label} one-shot waveform`}
          />
        </>
      ) : (
        <>
          <RackDecayCurve
            decayMs={effectiveDecay}
            tone={synthSource?.tone ?? 0.5}
            accentVar={accentVar}
            themeKey={themeKey}
            height={82}
            ariaLabel={`${pad.label} decay shape`}
          />
          <p className="text-[8px] leading-relaxed text-studio-muted/85">
            Synth voice · {synthSource?.voice}. The kit Decay macro scales the
            final tail and the Tune knob adjusts the voice pitch.
          </p>
        </>
      )}

      <div className="grid grid-cols-4 justify-items-center gap-x-1 gap-y-2">
        {sampleSource ? (
          <FaceplateKnob
            label="Tune"
            value={sampleSource.tuneSemitones}
            min={-48}
            max={48}
            step={1}
            defaultValue={0}
            format={formatSignedSemitones}
            size={44}
            accentVar={accentVar}
            ariaLabel={`${pad.label} tune semitones`}
            onChange={(tuneSemitones) =>
              patchSample({ tuneSemitones: Math.round(tuneSemitones) })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
        ) : (
          <FaceplateKnob
            label="Tune"
            value={synthPitch}
            min={30}
            max={8000}
            step={1}
            defaultValue={defaultPadPitch(voice)}
            format={formatHz}
            curve="log"
            size={44}
            accentVar={accentVar}
            ariaLabel={`${pad.label} pitch`}
            onChange={(pitchHz) => patchSynth({ pitchHz })}
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
        )}
        <FaceplateKnob
          label="Decay"
          value={pad.source.decayMs}
          min={15}
          max={1500}
          step={5}
          defaultValue={sampleSource ? 500 : 180}
          format={formatMs}
          curve="log"
          size={44}
          accentVar={accentVar}
          ariaLabel={`${pad.label} decay`}
          onChange={(decayMs) => {
            const value = Math.round(decayMs);
            if (pad.source.kind === 'sample') patchSample({ decayMs: value });
            else patchSynth({ decayMs: value });
          }}
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <FaceplateKnob
          label="Tone"
          value={pad.source.tone}
          min={0}
          max={1}
          step={0.01}
          defaultValue={0.5}
          format={formatPercent}
          size={44}
          accentVar={accentVar}
          ariaLabel={`${pad.label} tone`}
          onChange={(tone) => {
            if (pad.source.kind === 'sample') patchSample({ tone });
            else patchSynth({ tone });
          }}
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <FaceplateKnob
          label="Level"
          value={pad.level}
          min={0}
          max={2}
          step={0.01}
          defaultValue={1}
          format={formatPercent}
          size={44}
          accentVar={accentVar}
          ariaLabel={`${pad.label} level`}
          onChange={(level) => updatePad({ level })}
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <FaceplateKnob
          label="Pan"
          value={pad.pan}
          min={-1}
          max={1}
          step={0.01}
          defaultValue={0}
          format={formatPan}
          bipolar
          size={44}
          accentVar={accentVar}
          ariaLabel={`${pad.label} pan`}
          onChange={(pan) => updatePad({ pan })}
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <FaceplateKnob
          label="Send A"
          value={pad.sendA}
          min={0}
          max={1}
          step={0.01}
          defaultValue={0}
          format={formatPercent}
          size={44}
          accentVar={accentVar}
          ariaLabel={`${pad.label} send A`}
          onChange={(sendA) => updatePad({ sendA })}
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <FaceplateKnob
          label="Send B"
          value={pad.sendB}
          min={0}
          max={1}
          step={0.01}
          defaultValue={0}
          format={formatPercent}
          size={44}
          accentVar={accentVar}
          ariaLabel={`${pad.label} send B`}
          onChange={(sendB) => updatePad({ sendB })}
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
      </div>

      <div className="flex items-center gap-1.5">
        <FaceplateToggle
          label="Mute"
          checked={pad.mute}
          onChange={(mute) => updatePad({ mute })}
          accentVar={accentVar}
          title={`Mute ${pad.label}`}
        />
        <FaceplateToggle
          label="Solo"
          checked={pad.solo}
          onChange={(solo) => updatePad({ solo })}
          accentVar={accentVar}
          title={`Solo ${pad.label}`}
        />
      </div>

      <SampleUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={(_preset, asset) => {
          onSampleAdded(asset);
          if (pad.source.kind === 'sample') {
            patchSample({ sampleId: asset.id });
          } else {
            updatePad({
              source: {
                kind: 'sample',
                sampleId: asset.id,
                tuneSemitones: 0,
                decayMs: 500,
                tone: 0.5,
              },
            });
          }
        }}
      />
    </FaceplateSection>
  );
}

function MiniMixerRange({
  label,
  value,
  min,
  max,
  step,
  accentVar,
  ariaLabel,
  onEditStart,
  onEditEnd,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  accentVar: string;
  ariaLabel: string;
  onEditStart: () => void;
  onEditEnd: () => void;
  onChange: (value: number) => void;
}) {
  const activeRef = useRef(false);
  const start = () => {
    if (activeRef.current) return;
    activeRef.current = true;
    onEditStart();
  };
  const end = () => {
    if (!activeRef.current) return;
    activeRef.current = false;
    onEditEnd();
  };
  return (
    <input
      type="range"
      aria-label={ariaLabel}
      title={`${label}: ${Number(value.toFixed(2))}`}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ accentColor: `var(${accentVar})` }}
      onPointerDown={start}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={start}
      onKeyUp={end}
      onBlur={end}
      onChange={(event) => onChange(Number(event.currentTarget.value))}
      onDoubleClick={() => {
        if (min <= 0 && max >= 1) {
          onEditStart();
          onChange(min === -1 ? 0 : min === 0 && max === 2 ? 1 : 0);
          onEditEnd();
        }
      }}
      className="h-11 w-full min-w-0 cursor-ew-resize lg:h-4"
    />
  );
}

function DrumMixerRows({
  track,
  kit,
  selectedPad,
  accentVar,
  onSelect,
}: {
  track: SandboxTrackPreset;
  kit: DrumKitPatch;
  selectedPad: number;
  accentVar: string;
  onSelect: (index: number) => void;
}) {
  const updateTrackDrumPad = useStudioStore(
    (state) => state.updateTrackDrumPad,
  );
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

  return (
    <FaceplateSection
      kicker="Mixer"
      title="Pad Channels"
      accentVar={accentVar}
      meta={
        <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-studio-muted">
          {kit.pads.length} ch
        </span>
      }
      bodyClassName="flex flex-col gap-1"
    >
      <div className="grid grid-cols-[58px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_40px] items-center gap-1 px-1 font-mono text-[7px] uppercase tracking-[0.08em] text-studio-muted">
        <span>Pad</span>
        <span className="text-center">Lvl</span>
        <span className="text-center">Pan</span>
        <span className="text-center">A</span>
        <span className="text-center">B</span>
        <span className="text-center">M/S</span>
      </div>
      <div className="flex max-h-[264px] flex-col gap-0.5 overflow-y-auto pr-0.5">
        {kit.pads.map((pad, index) => {
          const selected = index === selectedPad;
          const tint = padTint(padVoice(pad));
          return (
            <div
              key={pad.id}
              className={cn(
                'grid grid-cols-[58px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_40px] items-center gap-1 rounded px-1 py-1',
                selected && 'bg-studio-bg/60',
              )}
              style={
                selected
                  ? {
                      boxShadow: `inset 2px 0 0 color-mix(in oklch, ${tint} 70%, transparent)`,
                    }
                  : undefined
              }
            >
              <button
                type="button"
                onClick={() => onSelect(index)}
                aria-pressed={selected}
                title={`${pad.label} · MIDI ${pad.midiNote}`}
                className={cn(
                  'flex min-w-0 items-center gap-1 text-left text-[9px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                  selected ? 'text-studio-fg' : 'text-studio-muted hover:text-studio-fg',
                  !pad.enabled && 'opacity-45',
                )}
              >
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: tint }}
                />
                <span className="truncate">{pad.label}</span>
              </button>
              <MiniMixerRange
                label={`${pad.label} level`}
                ariaLabel={`${pad.label} level`}
                value={pad.level}
                min={0}
                max={2}
                step={0.01}
                accentVar={accentVar}
                onEditStart={() => beginEditHistory()}
                onEditEnd={() => endEditHistory()}
                onChange={(level) =>
                  updateTrackDrumPad(track.id, index, { level })
                }
              />
              <MiniMixerRange
                label={`${pad.label} pan`}
                ariaLabel={`${pad.label} pan`}
                value={pad.pan}
                min={-1}
                max={1}
                step={0.01}
                accentVar={accentVar}
                onEditStart={() => beginEditHistory()}
                onEditEnd={() => endEditHistory()}
                onChange={(pan) =>
                  updateTrackDrumPad(track.id, index, { pan })
                }
              />
              <MiniMixerRange
                label={`${pad.label} send A`}
                ariaLabel={`${pad.label} send A`}
                value={pad.sendA}
                min={0}
                max={1}
                step={0.01}
                accentVar={accentVar}
                onEditStart={() => beginEditHistory()}
                onEditEnd={() => endEditHistory()}
                onChange={(sendA) =>
                  updateTrackDrumPad(track.id, index, { sendA })
                }
              />
              <MiniMixerRange
                label={`${pad.label} send B`}
                ariaLabel={`${pad.label} send B`}
                value={pad.sendB}
                min={0}
                max={1}
                step={0.01}
                accentVar={accentVar}
                onEditStart={() => beginEditHistory()}
                onEditEnd={() => endEditHistory()}
                onChange={(sendB) =>
                  updateTrackDrumPad(track.id, index, { sendB })
                }
              />
              <div className="flex items-center justify-center gap-0.5">
                <button
                  type="button"
                  aria-pressed={pad.mute}
                  aria-label={`${pad.mute ? 'Unmute' : 'Mute'} ${pad.label}`}
                  title={pad.mute ? 'Unmute pad' : 'Mute pad'}
                  onClick={() =>
                    updateTrackDrumPad(track.id, index, { mute: !pad.mute })
                  }
                  className={cn(
                    'grid size-4 place-items-center rounded-sm border font-mono text-[7px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                    pad.mute
                      ? 'border-studio-border bg-studio-elevated text-studio-fg'
                      : 'border-studio-border/70 text-studio-muted hover:text-studio-fg',
                  )}
                >
                  M
                </button>
                <button
                  type="button"
                  aria-pressed={pad.solo}
                  aria-label={`${pad.solo ? 'Unsolo' : 'Solo'} ${pad.label}`}
                  title={pad.solo ? 'Unsolo pad' : 'Solo pad'}
                  onClick={() =>
                    updateTrackDrumPad(track.id, index, { solo: !pad.solo })
                  }
                  className={cn(
                    'grid size-4 place-items-center rounded-sm border font-mono text-[7px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                    pad.solo
                      ? 'text-studio-fg'
                      : 'border-studio-border/70 text-studio-muted hover:text-studio-fg',
                  )}
                  style={
                    pad.solo
                      ? {
                          borderColor: `color-mix(in oklch, var(${accentVar}) 55%, transparent)`,
                          backgroundColor: `color-mix(in oklch, var(${accentVar}) 22%, transparent)`,
                        }
                      : undefined
                  }
                >
                  S
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </FaceplateSection>
  );
}

function DrumKitBusPanel({
  track,
  kit,
  accentVar,
}: {
  track: SandboxTrackPreset;
  kit: DrumKitPatch;
  accentVar: string;
}) {
  const updateTrackDrumBus = useStudioStore(
    (state) => state.updateTrackDrumBus,
  );
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

  const bus = kit.bus;
  const knob = (
    key: keyof typeof bus,
    label: string,
    min: number,
    max: number,
    step: number,
    defaultValue: number,
    format: (value: number) => string,
  ) => (
    <FaceplateKnob
      label={label}
      value={bus[key]}
      min={min}
      max={max}
      step={step}
      defaultValue={defaultValue}
      format={format}
      size={46}
      accentVar={accentVar}
      ariaLabel={`Kit ${label}`}
      onChange={(value) =>
        updateTrackDrumBus(track.id, {
          [key]: value,
        } as Partial<DrumBusConfig>)
      }
      onEditStart={() => beginEditHistory()}
      onEditEnd={() => endEditHistory()}
    />
  );

  return (
    <FaceplateSection
      kicker="Bus"
      title="Kit Bus"
      accentVar={accentVar}
      meta={
        <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-studio-muted">
          drive → tone → glue → room
        </span>
      }
      bodyClassName="flex flex-col gap-2.5"
    >
      <div className="grid grid-cols-4 justify-items-center gap-x-1 gap-y-2">
        {knob('drive', 'Drive', 0, 1, 0.01, DEFAULT_DRUM_BUS.drive, formatPercent)}
        {knob('tone', 'Tone', 0, 1, 0.01, DEFAULT_DRUM_BUS.tone, formatPercent)}
        {knob('glue', 'Glue', 0, 1, 0.01, DEFAULT_DRUM_BUS.glue, formatPercent)}
        {knob('room', 'Room', 0, 1, 0.01, DEFAULT_DRUM_BUS.room, formatPercent)}
        {knob('level', 'Level', 0, 1.5, 0.01, DEFAULT_DRUM_BUS.level, formatPercent)}
        {knob('sendA', 'Send A', 0, 1, 0.01, DEFAULT_DRUM_BUS.sendA, formatPercent)}
        {knob('sendB', 'Send B', 0, 1, 0.01, DEFAULT_DRUM_BUS.sendB, formatPercent)}
      </div>
      <p className="text-[8px] leading-relaxed text-studio-muted/85">
        Bus drive, tone, glue compression and room process every pad. Pad and
        bus send levels feed the global A/B return buses.
      </p>
    </FaceplateSection>
  );
}

export function DrumFaceplate({
  track,
  accentVar,
  themeKey,
}: DrumFaceplateProps) {
  const auditionPad = useStudioStore((state) => state.auditionPad);
  const applySoundPreset = useStudioStore((state) => state.applySoundPreset);
  const selectedDrumPadByTrack = useStudioStore(
    (state) => state.selectedDrumPadByTrack,
  );
  const selectDrumPad = useStudioStore((state) => state.selectDrumPad);
  const { assets: sampleAssets, addAsset } = useSampleAssets();
  const kit = track.drumKit;
  const storedSelectedMidi = selectedDrumPadByTrack[track.id];
  const flashPulses = useDrumPlaybackFlash(track);

  const pads = useMemo<PadView[]>(() => {
    if (!kit) return [];
    return kit.pads.map((pad, index) => {
      const voice = padVoice(pad);
      return {
        pad,
        middleNote: pad.midiNote,
        label: pad.label,
        key: DRUM_PAD_KEYS[index] ?? String(index + 1),
        voice,
        subtitle:
          pad.source.kind === 'sample'
            ? `wav · ${voice}`
            : `syn · ${pad.source.voice}`,
      };
    });
  }, [kit]);

  useEffect(() => {
    if (!kit || kit.pads.length === 0) return;
    if (
      storedSelectedMidi != null &&
      kit.pads.some((pad) => pad.midiNote === storedSelectedMidi)
    ) {
      return;
    }
    selectDrumPad(track.id, kit.pads[0]!.midiNote);
  }, [kit, selectDrumPad, storedSelectedMidi, track.id]);

  if (!kit) {
    const fallbackPack = DRUM_PACK_PRESETS[0]!;
    return (
      <div
        className="rack-faceplate"
        style={{ ['--rack-accent' as string]: `var(${accentVar})` }}
      >
        <FaceplateHeader
          label="Drum Machine"
          title="No drum pack loaded"
          signal={['PACK', 'PADS', 'BUS']}
          accentVar={accentVar}
        />
        <FaceplateSection
          kicker="Kit"
          title="Load a Drum Pack"
          accentVar={accentVar}
        >
          <p className="mb-2 text-[9px] leading-relaxed text-studio-muted">
            This track has no v3 drum kit yet. Load a complete genre pack to get
            a hybrid 16-pad kit, mixer and kit bus.
          </p>
          <FaceplateButton
            onClick={() =>
              applySoundPreset(track.id, {
                drumKit: structuredClone(fallbackPack.drumKit),
              })
            }
            accentVar={accentVar}
          >
            Load {fallbackPack.drumKit.packName} Pack
          </FaceplateButton>
        </FaceplateSection>
      </div>
    );
  }

  const selectedMidi = resolveSelectedDrumPadMidi(kit, storedSelectedMidi);
  const safePadIndex = Math.max(
    0,
    selectedMidi != null
      ? kit.pads.findIndex((pad) => pad.midiNote === selectedMidi)
      : 0,
  );
  const selectedPad = kit.pads[safePadIndex];

  return (
    <div
      className="rack-faceplate"
      style={{ ['--rack-accent' as string]: `var(${accentVar})` }}
    >
      <FaceplateHeader
        label="Drum Machine"
        title={`${kit.kitName} · ${kit.pads.length} pads · hybrid`}
        signal={['PACK', 'PADS', 'MIX', 'BUS']}
        accentVar={accentVar}
      />

      <DrumPackSelector track={track} kit={kit} accentVar={accentVar} />

      <FaceplateSection
        kicker="Performance"
        title="Pads"
        accentVar={accentVar}
        meta={
          <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-studio-muted">
            tap to play · {formatNoteName(selectedPad?.midiNote ?? 36)}
          </span>
        }
      >
        {pads.length > 0 ? (
          <DrumPadGrid
            pads={pads}
            selectedIndex={safePadIndex}
            flashPulses={flashPulses}
            onSelect={(index) => {
              const pad = pads[index];
              if (!pad) return;
              selectDrumPad(track.id, pad.middleNote);
              auditionPad(track.id, pad.middleNote, 108);
            }}
          />
        ) : (
          <p className="text-[10px] text-studio-muted">No pads in this kit.</p>
        )}
      </FaceplateSection>

      {selectedPad && (
        <PadEditor
          track={track}
          kit={kit}
          pad={selectedPad}
          padIndex={safePadIndex}
          accentVar={accentVar}
          themeKey={themeKey}
          sampleAssets={sampleAssets}
          onSampleAdded={addAsset}
        />
      )}

      <DrumMixerRows
        track={track}
        kit={kit}
        selectedPad={safePadIndex}
        accentVar={accentVar}
        onSelect={(index) => {
          const pad = kit.pads[index];
          if (pad) selectDrumPad(track.id, pad.midiNote);
        }}
      />

      <DrumKitBusPanel track={track} kit={kit} accentVar={accentVar} />

      <MacroPanel
        trackId={track.id}
        macros={kit.macros}
        engineId="drums_percussion"
        accentVar={accentVar}
        kicker="Kit"
        title="Macros"
      />
    </div>
  );
}
