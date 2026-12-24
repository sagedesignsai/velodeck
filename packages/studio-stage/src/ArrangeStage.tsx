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
import {
  ARRANGE_RULER_HEIGHT,
  ARRANGE_TRACK_ROW_HEIGHT,
} from './arrange-layout';
import { StageAmbience } from './StageAmbience';
import { StageFallback } from './StageFallback';
import { usePixiApp, type StageSize } from './use-pixi-app';
import type { StageNote } from './PianoRollStage';

export interface ArrangeTrack {
  id: string;
  name: string;
  notes: readonly StageNote[];
  bars: number;
  clips: readonly ArrangeClip[];
  muted?: boolean;
  solo?: boolean;
  /** CSS custom property holding the track accent color (e.g. `--track-drums`). */
  accentVar?: string;
}

export interface ArrangeClip {
  id: string;
  startBeat: number;
  lengthBeats: number;
  sourceStartBeat: number;
  notes?: readonly StageNote[];
}

export interface ArrangeStageProps {
  tracks: readonly ArrangeTrack[];
  selectedTrackId: string | null;
  selectedClipId: string | null;
  loopBars: number;
  themeKey?: string;
  subscribePlayhead: (listener: (beat: number) => void) => () => void;
  onSelectTrack: (trackId: string) => void;
  onSelectClip: (clipId: string | null) => void;
  onSeekBeat: (beat: number) => void;
  onMoveClip: (trackId: string, clipId: string, startBeat: number) => void;
  onTrimClip: (
    trackId: string,
    clipId: string,
    startBeat: number,
    lengthBeats: number,
  ) => void;
  onDuplicateClip: (trackId: string, clipId: string) => void;
  onDeleteClip: (trackId: string, clipId: string) => void;
  onContextMenu?: (trackId: string, clipId: string | null) => void;
  onOpenTrack?: (trackId: string) => void;
  className?: string;
}

const RULER_HEIGHT = ARRANGE_RULER_HEIGHT;
const TRACK_ROW_HEIGHT = ARRANGE_TRACK_ROW_HEIGHT;
const CLIP_INSET_Y = 0;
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

interface ClipInteraction {
  mode: 'move' | 'trim-start' | 'trim-end';
  pointerId: number;
  trackId: string;
  clipId: string;
  pointerStartBeat: number;
  startBeat: number;
  lengthBeats: number;
  draftStartBeat: number;
  draftLengthBeats: number;
}

type ArrangeInteraction = SeekInteraction | ClipInteraction;

