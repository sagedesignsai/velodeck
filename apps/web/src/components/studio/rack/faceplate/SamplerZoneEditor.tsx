'use client';

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { IconCopy, IconPlus, IconScissors, IconTrash, IconUpload } from '@tabler/icons-react';
import {
  BUILT_IN_SAMPLES,
  getSamplerPatchSampleIds,
  resolveSamplerZones,
  type ResolvedSamplerZone,
  type SampleAsset,
  type SamplerPatch,
  type SamplerZone,
  type SandboxTrackPreset,
} from '@velodeck/shared';
import {
  FaceplateButton,
  FaceplateKnob,
  FaceplateSelect,
  FaceplateToggle,
  RackSamplerWaveform,
} from '@velodeck/studio-stage';
import { cn } from '@velodeck/ui/lib/utils';
import { getAuthHeaders } from '@/lib/auth-client';
import { getSampleWaveform, loadSampleWaveform } from '@/lib/sampler-samples';
import { useStudioStore } from '@/stores/use-studio-store';
import { SampleUploadDialog } from '../../SampleUploadDialog';
import { formatMs, formatPercent } from '../rack-controls';
import { formatNoteName, formatSignedSemitones } from './faceplate-utils';

export interface SamplerZoneEditorProps {
  track: SandboxTrackPreset;
  patch: SamplerPatch;
  accentVar: string;
  themeKey?: string;
  variant?: 'keys' | 'plucks' | 'kit';
  className?: string;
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
        // Built-in samples remain available when the sample list cannot load.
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

function formatPan(value: number): string {
  if (Math.abs(value) < 0.005) return 'C';
  return `${value < 0 ? 'L' : 'R'} ${Math.round(Math.abs(value) * 100)}`;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundSec(value: number): number {
  return Number(value.toFixed(3));
}

function formatInputValue(value: number, integer: boolean): string {
  return integer ? String(Math.round(value)) : String(Number(value.toFixed(2)));
}

function NumInput({
  label,
  value,
  min,
  max,
  step = 1,
  integer = true,
  disabled = false,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
  disabled?: boolean;
  onCommit: (value: number) => void;
}) {
  const displayValue = formatInputValue(value, integer);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(displayValue);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!focused) setDraft(displayValue);
  }, [displayValue, focused]);

  function commit() {
    if (cancelledRef.current) {
      cancelledRef.current = false;
      setFocused(false);
      setDraft(displayValue);
      return;
    }
    const parsed = Number(draft);
    if (draft.trim() !== '' && Number.isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, parsed));
      onCommit(integer ? Math.round(clamped) : clamped);
    }
    setFocused(false);
    setDraft(displayValue);
  }

  return (
    <input
      type="number"
      aria-label={label}
      title={label}
      value={focused ? draft : displayValue}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onFocus={(event) => {
        setFocused(true);
        setDraft(displayValue);
        event.currentTarget.select();
      }}
      onChange={(event) => {
        const next = event.currentTarget.value;
        setDraft(next);
        const parsed = Number(next);
        if (next.trim() === '' || !Number.isFinite(parsed)) return;
        if (parsed >= min && parsed <= max) {
          onCommit(integer ? Math.round(parsed) : parsed);
        }
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          cancelledRef.current = true;
          event.currentTarget.blur();
        }
      }}
      className="h-11 w-full min-w-0 rounded border border-studio-border/70 bg-studio-bg/70 px-0.5 text-center font-mono text-[9px] tabular-nums text-studio-fg outline-none focus:border-primary/70 disabled:opacity-40 lg:h-6 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
  );
}

function findFreeKeyRange(
  zones: readonly ResolvedSamplerZone[],
): { low: number; high: number } | null {
  const used = new Uint8Array(128);
  for (const zone of zones) {
    for (let note = zone.keyRange.low; note <= zone.keyRange.high; note++) {
      used[note] = 1;
    }
  }
  const gaps: Array<{ low: number; high: number }> = [];
  let index = 0;
  while (index < 128) {
    if (used[index]) {
      index++;
      continue;
    }
    const start = index;
    while (index < 127 && !used[index + 1]) index++;
    const end = index;
    if (end - start + 1 >= 8) gaps.push({ low: start, high: end });
    index++;
  }
  if (gaps.length === 0) return null;
  const chosen = [...gaps].sort((left, right) => {
    const leftCenter = (left.low + left.high) / 2;
    const rightCenter = (right.low + right.high) / 2;
    return Math.abs(leftCenter - 60) - Math.abs(rightCenter - 60);
  })[0]!;
  const width = Math.min(24, chosen.high - chosen.low + 1);
  const low = clampNumber(
    Math.round(60 - width / 2),
    chosen.low,
    chosen.high - width + 1,
  );
  return { low, high: low + width - 1 };
}

interface ZoneIssue {
  message: string;
}

function validateZones(zones: readonly ResolvedSamplerZone[]): ZoneIssue[] {
  const issues: ZoneIssue[] = [];
  for (let left = 0; left < zones.length; left++) {
    const a = zones[left]!;
    if (a.endSec !== undefined && a.endSec <= a.startSec + 0.005) {
      issues.push({
        message: `Zone ${left + 1}: end must be after start.`,
      });
    }
    if (a.loop?.enabled) {
      const loopEnd = a.loop.endSec ?? a.endSec ?? 120;
      if (loopEnd <= a.loop.startSec + 0.005) {
        issues.push({
          message: `Zone ${left + 1}: loop out must be after loop in.`,
        });
      }
      if (a.loop.startSec < a.startSec - 0.001) {
        issues.push({
          message: `Zone ${left + 1}: loop starts before the sample start.`,
        });
      }
    }
    for (let right = left + 1; right < zones.length; right++) {
      const b = zones[right]!;
      const keyOverlap =
        a.keyRange.low <= b.keyRange.high && b.keyRange.low <= a.keyRange.high;
      const velocityOverlap =
        a.velocityRange.low <= b.velocityRange.high &&
        b.velocityRange.low <= a.velocityRange.high;
      if (keyOverlap && velocityOverlap) {
        const keyLow = Math.max(a.keyRange.low, b.keyRange.low);
        const keyHigh = Math.min(a.keyRange.high, b.keyRange.high);
        issues.push({
          message: `Zones ${left + 1} & ${right + 1} overlap on ${formatNoteName(keyLow)}–${formatNoteName(keyHigh)}; the first matching zone plays.`,
        });
      }
      if (issues.length >= 4) return issues;
    }
  }
  return issues.slice(0, 4);
}

