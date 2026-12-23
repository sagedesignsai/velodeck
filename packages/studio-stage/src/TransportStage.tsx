'use client';

import { useEffect, useRef } from 'react';
import { Graphics } from 'pixi.js';
import {
  resolveCssColor,
  resolveStagePalette,
  type StagePalette,
} from './colors';
import { usePixiApp } from './use-pixi-app';

export interface TransportTrackActivity {
  colorVar: string;
  /** Per-beat activity values from 0 to 1 across the loop. */
  bins: readonly number[];
  muted?: boolean;
}

export interface TransportStageProps {
  tracks: readonly TransportTrackActivity[];
  totalBars: number;
  isPlaying: boolean;
  themeKey?: string;
  subscribePlayhead: (listener: (beat: number) => void) => () => void;
  getMeterLevels?: () => { left: number; right: number };
  onSeekBeat?: (beat: number) => void;
  className?: string;
}

interface TransportLayout {
  mapX: number;
  mapY: number;
  mapW: number;
  mapH: number;
  meterX: number;
  meterY: number;
  meterW: number;
  meterH: number;
}

interface TransportScene {
  baseGfx: Graphics;
  playGfx: Graphics;
  meterGfx: Graphics;
  palette: StagePalette;
  warnColor: number;
  trackColors: number[];
  width: number;
  height: number;
}

function getLayout(width: number, height: number): TransportLayout {
  const padX = 6;
  const padY = 5;
  const meterW =
    width < 240 ? Math.max(30, width * 0.16) : Math.min(52, Math.max(36, width * 0.12));
  const gap = 8;
  const mapW = Math.max(1, width - padX * 2 - gap - meterW);
  const mapH = Math.max(1, height - padY * 2);
  return {
    mapX: padX,
    mapY: padY,
    mapW,
    mapH,
    meterX: padX + mapW + gap,
    meterY: padY,
    meterW,
    meterH: mapH,
  };
}

const METER_SEGMENTS = 5;

