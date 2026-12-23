'use client';

import { useEffect, useRef } from 'react';
import {
  Application,
  Container,
  Graphics,
  Text,
  type TextStyleOptions,
} from 'pixi.js';
import {
  getScaleMidiNotes,
  getScalePitchClasses,
  isRootMidiNote,
  midiNoteName,
  nextScaleMidiNote,
  pitchClassFromName,
  prefersFlatsForRoot,
  snapToNearestScaleNote,
} from '@velodeck/shared';
import { resolveStagePalette, type StagePalette } from './colors';
import { StageAmbience } from './StageAmbience';
import { StageFallback } from './StageFallback';
import { usePixiApp, type StageSize } from './use-pixi-app';
import {
  DEFAULT_SNAP_BEATS as SNAP,
  clampValue as clamp,
  findNoteHit as findNoteHitInGrid,
  moveNoteTarget,
  noteRenderWidth,
  notesEqual,
  resizeNoteDuration,
  snapBeat,
  velocityFromLaneY,
  type NoteHit,
  type NoteRollRate,
} from './note-interactions';

export interface StageNote {
  pitch: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
  repeat?: number;
  roll?: NoteRollRate;
  pan?: number;
  tune?: number;
}

export type StageEditorTool = 'draw' | 'erase' | 'lasso';

export interface PianoRollStageProps {
  notes: StageNote[];
  accentVar?: string;
  drumMode?: boolean;
  loopBars: number;
  musicalKey: string;
  scale: string;
  tool: StageEditorTool;
  scaleLock: boolean;
  foldScale?: boolean;
  lassoBars: [number, number] | null;
  themeKey?: string;
  autoCenterKey?: string;
  subscribePlayhead: (listener: (beat: number) => void) => () => void;
  onNotesChange: (notes: StageNote[]) => void;
  onAudition: (pitch: number, velocity: number) => void;
  onLassoChange: (bars: [number, number] | null) => void;
  className?: string;
}

const PIANO_KEY_WIDTH = 60;
const MIN_MIDI = 24;
const MAX_MIDI = 84;
const ROW_HEIGHT = 14;
const VELOCITY_HEIGHT = 44;
const TOTAL_ROWS = MAX_MIDI - MIN_MIDI + 1;
const TOTAL_ROWS_HEIGHT = TOTAL_ROWS * ROW_HEIGHT;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
/** Match the arrangement timeline: hide finer subdivisions when zoomed out. */
const BEAT_GRID_MIN_ZOOM = 1.5;
const STEP_GRID_MIN_ZOOM = 2.5;

const DRUM_LABELS: Record<number, string> = {
  36: 'Kick',
  38: 'Snare',
  39: 'Clap',
  42: 'Shaker',
  46: 'OpenHat',
};

const BLACK_KEYS = new Set([1, 3, 6, 8, 10]);

interface Layout {
  width: number;
  height: number;
  keysW: number;
  velH: number;
  gridH: number;
  gridW: number;
  totalBeats: number;
  basePxPerBeat: number;
  pxPerBeat: number;
  maxScrollX: number;
  maxScrollY: number;
}

type Interaction =
  | {
      mode: 'move';
      pointerId: number;
      noteIndex: number;
      original: StageNote;
      grabOffsetBeats: number;
      startPointerPitch: number;
      lastAuditionPitch: number;
      dirty: boolean;
    }
  | {
      mode: 'resize';
      pointerId: number;
      noteIndex: number;
      original: StageNote;
      dirty: boolean;
    }
  | {
      mode: 'velocity';
      pointerId: number;
      noteIndex: number;
      dirty: boolean;
    }
  | {
      mode: 'erase';
      pointerId: number;
      erasedAny: boolean;
    }
  | {
      mode: 'lasso';
      pointerId: number;
      startBar: number;
    };

interface HoverState {
  pitch: number;
  beat: number;
}

interface PianoScene {
  app: Application;
  bg: Graphics;
  keys: Graphics;
  gridMask: Graphics;
  gridLayer: Container;
  gridGfx: Graphics;
  hoverGfx: Graphics;
  notesGfx: Graphics;
  playheadGfx: Graphics;
  velMask: Graphics;
  velLayer: Container;
  velGfx: Graphics;
  labelsLayer: Container;
  labels: Map<number, Text>;
  velLabel: Text;
  palette: StagePalette;
  drumMode: boolean;
}

