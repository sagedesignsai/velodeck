'use client';

import { useEffect, useMemo, useRef } from 'react';
import {
  ROLL_RATE_LABELS,
  getNoteHitOffsets,
  type PreviewNote,
} from '@velodeck/shared';
import { cn } from '@velodeck/ui/lib/utils';
import { subscribePlayhead, useStudioStore } from '@/stores/use-studio-store';
import { PAD_LAYOUT } from './drum-pad-layout';

interface DrumArrangementStripProps {
  notes: readonly PreviewNote[];
  totalBeats: number;
  selectedIndex: number | null;
  accentVar: string;
  padLabels: Readonly<Record<number, string>>;
  onSelectIndex: (index: number | null) => void;
}

const PLOT_HEIGHT = 88;
const RULER_HEIGHT = 16;

function noteName(midi: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${names[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

export function DrumArrangementStrip({
  notes,
  totalBeats,
  selectedIndex,
  accentVar,
  padLabels,
  onSelectIndex,
}: DrumArrangementStripProps) {
  const playheadRef = useRef<HTMLDivElement | null>(null);

  const { minPitch, maxPitch } = useMemo(() => {
    const pitches = [
      ...PAD_LAYOUT.map((pad) => pad.midi),
      ...notes.map((note) => note.pitch),
    ];
    return {
      minPitch: Math.min(...pitches),
      maxPitch: Math.max(...pitches),
    };
  }, [notes]);

  const pitchSpan = Math.max(1, maxPitch - minPitch);
  const bars = Math.max(1, Math.ceil(totalBeats / 4));

  useEffect(() => {
    const apply = (beat: number) => {
      const el = playheadRef.current;
      if (!el) return;
      const wrapped = ((beat % totalBeats) + totalBeats) % totalBeats;
      el.style.left = `${(wrapped / totalBeats) * 100}%`;
    };
    apply(useStudioStore.getState().currentBeat);
    return subscribePlayhead(apply);
  }, [totalBeats]);

  return (
    <div className="shrink-0 border-b border-studio-border bg-studio-bg">
      <div
        className="relative border-b border-studio-border/60 bg-studio-card/60"
        style={{ height: RULER_HEIGHT }}
      >
        {Array.from({ length: bars + 1 }, (_, bar) => {
          const left = (bar * 4 * 100) / totalBeats;
          if (left > 100) return null;
          return (
            <span
              key={bar}
              className="absolute top-0.5 font-mono text-[9px] text-studio-muted"
              style={{ left: `${left}%`, paddingLeft: bar === bars ? 0 : 4 }}
            >
              {bar < bars ? bar + 1 : ''}
            </span>
          );
        })}
      </div>
      <div
        className="relative cursor-pointer"
        style={{ height: PLOT_HEIGHT }}
        onClick={() => onSelectIndex(null)}
      >
        {/* Beat grid */}
        {Array.from({ length: Math.round(totalBeats * 4) + 1 }, (_, step) => {
          const isBar = step % 16 === 0;
          const isBeat = step % 4 === 0;
          return (
            <span
              key={step}
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute inset-y-0 w-px',
                isBar
                  ? 'bg-studio-border'
                  : isBeat
                    ? 'bg-studio-border/40'
                    : 'bg-studio-border/15',
              )}
              style={{ left: `${(step / (totalBeats * 4)) * 100}%` }}
            />
          );
        })}
        {/* Notes */}
        {notes.map((note, index) => {
          const left = (note.startBeat / totalBeats) * 100;
          const width = (note.durationBeats / totalBeats) * 100;
          const pitchOffset =
            ((maxPitch - note.pitch) / pitchSpan) * (PLOT_HEIGHT - 14);
          const selected = selectedIndex === index;
          const hitOffsets = getNoteHitOffsets(note);
          const rollLabel = note.roll
            ? ROLL_RATE_LABELS[note.roll]
            : hitOffsets.length > 1
              ? `×${hitOffsets.length}`
              : '';
          const pan = note.pan ?? 0;
          const panLabel = Math.abs(pan) < 0.05 ? '' : pan < 0 ? 'L' : 'R';
          const label =
            padLabels[note.pitch] ?? `MIDI ${note.pitch} (${noteName(note.pitch)})`;
          return (
            <button
              key={index}
              type="button"
              title={`${label} · start ${note.startBeat.toFixed(2)} · vel ${note.velocity}${rollLabel ? ` · roll ${rollLabel}` : ''}${panLabel ? ` · ${panLabel}${Math.round(Math.abs(pan) * 100)}%` : ''}`}
              aria-label={`${label} note at beat ${note.startBeat.toFixed(2)}`}
              aria-pressed={selected}
              onClick={(event) => {
                event.stopPropagation();
                onSelectIndex(index);
              }}
              className={cn(
                'absolute z-10 flex h-2.5 min-w-3 items-center justify-center overflow-hidden rounded-sm px-0.5 font-mono text-[7px] leading-none text-black/80 transition-shadow',
                selected
                  ? 'ring-2 ring-studio-fg ring-offset-1 ring-offset-studio-bg'
                  : 'hover:ring-1 hover:ring-studio-fg/70',
              )}
              style={{
                left: `${left}%`,
                width: `max(8px, ${width}%)`,
                top: 4 + pitchOffset,
                backgroundColor: `var(${accentVar})`,
                opacity: 0.45 + (Math.max(1, note.velocity) / 127) * 0.55,
              }}
            >
              {rollLabel || panLabel}
            </button>
          );
        })}
        {/* Playhead */}
        <div
          ref={playheadRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 z-20 w-px bg-studio-fg"
          style={{ left: 0 }}
        />
      </div>
    </div>
  );
}