export function TransportStage(props: TransportStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const sceneRef = useRef<TransportScene | null>(null);
  const paletteRef = useRef<StagePalette | null>(null);
  const currentBeatRef = useRef(0);
  const metersRef = useRef({
    left: 0,
    right: 0,
    peakLeft: 0,
    peakRight: 0,
  });

  function drawBase(scene: TransportScene): void {
    const { baseGfx: gfx, palette, width, height } = scene;
    const layout = getLayout(width, height);
    const { tracks, totalBars } = propsRef.current;
    const bars = Math.max(1, totalBars);

    gfx.clear();
    gfx
      .roundRect(layout.mapX, layout.mapY, layout.mapW, layout.mapH, 6)
      .fill({ color: palette.bg, alpha: 0.55 })
      .stroke({ color: palette.border, width: 1, alpha: 0.55 });

    for (let bar = 0; bar <= bars; bar++) {
      const x = layout.mapX + (bar / bars) * layout.mapW;
      gfx
        .moveTo(x, layout.mapY + 2)
        .lineTo(x, layout.mapY + layout.mapH - 2)
        .stroke({
          color: palette.border,
          width: 1,
          alpha: bar === 0 || bar === bars ? 0.45 : 0.22,
        });
    }

    if (bars <= 8) {
      for (let beat = 0; beat <= bars * 4; beat++) {
        if (beat % 4 === 0) continue;
        const x = layout.mapX + (beat / (bars * 4)) * layout.mapW;
        gfx
          .moveTo(x, layout.mapY + 2)
          .lineTo(x, layout.mapY + layout.mapH - 2)
          .stroke({ color: palette.border, width: 1, alpha: 0.08 });
      }
    }

    const rowCount = Math.max(1, tracks.length);
    const rowH = layout.mapH / rowCount;
    tracks.forEach((track, index) => {
      const color = scene.trackColors[index] ?? palette.accent;
      const rowY = layout.mapY + index * rowH;
      const binCount = track.bins.length;
      if (binCount === 0) return;
      const binW = layout.mapW / binCount;
      const alphaBase = track.muted ? 0.18 : 0.35;
      for (let bin = 0; bin < binCount; bin++) {
        const value = Math.max(0, Math.min(1, track.bins[bin] ?? 0));
        if (value <= 0.01) continue;
        const height = Math.max(1.4, (rowH - 2) * value);
        const x = layout.mapX + bin * binW;
        const y = rowY + (rowH - height) / 2;
        gfx
          .roundRect(x + 0.4, y, Math.max(1, binW - 0.8), height, Math.min(2, height / 2))
          .fill({ color, alpha: alphaBase + value * 0.55 });
      }
    });

    gfx
      .roundRect(layout.meterX, layout.meterY, layout.meterW, layout.meterH, 6)
      .fill({ color: palette.bg, alpha: 0.55 })
      .stroke({ color: palette.border, width: 1, alpha: 0.55 });
  }

  function drawPlayhead(scene: TransportScene): void {
    const layout = getLayout(scene.width, scene.height);
    const totalBeats = Math.max(1, propsRef.current.totalBars * 4);
    const wrapped = ((currentBeatRef.current % totalBeats) + totalBeats) % totalBeats;
    const x = layout.mapX + (wrapped / totalBeats) * layout.mapW;
    scene.playGfx.clear();
    scene.playGfx
      .moveTo(x, layout.mapY + 2)
      .lineTo(x, layout.mapY + layout.mapH - 2)
      .stroke({ color: scene.palette.fg, width: 1.5, alpha: 0.85 });
    scene.playGfx
      .circle(x, layout.mapY + layout.mapH - 2, 2.2)
      .fill({ color: scene.palette.primary });
  }

  function drawMeter(scene: TransportScene): void {
    const layout = getLayout(scene.width, scene.height);
    const gfx = scene.meterGfx;
    gfx.clear();
    const pad = 4;
    const gap = 3;
    const innerW = Math.max(2, layout.meterW - pad * 2);
    const barW = Math.max(2, (innerW - gap) / 2);
    const innerH = Math.max(2, layout.meterH - pad * 2);
    const segGap = 1.5;
    const segH = Math.max(1, (innerH - segGap * (METER_SEGMENTS - 1)) / METER_SEGMENTS);
    const meter = metersRef.current;
    const channels = [
      { level: meter.left, peak: meter.peakLeft },
      { level: meter.right, peak: meter.peakRight },
    ];

    channels.forEach((channel, index) => {
      const x = layout.meterX + pad + index * (barW + gap);
      for (let segment = 0; segment < METER_SEGMENTS; segment++) {
        const y =
          layout.meterY +
          pad +
          innerH -
          (segment + 1) * segH -
          segment * segGap;
        const threshold = ((segment + 0.5) / METER_SEGMENTS) * 0.92;
        const lit = channel.level >= threshold;
        let color = scene.palette.primary;
        if (segment >= 4) color = scene.warnColor;
        else if (segment >= 3) color = scene.palette.accent;
        gfx
          .roundRect(x, y, barW, segH, 1.2)
          .fill({ color, alpha: lit ? 0.92 : 0.14 });
      }
      if (channel.peak > 0.04) {
        const peakY =
          layout.meterY +
          pad +
          innerH -
          Math.min(1, channel.peak) * innerH;
        gfx
          .rect(x - 1, peakY, barW + 2, 1.5)
          .fill({ color: scene.palette.fg, alpha: 0.75 });
      }
    });
  }

  function refreshPalette(): void {
    const container = containerRef.current;
    if (!container) return;
    const palette = resolveStagePalette(container, '--track-melody');
    paletteRef.current = palette;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.palette = palette;
    scene.warnColor = resolveCssColor(container, '--destructive', 0xef4444);
    scene.trackColors = propsRef.current.tracks.map((track) =>
      resolveCssColor(container, track.colorVar, palette.accent),
    );
    drawBase(scene);
    drawPlayhead(scene);
    drawMeter(scene);
  }

  const { unsupported } = usePixiApp(
    hostRef,
    {
      onReady(app, size) {
        const container = containerRef.current ?? document.documentElement;
        const palette =
          paletteRef.current ??
          resolveStagePalette(container, '--track-melody');
        paletteRef.current = palette;

        const baseGfx = new Graphics();
        const playGfx = new Graphics();
        const meterGfx = new Graphics();
        app.stage.addChild(baseGfx, playGfx, meterGfx);
        const scene: TransportScene = {
          baseGfx,
          playGfx,
          meterGfx,
          palette,
          warnColor: resolveCssColor(container, '--destructive', 0xef4444),
          trackColors: propsRef.current.tracks.map((track) =>
            resolveCssColor(container, track.colorVar, palette.accent),
          ),
          width: size.width,
          height: size.height,
        };
        sceneRef.current = scene;
        drawBase(scene);
        drawPlayhead(scene);
        drawMeter(scene);
      },
      onResize(_app, size) {
        const scene = sceneRef.current;
        if (!scene) return;
        scene.width = size.width;
        scene.height = size.height;
        drawBase(scene);
        drawPlayhead(scene);
        drawMeter(scene);
      },
      onTick(_app, deltaMS) {
        const scene = sceneRef.current;
        if (!scene) return;
        const meter = metersRef.current;
        const target =
          propsRef.current.isPlaying && propsRef.current.getMeterLevels
            ? propsRef.current.getMeterLevels()
            : { left: 0, right: 0 };
        const smooth = Math.min(1, Math.max(0.04, deltaMS / 65));
        const prevLeft = meter.left;
        const prevRight = meter.right;
        const prevPeakLeft = meter.peakLeft;
        const prevPeakRight = meter.peakRight;
        meter.left += (target.left - meter.left) * smooth;
        meter.right += (target.right - meter.right) * smooth;
        if (meter.left >= meter.peakLeft) {
          meter.peakLeft = meter.left;
        } else {
          meter.peakLeft = Math.max(meter.left, meter.peakLeft - deltaMS * 0.00024);
        }
        if (meter.right >= meter.peakRight) {
          meter.peakRight = meter.right;
        } else {
          meter.peakRight = Math.max(meter.right, meter.peakRight - deltaMS * 0.00024);
        }
        const threshold = 0.0015;
        if (
          Math.abs(meter.left - prevLeft) > threshold ||
          Math.abs(meter.right - prevRight) > threshold ||
          Math.abs(meter.peakLeft - prevPeakLeft) > threshold ||
          Math.abs(meter.peakRight - prevPeakRight) > threshold
        ) {
          drawMeter(scene);
        }
      },
      onDestroy() {
        sceneRef.current = null;
      },
    },
    {
      focusable: false,
      role: 'img',
      ariaLabel: 'Loop overview and master output meter. Tap the loop map to seek.',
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
  }, [props.themeKey]);

  useEffect(() => {
    refreshPalette();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.tracks, props.totalBars]);

  useEffect(() => {
    return props.subscribePlayhead((beat) => {
      currentBeatRef.current = beat;
      const scene = sceneRef.current;
      if (scene) drawPlayhead(scene);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.subscribePlayhead]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let dragging = false;

    const seekFromEvent = (event: PointerEvent) => {
      const scene = sceneRef.current;
      const seek = propsRef.current.onSeekBeat;
      if (!scene || !seek) return;
      const rect = container.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const layout = getLayout(scene.width, scene.height);
      if (x < layout.mapX || x > layout.mapX + layout.mapW) return;
      const ratio = Math.max(
        0,
        Math.min(1, (x - layout.mapX) / layout.mapW),
      );
      seek(ratio * Math.max(1, propsRef.current.totalBars * 4));
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      const rect = container.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const scene = sceneRef.current;
      if (!scene) return;
      const layout = getLayout(scene.width, scene.height);
      if (x < layout.mapX || x > layout.mapX + layout.mapW) return;
      dragging = true;
      try {
        container.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is optional for touch and synthetic events.
      }
      seekFromEvent(event);
      event.preventDefault();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (dragging) seekFromEvent(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      try {
        container.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if capture was not set.
      }
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);
    return () => {
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={props.className}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        touchAction: 'none',
      }}
    >
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      {unsupported && (
        <div className="flex h-full items-center justify-center text-[10px] text-studio-muted">
          Loop overview unavailable
        </div>
      )}
    </div>
  );
}