export function PianoRollStage(props: PianoRollStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const horizontalScrollRef = useRef<HTMLDivElement | null>(null);
  const horizontalScrollThumbRef = useRef<HTMLDivElement | null>(null);
  const horizontalScrollDragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollX: number;
  } | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const sceneRef = useRef<PianoScene | null>(null);
  const dimsRef = useRef<StageSize>({ width: 1, height: 1 });
  const viewRef = useRef({ zoom: 1, scrollX: 0, scrollY: 0 });
  const touchPointsRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{
    pointerIds: number[];
    startDistance: number;
    startZoom: number;
    anchorBeat: number;
  } | null>(null);
  const paletteRef = useRef<StagePalette | null>(null);
  const draftRef = useRef<StageNote[] | null>(null);
  const selectedRef = useRef<number | null>(null);
  const lassoRef = useRef<[number, number] | null>(props.lassoBars);
  const hoverRef = useRef<HoverState | null>(null);
  const hoverHitRef = useRef<NoteHit | null>(null);
  const interactionRef = useRef<Interaction | null>(null);
  const playheadBeatRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  // ---------------------------------------------------------------------------
  // Layout & hit-testing helpers (read refs only so listeners can stay stable)
  // ---------------------------------------------------------------------------

  function getLayout(): Layout {
    const { width, height } = dimsRef.current;
    const totalBeats = Math.max(1, propsRef.current.loopBars * 4);
    const keysW = PIANO_KEY_WIDTH;
    const velH = VELOCITY_HEIGHT;
    const gridH = Math.max(1, height - velH);
    const gridW = Math.max(1, width - keysW);
    const basePxPerBeat = gridW / totalBeats;
    const zoom = viewRef.current.zoom;
    const pxPerBeat = basePxPerBeat * zoom;
    const maxScrollX = Math.max(0, totalBeats * pxPerBeat - gridW);
    const totalRowsHeight = getVisiblePitches().length * ROW_HEIGHT;
    const maxScrollY = Math.max(0, totalRowsHeight - gridH);
    return {
      width,
      height,
      keysW,
      velH,
      gridH,
      gridW,
      totalBeats,
      basePxPerBeat,
      pxPerBeat,
      maxScrollX,
      maxScrollY,
    };
  }

  function clampView(): void {
    const layout = getLayout();
    const view = viewRef.current;
    view.zoom = clamp(view.zoom, MIN_ZOOM, MAX_ZOOM);
    view.scrollX = clamp(view.scrollX, 0, layout.maxScrollX);
    view.scrollY = clamp(view.scrollY, 0, layout.maxScrollY);
  }

  function getPoint(event: { clientX: number; clientY: number }): { x: number; y: number } {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function getVisiblePitches(): number[] {
    const props = propsRef.current;
    const folded = Boolean(props.foldScale && props.scaleLock && !props.drumMode);
    if (!folded) {
      return Array.from({ length: TOTAL_ROWS }, (_, index) => MAX_MIDI - index);
    }
    const root = pitchClassFromName(props.musicalKey);
    return getScaleMidiNotes(MIN_MIDI, MAX_MIDI, root, props.scale).reverse();
  }

  function getScaleRoot(): number {
    return pitchClassFromName(propsRef.current.musicalKey);
  }

  function isScaleConstrained(): boolean {
    const props = propsRef.current;
    return Boolean(props.scaleLock && !props.drumMode);
  }

  function constrainPitch(pitch: number): number {
    if (!isScaleConstrained()) return pitch;
    const props = propsRef.current;
    return snapToNearestScaleNote(
      pitch,
      pitchClassFromName(props.musicalKey),
      props.scale,
    );
  }

  function pitchAtY(y: number): number {
    const pitches = getVisiblePitches();
    const row = clamp(
      Math.floor((y + viewRef.current.scrollY) / ROW_HEIGHT),
      0,
      Math.max(0, pitches.length - 1),
    );
    return pitches[row] ?? MIN_MIDI;
  }

  function beatAtX(x: number, layout: Layout): number {
    return (x - layout.keysW + viewRef.current.scrollX) / layout.pxPerBeat;
  }

  function defaultCursor(): string {
    const tool = propsRef.current.tool;
    return tool === 'erase' ? 'cell' : tool === 'lasso' ? 'copy' : 'crosshair';
  }

  function setCursor(cursor: string): void {
    const canvas = canvasRef.current;
    if (canvas && canvas.style.cursor !== cursor) {
      canvas.style.cursor = cursor;
    }
  }

  function findNoteHit(notes: readonly StageNote[], x: number, y: number): NoteHit | null {
    const layout = getLayout();
    const view = viewRef.current;
    return findNoteHitInGrid(notes, x, y, {
      minPitch: MIN_MIDI,
      maxPitch: MAX_MIDI,
      rowHeight: ROW_HEIGHT,
      keysWidth: layout.keysW,
      gridHeight: layout.gridH,
      pxPerBeat: layout.pxPerBeat,
      scrollX: view.scrollX,
      scrollY: view.scrollY,
      pitches: getVisiblePitches(),
    });
  }

  function findNearestNoteByBeat(notes: StageNote[], beat: number): number | null {
    let bestIndex: number | null = null;
    let bestDistance = Infinity;
    for (let index = 0; index < notes.length; index++) {
      const note = notes[index]!;
      const distance = Math.abs(note.startBeat - beat);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    return bestDistance <= 0.35 ? bestIndex : null;
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  function scheduleRedraw(): void {
    if (typeof window === 'undefined') return;
    if (rafRef.current != null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      redrawAll();
    });
  }

  function getOrCreateLabel(scene: PianoScene, pitch: number, text: string): Text {
    let label = scene.labels.get(pitch);
    if (label) return label;
    const isDrum = scene.drumMode;
    const style: TextStyleOptions = {
      fontFamily: isDrum
        ? 'Inter, ui-sans-serif, system-ui, sans-serif'
        : 'JetBrains Mono, ui-monospace, monospace',
      fontSize: 9,
      fontWeight: '600',
      fill: isDrum ? scene.palette.accent : scene.palette.muted,
      letterSpacing: 0.2,
    };
    label = new Text({ text, style });
    scene.labels.set(pitch, label);
    scene.labelsLayer.addChild(label);
    return label;
  }

  function destroyLabels(scene: PianoScene): void {
    for (const label of scene.labels.values()) {
      scene.labelsLayer.removeChild(label);
      label.destroy();
    }
    scene.labels.clear();
  }

  function redrawAll(): void {
    const scene = sceneRef.current;
    if (!scene) return;
    clampView();

    const layout = getLayout();
    const view = viewRef.current;
    const horizontalScroll = horizontalScrollRef.current;
    const horizontalScrollThumb = horizontalScrollThumbRef.current;
    if (horizontalScroll && horizontalScrollThumb) {
      const hasHorizontalOverflow = layout.maxScrollX > 0;
      horizontalScroll.style.display = hasHorizontalOverflow ? 'block' : 'none';
      if (hostRef.current) {
        hostRef.current.style.bottom = hasHorizontalOverflow ? '12px' : '0';
      }
      const visibleRatio = layout.gridW / (layout.gridW + layout.maxScrollX);
      const thumbWidth = Math.max(12, visibleRatio * 100);
      horizontalScrollThumb.style.width = `${thumbWidth}%`;
      horizontalScrollThumb.style.left = `${
        (view.scrollX / layout.maxScrollX) * (100 - thumbWidth) || 0
      }%`;
      horizontalScroll.setAttribute(
        'aria-valuenow',
        String(Math.round((view.scrollX / layout.maxScrollX) * 100) || 0),
      );
      if (!hasHorizontalOverflow) {
        horizontalScrollThumb.style.width = '100%';
      }
    }
    const props = propsRef.current;
    const palette = scene.palette;
    const notes = draftRef.current ?? props.notes;
    const { width, height, keysW, velH, gridH, gridW, totalBeats, pxPerBeat } = layout;
    const { scrollX, scrollY } = view;
    const drumMode = scene.drumMode;
    const scaleRoot = pitchClassFromName(props.musicalKey);
    const allowed = getScalePitchClasses(scaleRoot, props.scale);
    const preferFlats = prefersFlatsForRoot(scaleRoot);
    const pitches = getVisiblePitches();

    // Background & panel fills
    scene.bg.clear();
    scene.bg.rect(0, 0, width, height).fill(palette.bg);
    scene.bg.rect(0, gridH, keysW, velH).fill(palette.card);
    scene.bg.rect(keysW, gridH, gridW, 1).fill({ color: palette.border, alpha: 0.55 });
    scene.bg.rect(0, gridH, width, 1).fill({ color: palette.border, alpha: 0.55 });

    // Masks
    scene.gridMask.clear();
    scene.gridMask.rect(keysW, 0, gridW, gridH).fill(0xffffff);
    scene.velMask.clear();
    scene.velMask.rect(keysW, gridH, gridW, velH).fill(0xffffff);

    scene.gridGfx.clear();
    scene.keys.clear();
    scene.notesGfx.clear();
    scene.velGfx.clear();

    // Visible pitch rows
    const firstRow = Math.max(0, Math.floor(scrollY / ROW_HEIGHT));
    const lastRow = Math.min(
      pitches.length - 1,
      Math.ceil((scrollY + gridH) / ROW_HEIGHT),
    );

    for (const label of scene.labels.values()) {
      label.visible = false;
    }

    for (let row = firstRow; row <= lastRow; row++) {
      const y = row * ROW_HEIGHT - scrollY;
      const pitch = pitches[row]!;
      const semitone = ((pitch % 12) + 12) % 12;
      const isBlack = BLACK_KEYS.has(semitone);
      const inScale = drumMode || !props.scaleLock || allowed.has(semitone);
      const isRoot =
        !drumMode && props.scaleLock && isRootMidiNote(pitch, scaleRoot);
      const rowColor = !inScale ? palette.bg : isBlack ? palette.elevated : palette.card;

      scene.gridGfx
        .rect(keysW, y, gridW, ROW_HEIGHT)
        .fill({ color: rowColor, alpha: inScale ? 1 : 0.55 });
      if (isRoot) {
        scene.gridGfx
          .rect(keysW, y, gridW, ROW_HEIGHT)
          .fill({ color: palette.accent, alpha: 0.08 });
      }

      const drumLabel = drumMode ? DRUM_LABELS[pitch] : undefined;
      const keyColor = drumLabel ? palette.elevated : isBlack ? palette.elevated : palette.card;
      scene.keys
        .rect(0, y, keysW - 1, ROW_HEIGHT - 0.5)
        .fill({ color: keyColor });
      if (isRoot) {
        scene.keys
          .rect(0, y, keysW - 1, ROW_HEIGHT - 0.5)
          .fill({ color: palette.accent, alpha: 0.16 });
      }

      scene.gridGfx
        .moveTo(keysW, y + ROW_HEIGHT - 0.5)
        .lineTo(width, y + ROW_HEIGHT - 0.5)
        .stroke({ width: 0.5, color: palette.border, alpha: 0.16 });
      scene.keys
        .moveTo(0, y + ROW_HEIGHT - 0.5)
        .lineTo(keysW - 1, y + ROW_HEIGHT - 0.5)
        .stroke({ width: 0.5, color: palette.border, alpha: 0.25 });

      if (drumLabel) {
        const label = getOrCreateLabel(scene, pitch, drumLabel);
        label.x = 5;
        label.y = y + 1;
        label.visible = true;
      } else if (!drumMode && (semitone === 0 || isRoot)) {
        const label = getOrCreateLabel(
          scene,
          pitch,
          isRoot ? midiNoteName(pitch, preferFlats) : `C${Math.floor(pitch / 12) - 1}`,
        );
        label.x = 5;
        label.y = y + 1;
        label.visible = true;
      }
    }

    // Vertical beat / bar grid (progressive detail by zoom, like ArrangeStage)
    const showBeatGrid = view.zoom >= BEAT_GRID_MIN_ZOOM;
    const showStepGrid = view.zoom >= STEP_GRID_MIN_ZOOM;
    const totalSteps = Math.round(totalBeats * 4);
    for (let step = 0; step <= totalSteps; step++) {
      const beat = step / 4;
      const x = Math.round(keysW + beat * pxPerBeat - scrollX) + 0.5;
      if (x < keysW - 1 || x > width + 1) continue;
      const isBar = step % 16 === 0;
      const isBeat = step % 4 === 0;
      if (!isBar && !showBeatGrid) continue;
      if (!isBeat && !showStepGrid) continue;
      scene.gridGfx
        .moveTo(x, 0)
        .lineTo(x, gridH)
        .stroke({
          width: isBar ? 1 : 0.75,
          color: palette.border,
          alpha: isBar ? 0.55 : isBeat ? 0.28 : 0.1,
        });
    }

    // Lasso bar selection
    const lasso = lassoRef.current;
    if (lasso) {
      const [barStart, barEnd] = lasso;
      const x1 = keysW + (barStart - 1) * 4 * pxPerBeat - scrollX;
      const x2 = keysW + barEnd * 4 * pxPerBeat - scrollX;
      scene.gridGfx
        .rect(x1, 0, x2 - x1, gridH)
        .fill({ color: palette.primary, alpha: 0.12 });
      scene.gridGfx
        .rect(x1, 0, x2 - x1, gridH)
        .stroke({ width: 1.5, color: palette.primary, alpha: 0.7 });
    }

    // Velocity lane bars
    for (let index = 0; index < notes.length; index++) {
      const note = notes[index]!;
      const x = keysW + note.startBeat * pxPerBeat - scrollX;
      if (x < keysW - 4 || x > width) continue;
      const barHeight = Math.max(4, (clamp(note.velocity, 0, 127) / 127) * (velH - 8));
      scene.velGfx
        .rect(x, gridH + velH - barHeight - 2, 4, barHeight)
        .fill({
          color: selectedRef.current === index ? palette.fg : palette.accent,
          alpha: selectedRef.current === index ? 0.95 : 0.82,
        });
    }

    // Notes
    for (let index = 0; index < notes.length; index++) {
      const note = notes[index]!;
      if (note.pitch < MIN_MIDI || note.pitch > MAX_MIDI) continue;
      const row = pitches.indexOf(note.pitch);
      if (row < 0) continue;
      const y = row * ROW_HEIGHT - scrollY + 1.5;
      if (y + ROW_HEIGHT < 0 || y > gridH) continue;
      const x = keysW + note.startBeat * pxPerBeat - scrollX;
      const w = noteRenderWidth(note.durationBeats, pxPerBeat);
      if (x > width || x + w < keysW) continue;
      const alpha = 0.45 + (clamp(note.velocity, 0, 127) / 127) * 0.55;
      const height = ROW_HEIGHT - 3;

      scene.notesGfx
        .roundRect(x, y, w, height, 2.5)
        .fill({ color: palette.accent, alpha });

      if (selectedRef.current === index) {
        scene.notesGfx
          .roundRect(x, y, w, height, 2.5)
          .stroke({ width: 1.5, color: palette.fg, alpha: 0.85 });
      }
    }

    // Velocity label
    scene.velLabel.x = 18;
    scene.velLabel.y = gridH + 14;

    // Playhead
    scene.playheadGfx.clear();
    scene.playheadGfx
      .moveTo(0, 0)
      .lineTo(0, gridH)
      .stroke({ width: 5, color: palette.primary, alpha: 0.12 });
    scene.playheadGfx
      .moveTo(0, 0)
      .lineTo(0, gridH)
      .stroke({ width: 1.5, color: palette.fg, alpha: 0.85 });
    scene.playheadGfx
      .moveTo(-4, 0)
      .lineTo(4, 0)
      .lineTo(0, 6)
      .closePath()
      .fill({ color: palette.fg, alpha: 0.9 });
    scene.playheadGfx.x = keysW + playheadBeatRef.current * pxPerBeat - scrollX;

    redrawHover();
  }

  function redrawHover(): void {
    const scene = sceneRef.current;
    if (!scene) return;
    const gfx = scene.hoverGfx;
    gfx.clear();
    if (interactionRef.current) return;
    const props = propsRef.current;
    if (props.tool !== 'draw') return;
    const layout = getLayout();
    const hit = hoverHitRef.current;
    if (hit) {
      const notes = draftRef.current ?? props.notes;
      const note = notes[hit.index];
      if (!note) return;
      const row = getVisiblePitches().indexOf(note.pitch);
      if (row < 0) return;
      const y = row * ROW_HEIGHT - viewRef.current.scrollY + 1.5;
      const x = layout.keysW + note.startBeat * layout.pxPerBeat - viewRef.current.scrollX;
      const w = noteRenderWidth(note.durationBeats, layout.pxPerBeat);
      const height = ROW_HEIGHT - 3;
      if (hit.edge === 'resize') {
        gfx
          .rect(x + w - 2.5, y + 1, 2, height - 2)
          .fill({ color: scene.palette.fg, alpha: 0.85 });
      } else {
        gfx
          .roundRect(x, y, w, height, 2.5)
          .stroke({ width: 1, color: scene.palette.fg, alpha: 0.45 });
      }
      return;
    }
    const hover = hoverRef.current;
    if (!hover) return;
    const row = getVisiblePitches().indexOf(hover.pitch);
    if (row < 0) return;
    const y = row * ROW_HEIGHT - viewRef.current.scrollY + 1.5;
    const x = layout.keysW + hover.beat * layout.pxPerBeat - viewRef.current.scrollX;
    const w = Math.max(6, 0.5 * layout.pxPerBeat - 1);
    if (x + w < layout.keysW || x > layout.width) return;
    if (y + ROW_HEIGHT < 0 || y > layout.gridH) return;
    gfx
      .roundRect(x, y, w, ROW_HEIGHT - 3, 2.5)
      .fill({ color: scene.palette.accent, alpha: 0.22 });
    gfx
      .roundRect(x, y, w, ROW_HEIGHT - 3, 2.5)
      .stroke({ width: 1, color: scene.palette.accent, alpha: 0.55 });
  }

  function refreshPalette(): void {
    const container = containerRef.current;
    if (!container) return;
    const palette = resolveStagePalette(container, propsRef.current.accentVar);
    paletteRef.current = palette;
    const scene = sceneRef.current;
    if (!scene) return;
    const nextDrumMode = Boolean(propsRef.current.drumMode);
    scene.drumMode = nextDrumMode;
    scene.palette = palette;
    scene.velLabel.style.fill = palette.muted;
    destroyLabels(scene);
    redrawAll();
  }

  function centerOnTrack(): void {
    const layout = getLayout();
    const notes = propsRef.current.notes;
    if (notes.length === 0) {
      viewRef.current.scrollY = clamp(layout.maxScrollY / 2, 0, layout.maxScrollY);
      return;
    }
    const notePitches = notes.map((note) => note.pitch).sort((a, b) => a - b);
    const median = notePitches[Math.floor(notePitches.length / 2)] ?? 48;
    const visible = getVisiblePitches();
    let row = visible.indexOf(median);
    if (row < 0) {
      let bestDistance = Infinity;
      for (let index = 0; index < visible.length; index++) {
        const distance = Math.abs(visible[index]! - median);
        if (distance < bestDistance) {
          bestDistance = distance;
          row = index;
        }
      }
    }
    const target = Math.max(0, row) * ROW_HEIGHT - layout.gridH / 2 + ROW_HEIGHT / 2;
    viewRef.current.scrollY = clamp(target, 0, layout.maxScrollY);
  }

  // ---------------------------------------------------------------------------
  // Pointer & wheel interactions
  // ---------------------------------------------------------------------------

  function updateHover(x: number, y: number, layout: Layout): void {
    const props = propsRef.current;
    let next: HoverState | null = null;
    let nextHit: NoteHit | null = null;

    if (props.tool !== 'draw') {
      setCursor(defaultCursor());
    } else if (x >= layout.keysW && y >= layout.gridH) {
      setCursor('ns-resize');
    } else if (x < layout.keysW && y >= 0 && y < layout.gridH) {
      setCursor('pointer');
    } else if (x >= layout.keysW && y >= 0 && y < layout.gridH) {
      const pitch = constrainPitch(pitchAtY(y));
      if (pitch >= MIN_MIDI && pitch <= MAX_MIDI) {
        const notes = draftRef.current ?? props.notes;
        const hit = findNoteHit(notes, x, y);
        if (hit) {
          nextHit = hit;
          setCursor(hit.edge === 'resize' ? 'ew-resize' : 'grab');
        } else {
          const beat = clamp(
            snapBeat(beatAtX(x, layout)),
            0,
            Math.max(0, layout.totalBeats - 0.5),
          );
          next = { pitch, beat };
          setCursor('crosshair');
        }
      }
    } else {
      setCursor(defaultCursor());
    }

    const previous = hoverRef.current;
    const previousHit = hoverHitRef.current;
    const hoverChanged =
      (previous?.pitch ?? null) !== (next?.pitch ?? null) ||
      (previous?.beat ?? null) !== (next?.beat ?? null);
    const hitChanged =
      (previousHit?.index ?? null) !== (nextHit?.index ?? null) ||
      (previousHit?.edge ?? null) !== (nextHit?.edge ?? null);
    if (hoverChanged || hitChanged) {
      hoverRef.current = next;
      hoverHitRef.current = nextHit;
      redrawHover();
    }
  }

  function clearHover(): void {
    const hadHover = hoverRef.current != null || hoverHitRef.current != null;
    hoverRef.current = null;
    hoverHitRef.current = null;
    if (hadHover) redrawHover();
  }

  function eraseAt(x: number, y: number): void {
    const draft = draftRef.current;
    if (!draft) return;
    const hit = findNoteHit(draft, x, y);
    if (!hit) return;
    draft.splice(hit.index, 1);
    const interaction = interactionRef.current;
    if (interaction?.mode === 'erase') interaction.erasedAny = true;
    selectedRef.current = null;
    scheduleRedraw();
  }

  function updateVelocityAt(y: number): void {
    const interaction = interactionRef.current;
    const draft = draftRef.current;
    if (!interaction || interaction.mode !== 'velocity' || !draft) return;
    const layout = getLayout();
    const velocity = velocityFromLaneY(y, layout.gridH, layout.velH);
    const current = draft[interaction.noteIndex];
    if (!current || current.velocity === velocity) return;
    draft[interaction.noteIndex] = { ...current, velocity };
    interaction.dirty = true;
    scheduleRedraw();
  }

  function handlePointerDown(event: PointerEvent): void {
    const canvas = canvasRef.current;
    if (!canvas || !sceneRef.current) return;
    canvas.focus({ preventScroll: true });
    const { x, y } = getPoint(event);
    const layout = getLayout();
    const props = propsRef.current;
    const notes = draftRef.current ?? props.notes;

    if (event.pointerType === 'touch') {
      touchPointsRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      if (touchPointsRef.current.size === 2) {
        const [first, second] = [...touchPointsRef.current.values()];
        if (!first || !second) return;
        const centerX =
          (first.x + second.x) / 2 - canvas.getBoundingClientRect().left;
        const center = clamp(centerX, layout.keysW, layout.width);
        pinchRef.current = {
          pointerIds: [...touchPointsRef.current.keys()],
          startDistance: Math.max(
            1,
            Math.hypot(first.x - second.x, first.y - second.y),
          ),
          startZoom: viewRef.current.zoom,
          anchorBeat:
            (viewRef.current.scrollX + center - layout.keysW) / layout.pxPerBeat,
        };
        interactionRef.current = null;
        draftRef.current = null;
        canvas.setPointerCapture(event.pointerId);
        event.preventDefault();
        scheduleRedraw();
        return;
      }
    }

    // Piano key column: audition
    if (x < layout.keysW) {
      if (y >= 0 && y < layout.gridH) {
        const pitch = constrainPitch(pitchAtY(y));
        if (pitch >= MIN_MIDI && pitch <= MAX_MIDI) {
          props.onAudition(pitch, 100);
        }
      }
      return;
    }

    // Velocity lane
    if (y >= layout.gridH) {
      const beat = beatAtX(x, layout);
      const index = findNearestNoteByBeat(notes, beat);
      if (index == null) return;
      draftRef.current = notes.map((note) => ({ ...note }));
      selectedRef.current = index;
      interactionRef.current = {
        mode: 'velocity',
        pointerId: event.pointerId,
        noteIndex: index,
        dirty: false,
      };
      canvas.setPointerCapture(event.pointerId);
      clearHover();
      setCursor('ns-resize');
      updateVelocityAt(y);
      scheduleRedraw();
      return;
    }

    const rawBeat = beatAtX(x, layout);
    const pitch = constrainPitch(pitchAtY(y));
    const forceErase = event.button === 2 || props.tool === 'erase';

    if (forceErase) {
      draftRef.current = notes.slice();
      interactionRef.current = { mode: 'erase', pointerId: event.pointerId, erasedAny: false };
      canvas.setPointerCapture(event.pointerId);
      clearHover();
      setCursor('cell');
      eraseAt(x, y);
      return;
    }

    if (props.tool === 'lasso') {
      const bar = clamp(Math.floor(rawBeat / 4) + 1, 1, props.loopBars);
      lassoRef.current = [bar, bar];
      interactionRef.current = { mode: 'lasso', pointerId: event.pointerId, startBar: bar };
      canvas.setPointerCapture(event.pointerId);
      clearHover();
      setCursor('copy');
      scheduleRedraw();
      return;
    }

    // Draw tool
    const hit = findNoteHit(notes, x, y);
    if (hit) {
      draftRef.current = notes.map((note) => ({ ...note }));
      selectedRef.current = hit.index;
      const original = { ...draftRef.current[hit.index]! };
      props.onAudition(original.pitch, Math.round(original.velocity));
      clearHover();
      if (hit.edge === 'resize') {
        interactionRef.current = {
          mode: 'resize',
          pointerId: event.pointerId,
          noteIndex: hit.index,
          original,
          dirty: false,
        };
        setCursor('ew-resize');
      } else {
        interactionRef.current = {
          mode: 'move',
          pointerId: event.pointerId,
          noteIndex: hit.index,
          original,
          grabOffsetBeats: rawBeat - original.startBeat,
          startPointerPitch: pitch,
          lastAuditionPitch: original.pitch,
          dirty: false,
        };
        setCursor('grabbing');
      }
      canvas.setPointerCapture(event.pointerId);
      scheduleRedraw();
      return;
    }

    if (pitch < MIN_MIDI || pitch > MAX_MIDI) return;
    const startBeat = clamp(
      snapBeat(rawBeat),
      0,
      Math.max(0, layout.totalBeats - 0.5),
    );
    const newNote: StageNote = {
      pitch,
      startBeat,
      durationBeats: 0.5,
      velocity: 100,
    };
    const next = [...notes, newNote];
    const index = next.length - 1;
    draftRef.current = next;
    selectedRef.current = index;
    props.onAudition(pitch, 100);
    interactionRef.current = {
      mode: 'move',
      pointerId: event.pointerId,
      noteIndex: index,
      original: { ...newNote },
      grabOffsetBeats: rawBeat - startBeat,
      startPointerPitch: pitch,
      lastAuditionPitch: pitch,
      dirty: true,
    };
    clearHover();
    setCursor('grabbing');
    canvas.setPointerCapture(event.pointerId);
    scheduleRedraw();
  }

  function handlePointerMove(event: PointerEvent): void {
    const scene = sceneRef.current;
    if (!scene) return;
    if (event.pointerType === 'touch' && touchPointsRef.current.has(event.pointerId)) {
      touchPointsRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      const pinch = pinchRef.current;
      if (pinch?.pointerIds.includes(event.pointerId)) {
        const first = touchPointsRef.current.get(pinch.pointerIds[0]!);
        const second = touchPointsRef.current.get(pinch.pointerIds[1]!);
        const canvas = canvasRef.current;
        if (!first || !second || !canvas) return;
        const layout = getLayout();
        const centerX =
          (first.x + second.x) / 2 - canvas.getBoundingClientRect().left;
        const center = clamp(centerX, layout.keysW, layout.width);
        const distance = Math.max(
          1,
          Math.hypot(first.x - second.x, first.y - second.y),
        );
        const nextZoom = clamp(
          pinch.startZoom * (distance / pinch.startDistance),
          MIN_ZOOM,
          MAX_ZOOM,
        );
        viewRef.current.zoom = nextZoom;
        const nextPxPerBeat = layout.basePxPerBeat * nextZoom;
        viewRef.current.scrollX = clamp(
          pinch.anchorBeat * nextPxPerBeat - (center - layout.keysW),
          0,
          Math.max(0, layout.totalBeats * nextPxPerBeat - layout.gridW),
        );
        event.preventDefault();
        scheduleRedraw();
        return;
      }
    }
    const { x, y } = getPoint(event);
    const layout = getLayout();
    const interaction = interactionRef.current;
    const draft = draftRef.current;

    if (!interaction || !draft) {
      updateHover(x, y, layout);
      return;
    }

    if (interaction.mode === 'move') {
      const rawBeat = beatAtX(x, layout);
      const pitch = clamp(pitchAtY(y), MIN_MIDI, MAX_MIDI);
      const { startBeat, pitch: rawTargetPitch } = moveNoteTarget(
        interaction.original,
        rawBeat,
        interaction.grabOffsetBeats,
        pitch,
        interaction.startPointerPitch,
        {
          minPitch: MIN_MIDI,
          maxPitch: MAX_MIDI,
          totalBeats: layout.totalBeats,
          snap: SNAP,
        },
      );
      const targetPitch = constrainPitch(rawTargetPitch);
      const current = draft[interaction.noteIndex];
      if (!current) return;
      if (current.startBeat !== startBeat || current.pitch !== targetPitch) {
        draft[interaction.noteIndex] = { ...current, startBeat, pitch: targetPitch };
        interaction.dirty = true;
        if (targetPitch !== interaction.lastAuditionPitch) {
          interaction.lastAuditionPitch = targetPitch;
          propsRef.current.onAudition(targetPitch, Math.round(current.velocity));
        }
        scheduleRedraw();
      }
      return;
    }

    if (interaction.mode === 'resize') {
      const rawBeat = beatAtX(x, layout);
      const duration = resizeNoteDuration(interaction.original, rawBeat, {
        totalBeats: layout.totalBeats,
        snap: SNAP,
      });
      const current = draft[interaction.noteIndex];
      if (!current || current.durationBeats === duration) return;
      draft[interaction.noteIndex] = { ...current, durationBeats: duration };
      interaction.dirty = true;
      scheduleRedraw();
      return;
    }

    if (interaction.mode === 'velocity') {
      updateVelocityAt(y);
      return;
    }

    if (interaction.mode === 'erase') {
      eraseAt(x, y);
      return;
    }

    if (interaction.mode === 'lasso') {
      const rawBeat = beatAtX(x, layout);
      const bar = clamp(Math.floor(rawBeat / 4) + 1, 1, propsRef.current.loopBars);
      lassoRef.current = [
        Math.min(interaction.startBar, bar),
        Math.max(interaction.startBar, bar),
      ];
      scheduleRedraw();
    }
  }

  function handlePointerUp(event: PointerEvent): void {
    const canvas = canvasRef.current;
    if (event.pointerType === 'touch') {
      touchPointsRef.current.delete(event.pointerId);
      if (pinchRef.current?.pointerIds.includes(event.pointerId)) {
        pinchRef.current = null;
        if (canvas?.hasPointerCapture(event.pointerId)) {
          canvas.releasePointerCapture(event.pointerId);
        }
        scheduleRedraw();
        return;
      }
    }
    const interaction = interactionRef.current;
    if (!canvas || !interaction) return;

    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }

    if (interaction.mode === 'lasso') {
      propsRef.current.onLassoChange(lassoRef.current);
      interactionRef.current = null;
      clearHover();
      setCursor(defaultCursor());
      return;
    }

    if (interaction.mode === 'erase') {
      const draft = draftRef.current;
      interactionRef.current = null;
      draftRef.current = null;
      clearHover();
      setCursor(defaultCursor());
      if (draft && interaction.erasedAny && !notesEqual(propsRef.current.notes, draft)) {
        propsRef.current.onNotesChange(draft);
      }
      scheduleRedraw();
      return;
    }

    // move / resize / velocity
    const draft = draftRef.current;
    interactionRef.current = null;
    draftRef.current = null;
    clearHover();
    setCursor(defaultCursor());
    if (
      draft &&
      interaction.dirty &&
      !notesEqual(propsRef.current.notes, draft)
    ) {
      propsRef.current.onNotesChange(draft);
    }
    scheduleRedraw();
  }

  function handlePointerCancel(event: PointerEvent): void {
    const canvas = canvasRef.current;
    if (event.pointerType === 'touch') {
      touchPointsRef.current.delete(event.pointerId);
      pinchRef.current = null;
    }
    const interaction = interactionRef.current;
    if (canvas?.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    interactionRef.current = null;
    draftRef.current = null;
    clearHover();
    setCursor(defaultCursor());
    scheduleRedraw();
  }

  function handlePointerLeave(): void {
    if (interactionRef.current) return;
    clearHover();
    setCursor(defaultCursor());
  }

  function handleWheel(event: WheelEvent): void {
    const scene = sceneRef.current;
    if (!scene) return;
    event.preventDefault();
    const layout = getLayout();
    const view = viewRef.current;

    if (event.ctrlKey || event.metaKey) {
      const { x } = getPoint(event);
      const localX = clamp(x, layout.keysW, layout.width);
      const beatAtCursor = (localX - layout.keysW + view.scrollX) / layout.pxPerBeat;
      const nextZoom = clamp(
        view.zoom * Math.exp(-event.deltaY * 0.0025),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      const nextPxPerBeat = layout.basePxPerBeat * nextZoom;
      view.zoom = nextZoom;
      view.scrollX = clamp(
        beatAtCursor * nextPxPerBeat - (localX - layout.keysW),
        0,
        Math.max(0, layout.totalBeats * nextPxPerBeat - layout.gridW),
      );
      scheduleRedraw();
      return;
    }

    if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      const delta = event.shiftKey ? event.deltaY : event.deltaX;
      view.scrollX = clamp(view.scrollX + delta, 0, layout.maxScrollX);
    } else {
      view.scrollY = clamp(view.scrollY + event.deltaY, 0, layout.maxScrollY);
    }
    scheduleRedraw();
  }

  function handleHorizontalScrollPointerDown(
    event: React.PointerEvent<HTMLDivElement>,
  ): void {
    const track = horizontalScrollRef.current;
    const thumb = horizontalScrollThumbRef.current;
    const layout = getLayout();
    if (!track || !thumb || layout.maxScrollX <= 0) return;
    const trackRect = track.getBoundingClientRect();
    const thumbRect = thumb.getBoundingClientRect();
    const isThumb = event.target === thumb;
    if (!isThumb) {
      const thumbTravel = Math.max(1, trackRect.width - thumbRect.width);
      const nextScrollX = clamp(
        ((event.clientX - trackRect.left - thumbRect.width / 2) / thumbTravel) *
          layout.maxScrollX,
        0,
        layout.maxScrollX,
      );
      viewRef.current.scrollX = nextScrollX;
      scheduleRedraw();
      horizontalScrollDragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startScrollX: nextScrollX,
      };
    } else {
      horizontalScrollDragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startScrollX: viewRef.current.scrollX,
      };
    }
    track.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function handleHorizontalScrollPointerMove(
    event: React.PointerEvent<HTMLDivElement>,
  ): void {
    const drag = horizontalScrollDragRef.current;
    const track = horizontalScrollRef.current;
    const thumb = horizontalScrollThumbRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !track || !thumb) return;
    const layout = getLayout();
    const travel = Math.max(1, track.clientWidth - thumb.clientWidth);
    viewRef.current.scrollX = clamp(
      drag.startScrollX +
        ((event.clientX - drag.startX) / travel) * layout.maxScrollX,
      0,
      layout.maxScrollX,
    );
    scheduleRedraw();
  }

  function handleHorizontalScrollPointerUp(
    event: React.PointerEvent<HTMLDivElement>,
  ): void {
    if (horizontalScrollDragRef.current?.pointerId !== event.pointerId) return;
    horizontalScrollDragRef.current = null;
    const track = horizontalScrollRef.current;
    if (track?.hasPointerCapture(event.pointerId)) {
      track.releasePointerCapture(event.pointerId);
    }
  }

  function handleHorizontalScrollKeyDown(
    event: React.KeyboardEvent<HTMLDivElement>,
  ): void {
    const layout = getLayout();
    if (layout.maxScrollX <= 0) return;
    const step = layout.gridW * 0.1;
    const key = event.key;
    if (key === 'ArrowLeft') viewRef.current.scrollX -= step;
    else if (key === 'ArrowRight') viewRef.current.scrollX += step;
    else if (key === 'Home') viewRef.current.scrollX = 0;
    else if (key === 'End') viewRef.current.scrollX = layout.maxScrollX;
    else return;
    event.preventDefault();
    viewRef.current.scrollX = clamp(
      viewRef.current.scrollX,
      0,
      layout.maxScrollX,
    );
    scheduleRedraw();
  }

  function handleContextMenu(event: MouseEvent): void {
    event.preventDefault();
  }

  function handleKeyDown(event: KeyboardEvent): void {
    const props = propsRef.current;
    const notes = props.notes;
    const selected = selectedRef.current;
    const key = event.key;

    if (key === 'Escape') {
      if (selected != null) {
        event.preventDefault();
        selectedRef.current = null;
        scheduleRedraw();
      }
      return;
    }

    if (selected == null) {
      if (key.startsWith('Arrow')) {
        event.preventDefault();
        const layout = getLayout();
        const view = viewRef.current;
        if (key === 'ArrowUp' || key === 'ArrowDown') {
          const delta = ROW_HEIGHT * 4 * (key === 'ArrowUp' ? -1 : 1);
          view.scrollY = clamp(view.scrollY + delta, 0, layout.maxScrollY);
        } else {
          const delta = layout.pxPerBeat * (key === 'ArrowLeft' ? -1 : 1);
          view.scrollX = clamp(view.scrollX + delta, 0, layout.maxScrollX);
        }
        scheduleRedraw();
      }
      return;
    }

    const note = notes[selected];
    if (!note) {
      selectedRef.current = null;
      scheduleRedraw();
      return;
    }

    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      event.preventDefault();
      const layout = getLayout();
      const step = event.shiftKey ? 1 : SNAP;
      const delta = key === 'ArrowLeft' ? -step : step;
      const maxStart = Math.max(0, layout.totalBeats - note.durationBeats);
      const startBeat = clamp(snapBeat(note.startBeat + delta), 0, maxStart);
      if (startBeat === note.startBeat) return;
      props.onNotesChange(
        notes.map((candidate, index) =>
          index === selected ? { ...candidate, startBeat } : candidate,
        ),
      );
      scheduleRedraw();
      return;
    }

    if (key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      const direction = key === 'ArrowUp' ? 1 : -1;
      const pitch = event.shiftKey
        ? constrainPitch(clamp(note.pitch + 12 * direction, MIN_MIDI, MAX_MIDI))
        : isScaleConstrained()
          ? clamp(
              nextScaleMidiNote(note.pitch, direction, getScaleRoot(), props.scale),
              MIN_MIDI,
              MAX_MIDI,
            )
          : clamp(note.pitch + direction, MIN_MIDI, MAX_MIDI);
      if (pitch === note.pitch) return;
      props.onNotesChange(
        notes.map((candidate, index) =>
          index === selected ? { ...candidate, pitch } : candidate,
        ),
      );
      props.onAudition(pitch, Math.round(note.velocity));
      scheduleRedraw();
      return;
    }

    if (key === 'Delete' || key === 'Backspace') {
      event.preventDefault();
      selectedRef.current = null;
      props.onNotesChange(notes.filter((_, index) => index !== selected));
      scheduleRedraw();
      return;
    }

    if (key === '[' || key === ']') {
      event.preventDefault();
      const layout = getLayout();
      const delta = (key === ']' ? 1 : -1) * SNAP;
      const maxDuration = Math.max(SNAP, layout.totalBeats - note.startBeat);
      const durationBeats = clamp(snapBeat(note.durationBeats + delta), SNAP, maxDuration);
      if (durationBeats === note.durationBeats) return;
      props.onNotesChange(
        notes.map((candidate, index) =>
          index === selected ? { ...candidate, durationBeats } : candidate,
        ),
      );
      scheduleRedraw();
    }
  }

  // ---------------------------------------------------------------------------
  // Pixi lifecycle
  // ---------------------------------------------------------------------------

  const { unsupported: pixiUnsupported } = usePixiApp(hostRef, {
    onReady(app, size) {
      dimsRef.current = size;
      const palette = paletteRef.current ?? resolveStagePalette(
        containerRef.current ?? document.documentElement,
        propsRef.current.accentVar,
      );
      paletteRef.current = palette;

      const bg = new Graphics();
      const keys = new Graphics();
      const gridMask = new Graphics();
      const gridLayer = new Container();
      gridLayer.mask = gridMask;
      const gridGfx = new Graphics();
      const hoverGfx = new Graphics();
      const notesGfx = new Graphics();
      const playheadGfx = new Graphics();
      gridLayer.addChild(gridGfx, hoverGfx, notesGfx, playheadGfx);

      const velMask = new Graphics();
      const velLayer = new Container();
      velLayer.mask = velMask;
      const velGfx = new Graphics();
      velLayer.addChild(velGfx);

      const labelsLayer = new Container();
      const velLabel = new Text({
        text: 'VEL',
        style: {
          fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
          fontSize: 9,
          fontWeight: '600',
          fill: palette.muted,
        },
      });
      labelsLayer.addChild(velLabel);

      app.stage.addChild(
        bg,
        gridMask,
        gridLayer,
        keys,
        velMask,
        velLayer,
        labelsLayer,
      );

      sceneRef.current = {
        app,
        bg,
        keys,
        gridMask,
        gridLayer,
        gridGfx,
        hoverGfx,
        notesGfx,
        playheadGfx,
        velMask,
        velLayer,
        velGfx,
        labelsLayer,
        labels: new Map(),
        velLabel,
        palette,
        drumMode: Boolean(propsRef.current.drumMode),
      };

      centerOnTrack();
      redrawAll();
    },
    onResize(_app, size) {
      dimsRef.current = size;
      clampView();
      redrawAll();
    },
    onDestroy() {
      if (rafRef.current != null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      interactionRef.current = null;
      draftRef.current = null;
      hoverRef.current = null;
      hoverHitRef.current = null;
      sceneRef.current = null;
    },
  }, {
    canvasRef,
    role: 'application',
    ariaLabel:
      'Piano roll editor. Click to select a note, drag to move it, drag its right edge to resize, or use arrow keys, brackets to resize, and Delete to remove. Scroll to pan, Ctrl or Cmd plus scroll to zoom, right-click to erase.',
  });

  // Resolve CSS theme colors once on mount and whenever theme/track changes.
  useEffect(() => {
    refreshPalette();
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => refreshPalette());
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style', 'data-theme'],
    });
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    refreshPalette();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.themeKey, props.accentVar, props.drumMode]);

  // Sync controlled lasso state
  useEffect(() => {
    lassoRef.current = props.lassoBars;
    scheduleRedraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.lassoBars]);

  // Redraw on note / grid / scale changes
  useEffect(() => {
    if (
      selectedRef.current != null &&
      selectedRef.current >= props.notes.length
    ) {
      selectedRef.current = null;
    }
    hoverRef.current = null;
    hoverHitRef.current = null;
    scheduleRedraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    props.notes,
    props.loopBars,
    props.musicalKey,
    props.scale,
    props.scaleLock,
    props.foldScale,
  ]);

  // Re-center when the active track changes
  useEffect(() => {
    if (!sceneRef.current) return;
    centerOnTrack();
    redrawAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.autoCenterKey]);

  // Tool changes update cursor + clear hover ghost
  useEffect(() => {
    setCursor(defaultCursor());
    hoverRef.current = null;
    hoverHitRef.current = null;
    redrawHover();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.tool]);

  // Playhead subscription (updates Pixi transform directly, no React renders)
  useEffect(() => {
    return props.subscribePlayhead((beat) => {
      playheadBeatRef.current = beat;
      const scene = sceneRef.current;
      if (!scene) return;
      const layout = getLayout();
      scene.playheadGfx.x =
        layout.keysW + beat * layout.pxPerBeat - viewRef.current.scrollX;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.subscribePlayhead]);

  // Native pointer / wheel listeners (non-passive wheel for zoom)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const previousTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'pan-y';
    const onPointerDown = (event: PointerEvent) => handlePointerDown(event);
    const onPointerMove = (event: PointerEvent) => handlePointerMove(event);
    const onPointerUp = (event: PointerEvent) => handlePointerUp(event);
    const onPointerCancel = (event: PointerEvent) => handlePointerCancel(event);
    const onPointerLeave = () => handlePointerLeave();
    const onWheel = (event: WheelEvent) => handleWheel(event);
    const onContextMenu = (event: MouseEvent) => handleContextMenu(event);
    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event);

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('keydown', onKeyDown);
    return () => {
      canvas.style.touchAction = previousTouchAction;
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const failed = pixiUnsupported;

  return (
    <div
      ref={containerRef}
      className={props.className}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: 'var(--studio-bg)',
      }}
    >
      <div
        ref={hostRef}
        style={{ position: 'absolute', inset: 0 }}
      />
      <div
        ref={horizontalScrollRef}
        role="scrollbar"
        aria-label="Piano roll horizontal scrollbar"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        tabIndex={0}
        onPointerDown={handleHorizontalScrollPointerDown}
        onPointerMove={handleHorizontalScrollPointerMove}
        onPointerUp={handleHorizontalScrollPointerUp}
        onPointerCancel={handleHorizontalScrollPointerUp}
        onKeyDown={handleHorizontalScrollKeyDown}
        style={{
          position: 'absolute',
          left: PIANO_KEY_WIDTH,
          right: 0,
          bottom: 0,
          height: 12,
          cursor: 'pointer',
          touchAction: 'none',
          zIndex: 2,
        }}
      >
        <div
          ref={horizontalScrollThumbRef}
          onPointerEnter={(event) => {
            event.currentTarget.style.backgroundColor = 'var(--studio-muted)';
          }}
          onPointerLeave={(event) => {
            event.currentTarget.style.backgroundColor = 'var(--studio-border)';
          }}
          style={{
            position: 'absolute',
            top: 4,
            bottom: 4,
            borderRadius: 999,
            backgroundColor: 'var(--studio-border)',
            transition: 'background-color 120ms ease',
          }}
        />
      </div>
      <StageAmbience />
      {failed && <StageFallback />}
    </div>
  );
}
