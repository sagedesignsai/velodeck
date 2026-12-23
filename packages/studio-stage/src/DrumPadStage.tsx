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
  resolveCssColorValue,
  resolveStagePalette,
  type StagePalette,
} from './colors';
import { StageAmbience } from './StageAmbience';
import { StageFallback } from './StageFallback';
import { usePixiApp, type StageSize } from './use-pixi-app';

export interface StagePad {
  key: string;
  label: string;
  midi: number;
  /** Optional CSS color used to tint the pad by drum voice. */
  tint?: string;
  disabled?: boolean;
  muted?: boolean;
  soloed?: boolean;
}

export interface PadPatternHit {
  beat: number;
  durationBeats: number;
  velocity: number;
  repeat: number;
  /** Beat offsets (relative to the hit start) for roll/ratchet ticks. */
  hitOffsets?: readonly number[];
  selected: boolean;
}

export interface DrumPadStageProps {
  pads: readonly StagePad[];
  activeKey?: string | null;
  accentVar?: string;
  themeKey?: string;
  /** MIDI note of the pad selected in the rack (persistent highlight). */
  selectedMidi?: number | null;
  /** Playback pulse counters keyed by MIDI note; each change flashes the pad. */
  flashPulses?: Readonly<Record<number, number>>;
  patternBeats?: number;
  padHitsByMidi?: Readonly<Record<number, readonly PadPatternHit[]>>;
  onTrigger: (pad: StagePad) => void;
  className?: string;
}

const FLASH_MS = 190;
const COLUMNS = 4;
const PAD_GAP = 12;
const PAD_PADDING = 16;
const MIN_PAD_HEIGHT = 40;

