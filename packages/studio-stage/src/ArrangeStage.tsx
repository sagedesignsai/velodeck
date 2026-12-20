'use client';

import { useEffect, useRef } from 'react';
import {
  Application,
  Container,
  Graphics,
  Text,
  type TextStyleOptions,
} from 'pixi.js';
import { resolveCssColor, resolveStagePalette, type StagePalette } from './colors';
import { StageAmbience } from './StageAmbience';
import { StageFallback } from './StageFallback';
import { usePixiApp, type StageSize } from './use-pixi-app';
import type { StageNote } from './PianoRollStage';

export interface ArrangeTrack {
  id: string;
  name: string;
  notes: readonly StageNote[];
  bars: number;
  muted?: boolean;
  solo?: boolean;
  /** CSS custom property holding the track accent color (e.g. `--track-drums`). */
  accentVar?: string;
}

export interface ArrangeStageProps {
  tracks: readonly ArrangeTrack[];
  selectedTrackId: string | null;
  loopBars: number;
  themeKey?: string;
  subscribePlayhead: (listener: (beat: number) => void) => () => void;
  onSelectTrack: (trackId: string) => void;
  onSeekBeat: (beat: number) => void;
  onOpenTrack?: (trackId: string) => void;
  className?: string;
}

const RULER_HEIGHT = 32;
const TRACK_ROW_HEIGHT = 64;
const CLIP_INSET_Y = 8;
const SNAP = 0.25;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function snapBeat(value: number, step = SNAP): number {
  return Math.round(value / step) * step;
}

interface Layout {
  width: number;
  height: number;
  rulerH: number;
  rowH: number;
  lanesViewH: number;
  totalBeats: number;
  basePxPerBeat: number;
  pxPerBeat: number;
  maxScrollX: number;
  maxScrollY: number;
}

interface ArrangeScene {
  app: Application;
  bgGfx: Graphics;
  lanesMask: Graphics;
  lanesLayer: Container;
  lanesGfx: Graphics;
  clipLabelsLayer: Container;
  rulerGfx: Graphics;
  rulerLabelsLayer: Container;
  playheadGfx: Graphics;
  emptyLabel: Text;
  barLabels: Map<number, Text>;
  clipLabels: Map<string, Text>;
  palette: StagePalette;
  trackColors: Map<string, number>;
}

interface SeekInteraction {
  mode: 'seek';
  pointerId: number;
  lastBeat: number;
}

