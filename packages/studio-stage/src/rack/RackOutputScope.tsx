'use client';

import { useEffect, useRef } from 'react';
import { Graphics } from 'pixi.js';
import { resolveStagePalette, type StagePalette } from '../colors';
import { usePixiApp } from '../use-pixi-app';

export interface RackOutputScopeProps {
  getLevel: () => number;
  accentVar?: string;
  themeKey?: string;
  height?: number;
  className?: string;
  ariaLabel?: string;
}

const HISTORY_SIZE = 40;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface ScopeScene {
  gfx: Graphics;
  palette: StagePalette;
  width: number;
  height: number;
}

export function RackOutputScope({
  getLevel,
  accentVar,
  themeKey,
  height = 40,
  className,
  ariaLabel = 'Track output level',
}: RackOutputScopeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({ getLevel, accentVar, themeKey, height });
  propsRef.current = { getLevel, accentVar, themeKey, height };
  const sceneRef = useRef<ScopeScene | null>(null);
  const paletteRef = useRef<StagePalette | null>(null);
  const historyRef = useRef<number[]>(new Array(HISTORY_SIZE).fill(0));
  const smoothRef = useRef(0);
  const accumulatorRef = useRef(0);

  function drawScope(scene: ScopeScene): void {
    const { gfx, palette, width, height: h } = scene;
    const history = historyRef.current;
    gfx.clear();
    gfx
      .roundRect(0.5, 0.5, Math.max(1, width - 1), Math.max(1, h - 1), 6)
      .fill({ color: palette.bg, alpha: 0.65 })
      .stroke({ color: palette.border, width: 1, alpha: 0.55 });

    const padX = 5;
    const padY = 5;
    const plotW = Math.max(1, width - padX * 2);
    const plotH = Math.max(1, h - padY * 2 - 3);
    const midY = padY + plotH / 2;

    gfx
      .moveTo(padX, midY)
      .lineTo(width - padX, midY)
      .stroke({ color: palette.border, width: 1, alpha: 0.35 });

    const points = history.map((value, index) => ({
      x: padX + (index / (HISTORY_SIZE - 1)) * plotW,
      y: midY - Math.max(-1, Math.min(1, value)) * (plotH / 2) * 0.9,
    }));
    if (points.length > 1) {
      gfx.moveTo(points[0]!.x, points[0]!.y);
      for (let index = 1; index < points.length; index++) {
        gfx.lineTo(points[index]!.x, points[index]!.y);
      }
      gfx.stroke({ color: palette.accent, width: 1.6, alpha: 0.95, cap: 'round', join: 'round' });
    }

    const level = Math.max(0, Math.min(1, smoothRef.current));
    const barW = Math.max(1, plotW * level);
    gfx
      .roundRect(padX, h - padY - 2, plotW, 2, 1)
      .fill({ color: palette.border, alpha: 0.35 });
    if (barW > 0.5) {
      gfx
        .roundRect(padX, h - padY - 2, barW, 2, 1)
        .fill({ color: level > 0.82 ? palette.fg : palette.primary, alpha: 0.9 });
    }
  }

  function refreshPalette(): void {
    const container = containerRef.current;
    if (!container) return;
    const palette = resolveStagePalette(container, accentVar);
    paletteRef.current = palette;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.palette = palette;
    drawScope(scene);
  }

  usePixiApp(
    hostRef,
    {
      onReady(app, size) {
        const container = containerRef.current ?? document.documentElement;
        const palette =
          paletteRef.current ??
          resolveStagePalette(container, propsRef.current.accentVar);
        paletteRef.current = palette;
        const gfx = new Graphics();
        app.stage.addChild(gfx);
        const scene: ScopeScene = {
          gfx,
          palette,
          width: size.width,
          height: size.height,
        };
        sceneRef.current = scene;
        drawScope(scene);
      },
      onResize(_app, size) {
        const scene = sceneRef.current;
        if (!scene) return;
        scene.width = size.width;
        scene.height = size.height;
        drawScope(scene);
      },
      onTick(_app, deltaMS) {
        const scene = sceneRef.current;
        if (!scene) return;
        // Cap scope redraws near 30 fps so graph tickers stay cheap while dragging.
        accumulatorRef.current += deltaMS;
        if (accumulatorRef.current < 33) return;
        const stepMs = accumulatorRef.current;
        accumulatorRef.current = 0;
        const target = Math.max(0, Math.min(1, propsRef.current.getLevel()));
        if (prefersReducedMotion()) {
          if (Math.abs(target - smoothRef.current) < 0.015) return;
          smoothRef.current = target;
          drawScope(scene);
          return;
        }
        const smooth = Math.min(1, Math.max(0.05, stepMs / 70));
        const next = smoothRef.current + (target - smoothRef.current) * smooth;
        const history = historyRef.current;
        const last = history[history.length - 1] ?? 0;
        const changed =
          Math.abs(next - smoothRef.current) > 0.002 ||
          Math.abs(target - last) > 0.002;
        smoothRef.current = next;
        // Keep a tiny asymmetric trace so the waveform reads like audio output.
        const wave = target <= 0.001 ? 0 : (Math.random() * 2 - 1) * Math.min(1, next * 1.3);
        if (Math.abs(wave - last) > 0.002 || target > 0.001) {
          history.shift();
          history.push(wave);
          drawScope(scene);
        } else if (changed) {
          drawScope(scene);
        }
      },
      onDestroy() {
        sceneRef.current = null;
      },
    },
    {
      focusable: false,
      role: 'img',
      ariaLabel,
    },
  );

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
  }, [themeKey, accentVar]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ position: 'relative', width: '100%', height }}
    >
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
    </div>
  );
}