interface PadNode {
  pad: StagePad;
  keyText: Text;
  labelText: Text;
  tintColor: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PadScene {
  app: Application;
  gfx: Graphics;
  layer: Container;
  nodes: PadNode[];
  palette: StagePalette;
  size: StageSize;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function DrumPadStage(props: DrumPadStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const sceneRef = useRef<PadScene | null>(null);
  const paletteRef = useRef<StagePalette | null>(null);
  const flashRef = useRef<Map<string, number>>(new Map());
  const lastPulsesRef = useRef<Readonly<Record<number, number>>>({});

  function computeLayout(
    size: StageSize,
    padCount: number,
  ): Array<{ x: number; y: number; w: number; h: number }> {
    const rows = Math.max(1, Math.ceil(padCount / COLUMNS));
    const availableWidth = Math.max(80, size.width - PAD_PADDING * 2);
    const availableHeight = Math.max(80, size.height - PAD_PADDING * 2);
    const cellWidth = Math.max(
      MIN_PAD_HEIGHT,
      (availableWidth - PAD_GAP * (COLUMNS - 1)) / COLUMNS,
    );
    const cellHeight = Math.max(
      MIN_PAD_HEIGHT,
      (availableHeight - PAD_GAP * (rows - 1)) / rows,
    );
    const gridWidth = COLUMNS * cellWidth + PAD_GAP * (COLUMNS - 1);
    const gridHeight = rows * cellHeight + PAD_GAP * (rows - 1);
    const originX = (size.width - gridWidth) / 2;
    const originY = (size.height - gridHeight) / 2;

    return Array.from({ length: padCount }, (_, index) => {
      const col = index % COLUMNS;
      const row = Math.floor(index / COLUMNS);
      return {
        x: originX + col * (cellWidth + PAD_GAP),
        y: originY + row * (cellHeight + PAD_GAP),
        w: cellWidth,
        h: cellHeight,
      };
    });
  }

  function layoutNodes(scene: PadScene): void {
    const rects = computeLayout(scene.size, scene.nodes.length);
    scene.nodes.forEach((node, index) => {
      const rect = rects[index]!;
      node.x = rect.x;
      node.y = rect.y;
      node.w = rect.w;
      node.h = rect.h;
      const keyFontSize = clamp(rect.h * 0.13, 10, 16);
      const labelFontSize = clamp(rect.h * 0.17, 12, 24);
      node.keyText.style.fontSize = keyFontSize;
      node.keyText.x = rect.x + 14;
      node.keyText.y = rect.y + 12;
      node.labelText.style.fontSize = labelFontSize;
      node.labelText.x = rect.x + 14;
      node.labelText.y = rect.y + rect.h - labelFontSize - 14;
    });
  }

  function flashStrength(key: string, now: number): number {
    const started = flashRef.current.get(key);
    if (started == null) return 0;
    const elapsed = now - started;
    if (elapsed >= FLASH_MS) return 0;
    return 1 - elapsed / FLASH_MS;
  }

  function redrawPads(now = performance.now()): void {
    const scene = sceneRef.current;
    if (!scene) return;
    const palette = scene.palette;
    const gfx = scene.gfx;
    const selectedMidi = propsRef.current.selectedMidi ?? null;
    gfx.clear();

    for (const node of scene.nodes) {
      const flash = flashStrength(node.pad.key, now);
      const selected =
        selectedMidi != null && node.pad.midi === selectedMidi;
      const dimmed = Boolean(node.pad.disabled || node.pad.muted);
      const tint = node.tintColor;
      const { x, y, w, h } = node;
      const radius = 9;
      const baseAlpha = node.pad.disabled
        ? 0.34
        : node.pad.muted
          ? 0.64
          : 1;

      gfx
        .roundRect(x, y, w, h, radius)
        .fill({ color: palette.elevated, alpha: baseAlpha });
      gfx
        .roundRect(x, y, w, h, radius)
        .fill({
          color: tint,
          alpha:
            (selected ? 0.2 : flash > 0 ? 0.2 + flash * 0.18 : 0.07) *
            baseAlpha,
        });
      gfx
        .roundRect(x, y, w, h, radius)
        .stroke({
          width: selected ? 1.75 : flash > 0 ? 1.4 : 1,
          color: selected || flash > 0 ? tint : palette.border,
          alpha: selected
            ? 0.92
            : flash > 0
              ? 0.55 + flash * 0.4
              : dimmed
                ? 0.45
                : 0.75,
        });

      if (selected) {
        gfx
          .roundRect(x - 2, y - 2, w + 4, h + 4, radius + 2)
          .stroke({ width: 1, color: tint, alpha: 0.28 });
      }

      if (flash > 0) {
        const expand = (1 - flash) * 7;
        gfx
          .roundRect(
            x - expand,
            y - expand,
            w + expand * 2,
            h + expand * 2,
            radius + expand,
          )
          .stroke({
            width: 1.5,
            color: tint,
            alpha: flash * 0.35,
          });
      }

      const totalBeats = propsRef.current.patternBeats ?? 0;
      const hits = propsRef.current.padHitsByMidi?.[node.pad.midi];
      if (hits && hits.length > 0 && totalBeats > 0 && h >= 64) {
        const labelFontSize = clamp(h * 0.17, 12, 24);
        const stripX = x + 14;
        const stripW = Math.max(10, w - 28);
        const stripY = y + h - labelFontSize - 26;
        const stripH = 6;
        gfx
          .roundRect(stripX, stripY, stripW, stripH, 3)
          .fill({ color: palette.bg, alpha: 0.55 });
        for (const hit of hits) {
          const left =
            stripX +
            clamp(hit.beat / totalBeats, 0, 1) * stripW;
          const rawWidth = (hit.durationBeats / totalBeats) * stripW;
          const hitWidth = Math.max(
            3,
            Math.min(rawWidth, stripX + stripW - left),
          );
          const alpha =
            0.35 + (clamp(hit.velocity, 1, 127) / 127) * 0.65;
          gfx
            .roundRect(left, stripY, hitWidth, stripH, 2)
            .fill({
              color: hit.selected ? palette.fg : tint,
              alpha,
            });
          const offsets =
            hit.hitOffsets && hit.hitOffsets.length > 0
              ? hit.hitOffsets
              : Array.from(
                  { length: Math.max(1, Math.min(8, Math.round(hit.repeat))) },
                  (_, index) =>
                    (index * Math.max(hit.durationBeats, 1e-4)) /
                    Math.max(1, Math.min(8, Math.round(hit.repeat))),
                );
          if (offsets.length > 1) {
            for (let index = 1; index < offsets.length; index++) {
              const ratio = clamp(
                offsets[index]! / Math.max(hit.durationBeats, 1e-4),
                0,
                1,
              );
              const tickX = left + hitWidth * ratio;
              gfx
                .rect(tickX, stripY - 2, 1, stripH + 4)
                .fill({ color: palette.bg, alpha: 0.85 });
            }
          }
        }
      }
    }
  }

  function triggerPad(pad: StagePad): void {
    flashRef.current.set(pad.key, performance.now());
    redrawPads();
    propsRef.current.onTrigger(pad);
  }

  function refreshPalette(): void {
    const container = containerRef.current;
    if (!container) return;
    const palette = resolveStagePalette(container, propsRef.current.accentVar);
    paletteRef.current = palette;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.palette = palette;
    for (const node of scene.nodes) {
      node.tintColor = node.pad.tint
        ? resolveCssColorValue(node.pad.tint, palette.accent)
        : palette.accent;
      node.keyText.style.fill = node.tintColor;
      node.labelText.style.fill = palette.fg;
      node.keyText.alpha = node.pad.disabled ? 0.5 : 1;
      node.labelText.alpha = node.pad.disabled
        ? 0.45
        : node.pad.muted
          ? 0.6
          : 1;
    }
    redrawPads();
  }

  function buildNodes(scene: PadScene): void {
    const palette = scene.palette;
    const keyStyle: TextStyleOptions = {
      fontFamily: 'JetBrains Mono, ui-monospace, monospace',
      fontSize: 10,
      fontWeight: '700',
      fill: palette.accent,
      letterSpacing: 0.4,
    };
    const labelStyle: TextStyleOptions = {
      fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
      fontSize: 12,
      fontWeight: '500',
      fill: palette.fg,
    };
    scene.nodes = propsRef.current.pads.map((pad) => {
      const tintColor = pad.tint
        ? resolveCssColorValue(pad.tint, palette.accent)
        : palette.accent;
      const keyText = new Text({
        text: pad.key,
        style: { ...keyStyle, fill: tintColor },
      });
      const labelText = new Text({ text: pad.label, style: labelStyle });
      keyText.alpha = pad.disabled ? 0.5 : 1;
      labelText.alpha = pad.disabled ? 0.45 : pad.muted ? 0.6 : 1;
      scene.layer.addChild(keyText, labelText);
      return {
        pad,
        keyText,
        labelText,
        tintColor,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
      };
    });
    layoutNodes(scene);
  }

  function rebuildSceneNodes(scene: PadScene): void {
    for (const node of scene.nodes) {
      scene.layer.removeChild(node.keyText, node.labelText);
      node.keyText.destroy();
      node.labelText.destroy();
    }
    scene.nodes = [];
    buildNodes(scene);
    redrawPads();
  }

  const padsSignature = props.pads
    .map(
      (pad) =>
        `${pad.key}\u0000${pad.label}\u0000${pad.midi}\u0000${pad.tint ?? ''}\u0000${
          pad.disabled ? 1 : 0
        }${pad.muted ? 1 : 0}`,
    )
    .join('\u0001');

  const { unsupported: pixiUnsupported } = usePixiApp(hostRef, {
    onReady(app, size) {
      const palette = paletteRef.current ?? resolveStagePalette(
        containerRef.current ?? document.documentElement,
        propsRef.current.accentVar,
      );
      paletteRef.current = palette;

      const gfx = new Graphics();
      const layer = new Container();
      app.stage.addChild(gfx, layer);

      const scene: PadScene = {
        app,
        gfx,
        layer,
        nodes: [],
        palette,
        size,
      };
      sceneRef.current = scene;
      buildNodes(scene);
      redrawPads();
    },
    onResize(_app, size) {
      const scene = sceneRef.current;
      if (!scene) return;
      scene.size = size;
      layoutNodes(scene);
      redrawPads();
    },
    onTick(_app, _deltaMS) {
      const scene = sceneRef.current;
      if (!scene) return;
      const now = performance.now();
      let active = false;
      let changed = false;
      for (const [key, started] of flashRef.current) {
        if (now - started >= FLASH_MS) {
          flashRef.current.delete(key);
          changed = true;
        } else {
          active = true;
        }
      }
      if (active || changed) redrawPads(now);
    },
    onDestroy() {
      flashRef.current.clear();
      sceneRef.current = null;
    },
  }, {
    canvasRef,
    role: 'application',
    ariaLabel:
      'Drum pad rack. Tap pads or use the mapped keyboard keys shown on each pad.',
  });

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
  }, [props.themeKey, props.accentVar]);

