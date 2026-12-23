'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  getNoteHitOffsets,
  midiNoteName,
  ROLL_RATE_LABELS,
  type PreviewNote,
} from '@velodeck/shared';
import { cn } from '@velodeck/ui/lib/utils';
import { subscribePlayhead } from '@/stores/use-studio-store';
import type { ShapePad } from './drum-pad-layout';

export interface DrumLaneSequencerProps {
  pads: readonly ShapePad[];
  notes: readonly PreviewNote[];
  totalBeats: number;
  selectedIndex: number | null;
  selectedPadMidi?: number | null;
  accentVar: string;
  onSelectIndex: (index: number | null) => void;
}

const ROW_HEADER_WIDTH = 112;
const RULER_HEIGHT = 18;
const LANE_ROW_HEIGHT = 30;
const MAX_LANE_VIEWPORT_HEIGHT = 210;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const BEAT_GRID_MIN_ZOOM = 1.5;
const STEP_GRID_MIN_ZOOM = 2.5;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function velocityAlpha(velocity: number): number {
  return 0.35 + (clamp(velocity, 1, 127) / 127) * 0.65;
}

interface DrumLane {
  id: string;
  midi: number;
  key: string;
  label: string;
  subtitle: string;
  tint: string;
  disabled: boolean;
  muted: boolean;
  soloed: boolean;
}

interface LaneNote {
  note: PreviewNote;
  index: number;
}

type TouchGesture =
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
    };

