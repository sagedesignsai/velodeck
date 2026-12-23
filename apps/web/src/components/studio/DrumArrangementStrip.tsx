'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ROLL_RATE_LABELS,
  getNoteHitOffsets,
  type PreviewNote,
} from '@velodeck/shared';
import { cn } from '@velodeck/ui/lib/utils';
import { subscribePlayhead, useStudioStore } from '@/stores/use-studio-store';

interface DrumArrangementStripProps {
  notes: readonly PreviewNote[];
  totalBeats: number;
  selectedIndex: number | null;
  accentVar: string;
  padLabels: Readonly<Record<number, string>>;
  padMidis?: readonly number[];
  onSelectIndex: (index: number | null) => void;
}

const PLOT_HEIGHT = 88;
const RULER_HEIGHT = 16;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const EMPTY_PAD_MIDIS: readonly number[] = [];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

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
  padMidis = EMPTY_PAD_MIDIS,
  onSelectIndex,
}: DrumArrangementStripProps) {
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const scrollbarRef = useRef<HTMLDivElement | null>(null);
  const scrollbarThumbRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollX: number;
  } | null>(null);
  const touchPointsRef = useRef(new Map<number, { x: number; y: number }>());
  const suppressClickRef = useRef(false);
  const touchGestureRef = useRef<
    | {
        kind: 'pinch';
        pointerIds: number[];
        startDistance: number;
        startZoom: number;
        anchorBeat: number;
      }
    | {
        kind: 'ruler';
        pointerId: number;
        startX: number;
        startScrollX: number;
        dragging: boolean;
      }
    | null
  >(null);
  const [zoom, setZoom] = useState(1);
  const [scrollX, setScrollX] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);

  const { minPitch, maxPitch } = useMemo(() => {
    const pitches = [...padMidis, ...notes.map((note) => note.pitch)];
    if (pitches.length === 0) {
      return { minPitch: 36, maxPitch: 96 };
    }
    return {
      minPitch: Math.min(...pitches),
      maxPitch: Math.max(...pitches),
    };
  }, [notes, padMidis]);

  const pitchSpan = Math.max(1, maxPitch - minPitch);
  const bars = Math.max(1, Math.ceil(totalBeats / 4));
  const maxScrollX = viewportWidth * (zoom - 1);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(() => {
      setViewportWidth(viewport.clientWidth);
    });
    observer.observe(viewport);
    setViewportWidth(viewport.clientWidth);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setZoom(1);
    setScrollX(0);
  }, [totalBeats]);

  useEffect(() => {
    setScrollX((current) => clamp(current, 0, maxScrollX));
  }, [maxScrollX]);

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

  function handleWheel(event: WheelEvent): void {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const width = viewport.clientWidth;
    const maxScroll = width * (zoom - 1);

    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const beatRatio = (scrollX + cursorX) / (width * zoom);
      const nextZoom = clamp(
        zoom * Math.exp(-event.deltaY * 0.0025),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      setZoom(nextZoom);
      setScrollX(
        clamp(beatRatio * width * nextZoom - cursorX, 0, width * (nextZoom - 1)),
      );
      return;
    }

    const delta =
      event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? event.shiftKey
          ? event.deltaY
          : event.deltaX
        : event.deltaY;
    if (maxScroll > 0) {
      event.preventDefault();
      setScrollX((current) => clamp(current + delta, 0, maxScroll));
    }
  }

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => handleWheel(event);
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [zoom, scrollX]);

  function handleTouchPointerDown(
    event: React.PointerEvent<HTMLDivElement>,
  ): void {
    if (event.pointerType !== 'touch') return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    if (touchPointsRef.current.size === 0) {
      suppressClickRef.current = false;
    }
    touchPointsRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    if (touchPointsRef.current.size >= 2) {
      suppressClickRef.current = true;
      const points = [...touchPointsRef.current.entries()].slice(0, 2);
      const [firstEntry, secondEntry] = points;
      if (!firstEntry || !secondEntry) return;
      const [firstId, first] = firstEntry;
      const [secondId, second] = secondEntry;
      const centerX =
        (first.x + second.x) / 2 - viewport.getBoundingClientRect().left;
      const distance = Math.max(
        1,
        Math.hypot(first.x - second.x, first.y - second.y),
      );
      touchGestureRef.current = {
        kind: 'pinch',
        pointerIds: [firstId, secondId],
        startDistance: distance,
        startZoom: zoom,
        anchorBeat: (scrollX + centerX) / (viewport.clientWidth * zoom),
      };
      viewport.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }

    const target = event.target;
    if (target instanceof Element && target.closest('[data-timeline-ruler]')) {
      touchGestureRef.current = {
        kind: 'ruler',
        pointerId: event.pointerId,
        startX: event.clientX,
        startScrollX: scrollX,
        dragging: false,
      };
    }
    viewport.setPointerCapture(event.pointerId);
  }

  function handleTouchPointerMove(
    event: React.PointerEvent<HTMLDivElement>,
  ): void {
    if (
      event.pointerType !== 'touch' ||
      !touchPointsRef.current.has(event.pointerId)
    ) {
      return;
    }
    touchPointsRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    const viewport = viewportRef.current;
    if (!viewport) return;
    const gesture = touchGestureRef.current;
    if (gesture?.kind === 'pinch' && gesture.pointerIds.includes(event.pointerId)) {
      const first = touchPointsRef.current.get(gesture.pointerIds[0]!);
      const second = touchPointsRef.current.get(gesture.pointerIds[1]!);
      if (!first || !second) return;
      const centerX =
        (first.x + second.x) / 2 - viewport.getBoundingClientRect().left;
      const distance = Math.max(
        1,
        Math.hypot(first.x - second.x, first.y - second.y),
      );
      const nextZoom = clamp(
        gesture.startZoom * (distance / gesture.startDistance),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      setZoom(nextZoom);
      setScrollX(
        clamp(
          gesture.anchorBeat * viewport.clientWidth * nextZoom - centerX,
          0,
          viewport.clientWidth * (nextZoom - 1),
        ),
      );
      event.preventDefault();
      return;
    }
    if (gesture?.kind === 'ruler' && gesture.pointerId === event.pointerId) {
      const deltaX = event.clientX - gesture.startX;
      if (!gesture.dragging && Math.abs(deltaX) >= 8) gesture.dragging = true;
      if (gesture.dragging) {
        setScrollX(
          clamp(
            gesture.startScrollX - deltaX,
            0,
            viewport.clientWidth * (zoom - 1),
          ),
        );
        event.preventDefault();
      }
    }
  }

  function handleTouchPointerUp(
    event: React.PointerEvent<HTMLDivElement>,
  ): void {
    if (event.pointerType !== 'touch') return;
    touchPointsRef.current.delete(event.pointerId);
    const gesture = touchGestureRef.current;
    if (
      (gesture?.kind === 'pinch' && gesture.pointerIds.includes(event.pointerId)) ||
      (gesture?.kind === 'ruler' && gesture.pointerId === event.pointerId)
    ) {
      touchGestureRef.current = null;
    }
    const viewport = viewportRef.current;
    if (viewport?.hasPointerCapture(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }
  }

  function handleScrollbarPointerDown(
    event: React.PointerEvent<HTMLDivElement>,
  ): void {
    const track = scrollbarRef.current;
    const thumb = scrollbarThumbRef.current;
    const viewport = viewportRef.current;
    if (!track || !thumb || !viewport || zoom <= 1) return;
    const trackRect = track.getBoundingClientRect();
    const thumbRect = thumb.getBoundingClientRect();
    let nextScrollX = scrollX;
    if (event.target !== thumb) {
      const thumbTravel = Math.max(1, trackRect.width - thumbRect.width);
      nextScrollX = clamp(
        ((event.clientX - trackRect.left - thumbRect.width / 2) / thumbTravel) *
          (viewport.clientWidth * (zoom - 1)),
        0,
        viewport.clientWidth * (zoom - 1),
      );
      setScrollX(nextScrollX);
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollX: nextScrollX,
    };
    track.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function handleScrollbarPointerMove(
    event: React.PointerEvent<HTMLDivElement>,
  ): void {
    const drag = dragRef.current;
    const track = scrollbarRef.current;
    const thumb = scrollbarThumbRef.current;
    const viewport = viewportRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !track || !thumb || !viewport) {
      return;
    }
    const travel = Math.max(1, track.clientWidth - thumb.clientWidth);
    setScrollX(
      clamp(
        drag.startScrollX +
          ((event.clientX - drag.startX) / travel) *
            viewport.clientWidth *
            (zoom - 1),
        0,
        viewport.clientWidth * (zoom - 1),
      ),
    );
  }

  function handleScrollbarPointerUp(
    event: React.PointerEvent<HTMLDivElement>,
  ): void {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const track = scrollbarRef.current;
    if (track?.hasPointerCapture(event.pointerId)) {
      track.releasePointerCapture(event.pointerId);
    }
  }

  function handleScrollbarKeyDown(
    event: React.KeyboardEvent<HTMLDivElement>,
  ): void {
    const viewportWidth = viewportRef.current?.clientWidth ?? 0;
    const maxScroll = viewportWidth * (zoom - 1);
    if (maxScroll <= 0) return;
    const step = viewportWidth * 0.1;
    if (event.key === 'ArrowLeft') setScrollX((current) => current - step);
    else if (event.key === 'ArrowRight') setScrollX((current) => current + step);
    else if (event.key === 'Home') setScrollX(0);
    else if (event.key === 'End') setScrollX(maxScroll);
    else return;
    event.preventDefault();
    setScrollX((current) => clamp(current, 0, maxScroll));
  }

  return (
    <div className="shrink-0 border-b border-studio-border bg-studio-bg">
      <div
        ref={viewportRef}
        className="overflow-hidden"
        style={{ touchAction: 'pan-y' }}
        onClickCapture={(event) => {
          if (!suppressClickRef.current) return;
          event.preventDefault();
          event.stopPropagation();
          suppressClickRef.current = false;
        }}
        onPointerDown={handleTouchPointerDown}
        onPointerMove={handleTouchPointerMove}
        onPointerUp={handleTouchPointerUp}
        onPointerCancel={handleTouchPointerUp}
      >
        <div
          className="w-full"
          style={{
            width: `${zoom * 100}%`,
            transform: `translateX(-${scrollX}px)`,
          }}
        >
          <div
            data-timeline-ruler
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
                padLabels[note.pitch] ??
                `MIDI ${note.pitch} (${noteName(note.pitch)})`;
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
                    'absolute z-10 flex h-2.5 min-w-3 items-center justify-center overflow-hidden rounded-md px-0.5 font-mono text-[7px] leading-none text-black/80 transition-shadow',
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
      </div>
      {zoom > 1 && (
        <div
          ref={scrollbarRef}
          role="scrollbar"
          aria-label="Arrangement strip horizontal scrollbar"
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(scrollX / maxScrollX * 100) || 0}
          tabIndex={0}
          onPointerDown={handleScrollbarPointerDown}
          onPointerMove={handleScrollbarPointerMove}
          onPointerUp={handleScrollbarPointerUp}
          onPointerCancel={handleScrollbarPointerUp}
          onKeyDown={handleScrollbarKeyDown}
          className="relative h-3 cursor-pointer touch-none"
        >
          <div
            ref={scrollbarThumbRef}
            onPointerEnter={(event) => {
              event.currentTarget.style.backgroundColor = 'var(--studio-muted)';
            }}
            onPointerLeave={(event) => {
              event.currentTarget.style.backgroundColor = 'var(--studio-border)';
            }}
            className="absolute inset-y-1 rounded-full bg-studio-border transition-colors"
            style={{
              width: `${100 / zoom}%`,
              left: `${(scrollX / maxScrollX) * (100 - 100 / zoom)}%`,
            }}
          />
        </div>
      )}
    </div>
  );
}
