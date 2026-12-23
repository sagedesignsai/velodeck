'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILT_IN_SAMPLES,
  getSamplerPatchSampleIds,
  resolveSamplerZones,
  type ResolvedSamplerZone,
  type SamplerPatch,
  type SamplerZone,
  type SandboxTrackPreset,
} from '@velodeck/shared';
import {
  FaceplateKnob,
  FaceplateToggle,
  RackSamplerWaveform,
} from '@velodeck/studio-stage';
import { getSampleWaveform, loadSampleWaveform } from '@/lib/sampler-samples';
import { useStudioStore } from '@/stores/use-studio-store';
import { formatPercent } from '../rack-controls';
import { formatNoteName, formatSignedSemitones } from './faceplate-utils';

export interface SamplerZoneEditorProps {
  track: SandboxTrackPreset;
  patch: SamplerPatch;
  accentVar: string;
  themeKey?: string;
  variant?: 'keys' | 'plucks' | 'kit';
  className?: string;
}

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
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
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
      className="h-6 w-full min-w-0 rounded border border-studio-border/70 bg-studio-bg/70 px-0.5 text-center font-mono text-[9px] tabular-nums text-studio-fg outline-none focus:border-primary/70 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
  );
}

function KeyboardRangeMap({
  zones,
  selectedZoneId,
  accentVar,
  onSelect,
}: {
  zones: ResolvedSamplerZone[];
  selectedZoneId: string | null;
  accentVar: string;
  onSelect: (zoneId: string) => void;
}) {
  const accent = `var(${accentVar})`;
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

  const height = Math.max(44, 10 + laneCount * 13 + 14);

  return (
    <div
      className="relative overflow-hidden rounded-md border border-studio-border bg-studio-bg/70"
      style={{ height }}
      role="group"
      aria-label="Keyboard range map"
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
        return (
          <button
            key={zone.id}
            type="button"
            aria-pressed={selected}
            title={`${zone.id}: ${formatNoteName(zone.keyRange.low)}–${formatNoteName(zone.keyRange.high)}`}
            onClick={() => onSelect(zone.id)}
            className="absolute rounded-[3px] border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
            style={{
              left: `${left}%`,
              width: `${Math.max(1.2, width)}%`,
              top: 6 + lane * 13,
              height: 9,
              borderColor: `color-mix(in oklch, ${accent} ${selected ? 80 : 40}%, transparent)`,
              backgroundColor: `color-mix(in oklch, ${accent} ${selected ? 62 : 24}%, transparent)`,
              boxShadow: selected
                ? `0 0 6px color-mix(in oklch, ${accent} 40%, transparent)`
                : undefined,
            }}
          />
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
  accentVar,
  themeKey,
  height,
  playing,
  onChangeStart,
  onChangeLoop,
  onLoopToggle,
  onEditStart,
  onEditEnd,
  onKeyTrackToggle,
}: {
  zone: ResolvedSamplerZone;
  accentVar: string;
  themeKey?: string;
  height: number;
  playing: boolean;
  onChangeStart: (sec: number) => void;
  onChangeLoop: (range: { startSec?: number; endSec?: number }) => void;
  onLoopToggle: () => void;
  onEditStart: () => void;
  onEditEnd: () => void;
  onKeyTrackToggle: () => void;
}) {
  const waveform = useSampleWaveform(zone.sampleId);
  const loop = zone.loop ?? { enabled: false, startSec: 0 };
  const label = sampleName(zone.sampleId);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[10px] font-medium text-studio-fg">{label}</p>
          <p className="truncate font-mono text-[8px] text-studio-muted">
            {formatNoteName(zone.keyRange.low)}–{formatNoteName(zone.keyRange.high)} · vel{' '}
            {zone.velocityRange.low}–{zone.velocityRange.high} · root{' '}
            {formatNoteName(zone.rootNote)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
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
        durationSec={waveform?.durationSec ?? Math.max(1, zone.startSec + 1)}
        startSec={zone.startSec}
        endSec={zone.endSec}
        loop={loop}
        playing={playing}
        accentVar={accentVar}
        themeKey={themeKey}
        height={height}
        ariaLabel={`${label} waveform. Drag the markers to adjust start${loop.enabled ? ' and loop points' : ''}.`}
        onStartSecChange={onChangeStart}
        onLoopChange={onChangeLoop}
        onEditStart={onEditStart}
        onEditEnd={onEditEnd}
      />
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
  const beginEditHistory = useStudioStore((state) => state.beginEditHistory);
  const endEditHistory = useStudioStore((state) => state.endEditHistory);

  const zones = useMemo(() => resolveSamplerZones(patch), [patch]);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(
    zones[0]?.id ?? null,
  );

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

  function updateZoneById(zoneId: string, next: Partial<SamplerZone>) {
    updateTrackSamplerZone(track.id, zoneId, next);
  }

  function updateSelectedZone(next: Partial<SamplerZone>) {
    if (!selectedZone) return;
    updateZoneById(selectedZone.id, next);
  }

  function updateRange(
    zone: ResolvedSamplerZone,
    field: 'keyRange' | 'velocityRange',
    next: { low: number; high: number },
  ) {
    const low = Math.min(next.low, next.high);
    const high = Math.max(next.low, next.high);
    updateZoneById(
      zone.id,
      field === 'keyRange'
        ? { keyRange: { low, high } }
        : { velocityRange: { low, high } },
    );
  }

  function toggleLoop(zone: ResolvedSamplerZone) {
    const loop = zone.loop ?? { enabled: false, startSec: 0 };
    updateZoneById(zone.id, {
      loop: {
        enabled: !loop.enabled,
        startSec: loop.startSec ?? 0,
        ...(loop.endSec !== undefined ? { endSec: loop.endSec } : {}),
      },
    });
  }

  function changeLoop(
    zone: ResolvedSamplerZone,
    range: { startSec?: number; endSec?: number },
  ) {
    const loop = zone.loop ?? { enabled: false, startSec: 0 };
    updateZoneById(zone.id, {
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

  const accent = `var(${accentVar})`;

  const zoneTable = (
    <div className="overflow-x-auto rounded-md border border-studio-border/80 bg-studio-bg/40">
      <table className="w-full min-w-[366px] border-collapse text-left">
        <thead>
          <tr className="border-b border-studio-border/70 text-[8px] uppercase tracking-[0.1em] text-studio-muted">
            <th className="px-1.5 py-1.5 font-semibold">#</th>
            <th className="px-1 py-1.5 font-semibold">Sample</th>
            <th className="px-1 py-1.5 font-semibold">Keys</th>
            <th className="px-1 py-1.5 font-semibold">Vel</th>
            <th className="px-1 py-1.5 font-semibold">Root</th>
            <th className="px-1 py-1.5 font-semibold">Tune</th>
            <th className="px-1 py-1.5 font-semibold">Gain</th>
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
                className="border-b border-studio-border/40 last:border-b-0"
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
                    className="grid size-5 place-items-center rounded font-mono text-[9px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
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
                <td className="max-w-[116px] px-1 py-1">
                  <p
                    className="truncate text-[9px] font-medium text-studio-fg"
                    title={zone.sampleId}
                  >
                    {sampleName(zone.sampleId)}
                  </p>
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
                          updateRange(zone, 'keyRange', {
                            low,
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
                          updateRange(zone, 'keyRange', {
                            low: zone.keyRange.low,
                            high,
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
                          updateRange(zone, 'velocityRange', {
                            low,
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
                          updateRange(zone, 'velocityRange', {
                            low: zone.velocityRange.low,
                            high,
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
                    className="inline-grid size-5 place-items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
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
            className="flex min-w-0 shrink-0 flex-col items-start rounded-md border px-2 py-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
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
              {sampleName(zone.sampleId)}
            </span>
            <span className="font-mono text-[8px] text-studio-muted">
              {formatNoteName(zone.keyRange.low)}–{formatNoteName(zone.keyRange.high)}
            </span>
          </button>
        );
      })}
    </div>
  );

  const selectedWaveform = selectedZone && (
    <ZoneWaveform
      zone={selectedZone}
      accentVar={accentVar}
      themeKey={themeKey}
      height={variant === 'plucks' ? 128 : 104}
      playing={isPlaying}
      onChangeStart={(startSec) =>
        updateSelectedZone({
          startSec: Math.max(
            0,
            Math.min(
              selectedZone.endSec !== undefined
                ? Math.max(0, selectedZone.endSec - 0.02)
                : 120,
              startSec,
            ),
          ),
        })
      }
      onChangeLoop={(range) => changeLoop(selectedZone, range)}
      onLoopToggle={() => toggleLoop(selectedZone)}
      onEditStart={() => beginEditHistory()}
      onEditEnd={() => endEditHistory()}
      onKeyTrackToggle={() =>
        updateSelectedZone({ keyTrack: !selectedZone.keyTrack })
      }
    />
  );

  const selectedKnobs = selectedZone && (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start justify-around gap-2">
        <FaceplateKnob
          label="Root"
          value={selectedZone.rootNote}
          min={0}
          max={127}
          step={1}
          defaultValue={60}
          format={formatNoteName}
          size={46}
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
          size={46}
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
          size={46}
          accentVar={accentVar}
          ariaLabel="Zone gain"
          onChange={(gain) => updateSelectedZone({ gain })}
          onEditStart={() => beginEditHistory()}
          onEditEnd={() => endEditHistory()}
        />
      </div>
      {!selectedZone.keyTrack && (
        <p className="text-center text-[8px] leading-relaxed text-studio-muted">
          Key tracking is off — Root does not affect playback.
        </p>
      )}
    </div>
  );

  const selectedSummary = selectedZone && (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center justify-between gap-2 font-mono text-[8px] uppercase tracking-[0.12em] text-studio-muted">
        <span>{sampleName(selectedZone.sampleId)}</span>
        <span>
          {getSamplerPatchSampleIds(patch).length} src · {zones.length}{' '}
          {zones.length === 1 ? 'zone' : 'zones'}
        </span>
      </div>
      <p
        className="truncate text-[8px] leading-relaxed text-studio-muted/80"
        title={sampleCredit(selectedZone.sampleId)}
      >
        {sampleCredit(selectedZone.sampleId)}
      </p>
    </div>
  );

  if (zones.length === 0) {
    return (
      <p className="text-[10px] text-studio-muted">This patch has no zones.</p>
    );
  }

  return (
    <div className={`flex flex-col gap-2.5 ${className ?? ''}`}>
      {variant === 'plucks' ? (
        <>
          {selectedWaveform}
          <div className="flex flex-col gap-1.5">
            <span className="text-[8px] font-semibold uppercase tracking-[0.14em] text-studio-muted">
              Zones
            </span>
            {zoneStrip}
          </div>
          {selectedKnobs}
          <div className="flex flex-col gap-1.5">
            <span className="text-[8px] font-semibold uppercase tracking-[0.14em] text-studio-muted">
              Keyboard Map
            </span>
            {keyboardMap}
          </div>
          {zoneTable}
        </>
      ) : (
        <>
          {zoneTable}
          {selectedSummary}
          {keyboardMap}
          {selectedWaveform}
          {selectedKnobs}
        </>
      )}
    </div>
  );
}
