'use client';

import { useEffect, useState } from 'react';
import { Check, Play, Trash2 } from 'lucide-react';
import {
  ROLL_RATES,
  ROLL_RATE_LABELS,
  getRollHitCount,
  inferRollRate,
  type PreviewNote,
  type RollRate,
} from '@velodeck/shared';
import { Button } from '@velodeck/ui/components/button';
import { cn } from '@velodeck/ui/lib/utils';

interface DrumNoteInspectorProps {
  note: PreviewNote;
  index: number;
  totalBeats: number;
  padLabel: string;
  onChange: (patch: Partial<PreviewNote>) => void;
  onDelete: () => void;
  onAudition: (pitch: number, velocity: number) => void;
}

interface Draft {
  pitch: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
  roll: RollRate | 'off';
  pan: number;
  tune: number;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function noteName(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

function rollFromNote(note: PreviewNote): RollRate | 'off' {
  if (note.roll) return note.roll;
  return inferRollRate(note.durationBeats, note.repeat) ?? 'off';
}

function draftFromNote(note: PreviewNote): Draft {
  return {
    pitch: note.pitch,
    startBeat: note.startBeat,
    durationBeats: note.durationBeats,
    velocity: note.velocity,
    roll: rollFromNote(note),
    pan: note.pan ?? 0,
    tune: note.tune ?? 0,
  };
}

export function DrumNoteInspector({
  note,
  index,
  totalBeats,
  padLabel,
  onChange,
  onDelete,
  onAudition,
}: DrumNoteInspectorProps) {
  const [draft, setDraft] = useState<Draft>(() => draftFromNote(note));

  useEffect(() => {
    setDraft(draftFromNote(note));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    index,
    note.pitch,
    note.startBeat,
    note.durationBeats,
    note.velocity,
    note.repeat,
    note.roll,
    note.pan,
    note.tune,
  ]);

  const current = draftFromNote(note);
  const dirty =
    draft.pitch !== current.pitch ||
    draft.startBeat !== current.startBeat ||
    draft.durationBeats !== current.durationBeats ||
    draft.velocity !== current.velocity ||
    draft.roll !== current.roll ||
    draft.pan !== current.pan ||
    draft.tune !== current.tune;

  function buildPatch(source: Draft): {
    patch: Partial<PreviewNote>;
    pitch: number;
    velocity: number;
  } {
    const durationBeats = clamp(
      Number.isFinite(source.durationBeats) ? source.durationBeats : 0.25,
      0.0625,
      Math.max(0.0625, totalBeats),
    );
    const maxStart = Math.max(0, totalBeats - durationBeats);
    const roll = source.roll === 'off' ? undefined : source.roll;
    const repeat = roll
      ? Math.min(64, getRollHitCount(durationBeats, roll))
      : 1;
    const pitch = Math.round(
      clamp(Number.isFinite(source.pitch) ? source.pitch : note.pitch, 0, 127),
    );
    const velocity = Math.round(
      clamp(
        Number.isFinite(source.velocity) ? source.velocity : note.velocity,
        1,
        127,
      ),
    );
    const patch: Partial<PreviewNote> = {
      pitch,
      startBeat:
        Math.round(
          clamp(
            Number.isFinite(source.startBeat)
              ? source.startBeat
              : note.startBeat,
            0,
            maxStart,
          ) * 16,
        ) / 16,
      durationBeats,
      velocity,
      repeat,
      roll,
      pan:
        Math.round(
          clamp(Number.isFinite(source.pan) ? source.pan : 0, -1, 1) * 100,
        ) / 100,
      tune:
        Math.round(
          clamp(Number.isFinite(source.tune) ? source.tune : 0, -24, 24) * 10,
        ) / 10,
    };
    return { patch, pitch, velocity };
  }

  function commitDraft(source: Draft = draft): void {
    const { patch, pitch, velocity } = buildPatch(source);
    onChange(patch);
    onAudition(pitch, velocity);
  }

  const panPercent = Math.round(draft.pan * 100);
  const panLabel =
    panPercent === 0
      ? 'Center'
      : panPercent < 0
        ? `L ${Math.abs(panPercent)}%`
        : `R ${panPercent}%`;

  const safeDuration = clamp(
    Number.isFinite(draft.durationBeats) ? draft.durationBeats : 0.25,
    0.0625,
    Math.max(0.0625, totalBeats),
  );
  const rollHits =
    draft.roll === 'off' ? 1 : getRollHitCount(safeDuration, draft.roll);

  return (
    <div className="shrink-0 border-t border-studio-border bg-studio-card px-3 py-2">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
            Selected note
          </span>
          <span className="truncate rounded-md bg-studio-bg px-1.5 py-0.5 font-mono text-[10px] text-studio-fg">
            {padLabel} · MIDI {draft.pitch} ({noteName(draft.pitch)})
          </span>
          {dirty && (
            <span className="text-[10px] font-medium text-primary">
              Unsaved changes
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="xs"
            variant="ghost"
            title="Audition note"
            onClick={() => onAudition(draft.pitch, draft.velocity)}
          >
            <Play className="size-3" />
            Audition
          </Button>
          <Button
            size="xs"
            variant="secondary"
            disabled={!dirty}
            onClick={() => commitDraft()}
          >
            <Check className="size-3" />
            Apply
          </Button>
          <Button
            size="xs"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            title="Delete note"
            onClick={onDelete}
          >
            <Trash2 className="size-3" />
            Delete
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <label className="flex min-w-[96px] flex-1 flex-col gap-1">
          <span className="text-[10px] font-medium text-studio-muted">
            Pitch (MIDI)
          </span>
          <input
            type="number"
            min={0}
            max={127}
            step={1}
            value={draft.pitch}
            onChange={(event) =>
              setDraft((d) => ({ ...d, pitch: Number(event.target.value) }))
            }
            onBlur={() => {
              if (dirty) commitDraft();
            }}
            className="h-7 w-full rounded-md border border-studio-border bg-studio-bg px-2 font-mono text-xs text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
          />
        </label>

        <label className="flex min-w-[120px] flex-1 flex-col gap-1">
          <span className="flex justify-between text-[10px] font-medium text-studio-muted">
            <span>Tune</span>
            <span className="font-mono tabular-nums text-studio-fg">
              {draft.tune >= 0 ? '+' : ''}
              {draft.tune.toFixed(1)} st
            </span>
          </span>
          <input
            type="range"
            min={-12}
            max={12}
            step={0.1}
            value={draft.tune}
            onChange={(event) =>
              setDraft((d) => ({ ...d, tune: Number(event.target.value) }))
            }
            onPointerUp={() => commitDraft()}
            className="h-7 w-full accent-primary"
          />
        </label>

        <label className="flex min-w-[96px] flex-1 flex-col gap-1">
          <span className="text-[10px] font-medium text-studio-muted">
            Start (beats)
          </span>
          <input
            type="number"
            min={0}
            max={Math.max(0, totalBeats - draft.durationBeats)}
            step={0.25}
            value={draft.startBeat}
            onChange={(event) =>
              setDraft((d) => ({
                ...d,
                startBeat: Number(event.target.value),
              }))
            }
            onBlur={() => {
              if (dirty) commitDraft();
            }}
            className="h-7 w-full rounded-md border border-studio-border bg-studio-bg px-2 font-mono text-xs text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
          />
        </label>

        <label className="flex min-w-[96px] flex-1 flex-col gap-1">
          <span className="text-[10px] font-medium text-studio-muted">
            Length (beats)
          </span>
          <input
            type="number"
            min={0.0625}
            max={totalBeats}
            step={0.0625}
            value={draft.durationBeats}
            onChange={(event) =>
              setDraft((d) => ({
                ...d,
                durationBeats: Number(event.target.value),
              }))
            }
            onBlur={() => {
              if (dirty) commitDraft();
            }}
            className="h-7 w-full rounded-md border border-studio-border bg-studio-bg px-2 font-mono text-xs text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
          />
        </label>

        <label className="flex min-w-[120px] flex-1 flex-col gap-1">
          <span className="flex justify-between text-[10px] font-medium text-studio-muted">
            <span>Velocity</span>
            <span className="font-mono tabular-nums text-studio-fg">
              {Math.round(draft.velocity)}
            </span>
          </span>
          <input
            type="range"
            min={1}
            max={127}
            step={1}
            value={draft.velocity}
            onChange={(event) =>
              setDraft((d) => ({ ...d, velocity: Number(event.target.value) }))
            }
            onPointerUp={() => commitDraft()}
            className="h-7 w-full accent-primary"
          />
        </label>

        <label className="flex min-w-[150px] flex-1 flex-col gap-1">
          <span className="flex justify-between gap-2 text-[10px] font-medium text-studio-muted">
            <span>Roll</span>
            <span
              className={cn(
                'font-mono tabular-nums text-studio-fg',
                draft.roll === 'off' && 'text-studio-muted',
              )}
            >
              {draft.roll === 'off'
                ? 'Off'
                : rollHits === 1
                  ? '1 hit · lengthen note'
                  : `${rollHits} hits`}
            </span>
          </span>
          <select
            value={draft.roll}
            onChange={(event) => {
              const roll = event.target.value as RollRate | 'off';
              const nextDraft = { ...draft, roll };
              setDraft(nextDraft);
              commitDraft(nextDraft);
            }}
            className="h-7 w-full rounded-md border border-studio-border bg-studio-bg px-2 text-xs text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
          >
            <option value="off">Off</option>
            {ROLL_RATES.map((rate) => (
              <option key={rate} value={rate}>
                {ROLL_RATE_LABELS[rate]}
              </option>
            ))}
          </select>
        </label>

        <label className="flex min-w-[130px] flex-1 flex-col gap-1">
          <span className="flex justify-between text-[10px] font-medium text-studio-muted">
            <span>Pan</span>
            <span
              className={cn(
                'font-mono tabular-nums text-studio-fg',
                panPercent === 0 && 'text-studio-muted',
              )}
            >
              {panLabel}
            </span>
          </span>
          <input
            type="range"
            min={-100}
            max={100}
            step={1}
            value={panPercent}
            onChange={(event) =>
              setDraft((d) => ({
                ...d,
                pan: Number(event.target.value) / 100,
              }))
            }
            onPointerUp={() => commitDraft()}
            className="h-7 w-full accent-primary"
          />
        </label>
      </div>
    </div>
  );
}