function KeyboardRangeMap({
  zones,
  selectedZoneId,
  accentVar,
  onSelect,
  onRangeChange,
  onEditStart,
  onEditEnd,
}: {
  zones: ResolvedSamplerZone[];
  selectedZoneId: string | null;
  accentVar: string;
  onSelect: (zoneId: string) => void;
  onRangeChange: (
    zoneId: string,
    range: { low: number; high: number },
  ) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
}) {
  const accent = `var(${accentVar})`;
  const mapRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    zoneId: string;
    edge: 'low' | 'high';
    pointerId: number;
  } | null>(null);

  const { assignments, laneCount } = useMemo(() => {
    const laneEnds: number[] = [];
    const items: Array<{ zone: ResolvedSamplerZone; lane: number }> = [];
    for (const zone of zones) {
      let lane = laneEnds.findIndex((end) => zone.keyRange.low > end + 1);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(zone.keyRange.high);
      } else {
        laneEnds[lane] = zone.keyRange.high;
      }
      items.push({ zone, lane });
    }
    return { assignments: items, laneCount: Math.max(1, laneEnds.length) };
  }, [zones]);

  function noteAtClientX(clientX: number): number {
    const rect = mapRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 60;
    return clampNumber(
      Math.round(((clientX - rect.left) / rect.width) * 127),
      0,
      127,
    );
  }

  function beginEdgeDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    zone: ResolvedSamplerZone,
    edge: 'low' | 'high',
  ) {
    event.preventDefault();
    event.stopPropagation();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic events may not support pointer capture.
    }
    dragRef.current = { zoneId: zone.id, edge, pointerId: event.pointerId };
    onEditStart();
  }

  function moveEdgeDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const zone = zones.find((item) => item.id === drag.zoneId);
    if (!zone) return;
    const note = noteAtClientX(event.clientX);
    if (drag.edge === 'low') {
      const low = Math.min(note, zone.keyRange.high);
      if (low !== zone.keyRange.low) {
        onRangeChange(zone.id, { low, high: zone.keyRange.high });
      }
    } else {
      const high = Math.max(note, zone.keyRange.low);
      if (high !== zone.keyRange.high) {
        onRangeChange(zone.id, { low: zone.keyRange.low, high });
      }
    }
  }

  function finishEdgeDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore when capture was not set.
    }
    onEditEnd();
  }

  function nudgeRange(
    zone: ResolvedSamplerZone,
    edge: 'low' | 'high',
    delta: number,
  ) {
    onEditStart();
    if (edge === 'low') {
      onRangeChange(zone.id, {
        low: clampNumber(zone.keyRange.low + delta, 0, zone.keyRange.high),
        high: zone.keyRange.high,
      });
    } else {
      onRangeChange(zone.id, {
        low: zone.keyRange.low,
        high: clampNumber(zone.keyRange.high + delta, zone.keyRange.low, 127),
      });
    }
    onEditEnd();
  }

  const height = Math.max(46, 12 + laneCount * 15 + 16);

  return (
    <div
      ref={mapRef}
      className="relative select-none overflow-hidden rounded-md border border-studio-border bg-studio-bg/70"
      style={{ height }}
      role="group"
      aria-label="Keyboard range map. Drag zone edges to resize key ranges."
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--studio-border) 1px, transparent 1px)',
          backgroundSize: '9.375% 100%',
        }}
      />
      {assignments.map(({ zone, lane }) => {
        const left = (zone.keyRange.low / 128) * 100;
        const width = ((zone.keyRange.high - zone.keyRange.low + 1) / 128) * 100;
        const selected = zone.id === selectedZoneId;
        const top = 7 + lane * 15;
        return (
          <div
            key={zone.id}
            className="absolute"
            style={{
              left: `${left}%`,
              width: `${Math.max(1.2, width)}%`,
              top,
              height: 11,
            }}
          >
            <button
              type="button"
              aria-pressed={selected}
              title={`${zone.id}: ${formatNoteName(zone.keyRange.low)}–${formatNoteName(zone.keyRange.high)}`}
              onClick={() => onSelect(zone.id)}
              className="absolute inset-x-[4px] inset-y-0 rounded-[2px] border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
              style={{
                borderColor: `color-mix(in oklch, ${accent} ${selected ? 80 : 40}%, transparent)`,
                backgroundColor: `color-mix(in oklch, ${accent} ${selected ? 62 : 24}%, transparent)`,
                boxShadow: selected
                  ? `0 0 6px color-mix(in oklch, ${accent} 40%, transparent)`
                  : undefined,
              }}
            />
            {(['low', 'high'] as const).map((edge) => (
              <button
                key={edge}
                type="button"
                aria-label={`Resize ${zone.id} ${edge === 'low' ? 'low' : 'high'} key ${formatNoteName(edge === 'low' ? zone.keyRange.low : zone.keyRange.high)}`}
                title={`Drag ${edge === 'low' ? 'low' : 'high'} key; arrow keys nudge`}
                onPointerDown={(event) => beginEdgeDrag(event, zone, edge)}
                onPointerMove={moveEdgeDrag}
                onPointerUp={finishEdgeDrag}
                onPointerCancel={finishEdgeDrag}
                onLostPointerCapture={finishEdgeDrag}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
                    return;
                  }
                  event.preventDefault();
                  event.stopPropagation();
                  nudgeRange(zone, edge, event.key === 'ArrowLeft' ? -1 : 1);
                }}
                className={cn(
                  'absolute inset-y-0 z-10 w-[7px] cursor-ew-resize touch-none rounded-[2px] border-0 bg-transparent p-0 before:absolute before:-inset-x-2 before:inset-y-0 before:content-[\'\'] focus-visible:bg-primary/50 focus-visible:outline-none',
                  edge === 'low' ? 'left-0' : 'right-0',
                )}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-[2px] left-1/2 w-[2px] -translate-x-1/2 rounded-full"
                  style={{
                    backgroundColor: selected ? accent : `color-mix(in oklch, ${accent} 55%, transparent)`,
                  }}
                />
              </button>
            ))}
          </div>
        );
      })}
      {[24, 36, 48, 60, 72, 84, 96, 108].map((note) => (
        <span
          key={note}
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0.5 -translate-x-1/2 font-mono text-[7px] text-studio-muted/80"
          style={{ left: `${(note / 128) * 100}%` }}
        >
          {formatNoteName(note)}
        </span>
      ))}
    </div>
  );
}