export function ArrangeStage(props: ArrangeStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const sceneRef = useRef<ArrangeScene | null>(null);
  const dimsRef = useRef<StageSize>({ width: 1, height: 1 });
  const viewRef = useRef({ zoom: 1, scrollX: 0, scrollY: 0 });
  const paletteRef = useRef<StagePalette | null>(null);
  const trackColorsRef = useRef<Map<string, number>>(new Map());
  const playheadBeatRef = useRef(0);
  const hoverRowRef = useRef<number | null>(null);
  const interactionRef = useRef<SeekInteraction | null>(null);
  const rafRef = useRef<number | null>(null);

  // ---------------------------------------------------------------------------
  // Layout & hit-testing
  // ---------------------------------------------------------------------------

  function getLayout(): Layout {
    const { width, height } = dimsRef.current;
    const tracks = propsRef.current.tracks;
    const loopBars = Math.max(1, propsRef.current.loopBars);
    let maxTrackBars = 0;
    for (const track of tracks) {
      if (track.bars > maxTrackBars) maxTrackBars = track.bars;
    }
    const totalBeats = Math.max(1, loopBars * 4, maxTrackBars * 4);
    const rulerH = RULER_HEIGHT;
    const rowH = TRACK_ROW_HEIGHT;
    const lanesViewH = Math.max(1, height - rulerH);
    const contentHeight = tracks.length * rowH;
    const maxScrollY = Math.max(0, contentHeight - lanesViewH);
    const basePxPerBeat = Math.max(1, width) / totalBeats;
    const zoom = viewRef.current.zoom;
    const pxPerBeat = basePxPerBeat * zoom;
    const maxScrollX = Math.max(0, totalBeats * pxPerBeat - width);
    return {
      width,
      height,
      rulerH,
      rowH,
      lanesViewH,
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

  function beatAtX(x: number, layout: Layout): number {
    return (x + viewRef.current.scrollX) / layout.pxPerBeat;
  }

  function rowAtY(y: number, layout: Layout): number {
    if (y < layout.rulerH) return -1;
    return Math.floor((y - layout.rulerH + viewRef.current.scrollY) / layout.rowH);
  }

  // ---------------------------------------------------------------------------
  // Palette
  // ---------------------------------------------------------------------------

  function refreshPalette(): void {
    const container = containerRef.current;
    if (!container) return;
    const propsNow = propsRef.current;
    const palette = resolveStagePalette(container, '--primary');
    paletteRef.current = palette;

    const colors = new Map<string, number>();
    for (const track of propsNow.tracks) {
      colors.set(
        track.id,
        track.accentVar
          ? resolveCssColor(container, track.accentVar, palette.primary)
          : palette.primary,
      );
    }
    trackColorsRef.current = colors;

    const scene = sceneRef.current;
    if (!scene) return;
    scene.palette = palette;
    scene.trackColors = colors;
    scene.emptyLabel.style.fill = palette.muted;
    redrawAll();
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

  function getOrCreateBarLabel(scene: ArrangeScene, barIndex: number): Text {
    let label = scene.barLabels.get(barIndex);
    if (label) return label;
    const style: TextStyleOptions = {
      fontFamily: 'JetBrains Mono, ui-monospace, monospace',
      fontSize: 9.5,
      fontWeight: '600',
      fill: scene.palette.muted,
      letterSpacing: 0.2,
    };
    label = new Text({ text: String(barIndex + 1), style });
    scene.barLabels.set(barIndex, label);
    scene.rulerLabelsLayer.addChild(label);
    return label;
  }

  function getOrCreateClipLabel(scene: ArrangeScene, trackId: string): Text {
    let label = scene.clipLabels.get(trackId);
    if (label) return label;
    const style: TextStyleOptions = {
      fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
      fontSize: 10.5,
      fontWeight: '600',
      fill: scene.palette.fg,
      letterSpacing: 0.1,
    };
    label = new Text({ text: '', style });
    scene.clipLabels.set(trackId, label);
    scene.clipLabelsLayer.addChild(label);
    return label;
  }

  function syncClipLabels(scene: ArrangeScene, tracks: readonly ArrangeTrack[]): void {
    const validIds = new Set(tracks.map((track) => track.id));
    for (const [id, label] of scene.clipLabels) {
      if (validIds.has(id)) continue;
      scene.clipLabelsLayer.removeChild(label);
      label.destroy();
      scene.clipLabels.delete(id);
    }
  }

  function updatePlayhead(): void {
    const scene = sceneRef.current;
    if (!scene) return;
    const layout = getLayout();
    const x = playheadBeatRef.current * layout.pxPerBeat - viewRef.current.scrollX;
    scene.playheadGfx.x = x;
    scene.playheadGfx.visible = x >= -1 && x <= layout.width + 1;
  }

  function redrawAll(): void {
    const scene = sceneRef.current;
    if (!scene) return;
    clampView();

    const layout = getLayout();
    const view = viewRef.current;
    const propsNow = propsRef.current;
    const palette = scene.palette;
    const tracks = propsNow.tracks;
    const {
      width,
      height,
      rulerH,
      rowH,
      lanesViewH,
      totalBeats,
      pxPerBeat,
    } = layout;
    const { scrollX, scrollY } = view;
    const loopEndBeat = Math.max(1, propsNow.loopBars) * 4;

    // Background
    scene.bgGfx.clear();
    scene.bgGfx.rect(0, 0, width, height).fill(palette.bg);

    // Masks
    scene.lanesMask.clear();
    scene.lanesMask.rect(0, rulerH, width, lanesViewH).fill(0xffffff);

    // Ruler chrome
    scene.rulerGfx.clear();
    scene.rulerGfx.rect(0, 0, width, rulerH).fill(palette.card);
    const loopEndX = loopEndBeat * pxPerBeat - scrollX;
    if (loopEndX > 0) {
      scene.rulerGfx
        .rect(0, 0, Math.min(width, loopEndX), rulerH)
        .fill({ color: palette.primary, alpha: 0.08 });
    }
    if (loopEndX >= 0 && loopEndX <= width) {
      scene.rulerGfx
        .moveTo(loopEndX, 0)
        .lineTo(loopEndX, rulerH)
        .stroke({ width: 1.5, color: palette.primary, alpha: 0.55 });
    }
    scene.rulerGfx
      .rect(0, rulerH - 1, width, 1)
      .fill({ color: palette.border, alpha: 0.65 });

    // Lane grid + clips
    scene.lanesGfx.clear();
    scene.lanesGfx.rect(0, rulerH, width, lanesViewH).fill(palette.bg);

    const stepWidth = pxPerBeat / 4;
    const totalSteps = Math.round(totalBeats * 4);
    const startStep = Math.max(0, Math.floor(scrollX / stepWidth));
    const endStep = Math.min(totalSteps, Math.ceil((scrollX + width) / stepWidth));

    for (let step = startStep; step <= endStep; step++) {
      const x = Math.round(step * stepWidth - scrollX) + 0.5;
      if (x < -1 || x > width + 1) continue;
      const isBar = step % 16 === 0;
      const isBeat = step % 4 === 0;
      if (!isBeat && view.zoom < 2) continue;

      scene.lanesGfx
        .moveTo(x, rulerH)
        .lineTo(x, height)
        .stroke({
          width: isBar ? 1 : 0.75,
          color: palette.border,
          alpha: isBar ? 0.45 : isBeat ? 0.22 : 0.07,
        });

      if (isBar) {
        scene.rulerGfx
          .moveTo(x, 0)
          .lineTo(x, rulerH)
          .stroke({ width: 1, color: palette.border, alpha: 0.35 });
      } else if (isBeat) {
        scene.rulerGfx
          .moveTo(x, rulerH - 6)
          .lineTo(x, rulerH)
          .stroke({ width: 0.75, color: palette.border, alpha: 0.28 });
      }
    }

    // Bar number labels
    for (const label of scene.barLabels.values()) label.visible = false;
    const totalBars = Math.ceil(totalBeats / 4);
    const firstBar = Math.max(0, Math.floor((scrollX - 40) / (pxPerBeat * 4)));
    const lastBar = Math.min(
      totalBars - 1,
      Math.ceil((scrollX + width) / (pxPerBeat * 4)),
    );
    for (let barIndex = firstBar; barIndex <= lastBar; barIndex++) {
      const x = barIndex * 4 * pxPerBeat - scrollX;
      if (x < -40 || x > width) continue;
      const label = getOrCreateBarLabel(scene, barIndex);
      label.style.fill = palette.muted;
      label.x = x + 6;
      label.y = 9;
      label.visible = true;
    }

    // Tracks
    syncClipLabels(scene, tracks);
    const visibleBeatStart = scrollX / pxPerBeat - 0.5;
    const visibleBeatEnd = (scrollX + width) / pxPerBeat + 0.5;

    for (let index = 0; index < tracks.length; index++) {
      const track = tracks[index]!;
      const rowTop = rulerH + index * rowH - scrollY;
      const rowVisible = rowTop + rowH > rulerH && rowTop < height;
      const label = getOrCreateClipLabel(scene, track.id);

      if (!rowVisible) {
        label.visible = false;
        continue;
      }

      const selected = track.id === propsNow.selectedTrackId;
      const hovered = hoverRowRef.current === index;
      const muted = Boolean(track.muted);
      const color = scene.trackColors.get(track.id) ?? palette.primary;
      const accent = muted ? palette.muted : color;

      if (selected) {
        scene.lanesGfx
          .rect(0, rowTop, width, rowH)
          .fill({ color: palette.fg, alpha: 0.035 });
      } else if (hovered) {
        scene.lanesGfx
          .rect(0, rowTop, width, rowH)
          .fill({ color: palette.fg, alpha: 0.02 });
      }

      scene.lanesGfx
        .moveTo(0, rowTop + rowH - 0.5)
        .lineTo(width, rowTop + rowH - 0.5)
        .stroke({ width: 0.75, color: palette.border, alpha: 0.35 });

      const clipBeatEnd = Math.max(1, track.bars) * 4;
      const clipX = 2 - scrollX;
      const clipW = Math.max(8, clipBeatEnd * pxPerBeat - 4);
      const clipY = rowTop + CLIP_INSET_Y;
      const clipH = rowH - CLIP_INSET_Y * 2;
      const clipVisible = clipX + clipW > 0 && clipX < width;

      if (clipVisible) {
        scene.lanesGfx
          .roundRect(clipX, clipY, clipW, clipH, 7)
          .fill({
            color: accent,
            alpha: muted ? 0.07 : selected ? 0.18 : 0.13,
          });
        scene.lanesGfx
          .roundRect(clipX, clipY, clipW, clipH, 7)
          .stroke({
            width: selected ? 1.5 : 1,
            color: muted ? palette.muted : selected ? palette.fg : color,
            alpha: muted ? 0.35 : selected ? 0.95 : 0.55,
          });

        if (track.notes.length > 0) {
          let minPitch = Infinity;
          let maxPitch = -Infinity;
          for (const note of track.notes) {
            if (note.pitch < minPitch) minPitch = note.pitch;
            if (note.pitch > maxPitch) maxPitch = note.pitch;
          }
          const span = Math.max(1, maxPitch - minPitch);
          const noteTop = clipY + 19;
          const noteH = Math.max(4, clipH - 24);
          const noteAlpha = muted ? 0.35 : selected ? 0.9 : 0.72;
          for (const note of track.notes) {
            if (
              note.startBeat > visibleBeatEnd ||
              note.startBeat + note.durationBeats < visibleBeatStart
            ) {
              continue;
            }
            const nx = clipX + note.startBeat * pxPerBeat;
            const nw = Math.max(2, note.durationBeats * pxPerBeat - 1);
            const ny =
              noteTop +
              (1 - (note.pitch - minPitch) / span) * Math.max(0, noteH - 2.5);
            scene.lanesGfx
              .rect(nx, ny, nw, 2.5)
              .fill({ color: accent, alpha: noteAlpha });
          }
        }

        label.text = track.name;
        label.style.fill = muted ? palette.muted : color;
        label.alpha = muted ? 0.75 : 1;
        label.x = clipX + 8;
        label.y = clipY + 5;
        label.visible = true;
      } else {
        label.visible = false;
      }
    }

    // Empty state
    scene.emptyLabel.visible = tracks.length === 0;
    if (tracks.length === 0) {
      scene.emptyLabel.x = width / 2;
      scene.emptyLabel.y = rulerH + lanesViewH / 2;
    }

    // Playhead
    scene.playheadGfx.clear();
    scene.playheadGfx
      .moveTo(0, 0)
      .lineTo(0, height)
      .stroke({ width: 5, color: palette.primary, alpha: 0.1 });
    scene.playheadGfx
      .moveTo(0, 0)
      .lineTo(0, height)
      .stroke({ width: 1.25, color: palette.fg, alpha: 0.9 });
    scene.playheadGfx
      .moveTo(-4, 0)
      .lineTo(4, 0)
      .lineTo(0, 6)
      .closePath()
      .fill({ color: palette.fg, alpha: 0.95 });
    updatePlayhead();
  }

  // ---------------------------------------------------------------------------
  // Pointer & wheel interactions
  // ---------------------------------------------------------------------------

  function seekAtX(x: number): void {
    const layout = getLayout();
    const propsNow = propsRef.current;
    const maxBeat = Math.max(0, propsNow.loopBars * 4 - 0.25);
    const beat = clamp(snapBeat(beatAtX(x, layout)), 0, maxBeat);
    const interaction = interactionRef.current;
    if (interaction && Math.abs(interaction.lastBeat - beat) < 0.001) return;
    if (interaction) interaction.lastBeat = beat;
    propsNow.onSeekBeat(beat);
  }

  function updateHover(x: number, y: number, layout: Layout): void {
    const canvas = canvasRef.current;
    const row = rowAtY(y, layout);
    const tracks = propsRef.current.tracks;
    const nextRow = row >= 0 && row < tracks.length ? row : null;
    if (hoverRowRef.current !== nextRow) {
      hoverRowRef.current = nextRow;
      scheduleRedraw();
    }
    if (canvas) {
      const cursor =
        y <= layout.rulerH
          ? 'col-resize'
          : nextRow != null
            ? 'pointer'
            : 'default';
      if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    }
    void x;
  }

  function handlePointerDown(event: PointerEvent): void {
    const canvas = canvasRef.current;
    if (!canvas || !sceneRef.current || event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    const { x, y } = getPoint(event);
    const layout = getLayout();

    if (y <= layout.rulerH) {
      interactionRef.current = {
        mode: 'seek',
        pointerId: event.pointerId,
        lastBeat: -1,
      };
      canvas.setPointerCapture(event.pointerId);
      seekAtX(x);
      return;
    }

    const row = rowAtY(y, layout);
    const track = propsRef.current.tracks[row];
    if (track) {
      propsRef.current.onSelectTrack(track.id);
    }
  }

  function handlePointerMove(event: PointerEvent): void {
    if (!sceneRef.current) return;
    const { x, y } = getPoint(event);
    const layout = getLayout();
    const interaction = interactionRef.current;

    if (interaction?.mode === 'seek') {
      seekAtX(x);
      return;
    }
    updateHover(x, y, layout);
  }

  function handlePointerUp(event: PointerEvent): void {
    const canvas = canvasRef.current;
    const interaction = interactionRef.current;
    if (!canvas || !interaction) return;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    interactionRef.current = null;
  }

  function handlePointerCancel(event: PointerEvent): void {
    const canvas = canvasRef.current;
    if (canvas?.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    interactionRef.current = null;
  }

  function handlePointerLeave(): void {
    if (interactionRef.current) return;
    if (hoverRowRef.current != null) {
      hoverRowRef.current = null;
      scheduleRedraw();
    }
  }

  function handleDoubleClick(event: MouseEvent): void {
    const scene = sceneRef.current;
    if (!scene) return;
    const { y } = getPoint(event);
    const layout = getLayout();
    const row = rowAtY(y, layout);
    const track = propsRef.current.tracks[row];
    if (track) propsRef.current.onOpenTrack?.(track.id);
  }

  function handleWheel(event: WheelEvent): void {
    const scene = sceneRef.current;
    if (!scene) return;
    event.preventDefault();
    const layout = getLayout();
    const view = viewRef.current;

    if (event.ctrlKey || event.metaKey) {
      const { x } = getPoint(event);
      const localX = clamp(x, 0, layout.width);
      const beatAtCursor = (localX + view.scrollX) / layout.pxPerBeat;
      const nextZoom = clamp(
        view.zoom * Math.exp(-event.deltaY * 0.0025),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      const nextPxPerBeat = layout.basePxPerBeat * nextZoom;
      view.zoom = nextZoom;
      view.scrollX = clamp(
        beatAtCursor * nextPxPerBeat - localX,
        0,
        Math.max(0, layout.totalBeats * nextPxPerBeat - layout.width),
      );
      scheduleRedraw();
      return;
    }

    if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      const delta = event.shiftKey ? event.deltaY : event.deltaX;
      view.scrollX = clamp(view.scrollX + delta, 0, layout.maxScrollX);
    } else if (layout.maxScrollY > 0) {
      view.scrollY = clamp(view.scrollY + event.deltaY, 0, layout.maxScrollY);
    } else if (layout.maxScrollX > 0) {
      view.scrollX = clamp(view.scrollX + event.deltaY, 0, layout.maxScrollX);
    }
    scheduleRedraw();
  }

  function handleContextMenu(event: MouseEvent): void {
    event.preventDefault();
  }

  function handleKeyDown(event: KeyboardEvent): void {
    const propsNow = propsRef.current;
    const layout = getLayout();
    const view = viewRef.current;
    const key = event.key;

    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      event.preventDefault();
      const step = event.shiftKey ? 1 : 0.25;
      const maxBeat = Math.max(0, propsNow.loopBars * 4 - 0.25);
      const next = clamp(
        snapBeat(playheadBeatRef.current + (key === 'ArrowLeft' ? -step : step)),
        0,
        maxBeat,
      );
      propsNow.onSeekBeat(next);
      return;
    }

    if (key === 'Home') {
      event.preventDefault();
      propsNow.onSeekBeat(0);
      return;
    }

    if (key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      const tracks = propsNow.tracks;
      if (tracks.length === 0) return;
      const currentIndex = Math.max(
        0,
        tracks.findIndex((track) => track.id === propsNow.selectedTrackId),
      );
      const nextIndex = clamp(
        currentIndex + (key === 'ArrowUp' ? -1 : 1),
        0,
        tracks.length - 1,
      );
      if (nextIndex !== currentIndex) {
        propsNow.onSelectTrack(tracks[nextIndex]!.id);
      }
      return;
    }

    if (key === 'Enter') {
      event.preventDefault();
      if (propsNow.selectedTrackId) {
        propsNow.onOpenTrack?.(propsNow.selectedTrackId);
      }
      return;
    }

    if (key === '+' || key === '=' || key === '-') {
      event.preventDefault();
      const factor = key === '-' ? 1 / 1.25 : 1.25;
      const nextZoom = clamp(view.zoom * factor, MIN_ZOOM, MAX_ZOOM);
      const centerBeat = (view.scrollX + layout.width / 2) / layout.pxPerBeat;
      const nextPxPerBeat = layout.basePxPerBeat * nextZoom;
      view.zoom = nextZoom;
      view.scrollX = clamp(
        centerBeat * nextPxPerBeat - layout.width / 2,
        0,
        Math.max(0, layout.totalBeats * nextPxPerBeat - layout.width),
      );
      scheduleRedraw();
    }
  }

  // ---------------------------------------------------------------------------
  // Pixi lifecycle
  // ---------------------------------------------------------------------------

  const { unsupported: pixiUnsupported } = usePixiApp(
    hostRef,
    {
      onReady(app, size) {
        dimsRef.current = size;
        const container = containerRef.current ?? document.documentElement;
        const palette =
          paletteRef.current ??
          resolveStagePalette(container, '--primary');
        paletteRef.current = palette;

        if (trackColorsRef.current.size === 0) {
          const colors = new Map<string, number>();
          for (const track of propsRef.current.tracks) {
            colors.set(
              track.id,
              track.accentVar
                ? resolveCssColor(container, track.accentVar, palette.primary)
                : palette.primary,
            );
          }
          trackColorsRef.current = colors;
        }

        const bgGfx = new Graphics();
        const lanesMask = new Graphics();
        const lanesLayer = new Container();
        lanesLayer.mask = lanesMask;
        const lanesGfx = new Graphics();
        const clipLabelsLayer = new Container();
        lanesLayer.addChild(lanesGfx, clipLabelsLayer);

        const rulerGfx = new Graphics();
        const rulerLabelsLayer = new Container();
        const playheadGfx = new Graphics();

        const emptyLabel = new Text({
          text: 'No tracks yet — add a track or ask the AI Co-Producer.',
          style: {
            fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
            fontSize: 12,
            fontWeight: '500',
            fill: palette.muted,
          },
        });
        emptyLabel.anchor.set(0.5);
        emptyLabel.visible = false;
        lanesLayer.addChild(emptyLabel);

        app.stage.addChild(
          bgGfx,
          lanesMask,
          lanesLayer,
          rulerGfx,
          rulerLabelsLayer,
          playheadGfx,
        );

        sceneRef.current = {
          app,
          bgGfx,
          lanesMask,
          lanesLayer,
          lanesGfx,
          clipLabelsLayer,
          rulerGfx,
          rulerLabelsLayer,
          playheadGfx,
          emptyLabel,
          barLabels: new Map(),
          clipLabels: new Map(),
          palette,
          trackColors: trackColorsRef.current,
        };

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
        hoverRowRef.current = null;
        sceneRef.current = null;
      },
    },
    {
      canvasRef,
      role: 'application',
      ariaLabel:
        'Arrangement timeline. Click the ruler to seek, click a track to select it, double-click a track to edit it, Ctrl or Cmd plus scroll to zoom. Keyboard: arrows seek, up and down select tracks, Enter opens the selected track, plus and minus zoom.',
    },
  );

  // Resolve CSS theme colors on mount and whenever theme/track colors change.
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

  const trackColorKey = props.tracks
    .map((track) => `${track.id}:${track.accentVar ?? ''}`)
    .join('|');

  useEffect(() => {
    refreshPalette();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.themeKey, trackColorKey]);

  // Redraw on data changes
  useEffect(() => {
    scheduleRedraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.tracks, props.selectedTrackId, props.loopBars]);

  // Keep the selected track visible when it changes
  useEffect(() => {
    if (!sceneRef.current) return;
    const layout = getLayout();
    const index = propsRef.current.tracks.findIndex(
      (track) => track.id === props.selectedTrackId,
    );
    if (index >= 0) {
      const rowTop = index * layout.rowH;
      const rowBottom = rowTop + layout.rowH;
      const viewTop = viewRef.current.scrollY;
      const viewBottom = viewTop + layout.lanesViewH;
      if (rowTop < viewTop) {
        viewRef.current.scrollY = rowTop;
      } else if (rowBottom > viewBottom) {
        viewRef.current.scrollY = rowBottom - layout.lanesViewH;
      }
      clampView();
    }
    scheduleRedraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selectedTrackId]);

  // Playhead subscription (direct Pixi transform, no React renders)
  useEffect(() => {
    return props.subscribePlayhead((beat) => {
      playheadBeatRef.current = beat;
      updatePlayhead();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.subscribePlayhead]);

  // Native pointer / wheel listeners
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onPointerDown = (event: PointerEvent) => handlePointerDown(event);
    const onPointerMove = (event: PointerEvent) => handlePointerMove(event);
    const onPointerUp = (event: PointerEvent) => handlePointerUp(event);
    const onPointerCancel = (event: PointerEvent) => handlePointerCancel(event);
    const onPointerLeave = () => handlePointerLeave();
    const onDoubleClick = (event: MouseEvent) => handleDoubleClick(event);
    const onWheel = (event: WheelEvent) => handleWheel(event);
    const onContextMenu = (event: MouseEvent) => handleContextMenu(event);
    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event);

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('dblclick', onDoubleClick);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('keydown', onKeyDown);
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('dblclick', onDoubleClick);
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
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      <StageAmbience />
      {failed && <StageFallback />}
    </div>
  );
}
