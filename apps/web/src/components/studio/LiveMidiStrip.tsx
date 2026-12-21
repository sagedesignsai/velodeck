'use client';

import { useEffect, useMemo, useState } from 'react';
import { midiNoteName } from '@velodeck/shared';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';

interface LiveMidiStripProps {
  preferFlats?: boolean;
}

const WINDOW_BEATS = 8;
const PITCH_MIN = 48;
const PITCH_MAX = 84;
const STRIP_HEIGHT = 58;

export function LiveMidiStrip({ preferFlats = false }: LiveMidiStripProps) {
  const captureNotes = useStudioStore((s) => s.captureNotes);
  const activeLiveNotes = useStudioStore((s) => s.activeLiveNotes);
  const captureOriginTimeMs = useStudioStore((s) => s.captureOriginTimeMs);
  const bpm = useStudioStore((s) => s.bpm);
  const [nowBeat, setNowBeat] = useState(0);

  useEffect(() => {
    if (captureOriginTimeMs == null) {
      setNowBeat(0);
      return;
    }
    let raf = 0;
    const tick = () => {
      const elapsed = ((performance.now() - captureOriginTimeMs) / 1000) * (bpm / 60);
      setNowBeat(elapsed);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [captureOriginTimeMs, bpm]);

  const viewStart = Math.max(0, nowBeat - WINDOW_BEATS);
  const viewEnd = Math.max(WINDOW_BEATS, viewStart + WINDOW_BEATS);

  const gridLines = useMemo(() => {
    const lines: number[] = [];
    const first = Math.floor(viewStart);
    const last = Math.ceil(viewEnd);
    for (let beat = first; beat <= last; beat++) {
      if (beat < viewStart || beat > viewEnd) continue;
      lines.push(beat);
    }
    return lines;
  }, [viewStart, viewEnd]);

  const hasContent =
    captureNotes.length > 0 || activeLiveNotes.length > 0 || captureOriginTimeMs != null;

  function pitchToTop(midi: number): number {
    const clamped = Math.max(PITCH_MIN, Math.min(PITCH_MAX, midi));
    const ratio = (PITCH_MAX - clamped) / (PITCH_MAX - PITCH_MIN);
    return 4 + ratio * (STRIP_HEIGHT - 16);
  }

  function renderNote(
    key: string,
    midi: number,
    startBeat: number,
    endBeat: number,
    velocity: number,
    active: boolean,
    committed: boolean,
  ) {
    if (endBeat <= viewStart || startBeat >= viewEnd) return null;
    const left = ((startBeat - viewStart) / WINDOW_BEATS) * 100;
    const width = ((endBeat - startBeat) / WINDOW_BEATS) * 100;
    const clampedLeft = Math.max(0, Math.min(100, left));
    const clampedWidth = Math.max(
      0.6,
      Math.min(100 - clampedLeft, width),
    );
    const label = midiNoteName(midi, preferFlats);
    return (
      <div
        key={key}
        title={`${label} · vel ${velocity}`}
        className={cn(
          'absolute z-10 flex h-2.5 items-center overflow-hidden rounded-md px-0.5 font-mono text-[7px] leading-none text-primary-foreground transition-[background-color]',
          active
            ? 'bg-primary ring-1 ring-primary-foreground/60'
            : committed
              ? 'bg-primary/45'
              : 'bg-primary/85',
        )}
        style={{
          left: `${clampedLeft}%`,
          width: `${clampedWidth}%`,
          top: pitchToTop(midi),
          opacity: active ? 1 : 0.45 + (Math.max(1, velocity) / 127) * 0.55,
        }}
      >
        {clampedWidth > 5 ? label : ''}
      </div>
    );
  }

  return (
    <div
      aria-label="Live MIDI capture strip"
      className="relative h-[58px] overflow-hidden border-b border-studio-border bg-studio-bg"
    >
      {/* Beat grid */}
      {gridLines.map((beat) => {
        const left = ((beat - viewStart) / WINDOW_BEATS) * 100;
        const isBar = beat % 4 === 0;
        return (
          <span
            key={beat}
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-y-0 w-px',
              isBar ? 'bg-studio-border' : 'bg-studio-border/35',
            )}
            style={{ left: `${left}%` }}
          />
        );
      })}

      {/* Captured notes */}
      {captureNotes.map((note) =>
        renderNote(
          note.id,
          note.midiNote,
          note.startBeat,
          note.startBeat + note.durationBeats,
          note.velocity,
          false,
          note.committed,
        ),
      )}

      {/* Active held notes */}
      {activeLiveNotes.map((note) =>
        renderNote(
          `active-${note.id}`,
          note.midiNote,
          note.startBeat,
          Math.max(nowBeat, note.startBeat + 0.0625),
          note.velocity,
          true,
          false,
        ),
      )}

      {/* Playhead */}
      {captureOriginTimeMs != null && nowBeat >= viewStart && nowBeat <= viewEnd && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 z-20 w-px bg-studio-fg/80"
          style={{
            left: `${((nowBeat - viewStart) / WINDOW_BEATS) * 100}%`,
          }}
        />
      )}

      {!hasContent && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-studio-muted">
          Play the pads to capture notes — even while the transport is stopped.
        </div>
      )}
    </div>
  );
}