function ZoneWaveform({
  zone,
  sampleAssets,
  accentVar,
  themeKey,
  height,
  playing,
  onChangeStart,
  onChangeEnd,
  onChangeLoop,
  onLoopToggle,
  onEditStart,
  onEditEnd,
  onKeyTrackToggle,
  onReverseToggle,
  onGranularToggle,
}: {
  zone: ResolvedSamplerZone;
  sampleAssets: readonly SampleAsset[];
  accentVar: string;
  themeKey?: string;
  height: number;
  playing: boolean;
  onChangeStart: (sec: number) => void;
  onChangeEnd: (sec: number) => void;
  onChangeLoop: (range: { startSec?: number; endSec?: number }) => void;
  onLoopToggle: () => void;
  onEditStart: () => void;
  onEditEnd: () => void;
  onKeyTrackToggle: () => void;
  onReverseToggle: () => void;
  onGranularToggle: () => void;
}) {
  const waveform = useSampleWaveform(zone.sampleId);
  const asset =
    sampleAssets.find((item) => item.id === zone.sampleId) ??
    sampleAssetFromBuiltIn(zone.sampleId);
  const duration = Math.max(
    0.02,
    waveform?.durationSec ??
      asset?.durationSec ??
      Math.max(1, zone.startSec + 1),
  );
  const loop = zone.loop ?? { enabled: false, startSec: 0, crossfadeMs: 0 };
  const loopCrossfadeMs = loop.crossfadeMs ?? 0;
  const label = sampleNameFor(zone.sampleId, sampleAssets);
  const endValue = clampNumber(zone.endSec ?? duration, zone.startSec + 0.02, duration);
  const loopStartValue = clampNumber(
    loop.startSec,
    zone.startSec,
    Math.max(zone.startSec, endValue - 0.02),
  );
  const loopEndValue = clampNumber(
    loop.endSec ?? endValue,
    Math.min(endValue, loopStartValue + 0.02),
    endValue,
  );
  const hasCrossfadeTail = Math.max(0, duration - loopEndValue) > 0.003;
  const showTailWarning =
    loop.enabled && loopCrossfadeMs > 0 && !hasCrossfadeTail;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[10px] font-medium text-studio-fg">{label}</p>
          <p className="truncate font-mono text-[8px] text-studio-muted">
            {formatNoteName(zone.keyRange.low)}–{formatNoteName(zone.keyRange.high)} · vel{' '}
            {zone.velocityRange.low}–{zone.velocityRange.high} · root{' '}
            {formatNoteName(zone.rootNote)} · pan {formatPan(zone.pan)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <FaceplateToggle
            label="Grain"
            checked={Boolean(zone.granular?.enabled)}
            onChange={onGranularToggle}
            accentVar={accentVar}
            title="Use granular grain-cloud playback for this zone"
          />
          <FaceplateToggle
            label="Rev"
            checked={Boolean(zone.reverse)}
            onChange={onReverseToggle}
            accentVar={accentVar}
            title="Play this zone in reverse"
          />
          <FaceplateToggle
            label="Loop"
            checked={loop.enabled}
            onChange={onLoopToggle}
            accentVar={accentVar}
            title="Loop this zone"
          />
          <FaceplateToggle
            label="Key trk"
            checked={zone.keyTrack}
            onChange={onKeyTrackToggle}
            accentVar={accentVar}
            title="Track keyboard pitch for this zone"
          />
        </div>
      </div>
      <RackSamplerWaveform
        peaks={waveform?.peaks ?? null}
        durationSec={duration}
        startSec={zone.startSec}
        endSec={endValue}
        loop={{
          enabled: loop.enabled,
          startSec: loopStartValue,
          endSec: loopEndValue,
          ...(loopCrossfadeMs > 0 ? { crossfadeMs: loopCrossfadeMs } : {}),
        }}
        playing={playing}
        accentVar={accentVar}
        themeKey={themeKey}
        height={height}
        ariaLabel={`${label} waveform. Drag the start, end, loop and crossfade markers to shape playback.`}
        onStartSecChange={onChangeStart}
        onEndSecChange={onChangeEnd}
        onLoopChange={onChangeLoop}
        onEditStart={onEditStart}
        onEditEnd={onEditEnd}
      />
      <div className="grid grid-cols-4 gap-1.5">
        <label className="flex min-w-0 flex-col gap-0.5 text-[7px] font-semibold uppercase tracking-[0.08em] text-studio-muted">
          Start
          <NumInput
            label={`${label} start seconds`}
            value={roundSec(zone.startSec)}
            min={0}
            max={Math.max(0, endValue - 0.02)}
            step={0.01}
            integer={false}
            onCommit={onChangeStart}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-0.5 text-[7px] font-semibold uppercase tracking-[0.08em] text-studio-muted">
          End
          <NumInput
            label={`${label} end seconds`}
            value={roundSec(endValue)}
            min={Math.min(duration, zone.startSec + 0.02)}
            max={duration}
            step={0.01}
            integer={false}
            onCommit={onChangeEnd}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-0.5 text-[7px] font-semibold uppercase tracking-[0.08em] text-studio-muted">
          Loop In
          <NumInput
            label={`${label} loop in seconds`}
            value={roundSec(loopStartValue)}
            min={zone.startSec}
            max={Math.max(zone.startSec, loopEndValue - 0.02)}
            step={0.01}
            integer={false}
            disabled={!loop.enabled}
            onCommit={(startSec) =>
              onChangeLoop({
                startSec: Math.min(startSec, loopEndValue - 0.02),
              })
            }
          />
        </label>
        <label className="flex min-w-0 flex-col gap-0.5 text-[7px] font-semibold uppercase tracking-[0.08em] text-studio-muted">
          Loop Out
          <NumInput
            label={`${label} loop out seconds`}
            value={roundSec(loopEndValue)}
            min={Math.min(endValue, loopStartValue + 0.02)}
            max={endValue}
            step={0.01}
            integer={false}
            disabled={!loop.enabled}
            onCommit={(endSec) =>
              onChangeLoop({
                endSec: Math.max(endSec, loopStartValue + 0.02),
              })
            }
          />
        </label>
      </div>
      {showTailWarning && (
        <p role="status" className="text-[8px] leading-relaxed text-amber-600 dark:text-amber-400">
          Loop out is at the sample end — leave tail room after the loop for
          crossfade playback.
        </p>
      )}
    </div>
  );
}