  // Rebuild pads only when their visible structure changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    rebuildSceneNodes(scene);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [padsSignature]);

  // Refresh pattern hit strips when notes or selection change
  useEffect(() => {
    redrawPads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.padHitsByMidi, props.patternBeats]);

  // Persistent selection highlight synced from the rack pad editor
  useEffect(() => {
    redrawPads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selectedMidi]);

  // Playback pulses flash every matching pad while notes fire
  useEffect(() => {
    const pulses = props.flashPulses ?? {};
    const previous = lastPulsesRef.current;
    let triggered = false;
    for (const [midiKey, pulse] of Object.entries(pulses)) {
      const midi = Number(midiKey);
      if (pulse <= (previous[midi] ?? 0)) continue;
      for (const node of sceneRef.current?.nodes ?? []) {
        if (node.pad.midi === midi) {
          flashRef.current.set(node.pad.key, performance.now());
          triggered = true;
        }
      }
    }
    lastPulsesRef.current = { ...pulses };
    if (triggered) redrawPads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.flashPulses]);

  // Keyboard / external triggers light up the matching pad
  useEffect(() => {
    if (!props.activeKey) return;
    const pad = propsRef.current.pads.find((candidate) => candidate.key === props.activeKey);
    if (!pad) return;
    flashRef.current.set(pad.key, performance.now());
    redrawPads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.activeKey]);

  // Pointer input
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    function onPointerDown(event: PointerEvent) {
      const scene = sceneRef.current;
      if (!scene) return;
      canvas!.focus({ preventScroll: true });
      const rect = canvas!.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      for (const node of scene.nodes) {
        if (x >= node.x && x <= node.x + node.w && y >= node.y && y <= node.y + node.h) {
          triggerPad(node.pad);
          return;
        }
      }
    }
    canvas.addEventListener('pointerdown', onPointerDown);
    return () => canvas.removeEventListener('pointerdown', onPointerDown);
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