export function ArrangeStage(props: ArrangeStageProps) {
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

  const sceneRef = useRef<ArrangeScene | null>(null);
  const dimsRef = useRef<StageSize>({ width: 1, height: 1 });
  const viewRef = useRef({ zoom: 1, scrollX: 0, scrollY: 0 });
  const touchPointsRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{
    pointerIds: number[];
    startDistance: number;
    startZoom: number;
    anchorBeat: number;
  } | null>(null);
  const rulerSwipeRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollX: number;
    dragging: boolean;
  } | null>(null);
  const paletteRef = useRef<StagePalette | null>(null);
  const trackColorsRef = useRef<Map<string, number>>(new Map());
  const playheadBeatRef = useRef(0);
  const hoverRowRef = useRef<number | null>(null);
  const interactionRef = useRef<ArrangeInteraction | null>(null);
  const rafRef = useRef<number | null>(null);

  // ---------------------------------------------------------------------------
  // Layout & hit-testing
  // ---------------------------------------------------------------------------

  function getLayout(): Layout {
    const { width, height } = dimsRef.current;
    const tracks = propsRef.current.tracks;
    const loopBars = Math.max(1, propsRef.current.loopBars);
    let maxTrackBeat = loopBars * 4;
    for (const track of tracks) {
      maxTrackBeat = Math.max(maxTrackBeat, track.bars * 4);
      for (const clip of track.clips) {
        maxTrackBeat = Math.max(maxTrackBeat, clip.startBeat + clip.lengthBeats);
      }
    }
    const totalBeats = Math.max(1, maxTrackBeat);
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
    const validIds = new Set(tracks.flatMap((track) => track.clips.map((clip) => clip.id)));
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
    const horizontalScroll = horizontalScrollRef.current;
    const horizontalScrollThumb = horizontalScrollThumbRef.current;
    if (horizontalScroll && horizontalScrollThumb) {
      const hasHorizontalOverflow = layout.maxScrollX > 0;
      horizontalScroll.style.display = hasHorizontalOverflow ? 'block' : 'none';
      if (hostRef.current) {
        hostRef.current.style.bottom = hasHorizontalOverflow ? '12px' : '0';
      }
      const visibleRatio = layout.width / (layout.width + layout.maxScrollX);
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
    const tracksBottom = clamp(
      rulerH + tracks.length * rowH - scrollY,
      rulerH,
      height,
    );

    const stepWidth = pxPerBeat / 4;
    const totalSteps = Math.round(totalBeats * 4);
    const startStep = Math.max(0, Math.floor(scrollX / stepWidth));
    const endStep = Math.min(totalSteps, Math.ceil((scrollX + width) / stepWidth));

    for (let step = startStep; step <= endStep; step++) {
      const x = Math.round(step * stepWidth - scrollX) + 0.5;
      if (x < -1 || x > width + 1) continue;
      const isBar = step % 16 === 0;
      const isBeat = step % 4 === 0;
      if (!isBar && view.zoom < 1.5) continue;
      if (!isBeat && view.zoom < 2.5) continue;

      scene.lanesGfx
        .moveTo(x, rulerH)
        .lineTo(x, tracksBottom)
        .stroke({
          width: isBar ? 1 : 0.75,
          color: palette.border,
          alpha: isBar ? 0.34 : isBeat ? 0.14 : 0.05,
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

      if (!rowVisible) {
        for (const clip of track.clips) {
          const label = scene.clipLabels.get(clip.id);
          if (label) label.visible = false;
        }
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

      const clipY = rowTop + CLIP_INSET_Y;
      const clipH = rowH - CLIP_INSET_Y * 2;
      for (const clip of track.clips) {
        const interaction = interactionRef.current;
        const isDraftClip =
          interaction &&
          'clipId' in interaction &&
          interaction.clipId === clip.id &&
          interaction.trackId === track.id;
        const clipStartBeat = isDraftClip ? interaction.draftStartBeat : clip.startBeat;
        const clipLengthBeats = isDraftClip
          ? interaction.draftLengthBeats
          : clip.lengthBeats;
        const sourceStartBeat =
          isDraftClip && interaction.mode === 'trim-start'
            ? clip.sourceStartBeat + clipStartBeat - clip.startBeat
            : clip.sourceStartBeat;
        const clipX = clipStartBeat * pxPerBeat - scrollX + 1;
        const clipW = Math.max(8, clipLengthBeats * pxPerBeat - 2);
        const clipVisible = clipX + clipW > 0 && clipX < width;
        const clipSelected = clip.id === propsNow.selectedClipId;
        const label = getOrCreateClipLabel(scene, clip.id);

        if (!clipVisible) {
          label.visible = false;
          continue;
        }

        scene.lanesGfx
          .rect(clipX, clipY, clipW, clipH)
          .fill({
            color: accent,
            alpha: muted ? 0.06 : clipSelected ? 0.2 : 0.1,
          });
        scene.lanesGfx
          .rect(clipX, clipY, clipW, clipH)
          .stroke({
            width: clipSelected ? 1.5 : 0.85,
            color: muted ? palette.muted : clipSelected ? palette.fg : color,
            alpha: muted ? 0.3 : clipSelected ? 0.95 : 0.42,
          });

        const sourceEndBeat = sourceStartBeat + clipLengthBeats;
        const clipNotes = (clip.notes ?? track.notes).filter(
          (note) =>
            note.startBeat >= sourceStartBeat &&
            note.startBeat < sourceEndBeat,
        );
        if (clipNotes.length > 0) {
          let minPitch = Infinity;
          let maxPitch = -Infinity;
          for (const note of clipNotes) {
            if (note.pitch < minPitch) minPitch = note.pitch;
            if (note.pitch > maxPitch) maxPitch = note.pitch;
          }
          const span = Math.max(1, maxPitch - minPitch);
          const noteTop = clipY + 19;
          const noteH = Math.max(4, clipH - 24);
          const noteAlpha = muted ? 0.22 : clipSelected ? 0.8 : 0.38;
          for (const note of clipNotes) {
            const absoluteBeat =
              clipStartBeat + note.startBeat - sourceStartBeat;
            if (
              absoluteBeat > visibleBeatEnd ||
              absoluteBeat + note.durationBeats < visibleBeatStart
            ) {
              continue;
            }
            const nx = clipX + (note.startBeat - sourceStartBeat) * pxPerBeat;
            const nw = Math.max(2, note.durationBeats * pxPerBeat - 1);
            const ny =
              noteTop +
              (1 - (note.pitch - minPitch) / span) * Math.max(0, noteH - 2.5);
            scene.lanesGfx
              .rect(nx, ny, nw, 2.5)
              .fill({ color: accent, alpha: noteAlpha });
          }
        }

        const clipNumber = track.clips.indexOf(clip) + 1;
        const showLabel = track.clips.length > 1 && clipW >= 40;
        if (!showLabel) {
          label.visible = false;
          continue;
        }
        label.text = `${clipNumber}`;
        label.style.fill = muted ? palette.muted : color;
        label.alpha = muted ? 0.75 : 1;
        label.x = clipX + 8;
        label.y = clipY + 5;
        label.visible = true;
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
      .lineTo(0, tracksBottom)
      .stroke({ width: 5, color: palette.primary, alpha: 0.1 });
    scene.playheadGfx
      .moveTo(0, 0)
      .lineTo(0, tracksBottom)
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
    if (interaction?.mode === 'seek' && Math.abs(interaction.lastBeat - beat) < 0.001) {
      return;
    }
    if (interaction?.mode === 'seek') interaction.lastBeat = beat;
    propsNow.onSeekBeat(beat);
  }

  function findClipAt(
    x: number,
    y: number,
    layout: Layout,
  ): { track: ArrangeTrack; clip: ArrangeClip; edge: 'start' | 'end' | null } | null {
    const row = rowAtY(y, layout);
    const track = propsRef.current.tracks[row];
    if (!track) return null;
    const rowTop = layout.rulerH + row * layout.rowH - viewRef.current.scrollY;
    const clipY = rowTop + CLIP_INSET_Y;
    const clipH = layout.rowH - CLIP_INSET_Y * 2;
    if (y < clipY || y > clipY + clipH) return null;

    for (const clip of track.clips) {
      const clipX = clip.startBeat * layout.pxPerBeat - viewRef.current.scrollX + 1;
      const clipW = Math.max(8, clip.lengthBeats * layout.pxPerBeat - 2);
      if (x < clipX || x > clipX + clipW) continue;
      const handleWidth = Math.min(12, Math.max(6, clipW * 0.18));
      const edge =
        x <= clipX + handleWidth
          ? 'start'
          : x >= clipX + clipW - handleWidth
            ? 'end'
            : null;
      return { track, clip, edge };
    }
    return null;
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
      const clipHit = y > layout.rulerH ? findClipAt(x, y, layout) : null;
      const cursor = y <= layout.rulerH
        ? 'col-resize'
        : clipHit?.edge
          ? 'ew-resize'
          : clipHit
            ? 'grab'
            : nextRow != null
              ? 'pointer'
              : 'default';
      if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    }
  }

  function handlePointerDown(event: PointerEvent): void {
    const canvas = canvasRef.current;
    if (!canvas || !sceneRef.current || event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    const { x, y } = getPoint(event);
    const layout = getLayout();

    if (event.pointerType === 'touch') {
      touchPointsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPointsRef.current.size === 2) {
        const [first, second] = [...touchPointsRef.current.values()];
        if (!first || !second) return;
        const centerX =
          (first.x + second.x) / 2 - canvas.getBoundingClientRect().left;
        const center = clamp(centerX, 0, layout.width);
        const distance = Math.max(
          1,
          Math.hypot(first.x - second.x, first.y - second.y),
        );
        pinchRef.current = {
          pointerIds: [...touchPointsRef.current.keys()],
          startDistance: distance,
          startZoom: viewRef.current.zoom,
          anchorBeat: (viewRef.current.scrollX + center) / layout.pxPerBeat,
        };
        interactionRef.current = null;
        canvas.setPointerCapture(event.pointerId);
        event.preventDefault();
        scheduleRedraw();
        return;
      }
      if (y <= layout.rulerH) {
        rulerSwipeRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startScrollX: viewRef.current.scrollX,
          dragging: false,
        };
      }
    }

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
      const hit = findClipAt(x, y, layout);
      if (!hit) {
        propsRef.current.onSelectClip(null);
        return;
      }
      propsRef.current.onSelectClip(hit.clip.id);
      const mode =
        hit.edge === 'start'
          ? 'trim-start'
          : hit.edge === 'end'
            ? 'trim-end'
            : 'move';
      const pointerStartBeat = beatAtX(x, layout);
      interactionRef.current = {
        mode,
        pointerId: event.pointerId,
        trackId: hit.track.id,
        clipId: hit.clip.id,
        pointerStartBeat,
        startBeat: hit.clip.startBeat,
        lengthBeats: hit.clip.lengthBeats,
        draftStartBeat: hit.clip.startBeat,
        draftLengthBeats: hit.clip.lengthBeats,
      };
      canvas.setPointerCapture(event.pointerId);
      scheduleRedraw();
    } else {
      propsRef.current.onSelectClip(null);
    }
  }

  function handlePointerMove(event: PointerEvent): void {
    if (!sceneRef.current) return;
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
        const center = clamp(centerX, 0, layout.width);
        const distance = Math.max(1, Math.hypot(first.x - second.x, first.y - second.y));
        const nextZoom = clamp(
          pinch.startZoom * (distance / pinch.startDistance),
          MIN_ZOOM,
          MAX_ZOOM,
        );
        viewRef.current.zoom = nextZoom;
        viewRef.current.scrollX = clamp(
          pinch.anchorBeat * layout.basePxPerBeat * nextZoom - center,
          0,
          Math.max(0, layout.totalBeats * layout.basePxPerBeat * nextZoom - layout.width),
        );
        event.preventDefault();
        scheduleRedraw();
        return;
      }
      const swipe = rulerSwipeRef.current;
      if (swipe?.pointerId === event.pointerId) {
        const deltaX = event.clientX - swipe.startX;
        if (!swipe.dragging && Math.abs(deltaX) >= 8) {
          swipe.dragging = true;
          interactionRef.current = null;
        }
        if (swipe.dragging) {
          const layout = getLayout();
          viewRef.current.scrollX = clamp(
            swipe.startScrollX - deltaX,
            0,
            layout.maxScrollX,
          );
          event.preventDefault();
          scheduleRedraw();
          return;
        }
      }
    }
    const { x, y } = getPoint(event);
    const layout = getLayout();
    const interaction = interactionRef.current;

    if (interaction?.mode === 'seek') {
      seekAtX(x);
      return;
    }
    if (interaction) {
      const pointerBeat = beatAtX(x, layout);
      const delta = pointerBeat - interaction.pointerStartBeat;
      const snap = event.shiftKey ? SNAP : 1;
      if (interaction.mode === 'move') {
        interaction.draftStartBeat = clamp(
          snapBeat(interaction.startBeat + delta, snap),
          0,
          256 - interaction.lengthBeats,
        );
      } else if (interaction.mode === 'trim-end') {
        interaction.draftLengthBeats = clamp(
          snapBeat(interaction.lengthBeats + delta, snap),
          SNAP,
          256 - interaction.startBeat,
        );
      } else {
        const endBeat = interaction.startBeat + interaction.lengthBeats;
        interaction.draftStartBeat = clamp(
          snapBeat(interaction.startBeat + delta, snap),
          0,
          endBeat - SNAP,
        );
        interaction.draftLengthBeats = endBeat - interaction.draftStartBeat;
      }
      scheduleRedraw();
      return;
    }
    updateHover(x, y, layout);
  }

  function handlePointerUp(event: PointerEvent): void {
    const canvas = canvasRef.current;
    if (event.pointerType === 'touch') {
      touchPointsRef.current.delete(event.pointerId);
      if (pinchRef.current?.pointerIds.includes(event.pointerId)) {
        pinchRef.current = null;
        rulerSwipeRef.current = null;
        if (canvas?.hasPointerCapture(event.pointerId)) {
          canvas.releasePointerCapture(event.pointerId);
        }
        scheduleRedraw();
        return;
      }
      if (rulerSwipeRef.current?.pointerId === event.pointerId) {
        rulerSwipeRef.current = null;
        if (interactionRef.current?.mode === 'seek') {
          interactionRef.current = null;
          if (canvas?.hasPointerCapture(event.pointerId)) {
            canvas.releasePointerCapture(event.pointerId);
          }
          return;
        }
      }
    }
    const interaction = interactionRef.current;
    if (!canvas || !interaction) return;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    interactionRef.current = null;
    if (interaction.mode !== 'seek') {
      if (interaction.mode === 'move') {
        propsRef.current.onMoveClip(
          interaction.trackId,
          interaction.clipId,
          interaction.draftStartBeat,
        );
      } else {
        propsRef.current.onTrimClip(
          interaction.trackId,
          interaction.clipId,
          interaction.draftStartBeat,
          interaction.draftLengthBeats,
        );
      }
    }
    scheduleRedraw();
  }

  function handlePointerCancel(event: PointerEvent): void {
    const canvas = canvasRef.current;
    if (event.pointerType === 'touch') {
      touchPointsRef.current.delete(event.pointerId);
      pinchRef.current = null;
      rulerSwipeRef.current = null;
    }
    if (canvas?.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    interactionRef.current = null;
    scheduleRedraw();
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
    const step = layout.width * 0.1;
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
    const { x, y } = getPoint(event);
    const layout = getLayout();
    const track = propsRef.current.tracks[rowAtY(y, layout)];
    if (!track) return;
    const hit = findClipAt(x, y, layout);
    propsRef.current.onSelectTrack(track.id);
    propsRef.current.onSelectClip(hit?.clip.id ?? null);
    propsRef.current.onContextMenu?.(track.id, hit?.clip.id ?? null);
  }

  function handleKeyDown(event: KeyboardEvent): void {
    const propsNow = propsRef.current;
    const layout = getLayout();
    const view = viewRef.current;
    const key = event.key;

    const selectedClip = propsNow.selectedClipId
      ? propsNow.tracks
          .flatMap((track) =>
            track.clips.map((clip) => ({ track, clip })),
          )
          .find(({ clip }) => clip.id === propsNow.selectedClipId)
      : undefined;

    if (selectedClip && (event.metaKey || event.ctrlKey) && key.toLowerCase() === 'd') {
      event.preventDefault();
      propsNow.onDuplicateClip(selectedClip.track.id, selectedClip.clip.id);
      return;
    }

    if (selectedClip && (key === 'Delete' || key === 'Backspace')) {
      event.preventDefault();
      propsNow.onDeleteClip(selectedClip.track.id, selectedClip.clip.id);
      propsNow.onSelectClip(null);
      return;
    }

    if (
      selectedClip &&
      (key === 'ArrowLeft' || key === 'ArrowRight') &&
      (event.altKey || event.ctrlKey || event.metaKey)
    ) {
      event.preventDefault();
      const delta = (key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 4 : 1);
      if (event.altKey) {
        const endBeat = selectedClip.clip.startBeat + selectedClip.clip.lengthBeats;
        const startBeat = clamp(
          selectedClip.clip.startBeat + delta,
          0,
          endBeat - SNAP,
        );
        propsNow.onTrimClip(
          selectedClip.track.id,
          selectedClip.clip.id,
          startBeat,
          endBeat - startBeat,
        );
      } else {
        propsNow.onMoveClip(
          selectedClip.track.id,
          selectedClip.clip.id,
          clamp(
            selectedClip.clip.startBeat + delta,
            0,
            256 - selectedClip.clip.lengthBeats,
          ),
        );
      }
      return;
    }

    if (selectedClip && (key === '[' || key === ']')) {
      event.preventDefault();
      const delta = (key === '[' ? -1 : 1) * (event.shiftKey ? 4 : 1);
      propsNow.onTrimClip(
        selectedClip.track.id,
        selectedClip.clip.id,
        selectedClip.clip.startBeat,
        clamp(selectedClip.clip.lengthBeats + delta, SNAP, 256 - selectedClip.clip.startBeat),
      );
      return;
    }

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
        'Arrangement timeline. Drag clips to move them, drag either edge to trim, Shift for quarter-beat snapping, Ctrl or Cmd plus D to duplicate, Delete to remove. Click the ruler to seek, double-click a clip to edit its track, Ctrl or Cmd plus scroll to zoom. Keyboard: arrows seek, Ctrl or Cmd plus arrows move a selected clip, Alt plus arrows trim its start, brackets trim its end, Delete removes it, and Enter opens its track.',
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
  }, [props.tracks, props.selectedTrackId, props.selectedClipId, props.loopBars]);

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
    const previousTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'pan-y';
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
      canvas.style.touchAction = previousTouchAction;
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
      <div
        ref={horizontalScrollRef}
        role="scrollbar"
        aria-label="Arrangement horizontal scrollbar"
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
          left: 0,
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