export function SamplerZoneEditor({
  track,
  patch,
  accentVar,
  themeKey,
  variant = 'keys',
  className,
}: SamplerZoneEditorProps) {
  const isPlaying = useStudioStore((state) => state.isPlaying);
  const updateTrackSamplerZone = useStudioStore(
    (state) => state.updateTrackSamplerZone,
  );
  const addTrackSamplerZone = useStudioStore(
    (state) => state.addTrackSamplerZone,
  );
  const replaceTrackSamplerPatch = useStudioStore(
    (state) => state.replaceTrackSamplerPatch,
  );
  const duplicateTrackSamplerZone = useStudioStore(
    (state) => state.duplicateTrackSamplerZone,
  );
  const removeTrackSamplerZone = useStudioStore(
    (state) => state.removeTrackSamplerZone,
  );
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

  const zones = useMemo(() => resolveSamplerZones(patch), [patch]);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(
    zones[0]?.id ?? null,
  );
  const [uploadOpen, setUploadOpen] = useState(false);
  const [sliceCount, setSliceCount] = useState(8);
  const { assets: sampleAssets, addAsset } = useSampleAssets();

  useEffect(() => {
    if (zones.length === 0) {
      setSelectedZoneId(null);
      return;
    }
    if (!selectedZoneId || !zones.some((zone) => zone.id === selectedZoneId)) {
      setSelectedZoneId(zones[0]!.id);
    }
  }, [zones, selectedZoneId]);

  const selectedZone =
    zones.find((zone) => zone.id === selectedZoneId) ?? zones[0] ?? null;
  const validationIssues = useMemo(() => validateZones(zones), [zones]);

  const sampleOptions = useMemo(() => {
    const options = sampleAssets.map((asset) => ({
      value: asset.id,
      label: asset.name,
    }));
    if (
      selectedZone &&
      !options.some((option) => option.value === selectedZone.sampleId)
    ) {
      options.unshift({
        value: selectedZone.sampleId,
        label: selectedZone.sampleId,
      });
    }
    return options;
  }, [sampleAssets, selectedZone]);

  function updateZoneById(zoneId: string, next: Partial<SamplerZone>) {
    updateTrackSamplerZone(track.id, zoneId, next);
  }

  function updateSelectedZone(next: Partial<SamplerZone>) {
    if (!selectedZone) return;
    updateZoneById(selectedZone.id, next);
  }

  function sliceSelectedZone() {
    if (!selectedZone) return;
    const asset =
      sampleAssets.find((item) => item.id === selectedZone.sampleId) ??
      sampleAssetFromBuiltIn(selectedZone.sampleId);
    const sampleEnd = Math.max(
      selectedZone.startSec + 0.02,
      selectedZone.endSec ?? asset?.durationSec ?? 4,
    );
    const span = sampleEnd - selectedZone.startSec;
    if (span < sliceCount * 0.02) {
      return;
    }
    const baseNote = Math.max(
      0,
      Math.min(127 - sliceCount + 1, selectedZone.rootNote),
    );
    const sliceLength = span / sliceCount;
    const slices: SamplerZone[] = Array.from({ length: sliceCount }, (_, index) => {
      const note = baseNote + index;
      return {
        id: `${selectedZone.id}-slice-${index + 1}`,
        sampleId: selectedZone.sampleId,
        rootNote: note,
        keyTrack: false,
        keyRange: { low: note, high: note },
        velocityRange: { low: 1, high: 127 },
        gain: selectedZone.gain,
        pan: selectedZone.pan,
        tuneSemitones: selectedZone.tuneSemitones,
        startSec: Number(
          (selectedZone.startSec + index * sliceLength).toFixed(3),
        ),
        endSec: Number(
          (selectedZone.startSec + (index + 1) * sliceLength).toFixed(3),
        ),
        ...(selectedZone.reverse ? { reverse: true } : {}),
        ...(selectedZone.granular ? { granular: selectedZone.granular } : {}),
      };
    });
    const currentZones = resolveSamplerZones(patch);
    const remainingZones: SamplerZone[] = currentZones
      .filter((zone) => zone.id !== selectedZone.id)
      .map((zone) => ({
        id: zone.id,
        sampleId: zone.sampleId,
        rootNote: zone.rootNote,
        keyTrack: zone.keyTrack,
        keyRange: zone.keyRange,
        velocityRange: zone.velocityRange,
        gain: zone.gain,
        pan: zone.pan,
        tuneSemitones: zone.tuneSemitones,
        startSec: zone.startSec,
        ...(zone.reverse ? { reverse: true } : {}),
        ...(zone.granular ? { granular: zone.granular } : {}),
        ...(zone.endSec !== undefined ? { endSec: zone.endSec } : {}),
        ...(zone.loop ? { loop: zone.loop } : {}),
      }));
    replaceTrackSamplerPatch(track.id, {
      ...patch,
      zones: [...remainingZones, ...slices],
    });
    setSelectedZoneId(slices[0]!.id);
  }

  function updateSelectedGranular(
    next: Partial<NonNullable<SamplerZone['granular']>>,
  ) {
    if (!selectedZone) return;
    const current = selectedZone.granular ?? {
      enabled: true,
      grainSizeMs: 120,
      densityHz: 18,
      position: 0.35,
      positionJitter: 0.15,
      pitchSpreadSemitones: 2,
    };
    updateSelectedZone({ granular: { ...current, ...next } });
  }

  function handleRangeChange(
    zone: ResolvedSamplerZone,
    field: 'keyRange' | 'velocityRange',
    next: { low: number; high: number },
  ) {
    updateZoneById(
      zone.id,
      field === 'keyRange'
        ? { keyRange: { low: next.low, high: next.high } }
        : { velocityRange: { low: next.low, high: next.high } },
    );
  }

  function toggleLoop(zone: ResolvedSamplerZone) {
    const loop = zone.loop ?? {
      enabled: false,
      startSec: zone.startSec,
      crossfadeMs: 0,
    };
    if (loop.enabled) {
      updateZoneById(zone.id, { loop: { ...loop, enabled: false } });
      return;
    }
    const limit = zone.endSec ?? 120;
    const startSec = clampNumber(
      loop.startSec ?? zone.startSec,
      zone.startSec,
      Math.max(zone.startSec, limit - 0.02),
    );
    const endSec = Math.max(
      startSec + 0.02,
      Math.min(limit, loop.endSec ?? limit),
    );
    updateZoneById(zone.id, {
      loop: {
        ...loop,
        enabled: true,
        startSec,
        ...(zone.endSec !== undefined || loop.endSec !== undefined
          ? { endSec }
          : {}),
        crossfadeMs: loop.crossfadeMs ?? 0,
      },
    });
  }

  function changeLoop(
    zone: ResolvedSamplerZone,
    range: { startSec?: number; endSec?: number },
  ) {
    const loop = zone.loop ?? {
      enabled: true,
      startSec: zone.startSec,
      crossfadeMs: 0,
    };
    const limit = zone.endSec ?? 120;
    const currentStart = clampNumber(
      loop.startSec,
      zone.startSec,
      Math.max(zone.startSec, limit - 0.02),
    );
    const currentEnd = clampNumber(
      loop.endSec ?? limit,
      Math.min(limit, currentStart + 0.02),
      limit,
    );
    const nextStart =
      range.startSec !== undefined
        ? clampNumber(range.startSec, zone.startSec, Math.max(zone.startSec, currentEnd - 0.02))
        : currentStart;
    const nextEnd =
      range.endSec !== undefined
        ? clampNumber(range.endSec, Math.min(limit, nextStart + 0.02), limit)
        : currentEnd;
    updateZoneById(zone.id, {
      loop: {
        ...loop,
        startSec: roundSec(nextStart),
        endSec: roundSec(nextEnd),
      },
    });
  }

  function changeStart(zone: ResolvedSamplerZone, sec: number) {
    const limit = zone.endSec ?? 120;
    const startSec = roundSec(
      clampNumber(sec, 0, Math.max(0, Math.min(limit, 120) - 0.02)),
    );
    const next: Partial<SamplerZone> = { startSec };
    if (zone.loop?.enabled) {
      const loopEnd = clampNumber(
        zone.loop.endSec ?? limit,
        Math.min(limit, startSec + 0.02),
        limit,
      );
      const loopStart = clampNumber(
        Math.max(startSec, zone.loop.startSec),
        startSec,
        Math.max(startSec, loopEnd - 0.02),
      );
      next.loop = {
        ...zone.loop,
        startSec: roundSec(loopStart),
        endSec: roundSec(loopEnd),
      };
    }
    updateZoneById(zone.id, next);
  }

  function changeEnd(zone: ResolvedSamplerZone, sec: number) {
    const endSec = roundSec(clampNumber(sec, zone.startSec + 0.02, 120));
    if (zone.loop?.enabled) {
      const loopEnd = clampNumber(
        zone.loop.endSec ?? endSec,
        Math.min(endSec, zone.startSec + 0.02),
        endSec,
      );
      const loopStart = clampNumber(
        zone.loop.startSec,
        zone.startSec,
        Math.max(zone.startSec, loopEnd - 0.02),
      );
      updateZoneById(zone.id, {
        endSec,
        loop: {
          ...zone.loop,
          startSec: roundSec(loopStart),
          endSec: roundSec(loopEnd),
        },
      });
      return;
    }
    updateZoneById(zone.id, { endSec });
  }

  function setSelectedSample(sampleId: string) {
    if (!selectedZone) return;
    const loop = selectedZone.loop;
    updateSelectedZone({
      sampleId,
      startSec: 0,
      endSec: undefined,
      loop: loop
        ? {
            enabled: false,
            startSec: 0,
            crossfadeMs: loop.crossfadeMs ?? 0,
          }
        : undefined,
    });
  }

  function handleAddZone() {
    const free = findFreeKeyRange(zones);
    const seed: Partial<SamplerZone> = {
      sampleId: selectedZone?.sampleId ?? patch.sampleId,
      rootNote: selectedZone?.rootNote ?? 60,
      keyTrack: selectedZone?.keyTrack ?? true,
      velocityRange: { low: 1, high: 127 },
      gain: 1,
      pan: 0,
      tuneSemitones: selectedZone?.tuneSemitones ?? 0,
      startSec: 0,
    };
    let insertAt = zones.length;
    if (free) {
      seed.keyRange = free;
    } else {
      seed.keyRange = { low: 60, high: 71 };
      insertAt = 0;
    }
    const id = addTrackSamplerZone(track.id, seed, insertAt);
    if (id) setSelectedZoneId(id);
  }

  function handleDuplicateZone() {
    if (!selectedZone) return;
    const id = duplicateTrackSamplerZone(track.id, selectedZone.id);
    if (id) setSelectedZoneId(id);
  }

  function handleRemoveZone() {
    if (!selectedZone || zones.length <= 1) return;
    const currentIndex = zones.findIndex((zone) => zone.id === selectedZone.id);
    const remaining = zones.filter((zone) => zone.id !== selectedZone.id);
    const fallback =
      remaining[Math.min(currentIndex, remaining.length - 1)] ?? null;
    removeTrackSamplerZone(track.id, selectedZone.id);
    setSelectedZoneId(fallback?.id ?? null);
  }

  const accent = `var(${accentVar})`;

  const toolbar = (
    <div className="flex items-center justify-between gap-2">
      <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-studio-muted">
        {zones.length} {zones.length === 1 ? 'zone' : 'zones'} ·{' '}
        {getSamplerPatchSampleIds(patch).length} src
      </span>
      <div className="flex items-center gap-1">
        <FaceplateButton
          onClick={handleAddZone}
          disabled={zones.length >= 128}
          title="Add a sampler zone"
          accentVar={accentVar}
          className="min-h-11 gap-1 px-2 text-[8.5px] uppercase tracking-[0.05em] lg:min-h-7"
        >
          <IconPlus className="size-3" aria-hidden="true" />
          Add
        </FaceplateButton>
        <FaceplateButton
          onClick={handleDuplicateZone}
          disabled={!selectedZone || zones.length >= 128}
          title="Duplicate the selected zone"
          accentVar={accentVar}
          className="min-h-11 gap-1 px-2 text-[8.5px] uppercase tracking-[0.05em] lg:min-h-7"
        >
          <IconCopy className="size-3" aria-hidden="true" />
          Dup
        </FaceplateButton>
        <FaceplateButton
          onClick={handleRemoveZone}
          disabled={!selectedZone || zones.length <= 1}
          title={
            zones.length <= 1
              ? 'A sampler patch needs at least one zone'
              : 'Delete the selected zone'
          }
          accentVar={accentVar}
          className="min-h-11 gap-1 px-2 text-[8.5px] uppercase tracking-[0.05em] lg:min-h-7"
        >
          <IconTrash className="size-3" aria-hidden="true" />
          Del
        </FaceplateButton>
      </div>
    </div>
  );

  const zoneTable = (
    <div className="overflow-x-auto rounded-md border border-studio-border/80 bg-studio-bg/40">
      <table className="w-full min-w-[392px] border-collapse text-left">
        <thead>
          <tr className="border-b border-studio-border/70 text-[8px] uppercase tracking-[0.1em] text-studio-muted">
            <th className="px-1.5 py-1.5 font-semibold">#</th>
            <th className="px-1 py-1.5 font-semibold">Sample</th>
            <th className="px-1 py-1.5 font-semibold">Keys</th>
            <th className="px-1 py-1.5 font-semibold">Vel</th>
            <th className="px-1 py-1.5 font-semibold">Root</th>
            <th className="px-1 py-1.5 font-semibold">Tune</th>
            <th className="px-1 py-1.5 font-semibold">Gain</th>
            <th className="px-1 py-1.5 font-semibold">Pan</th>
            <th className="px-1 py-1.5 text-center font-semibold">Loop</th>
          </tr>
        </thead>
        <tbody>
          {zones.map((zone, index) => {
            const selected = zone.id === selectedZone?.id;
            const loop = zone.loop ?? { enabled: false, startSec: 0 };
            return (
              <tr
                key={zone.id}
                onClick={() => setSelectedZoneId(zone.id)}
                className="cursor-pointer border-b border-studio-border/40 last:border-b-0"
                style={
                  selected
                    ? {
                        backgroundColor: `color-mix(in oklch, ${accent} 11%, transparent)`,
                      }
                    : undefined
                }
              >
                <td className="px-1.5 py-1">
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={`Select zone ${index + 1}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedZoneId(zone.id);
                    }}
                    className="relative grid size-5 place-items-center rounded font-mono text-[9px] tabular-nums transition-colors before:absolute before:-inset-3 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:before:hidden"
                    style={{
                      color: selected ? accent : 'var(--studio-muted)',
                      backgroundColor: selected
                        ? `color-mix(in oklch, ${accent} 16%, transparent)`
                        : undefined,
                    }}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </button>
                </td>
                <td className="max-w-[106px] px-1 py-1">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedZoneId(zone.id);
                    }}
                    className="block max-w-full truncate text-left text-[9px] font-medium text-studio-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                    title={zone.sampleId}
                  >
                    {sampleNameFor(zone.sampleId, sampleAssets)}
                  </button>
                </td>
                <td className="px-1 py-1">
                  <div className="flex items-center gap-0.5">
                    <div className="w-8">
                      <NumInput
                        label={`Zone ${index + 1} key low`}
                        value={zone.keyRange.low}
                        min={0}
                        max={127}
                        onCommit={(low) =>
                          handleRangeChange(zone, 'keyRange', {
                            low: Math.min(low, zone.keyRange.high),
                            high: zone.keyRange.high,
                          })
                        }
                      />
                    </div>
                    <span className="text-[8px] text-studio-muted">–</span>
                    <div className="w-8">
                      <NumInput
                        label={`Zone ${index + 1} key high`}
                        value={zone.keyRange.high}
                        min={0}
                        max={127}
                        onCommit={(high) =>
                          handleRangeChange(zone, 'keyRange', {
                            low: zone.keyRange.low,
                            high: Math.max(high, zone.keyRange.low),
                          })
                        }
                      />
                    </div>
                  </div>
                </td>
                <td className="px-1 py-1">
                  <div className="flex items-center gap-0.5">
                    <div className="w-8">
                      <NumInput
                        label={`Zone ${index + 1} velocity low`}
                        value={zone.velocityRange.low}
                        min={1}
                        max={127}
                        onCommit={(low) =>
                          handleRangeChange(zone, 'velocityRange', {
                            low: Math.min(low, zone.velocityRange.high),
                            high: zone.velocityRange.high,
                          })
                        }
                      />
                    </div>
                    <span className="text-[8px] text-studio-muted">–</span>
                    <div className="w-8">
                      <NumInput
                        label={`Zone ${index + 1} velocity high`}
                        value={zone.velocityRange.high}
                        min={1}
                        max={127}
                        onCommit={(high) =>
                          handleRangeChange(zone, 'velocityRange', {
                            low: zone.velocityRange.low,
                            high: Math.max(high, zone.velocityRange.low),
                          })
                        }
                      />
                    </div>
                  </div>
                </td>
                <td className="px-1 py-1">
                  <div className="w-8">
                    <NumInput
                      label={`Zone ${index + 1} root note`}
                      value={zone.rootNote}
                      min={0}
                      max={127}
                      onCommit={(rootNote) => updateZoneById(zone.id, { rootNote })}
                    />
                  </div>
                </td>
                <td className="px-1 py-1">
                  <div className="w-8">
                    <NumInput
                      label={`Zone ${index + 1} tune semitones`}
                      value={zone.tuneSemitones}
                      min={-48}
                      max={48}
                      onCommit={(tuneSemitones) =>
                        updateZoneById(zone.id, { tuneSemitones })
                      }
                    />
                  </div>
                </td>
                <td className="px-1 py-1">
                  <div className="w-9">
                    <NumInput
                      label={`Zone ${index + 1} gain`}
                      value={zone.gain}
                      min={0}
                      max={2}
                      step={0.01}
                      integer={false}
                      onCommit={(gain) => updateZoneById(zone.id, { gain })}
                    />
                  </div>
                </td>
                <td className="px-1 py-1">
                  <div className="w-9">
                    <NumInput
                      label={`Zone ${index + 1} pan`}
                      value={zone.pan}
                      min={-1}
                      max={1}
                      step={0.01}
                      integer={false}
                      onCommit={(pan) => updateZoneById(zone.id, { pan })}
                    />
                  </div>
                </td>
                <td className="px-1 py-1 text-center">
                  <button
                    type="button"
                    aria-pressed={loop.enabled}
                    aria-label={`${loop.enabled ? 'Disable' : 'Enable'} loop for zone ${index + 1}`}
                    title={loop.enabled ? 'Loop on' : 'Loop off'}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleLoop(zone);
                    }}
                    className="relative inline-grid size-5 place-items-center rounded-full border transition-colors before:absolute before:-inset-3 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:before:hidden"
                    style={{
                      borderColor: loop.enabled
                        ? `color-mix(in oklch, ${accent} 55%, transparent)`
                        : 'var(--studio-border)',
                      backgroundColor: loop.enabled
                        ? `color-mix(in oklch, ${accent} 40%, transparent)`
                        : 'transparent',
                    }}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const keyboardMap = (
    <KeyboardRangeMap
      zones={zones}
      selectedZoneId={selectedZone?.id ?? null}
      accentVar={accentVar}
      onSelect={setSelectedZoneId}
      onRangeChange={(zoneId, range) => updateZoneById(zoneId, { keyRange: range })}
      onEditStart={() => beginEditHistory()}
      onEditEnd={() => endEditHistory()}
    />
  );

  const zoneStrip = (
    <div className="flex gap-1 overflow-x-auto pb-0.5">
      {zones.map((zone, index) => {
        const selected = zone.id === selectedZone?.id;
        return (
          <button
            key={zone.id}
            type="button"
            aria-pressed={selected}
            onClick={() => setSelectedZoneId(zone.id)}
            className="flex min-h-11 min-w-0 shrink-0 flex-col items-start rounded-md border px-2 py-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:min-h-0"
            style={{
              borderColor: selected
                ? `color-mix(in oklch, ${accent} 50%, transparent)`
                : 'var(--studio-border)',
              backgroundColor: selected
                ? `color-mix(in oklch, ${accent} 13%, transparent)`
                : 'color-mix(in oklch, var(--studio-bg) 60%, transparent)',
            }}
          >
            <span className="flex items-center gap-1.5 text-[9px] font-medium text-studio-fg">
              <span
                className="font-mono text-[8px]"
                style={{ color: selected ? accent : 'var(--studio-muted)' }}
              >
                {String(index + 1).padStart(2, '0')}
              </span>
              {sampleNameFor(zone.sampleId, sampleAssets)}
            </span>
            <span className="font-mono text-[8px] text-studio-muted">
              {formatNoteName(zone.keyRange.low)}–{formatNoteName(zone.keyRange.high)}
              {' · '}vel {zone.velocityRange.low}–{zone.velocityRange.high}
            </span>
          </button>
        );
      })}
    </div>
  );

  const selectedWaveform = selectedZone && (
    <ZoneWaveform
      zone={selectedZone}
      sampleAssets={sampleAssets}
      accentVar={accentVar}
      themeKey={themeKey}
      height={variant === 'plucks' ? 152 : 108}
      playing={isPlaying}
      onChangeStart={(startSec) => changeStart(selectedZone, startSec)}
      onChangeEnd={(endSec) => changeEnd(selectedZone, endSec)}
      onChangeLoop={(range) => changeLoop(selectedZone, range)}
      onLoopToggle={() => toggleLoop(selectedZone)}
      onEditStart={() => beginEditHistory()}
      onEditEnd={() => endEditHistory()}
      onKeyTrackToggle={() =>
        updateSelectedZone({ keyTrack: !selectedZone.keyTrack })
      }
      onReverseToggle={() =>
        updateSelectedZone({ reverse: !selectedZone.reverse })
      }
      onGranularToggle={() =>
        updateSelectedGranular({
          enabled: !selectedZone.granular?.enabled,
        })
      }
    />
  );

  const selectedSource = selectedZone && (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-end gap-1.5">
        <FaceplateSelect
          label="Selected zone sample"
          options={sampleOptions}
          value={selectedZone.sampleId}
          onChange={setSelectedSample}
          accentVar={accentVar}
          ariaLabel="Selected zone sample"
          className="min-w-0 flex-1"
        />
        <FaceplateButton
          onClick={() => setUploadOpen(true)}
          title="Upload a sample for this zone"
          accentVar={accentVar}
          className="min-h-11 shrink-0 gap-1 px-2 text-[9px] uppercase tracking-[0.05em] lg:min-h-7"
        >
          <IconUpload className="size-3" aria-hidden="true" />
          Upload
        </FaceplateButton>
      </div>
      <div className="flex items-end gap-1.5">
        <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-[7px] font-semibold uppercase tracking-[0.08em] text-studio-muted">
          Chop to zones
          <select
            value={sliceCount}
            onChange={(event) => setSliceCount(Number(event.currentTarget.value))}
            aria-label="Slice count"
            className="h-7 w-full border border-studio-border bg-studio-bg px-1.5 text-[10px] text-studio-fg"
          >
            {[4, 8, 16].map((count) => (
              <option key={count} value={count}>
                {count} slices
              </option>
            ))}
          </select>
        </label>
        <FaceplateButton
          onClick={sliceSelectedZone}
          title="Chop this zone into key-mapped slice zones"
          accentVar={accentVar}
          className="min-h-11 shrink-0 gap-1 px-2 text-[9px] uppercase tracking-[0.05em] lg:min-h-7"
        >
          <IconScissors className="size-3" aria-hidden="true" />
          Slice
        </FaceplateButton>
      </div>
      <p
        className="truncate text-[8px] leading-relaxed text-studio-muted/80"
        title={sampleCreditFor(selectedZone.sampleId, sampleAssets)}
      >
        {sampleNameFor(selectedZone.sampleId, sampleAssets)} ·{' '}
        {sampleCreditFor(selectedZone.sampleId, sampleAssets)}
      </p>
    </div>
  );

  const selectedKnobs = selectedZone && (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-5 justify-items-center gap-x-1 gap-y-2">
        <FaceplateKnob
          label="Root"
          value={selectedZone.rootNote}
          min={0}
          max={127}
          step={1}
          defaultValue={60}
          format={formatNoteName}
          size={44}
          disabled={!selectedZone.keyTrack}
          accentVar={accentVar}
          ariaLabel="Zone root note"
          onChange={(rootNote) =>
            updateSelectedZone({ rootNote: Math.round(rootNote) })
          }
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <FaceplateKnob
          label="Tune"
          value={selectedZone.tuneSemitones}
          min={-48}
          max={48}
          step={1}
          defaultValue={0}
          format={formatSignedSemitones}
          size={44}
          accentVar={accentVar}
          ariaLabel="Zone tune semitones"
          onChange={(tuneSemitones) =>
            updateSelectedZone({ tuneSemitones: Math.round(tuneSemitones) })
          }
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <FaceplateKnob
          label="Gain"
          value={selectedZone.gain}
          min={0}
          max={2}
          step={0.01}
          defaultValue={1}
          format={formatPercent}
          size={44}
          accentVar={accentVar}
          ariaLabel="Zone gain"
          onChange={(gain) => updateSelectedZone({ gain })}
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <FaceplateKnob
          label="Pan"
          value={selectedZone.pan}
          min={-1}
          max={1}
          step={0.01}
          defaultValue={0}
          format={formatPan}
          bipolar
          size={44}
          accentVar={accentVar}
          ariaLabel="Zone pan"
          onChange={(pan) => updateSelectedZone({ pan })}
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
        <FaceplateKnob
          label="XFade"
          value={selectedZone.loop?.crossfadeMs ?? 0}
          min={0}
          max={250}
          step={5}
          defaultValue={0}
          format={formatMs}
          size={44}
          disabled={!selectedZone.loop?.enabled}
          accentVar={accentVar}
          ariaLabel="Zone loop crossfade"
          onChange={(crossfadeMs) => {
            const loop = selectedZone.loop ?? {
              enabled: false,
              startSec: selectedZone.startSec,
              crossfadeMs: 0,
            };
            updateSelectedZone({
              loop: { ...loop, crossfadeMs: Math.round(crossfadeMs) },
            });
          }}
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
      </div>
      {!selectedZone.keyTrack && (
        <p className="text-center text-[8px] leading-relaxed text-studio-muted">
          Key tracking is off — Root does not affect playback.
        </p>
      )}
      {selectedZone.granular?.enabled && (
        <div className="grid grid-cols-5 justify-items-center gap-x-1 gap-y-2 border-t border-studio-border/40 pt-2">
          <FaceplateKnob
            label="Grain"
            value={selectedZone.granular.grainSizeMs}
            min={10}
            max={500}
            step={5}
            defaultValue={120}
            format={formatMs}
            size={40}
            accentVar={accentVar}
            ariaLabel="Granular grain size"
            onChange={(grainSizeMs) =>
              updateSelectedGranular({ grainSizeMs: Math.round(grainSizeMs) })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <FaceplateKnob
            label="Density"
            value={selectedZone.granular.densityHz}
            min={1}
            max={80}
            step={1}
            defaultValue={18}
            format={(value) => `${Math.round(value)} Hz`}
            size={40}
            accentVar={accentVar}
            ariaLabel="Granular grain density"
            onChange={(densityHz) =>
              updateSelectedGranular({ densityHz: Math.round(densityHz) })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <FaceplateKnob
            label="Scan"
            value={selectedZone.granular.position}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.35}
            format={formatPercent}
            size={40}
            accentVar={accentVar}
            ariaLabel="Granular scan position"
            onChange={(position) => updateSelectedGranular({ position })}
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <FaceplateKnob
            label="Jitter"
            value={selectedZone.granular.positionJitter}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.15}
            format={formatPercent}
            size={40}
            accentVar={accentVar}
            ariaLabel="Granular position jitter"
            onChange={(positionJitter) =>
              updateSelectedGranular({ positionJitter })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
          <FaceplateKnob
            label="Spread"
            value={selectedZone.granular.pitchSpreadSemitones}
            min={0}
            max={24}
            step={1}
            defaultValue={2}
            format={(value) => `±${Math.round(value)} st`}
            size={40}
            accentVar={accentVar}
            ariaLabel="Granular pitch spread"
            onChange={(pitchSpreadSemitones) =>
              updateSelectedGranular({
                pitchSpreadSemitones: Math.round(pitchSpreadSemitones),
              })
            }
            onEditStart={() => beginEditHistory()}
            onEditEnd={() => endEditHistory()}
          />
        </div>
      )}
    </div>
  );

  const selectedSummary = selectedZone && (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center justify-between gap-2 font-mono text-[8px] uppercase tracking-[0.12em] text-studio-muted">
        <span>{sampleNameFor(selectedZone.sampleId, sampleAssets)}</span>
        <span>
          {getSamplerPatchSampleIds(patch).length} src · {zones.length}{' '}
          {zones.length === 1 ? 'zone' : 'zones'}
        </span>
      </div>
      <p
        className="truncate text-[8px] leading-relaxed text-studio-muted/80"
        title={sampleCreditFor(selectedZone.sampleId, sampleAssets)}
      >
        {sampleCreditFor(selectedZone.sampleId, sampleAssets)}
      </p>
    </div>
  );

  const validationAlert =
    validationIssues.length > 0 ? (
      <div
        role="status"
        className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-[8px] leading-relaxed text-amber-600 dark:text-amber-400"
      >
        {validationIssues.map((issue, index) => (
          <p key={`${index}-${issue.message}`}>{issue.message}</p>
        ))}
      </div>
    ) : null;

  if (zones.length === 0) {
    return (
      <div className={`flex flex-col gap-2 ${className ?? ''}`}>
        {toolbar}
        <p className="text-[10px] text-studio-muted">
          This patch has no zones. Add a zone to start mapping samples.
        </p>
      </div>
    );
  }

  if (variant === 'plucks') {
    return (
      <div className={`flex flex-col gap-2.5 ${className ?? ''}`}>
        {selectedWaveform}
        {toolbar}
        {zoneStrip}
        {selectedSource}
        {selectedKnobs}
        {validationAlert}
        <div className="flex flex-col gap-1.5">
          <span className="text-[8px] font-semibold uppercase tracking-[0.14em] text-studio-muted">
            Keyboard Map · drag edges to resize
          </span>
          {keyboardMap}
        </div>
        {zoneTable}
        <SampleUploadDialog
          open={uploadOpen}
          onOpenChange={setUploadOpen}
          onUploaded={(_preset, asset) => {
            addAsset(asset);
            setSelectedSample(asset.id);
          }}
        />
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-2.5 ${className ?? ''}`}>
      {toolbar}
      {zoneTable}
      {selectedSummary}
      <div className="flex flex-col gap-1.5">
        <span className="text-[8px] font-semibold uppercase tracking-[0.14em] text-studio-muted">
          Keyboard Map · drag edges to resize
        </span>
        {keyboardMap}
      </div>
      {selectedWaveform}
      {selectedSource}
      {selectedKnobs}
      {validationAlert}
      <SampleUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={(_preset, asset) => {
          addAsset(asset);
          setSelectedSample(asset.id);
        }}
      />
    </div>
  );
}
