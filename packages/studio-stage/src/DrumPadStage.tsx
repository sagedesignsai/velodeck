'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Application,
  Container,
  Graphics,
  Text,
  type TextStyleOptions,
} from 'pixi.js';
import { resolveStagePalette, type StagePalette } from './colors';
import { usePixiApp, type StageSize } from './use-pixi-app';

export interface StagePad {
  key: string;
  label: string;
  midi: number;
}

export interface DrumPadStageProps {
  pads: readonly StagePad[];
  activeKey?: string | null;
  accentVar?: string;
  themeKey?: string;
  onTrigger: (pad: StagePad) => void;
  className?: string;
}

const FLASH_MS = 190;
const COLUMNS = 4;
const PAD_GAP = 8;
const PAD_PADDING = 12;
const MAX_PAD_HEIGHT = 68;
const MIN_PAD_HEIGHT = 40;

interface PadNode {
  pad: StagePad;
  keyText: Text;
  labelText: Text;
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
  const [unsupported, setUnsupported] = useState(false);

  function computeLayout(
    size: StageSize,
    padCount: number,
  ): Array<{ x: number; y: number; w: number; h: number }> {
    const rows = Math.max(1, Math.ceil(padCount / COLUMNS));
    const availableWidth = Math.max(80, size.width - PAD_PADDING * 2);
    const availableHeight = Math.max(80, size.height - PAD_PADDING * 2);
    const maxGridWidth = Math.min(availableWidth, 560);
    const cellWidth = Math.max(40, (maxGridWidth - PAD_GAP * (COLUMNS - 1)) / COLUMNS);
    const cellHeight = clamp(
      (availableHeight - PAD_GAP * (rows - 1)) / rows,
      MIN_PAD_HEIGHT,
      MAX_PAD_HEIGHT,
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
      node.keyText.x = rect.x + 8;
      node.keyText.y = rect.y + 7;
      node.labelText.x = rect.x + 8;
      node.labelText.y = rect.y + rect.h - 21;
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
    gfx.clear();

    for (const node of scene.nodes) {
      const flash = flashStrength(node.pad.key, now);
      const { x, y, w, h } = node;
      const radius = 9;

      gfx
        .roundRect(x, y, w, h, radius)
        .fill({
          color: flash > 0 ? palette.accent : palette.elevated,
          alpha: flash > 0 ? 0.1 + flash * 0.2 : 1,
        });
      gfx
        .roundRect(x, y, w, h, radius)
        .stroke({
          width: flash > 0 ? 1.25 : 1,
          color: flash > 0 ? palette.accent : palette.border,
          alpha: flash > 0 ? 0.45 + flash * 0.5 : 0.75,
        });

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
            color: palette.accent,
            alpha: flash * 0.35,
          });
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
      node.keyText.style.fill = palette.accent;
      node.labelText.style.fill = palette.fg;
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
      const keyText = new Text({ text: pad.key, style: keyStyle });
      const labelText = new Text({ text: pad.label, style: labelStyle });
      scene.layer.addChild(keyText, labelText);
      return { pad, keyText, labelText, x: 0, y: 0, w: 0, h: 0 };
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
    ariaLabel: '16-pad drum rack. Tap pads or use the mapped keyboard keys.',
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

  // Rebuild pads if the layout definition changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    rebuildSceneNodes(scene);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.pads]);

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

  const failed = unsupported || pixiUnsupported;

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
      {failed && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            padding: 16,
            textAlign: 'center',
            fontSize: 12,
            color: 'var(--studio-muted)',
          }}
        >
          WebGL is unavailable — switch back to the legacy stage with{' '}
          <code>?stage=legacy</code>.
        </div>
      )}
    </div>
  );
}