export function DrumLaneSequencer({
  pads,
  notes,
  totalBeats,
  selectedIndex,
  selectedPadMidi = null,
  accentVar,
  onSelectIndex,
}: DrumLaneSequencerProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const laneViewportRef = useRef<HTMLDivElement | null>(null);
  const scrollbarRef = useRef<HTMLDivElement | null>(null);
  const scrollbarThumbRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollX: number;
  } | null>(null);
  const touchPointsRef = useRef(new Map<number, { x: number; y: number }>());
  const touchGestureRef = useRef<TouchGesture | null>(null);
  const suppressClickRef = useRef(false);
  const [zoom, setZoom] = useState(1);
  const [scrollX, setScrollX] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);

  const timelineWidth = Math.max(1, viewportWidth - ROW_HEADER_WIDTH);
  const maxScrollX = timelineWidth * (zoom - 1);
  const bars = Math.max(1, Math.ceil(totalBeats / 4));

  const lanes = useMemo<DrumLane[]>(() => {
    const kitLanes: DrumLane[] = pads.map((pad) => ({
      id: pad.padId,
      midi: pad.midi,
      key: pad.key,
      label: pad.label,
      subtitle: `${pad.sourceKind === 'sample' ? 'wav' : 'syn'} · ${pad.voice}`,
      tint: pad.tint,
      disabled: pad.disabled,
      muted: pad.muted,
      soloed: pad.soloed,
    }));
    const knownMidis = new Set(kitLanes.map((lane) => lane.midi));
    const extraMidis = [
      ...new Set(
        notes
          .map((note) => note.pitch)
          .filter((pitch) => !knownMidis.has(pitch)),
      ),
    ].sort((a, b) => b - a);
    for (const midi of extraMidis) {
      kitLanes.push({
        id: `extra-${midi}`,
        midi,
        key: '',
        label: `MIDI ${midi} · ${midiNoteName(midi, false)}`,
        subtitle: 'unassigned',
        tint: `var(${accentVar})`,
        disabled: false,
        muted: false,
        soloed: false,
      });
    }
    return kitLanes;
  }, [accentVar, notes, pads]);

  const notesByMidi = useMemo(() => {
    const map = new Map<number, LaneNote[]>();
    notes.forEach((note, index) => {
      const list = map.get(note.pitch) ?? [];
      list.push({ note, index });
      map.set(note.pitch, list);
    });
    return map;
  }, [notes]);

  const selectedNote =
    selectedIndex != null ? notes[selectedIndex] : undefined;
  const focusMidi = selectedNote?.pitch ?? selectedPadMidi ?? null;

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
    const viewport = laneViewportRef.current;
    if (!viewport || focusMidi == null) return;
    const index = lanes.findIndex((lane) => lane.midi === focusMidi);
    if (index < 0) return;
    const rowTop = index * LANE_ROW_HEIGHT;
    const rowBottom = rowTop + LANE_ROW_HEIGHT;
    const viewTop = viewport.scrollTop;
    const viewBottom = viewTop + viewport.clientHeight;
    if (rowTop < viewTop) {
      viewport.scrollTop = rowTop;
    } else if (rowBottom > viewBottom) {
      viewport.scrollTop = rowBottom - viewport.clientHeight;
    }
  }, [focusMidi, lanes]);

  useEffect(() => {
    return subscribePlayhead((beat) => {
      const root = viewportRef.current;
      if (!root) return;
      const wrapped = ((beat % totalBeats) + totalBeats) % totalBeats;
      const pct = (wrapped / Math.max(totalBeats, 1)) * 100;
      root
        .querySelectorAll<HTMLElement>('[data-drum-playhead]')
        .forEach((element) => {
          element.style.left = `${pct}%`;
        });
    });
  }, [totalBeats]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    function onWheel(event: WheelEvent) {
      const zoomGesture = event.ctrlKey || event.metaKey;
      const horizontal =
        event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (!zoomGesture && !horizontal) return;
      event.preventDefault();
      if (zoomGesture) {
        const rect = timelineRef.current?.getBoundingClientRect();
        const width = Math.max(
          1,
          rect?.width ?? viewportWidth - ROW_HEADER_WIDTH,
        );
        const localX = clamp(
          event.clientX - (rect?.left ?? 0),
          0,
          width,
        );
        const beatRatio = (scrollX + localX) / (width * zoom);
        const nextZoom = clamp(
          zoom * Math.exp(-event.deltaY * 0.0025),
          MIN_ZOOM,
          MAX_ZOOM,
        );
        setZoom(nextZoom);
        setScrollX(
          clamp(
            beatRatio * width * nextZoom - localX,
            0,
            width * (nextZoom - 1),
          ),
        );
        return;
      }
      const delta = event.shiftKey ? event.deltaY : event.deltaX;
      if (maxScrollX > 0) {
        setScrollX((current) => clamp(current + delta, 0, maxScrollX));
      }
    }
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [maxScrollX, scrollX, viewportWidth, zoom]);

  function handleTouchPointerDown(
    event: ReactPointerEvent<HTMLDivElement>,
  ): void {
    if (event.pointerType !== 'touch') return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    if (touchPointsRef.current.size === 0) suppressClickRef.current = false;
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
      const rect = timelineRef.current?.getBoundingClientRect();
      const timelineWidthNow = Math.max(1, rect?.width ?? timelineWidth);
      const centerX = clamp(
        (first.x + second.x) / 2 - (rect?.left ?? 0),
        0,
        timelineWidthNow,
      );
      const distance = Math.max(
        1,
        Math.hypot(first.x - second.x, first.y - second.y),
      );
      touchGestureRef.current = {
        kind: 'pinch',
        pointerIds: [firstId, secondId],
        startDistance: distance,
        startZoom: zoom,
        anchorBeat: (scrollX + centerX) / (timelineWidthNow * zoom),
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
      viewport.setPointerCapture(event.pointerId);
    }
  }

  function handleTouchPointerMove(
    event: ReactPointerEvent<HTMLDivElement>,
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
    if (
      gesture?.kind === 'pinch' &&
      gesture.pointerIds.includes(event.pointerId)
    ) {
      const first = touchPointsRef.current.get(gesture.pointerIds[0]!);
      const second = touchPointsRef.current.get(gesture.pointerIds[1]!);
      if (!first || !second) return;
      const rect = timelineRef.current?.getBoundingClientRect();
      const width = Math.max(1, rect?.width ?? timelineWidth);
      const centerX = clamp(
        (first.x + second.x) / 2 - (rect?.left ?? 0),
        0,
        width,
      );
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
          gesture.anchorBeat * width * nextZoom - centerX,
          0,
          width * (nextZoom - 1),
        ),
      );
      event.preventDefault();
      return;
    }
    if (gesture?.kind === 'ruler' && gesture.pointerId === event.pointerId) {
      const deltaX = event.clientX - gesture.startX;
      if (!gesture.dragging && Math.abs(deltaX) >= 8) gesture.dragging = true;
      if (gesture.dragging) {
        const rect = timelineRef.current?.getBoundingClientRect();
        const width = Math.max(1, rect?.width ?? timelineWidth);
        setScrollX(
          clamp(
            gesture.startScrollX - deltaX,
            0,
            width * (zoom - 1),
          ),
        );
        event.preventDefault();
      }
    }
  }

  function handleTouchPointerUp(
    event: ReactPointerEvent<HTMLDivElement>,
  ): void {
    if (event.pointerType !== 'touch') return;
    touchPointsRef.current.delete(event.pointerId);
    const gesture = touchGestureRef.current;
    if (
      (gesture?.kind === 'pinch' &&
        gesture.pointerIds.includes(event.pointerId)) ||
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
    event: ReactPointerEvent<HTMLDivElement>,
  ): void {
    const track = scrollbarRef.current;
    const thumb = scrollbarThumbRef.current;
    if (!track || !thumb || zoom <= 1) return;
    const trackRect = track.getBoundingClientRect();
    const thumbRect = thumb.getBoundingClientRect();
    let nextScrollX = scrollX;
    if (event.target !== thumb) {
      const thumbTravel = Math.max(1, trackRect.width - thumbRect.width);
      nextScrollX = clamp(
        ((event.clientX - trackRect.left - thumbRect.width / 2) /
          thumbTravel) *
          maxScrollX,
        0,
        maxScrollX,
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
    event: ReactPointerEvent<HTMLDivElement>,
  ): void {
    const drag = dragRef.current;
    const track = scrollbarRef.current;
    const thumb = scrollbarThumbRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !track || !thumb) {
      return;
    }
    const travel = Math.max(1, track.clientWidth - thumb.clientWidth);
    setScrollX(
      clamp(
        drag.startScrollX +
          ((event.clientX - drag.startX) / travel) * maxScrollX,
        0,
        maxScrollX,
      ),
    );
  }

  function handleScrollbarPointerUp(
    event: ReactPointerEvent<HTMLDivElement>,
  ): void {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const track = scrollbarRef.current;
    if (track?.hasPointerCapture(event.pointerId)) {
      track.releasePointerCapture(event.pointerId);
    }
  }

  function handleScrollbarKeyDown(
    event: ReactKeyboardEvent<HTMLDivElement>,
  ): void {
    if (maxScrollX <= 0) return;
    const step = timelineWidth * 0.1;
    if (event.key === 'ArrowLeft') {
      setScrollX((current) => clamp(current - step, 0, maxScrollX));
    } else if (event.key === 'ArrowRight') {
      setScrollX((current) => clamp(current + step, 0, maxScrollX));
    } else if (event.key === 'Home') {
      setScrollX(0);
    } else if (event.key === 'End') {
      setScrollX(maxScrollX);
    } else {
      return;
    }
    event.preventDefault();
  }

  const gridStyle = useMemo<CSSProperties>(() => {
    const safeTotalBeats = Math.max(1, totalBeats);
    const barPct = (4 / safeTotalBeats) * 100;
    const beatPct = (1 / safeTotalBeats) * 100;
    const stepPct = (0.25 / safeTotalBeats) * 100;
    const images = [
      'linear-gradient(to right, color-mix(in oklch, var(--studio-border) 85%, transparent) 1px, transparent 1px)',
    ];
    const sizes = [`${barPct}% 100%`];
    if (zoom >= BEAT_GRID_MIN_ZOOM) {
      images.push(
        'linear-gradient(to right, color-mix(in oklch, var(--studio-border) 45%, transparent) 1px, transparent 1px)',
      );
      sizes.push(`${beatPct}% 100%`);
    }
    if (zoom >= STEP_GRID_MIN_ZOOM) {
      images.push(
        'linear-gradient(to right, color-mix(in oklch, var(--studio-border) 24%, transparent) 1px, transparent 1px)',
      );
      sizes.push(`${stepPct}% 100%`);
    }
    return {
      backgroundImage: images.join(', '),
      backgroundSize: sizes.join(', '),
    };
  }, [totalBeats, zoom]);

  const selectedMidi = selectedPadMidi;

  return (
    <div
      ref={viewportRef}
      role="region"
      aria-label="Drum pattern lanes"
      className="shrink-0 border-b border-studio-border bg-studio-bg"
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
        className="flex border-b border-studio-border/60 bg-studio-card/60"
        style={{ height: RULER_HEIGHT }}
      >
        <div
          className="flex shrink-0 items-center justify-between border-r border-studio-border/60 px-2 font-mono text-[7px] uppercase tracking-[0.12em] text-studio-muted"
          style={{ width: ROW_HEADER_WIDTH }}
        >
          <span>Pads</span>
          <span>{pads.length}</span>
        </div>
        <div
          ref={timelineRef}
          data-timeline-ruler
          className="relative min-w-0 flex-1 overflow-hidden"
        >
          <div
            className="relative h-full"
            style={{
              width: `${zoom * 100}%`,
              transform: `translateX(-${scrollX}px)`,
            }}
          >
            {Array.from({ length: bars + 1 }, (_, bar) => {
              const left = (bar * 4 * 100) / Math.max(1, totalBeats);
              if (left > 100) return null;
              return (
                <span
                  key={bar}
                  className="absolute top-0.5 font-mono text-[8px] leading-none text-studio-muted"
                  style={{
                    left: `${left}%`,
                    paddingLeft: bar === bars ? 0 : 4,
                  }}
                >
                  {bar < bars ? bar + 1 : ''}
                </span>
              );
            })}
            <div
              data-drum-playhead
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 z-20 w-px bg-studio-fg"
              style={{ left: 0 }}
            />
          </div>
        </div>
      </div>

      <div
        ref={laneViewportRef}
        className="overflow-x-hidden overflow-y-auto"
        style={{ maxHeight: MAX_LANE_VIEWPORT_HEIGHT, touchAction: 'pan-y' }}
      >
        <div
          className="relative"
          onClick={() => onSelectIndex(null)}
        >
          {lanes.map((lane) => {
            const isLaneSelected =
              selectedMidi != null && lane.midi === selectedMidi;
            const dimmed = lane.disabled || lane.muted;
            const laneNotes = notesByMidi.get(lane.midi) ?? [];
            const baseBg = `color-mix(in oklch, ${lane.tint} 4%, var(--studio-bg))`;
            const selectedBg = `color-mix(in oklch, ${lane.tint} 12%, var(--studio-bg))`;
            const laneBg = isLaneSelected ? selectedBg : baseBg;
            return (
              <div
                key={lane.id}
                className="flex border-b border-studio-border/35 last:border-b-0"
                style={{ height: LANE_ROW_HEIGHT }}
              >
                <div
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 border-r border-studio-border/60 px-2',
                    dimmed && 'opacity-60',
                  )}
                  style={{
                    width: ROW_HEADER_WIDTH,
                    backgroundColor: laneBg,
                    boxShadow: isLaneSelected
                      ? `inset 2px 0 0 ${lane.tint}`
                      : undefined,
                  }}
                >
                  {lane.key && (
                    <span
                      className="flex size-4 shrink-0 items-center justify-center rounded-sm border font-mono text-[8px] font-bold"
                      style={{
                        color: lane.tint,
                        borderColor: `color-mix(in oklch, ${lane.tint} 30%, transparent)`,
                        backgroundColor: `color-mix(in oklch, ${lane.tint} 8%, transparent)`,
                      }}
                    >
                      {lane.key}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        'block truncate text-[10px] font-semibold leading-tight',
                        isLaneSelected ? 'text-studio-fg' : 'text-studio-fg/85',
                      )}
                    >
                      {lane.label}
                    </span>
                    <span className="block truncate font-mono text-[7px] uppercase tracking-[0.08em] text-studio-muted">
                      {lane.subtitle}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-0.5">
                    {lane.disabled && (
                      <span className="rounded-sm bg-studio-bg/80 px-1 font-mono text-[7px] font-bold text-studio-muted">
                        OFF
                      </span>
                    )}
                    {lane.muted && (
                      <span className="rounded-sm bg-studio-bg/80 px-1 font-mono text-[7px] font-bold text-studio-muted">
                        M
                      </span>
                    )}
                    {lane.soloed && (
                      <span
                        className="rounded-sm px-1 font-mono text-[7px] font-bold text-studio-fg"
                        style={{
                          backgroundColor: `color-mix(in oklch, ${lane.tint} 32%, var(--studio-bg))`,
                        }}
                      >
                        S
                      </span>
                    )}
                  </span>
                </div>
                <div
                  className="relative min-w-0 flex-1 overflow-hidden"
                  style={{ backgroundColor: laneBg }}
                >
                  <div
                    className="relative h-full"
                    style={{
                      width: `${zoom * 100}%`,
                      transform: `translateX(-${scrollX}px)`,
                      ...gridStyle,
                      boxShadow:
                        'inset -1px 0 0 color-mix(in oklch, var(--studio-border) 85%, transparent)',
                    }}
                  >
                    {laneNotes.map(({ note, index }) => {
                      const selected = selectedIndex === index;
                      const hitOffsets = getNoteHitOffsets(note);
                      const hitCount = hitOffsets.length;
                      const rollLabel = note.roll
                        ? ROLL_RATE_LABELS[note.roll]
                        : hitCount > 1
                          ? `${hitCount} hits`
                          : null;
                      const pan = note.pan ?? 0;
                      const panLabel =
                        Math.abs(pan) >= 0.05
                          ? `${pan < 0 ? 'L' : 'R'} ${Math.round(Math.abs(pan) * 100)}%`
                          : null;
                      const tune = note.tune ?? 0;
                      const tuneLabel =
                        Math.abs(tune) >= 0.05
                          ? `${tune > 0 ? '+' : ''}${tune.toFixed(1)} st`
                          : null;
                      const details = [
                        lane.label,
                        `beat ${note.startBeat.toFixed(2)}`,
                        `len ${note.durationBeats.toFixed(2)}`,
                        `vel ${note.velocity}`,
                        rollLabel ? `roll ${rollLabel}` : null,
                        panLabel ? `pan ${panLabel}` : null,
                        tuneLabel ? `tune ${tuneLabel}` : null,
                      ].filter(Boolean);
                      return (
                        <button
                          key={index}
                          type="button"
                          aria-pressed={selected}
                          aria-label={`${lane.label} note at beat ${note.startBeat.toFixed(2)}, velocity ${note.velocity}`}
                          title={details.join(' · ')}
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelectIndex(index);
                          }}
                          className={cn(
                            'group absolute z-10 rounded-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                            selected
                              ? 'ring-2 ring-studio-fg ring-offset-1 ring-offset-studio-bg'
                              : 'hover:ring-1 hover:ring-studio-fg/70',
                          )}
                          style={{
                            left: `${(note.startBeat / Math.max(1, totalBeats)) * 100}%`,
                            width: `${(note.durationBeats / Math.max(1, totalBeats)) * 100}%`,
                            minWidth: 8,
                            top: 4,
                            height: LANE_ROW_HEIGHT - 8,
                            opacity: dimmed ? 0.6 : 1,
                            zIndex: selected ? 15 : 10,
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 rounded-[3px]"
                            style={{
                              backgroundColor: lane.tint,
                              opacity: velocityAlpha(note.velocity),
                            }}
                          />
                          {hitCount > 1 && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-1 top-1 flex flex-col gap-[1.5px]"
                            >
                              {Array.from(
                                { length: Math.min(hitCount, 5) },
                                (_, line) => (
                                  <span
                                    key={line}
                                    className="block h-px w-full rounded-full"
                                    style={{
                                      backgroundColor: 'rgb(0 0 0 / 0.48)',
                                    }}
                                  />
                                ),
                              )}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    <div
                      data-drum-playhead
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 z-20 w-px bg-studio-fg"
                      style={{ left: 0 }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {zoom > 1 && (
        <div className="flex items-center" style={{ height: 14 }}>
          <div className="shrink-0" style={{ width: ROW_HEADER_WIDTH }} />
          <div
            ref={scrollbarRef}
            role="scrollbar"
            aria-label="Drum pattern lanes horizontal scrollbar"
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={
              maxScrollX > 0 ? Math.round((scrollX / maxScrollX) * 100) : 0
            }
            tabIndex={0}
            onPointerDown={handleScrollbarPointerDown}
            onPointerMove={handleScrollbarPointerMove}
            onPointerUp={handleScrollbarPointerUp}
            onPointerCancel={handleScrollbarPointerUp}
            onKeyDown={handleScrollbarKeyDown}
            className="relative mx-1 h-3 min-w-0 flex-1 cursor-pointer touch-none"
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
                left:
                  maxScrollX > 0
                    ? `${(scrollX / maxScrollX) * (100 - 100 / zoom)}%`
                    : '0%',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
