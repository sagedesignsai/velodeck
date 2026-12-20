'use client';

import { useEffect, useRef } from 'react';
import {
  Application,
  Container,
  Graphics,
  Text,
  type TextStyleOptions,
} from 'pixi.js';
import { resolveStagePalette, type StagePalette } from './colors';
import { StageAmbience } from './StageAmbience';
import { StageFallback } from './StageFallback';
import { usePixiApp, type StageSize } from './use-pixi-app';

export interface StageNote {
  pitch: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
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
const SNAP = 0.25;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

const DRUM_LABELS: Record<number, string> = {
  36: 'Kick',
  38: 'Snare',
  39: 'Clap',
  42: 'Shaker',
  46: 'OpenHat',
};

const NOTE_SEMITONES: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};

const SCALE_INTERVALS: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
};

const BLACK_KEYS = new Set([1, 3, 6, 8, 10]);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function snapBeat(value: number, step = SNAP): number {
  return Math.round(value / step) * step;
}

function getAllowedSemitones(musicalKey: string, scale: string): Set<number> {
  const root = NOTE_SEMITONES[musicalKey] ?? 5;
  const intervals = SCALE_INTERVALS[scale.toLowerCase()] ?? SCALE_INTERVALS.minor!;
  return new Set(intervals.map((interval) => (root + interval) % 12));
}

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
    }
  | {
      mode: 'resize';
      pointerId: number;
      noteIndex: number;
      original: StageNote;
    }
  | {
      mode: 'velocity';
      pointerId: number;
      noteIndex: number;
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

interface NoteHit {
  index: number;
  edge: 'body' | 'resize';
  note: StageNote;
}

export function PianoRollStage(props: PianoRollStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const sceneRef = useRef<PianoScene | null>(null);
  const dimsRef = useRef<StageSize>({ width: 1, height: 1 });
  const viewRef = useRef({ zoom: 1, scrollX: 0, scrollY: 0 });
  const paletteRef = useRef<StagePalette | null>(null);
  const draftRef = useRef<StageNote[] | null>(null);
  const selectedRef = useRef<number | null>(null);
  const lassoRef = useRef<[number, number] | null>(props.lassoBars);
  const hoverRef = useRef<HoverState | null>(null);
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
    const maxScrollY = Math.max(0, TOTAL_ROWS_HEIGHT - gridH);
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

  function pitchAtY(y: number): number {
    const row = Math.floor((y + viewRef.current.scrollY) / ROW_HEIGHT);
    return MAX_MIDI - row;
  }

  function beatAtX(x: number, layout: Layout): number {
    return (x - layout.keysW + viewRef.current.scrollX) / layout.pxPerBeat;
  }

  function findNoteHit(notes: StageNote[], x: number, y: number): NoteHit | null {
    const layout = getLayout();
    if (x < layout.keysW || y < 0 || y >= layout.gridH) return null;
    const pitch = pitchAtY(y);
    if (pitch < MIN_MIDI || pitch > MAX_MIDI) return null;
    const scrollX = viewRef.current.scrollX;
    for (let index = notes.length - 1; index >= 0; index--) {
      const note = notes[index]!;
      if (note.pitch !== pitch) continue;
      const startX = layout.keysW + note.startBeat * layout.pxPerBeat - scrollX;
      const endX = layout.keysW + (note.startBeat + note.durationBeats) * layout.pxPerBeat - scrollX;
      if (x >= startX - 2 && x <= endX + 2) {
        const canResize = endX - startX > 14 && x >= endX - 6;
        return { index, edge: canResize ? 'resize' : 'body', note };
      }
    }
    return null;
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
    const props = propsRef.current;
    const palette = scene.palette;
    const notes = draftRef.current ?? props.notes;
    const { width, height, keysW, velH, gridH, gridW, totalBeats, pxPerBeat } = layout;
    const { scrollX, scrollY } = view;
    const drumMode = scene.drumMode;
    const allowed = getAllowedSemitones(props.musicalKey, props.scale);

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
    const lastRow = Math.min(TOTAL_ROWS - 1, Math.ceil((scrollY + gridH) / ROW_HEIGHT));

    for (const label of scene.labels.values()) {
      label.visible = false;
    }

    for (let row = firstRow; row <= lastRow; row++) {
      const y = row * ROW_HEIGHT - scrollY;
      const pitch = MAX_MIDI - row;
      const semitone = ((pitch % 12) + 12) % 12;
      const isBlack = BLACK_KEYS.has(semitone);
      const inScale = drumMode || !props.scaleLock || allowed.has(semitone);
      const rowColor = !inScale ? palette.bg : isBlack ? palette.elevated : palette.card;

      scene.gridGfx
        .rect(keysW, y, gridW, ROW_HEIGHT)
        .fill({ color: rowColor, alpha: inScale ? 1 : 0.55 });

      const drumLabel = drumMode ? DRUM_LABELS[pitch] : undefined;
      const keyColor = drumLabel ? palette.elevated : isBlack ? palette.elevated : palette.card;
      scene.keys
        .rect(0, y, keysW - 1, ROW_HEIGHT - 0.5)
        .fill({ color: keyColor });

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
      } else if (!drumMode && semitone === 0) {
        const label = getOrCreateLabel(scene, pitch, `C${Math.floor(pitch / 12) - 1}`);
        label.x = 5;
        label.y = y + 1;
        label.visible = true;
      }
    }

    // Vertical beat / bar grid
    const totalSteps = Math.round(totalBeats * 4);
    for (let step = 0; step <= totalSteps; step++) {
      const beat = step / 4;
      const x = Math.round(keysW + beat * pxPerBeat - scrollX) + 0.5;
      if (x < keysW - 1 || x > width + 1) continue;
      const isBar = step % 16 === 0;
      const isBeat = step % 4 === 0;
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
      const row = MAX_MIDI - note.pitch;
      const y = row * ROW_HEIGHT - scrollY + 1.5;
      if (y + ROW_HEIGHT < 0 || y > gridH) continue;
      const x = keysW + note.startBeat * pxPerBeat - scrollX;
      const w = Math.max(6, note.durationBeats * pxPerBeat - 1);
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
    const hover = hoverRef.current;
    if (!hover || interactionRef.current) return;
    if (propsRef.current.tool !== 'draw') return;
    const layout = getLayout();
    const row = MAX_MIDI - hover.pitch;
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
    const pitches = notes.map((note) => note.pitch).sort((a, b) => a - b);
    const median = pitches[Math.floor(pitches.length / 2)] ?? 48;
    const row = MAX_MIDI - median;
    const target = row * ROW_HEIGHT - layout.gridH / 2 + ROW_HEIGHT / 2;
    viewRef.current.scrollY = clamp(target, 0, layout.maxScrollY);
  }

  // ---------------------------------------------------------------------------
  // Pointer & wheel interactions
  // ---------------------------------------------------------------------------

  function updateHover(x: number, y: number, layout: Layout): void {
    const props = propsRef.current;
    let next: HoverState | null = null;
    if (props.tool === 'draw' && x >= layout.keysW && y >= 0 && y < layout.gridH) {
      const pitch = pitchAtY(y);
      if (pitch >= MIN_MIDI && pitch <= MAX_MIDI) {
        const beat = clamp(
          snapBeat(beatAtX(x, layout)),
          0,
          Math.max(0, layout.totalBeats - 0.5),
        );
        next = { pitch, beat };
      }
    }
    const previous = hoverRef.current;
    if (
      (previous?.pitch ?? null) !== (next?.pitch ?? null) ||
      (previous?.beat ?? null) !== (next?.beat ?? null)
    ) {
      hoverRef.current = next;
      redrawHover();
    }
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
    const relative = clamp((y - layout.gridH) / layout.velH, 0, 1);
    const velocity = clamp(Math.round((1 - relative) * 127), 15, 127);
    const current = draft[interaction.noteIndex];
    if (!current || current.velocity === velocity) return;
    draft[interaction.noteIndex] = { ...current, velocity };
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

    // Piano key column: audition
    if (x < layout.keysW) {
      if (y >= 0 && y < layout.gridH) {
        const pitch = pitchAtY(y);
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
      interactionRef.current = { mode: 'velocity', pointerId: event.pointerId, noteIndex: index };
      canvas.setPointerCapture(event.pointerId);
      updateVelocityAt(y);
      scheduleRedraw();
      return;
    }

    const rawBeat = beatAtX(x, layout);
    const pitch = pitchAtY(y);
    const forceErase = event.button === 2 || props.tool === 'erase';

    if (forceErase) {
      draftRef.current = notes.slice();
      interactionRef.current = { mode: 'erase', pointerId: event.pointerId, erasedAny: false };
      canvas.setPointerCapture(event.pointerId);
      eraseAt(x, y);
      return;
    }

    if (props.tool === 'lasso') {
      const bar = clamp(Math.floor(rawBeat / 4) + 1, 1, props.loopBars);
      lassoRef.current = [bar, bar];
      interactionRef.current = { mode: 'lasso', pointerId: event.pointerId, startBar: bar };
      canvas.setPointerCapture(event.pointerId);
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
      if (hit.edge === 'resize') {
        interactionRef.current = {
          mode: 'resize',
          pointerId: event.pointerId,
          noteIndex: hit.index,
          original,
        };
      } else {
        interactionRef.current = {
          mode: 'move',
          pointerId: event.pointerId,
          noteIndex: hit.index,
          original,
          grabOffsetBeats: rawBeat - original.startBeat,
          startPointerPitch: pitch,
          lastAuditionPitch: original.pitch,
        };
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
    };
    canvas.setPointerCapture(event.pointerId);
    scheduleRedraw();
  }

  function handlePointerMove(event: PointerEvent): void {
    const scene = sceneRef.current;
    if (!scene) return;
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
      const startBeat = clamp(
        snapBeat(rawBeat - interaction.grabOffsetBeats),
        0,
        Math.max(0, layout.totalBeats - interaction.original.durationBeats),
      );
      const targetPitch = clamp(
        interaction.original.pitch + (pitch - interaction.startPointerPitch),
        MIN_MIDI,
        MAX_MIDI,
      );
      const current = draft[interaction.noteIndex];
      if (!current) return;
      if (current.startBeat !== startBeat || current.pitch !== targetPitch) {
        draft[interaction.noteIndex] = { ...current, startBeat, pitch: targetPitch };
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
      const duration = clamp(
        snapBeat(rawBeat - interaction.original.startBeat),
        SNAP,
        Math.max(SNAP, layout.totalBeats - interaction.original.startBeat),
      );
      const current = draft[interaction.noteIndex];
      if (!current || current.durationBeats === duration) return;
      draft[interaction.noteIndex] = { ...current, durationBeats: duration };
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
    const interaction = interactionRef.current;
    if (!canvas || !interaction) return;

    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }

    if (interaction.mode === 'lasso') {
      propsRef.current.onLassoChange(lassoRef.current);
      interactionRef.current = null;
      return;
    }

    if (interaction.mode === 'erase') {
      const draft = draftRef.current;
      interactionRef.current = null;
      if (draft && interaction.erasedAny) {
        draftRef.current = null;
        propsRef.current.onNotesChange(draft);
      } else {
        draftRef.current = null;
      }
      scheduleRedraw();
      return;
    }

    // move / resize / velocity
    const draft = draftRef.current;
    interactionRef.current = null;
    if (draft) {
      draftRef.current = null;
      propsRef.current.onNotesChange(draft);
    }
    scheduleRedraw();
  }

  function handlePointerCancel(event: PointerEvent): void {
    const canvas = canvasRef.current;
    const interaction = interactionRef.current;
    if (canvas?.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    interactionRef.current = null;
    draftRef.current = null;
    scheduleRedraw();
  }

  function handlePointerLeave(): void {
    if (interactionRef.current) return;
    if (hoverRef.current) {
      hoverRef.current = null;
      redrawHover();
    }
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
      const semitones = (key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 12 : 1);
      const pitch = clamp(note.pitch + semitones, MIN_MIDI, MAX_MIDI);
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
      sceneRef.current = null;
    },
  }, {
    canvasRef,
    role: 'application',
    ariaLabel:
      'Piano roll editor. Select a note, then use arrow keys to move it, Shift plus arrows for larger steps, brackets to resize, Delete to remove. Scroll to pan, Ctrl or Cmd plus scroll to zoom, right-click to erase.',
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
    scheduleRedraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.notes, props.loopBars, props.musicalKey, props.scale, props.scaleLock]);

  // Re-center when the active track changes
  useEffect(() => {
    if (!sceneRef.current) return;
    centerOnTrack();
    redrawAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.autoCenterKey]);

  // Tool changes update cursor + clear hover ghost
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.style.cursor =
        props.tool === 'erase' ? 'cell' : props.tool === 'lasso' ? 'copy' : 'crosshair';
    }
    hoverRef.current = null;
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
      <StageAmbience />
      {failed && <StageFallback />}
    </div>
  );
}
