'use client';

import { useEffect, useRef } from 'react';
import { Graphics } from 'pixi.js';
import { resolveStagePalette, type StagePalette } from '../colors';
import { usePixiApp } from '../use-pixi-app';
import { clamp } from './math';

export interface SamplerLoopRange {
  enabled: boolean;
  startSec: number;
  endSec?: number;
  crossfadeMs?: number;
}

export interface RackSamplerWaveformProps {
  peaks: readonly number[] | null;
  durationSec: number;
  startSec: number;
  endSec?: number;
  loop?: SamplerLoopRange;
  playing?: boolean;
  accentVar?: string;
  themeKey?: string;
  height?: number;
  className?: string;
  ariaLabel?: string;
  onStartSecChange?: (sec: number) => void;
  onEndSecChange?: (sec: number) => void;
  onLoopChange?: (range: { startSec?: number; endSec?: number }) => void;
  onEditStart?: () => void;
  onEditEnd?: () => void;
}

type DragHandle = 'start' | 'end' | 'loopStart' | 'loopEnd';

const PAD_X = 12;
const PAD_Y = 10;
const HANDLE_HIT_PX = 14;
const MIN_GAP_SEC = 0.02;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function timeToX(sec: number, durationSec: number, plotX: number, plotW: number): number {
  return plotX + clamp(sec / Math.max(0.001, durationSec), 0, 1) * plotW;
}

function drawHandle(
  gfx: Graphics,
  x: number,
  top: number,
  bottom: number,
  palette: StagePalette,
  color: number,
  alpha: number,
): void {
  gfx.moveTo(x, top).lineTo(x, bottom).stroke({ color, width: 1.6, alpha });
  // Top cap with an inner notch, so it reads as a grab handle.
  gfx.roundRect(x - 5, top - 4, 10, 8, 2).fill({ color });
  gfx
    .moveTo(x, top - 2)
    .lineTo(x, top + 2)
    .stroke({ color: palette.bg, width: 1, alpha: 0.8 });
}

function drawScene(
  gfx: Graphics,
  palette: StagePalette,
  width: number,
  h: number,
  props: RackSamplerWaveformProps,
  progress: number,
  shimmerMs: number,
): void {
  const plotW = Math.max(1, width - PAD_X * 2);
  const plotH = Math.max(1, h - PAD_Y * 2);
  const midY = PAD_Y + plotH / 2;
  const bottom = h - PAD_Y;

  gfx.clear();
  gfx.roundRect(0.5, 0.5, Math.max(1, width - 1), Math.max(1, h - 1), 8).fill({
    color: palette.bg,
    alpha: 0.94,
  });
  gfx.roundRect(0.5, 0.5, Math.max(1, width - 1), Math.max(1, h - 1), 8).stroke({
    color: palette.border,
    width: 1,
    alpha: 0.85,
  });
  // Top sheen line.
  gfx
    .moveTo(PAD_X, PAD_Y)
    .lineTo(width - PAD_X, PAD_Y)
    .stroke({ color: palette.fg, width: 1, alpha: 0.06 });

  // Time grid.
  for (let index = 0; index <= 8; index++) {
    const x = PAD_X + (plotW * index) / 8;
    gfx
      .moveTo(x, PAD_Y)
      .lineTo(x, bottom)
      .stroke({
        color: palette.border,
        width: 1,
        alpha: index % 4 === 0 ? 0.4 : 0.16,
      });
  }
  // Center line.
  gfx
    .moveTo(PAD_X, midY)
    .lineTo(width - PAD_X, midY)
    .stroke({ color: palette.border, width: 1, alpha: 0.4 });

  const duration = Math.max(0.001, props.durationSec);
  const peaks = props.peaks;

  if (!peaks || peaks.length === 0) {
    // Loading shimmer: soft pulsing bars so the panel feels alive.
    const bars = Math.max(24, Math.floor(plotW / 5));
    for (let index = 0; index < bars; index++) {
      const t = index / Math.max(1, bars - 1);
      const pulse = 0.2 + 0.16 * Math.sin(t * Math.PI * 4 + shimmerMs * 0.004);
      const barHeight = Math.max(2, plotH * 0.34 * pulse);
      const x = PAD_X + t * plotW;
      gfx
        .roundRect(x - 1, midY - barHeight, 2, barHeight * 2, 1)
        .fill({
          color: palette.muted,
          alpha: 0.16 + 0.12 * Math.sin(t * Math.PI * 2 + shimmerMs * 0.003),
        });
    }
    return;
  }

  const loop = props.loop;
  const startX = timeToX(props.startSec, duration, PAD_X, plotW);
  const regionEndSec = props.endSec ?? duration;
  const regionEndX = timeToX(regionEndSec, duration, PAD_X, plotW);
  const loopStartX = loop?.enabled
    ? timeToX(loop.startSec, duration, PAD_X, plotW)
    : startX;
  const loopEndX = loop?.enabled
    ? timeToX(loop.endSec ?? duration, duration, PAD_X, plotW)
    : regionEndX;

  // Waveform bars, mirrored around the center line.
  const barCount = Math.max(24, Math.min(peaks.length, Math.floor(plotW / 3)));
  const barSpacing = plotW / barCount;
  const barWidth = Math.max(1.4, Math.min(3.4, barSpacing * 0.62));
  for (let index = 0; index < barCount; index++) {
    const peakIndex = Math.min(
      peaks.length - 1,
      Math.floor((index / barCount) * peaks.length),
    );
    const peak = Math.pow(clamp(peaks[peakIndex] ?? 0, 0, 1), 0.82);
    const halfHeight = Math.max(1.1, peak * plotH * 0.44);
    const x = PAD_X + (index + 0.5) * barSpacing;
    const time = ((index + 0.5) / barCount) * duration;
    const inRegion = time >= props.startSec && time <= regionEndSec;
    const inLoop =
      Boolean(loop?.enabled) &&
      time >= loop!.startSec &&
      time <= (loop!.endSec ?? duration);

    const color = inRegion ? palette.accent : palette.muted;
    const alpha = !inRegion ? 0.28 : inLoop ? 0.98 : 0.72;

    // Soft glow pass behind the bar.
    gfx
      .roundRect(x - barWidth * 0.95, midY - halfHeight, barWidth * 1.9, halfHeight * 2, 2)
      .fill({ color, alpha: inRegion ? 0.1 : 0.04 });
    gfx
      .roundRect(x - barWidth / 2, midY - halfHeight, barWidth, halfHeight * 2, 1.4)
      .fill({ color, alpha });
  }

  // Dim the area before the start point.
  if (startX > PAD_X + 0.5) {
    gfx.rect(PAD_X, PAD_Y, startX - PAD_X, plotH).fill({ color: palette.bg, alpha: 0.5 });
  }
  // Dim the area after the end point when one is set.
  if (props.endSec !== undefined && regionEndX < width - PAD_X - 0.5) {
    gfx
      .rect(regionEndX, PAD_Y, width - PAD_X - regionEndX, plotH)
      .fill({ color: palette.bg, alpha: 0.5 });
  }

  if (loop?.enabled) {
    const loopWidth = Math.max(1, loopEndX - loopStartX);
    gfx.roundRect(loopStartX, PAD_Y, loopWidth, plotH, 3).fill({
      color: palette.accent,
      alpha: 0.08,
    });
    const fadeSec = Math.max(0, (loop.crossfadeMs ?? 0) / 1000);
    if (fadeSec > 0) {
      const fadeEndSec = Math.min(
        duration,
        (loop.endSec ?? duration) + fadeSec,
      );
      const fadeEndX = timeToX(fadeEndSec, duration, PAD_X, plotW);
      if (fadeEndX > loopEndX + 1) {
        gfx
          .rect(loopEndX, PAD_Y, fadeEndX - loopEndX, plotH)
          .fill({ color: palette.accent, alpha: 0.07 });
        gfx
          .moveTo(loopEndX, bottom)
          .lineTo(fadeEndX, bottom)
          .stroke({ color: palette.accent, width: 1.5, alpha: 0.6 });
      }
    }
    gfx
      .moveTo(loopStartX, PAD_Y + 1)
      .lineTo(loopEndX, PAD_Y + 1)
      .stroke({ color: palette.accent, width: 2, alpha: 0.85 });
    drawHandle(gfx, loopStartX, PAD_Y, bottom, palette, palette.accent, 0.9);
    drawHandle(gfx, loopEndX, PAD_Y, bottom, palette, palette.accent, 0.9);
  }

  // Start marker.
  gfx
    .moveTo(startX, PAD_Y)
    .lineTo(startX, bottom)
    .stroke({ color: palette.fg, width: 2, alpha: 0.92 });
  gfx.roundRect(startX - 5, PAD_Y - 4, 10, 8, 2).fill({ color: palette.fg });
  gfx
    .moveTo(startX, PAD_Y - 2)
    .lineTo(startX, PAD_Y + 2)
    .stroke({ color: palette.bg, width: 1, alpha: 0.7 });

  // End marker (drag to trim the playback end).
  if (props.onEndSecChange) {
    gfx
      .moveTo(regionEndX, PAD_Y)
      .lineTo(regionEndX, bottom)
      .stroke({ color: palette.fg, width: 1.5, alpha: 0.78 });
    drawHandle(gfx, regionEndX, PAD_Y, bottom, palette, palette.fg, 0.78);
  }

  // Animated playhead while auditioning or playing the arrangement.
  if (props.playing) {
    const playX = PAD_X + clamp(progress, 0, 1) * plotW;
    gfx
      .moveTo(playX, PAD_Y - 3)
      .lineTo(playX, bottom + 3)
      .stroke({ color: palette.fg, width: 4, alpha: 0.14 });
    gfx
      .moveTo(playX, PAD_Y - 3)
      .lineTo(playX, bottom + 3)
      .stroke({ color: palette.fg, width: 1.5, alpha: 0.9 });
    gfx.circle(playX, PAD_Y - 2, 2.4).fill({ color: palette.fg });
  }
}

/**
 * Interactive sampler waveform for the Studio rack.
 * Draws the waveform in Pixi and lets the user drag the start and loop markers.
 */
export function RackSamplerWaveform({
  peaks,
  durationSec,
  startSec,
  endSec,
  loop,
  playing = false,
  accentVar,
  themeKey,
  height = 112,
  className,
  ariaLabel,
  onStartSecChange,
  onEndSecChange,
  onLoopChange,
  onEditStart,
  onEditEnd,
}: RackSamplerWaveformProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef<RackSamplerWaveformProps>({
    peaks,
    durationSec,
    startSec,
    endSec,
    loop,
    playing,
    accentVar,
    themeKey,
    height,
    className,
    ariaLabel,
    onStartSecChange,
    onEndSecChange,
    onLoopChange,
    onEditStart,
    onEditEnd,
  });
  propsRef.current = {
    peaks,
    durationSec,
    startSec,
    endSec,
    loop,
    playing,
    accentVar,
    themeKey,
    height,
    className,
    ariaLabel,
    onStartSecChange,
    onEndSecChange,
    onLoopChange,
    onEditStart,
    onEditEnd,
  };

  const sceneRef = useRef<{
    gfx: Graphics;
    palette: StagePalette;
    width: number;
    height: number;
  } | null>(null);
  const paletteRef = useRef<StagePalette | null>(null);
  const dragRef = useRef<{ handle: DragHandle; pointerId: number } | null>(null);
  const progressRef = useRef(0);
  const shimmerRef = useRef(0);

  function redraw(): void {
    const scene = sceneRef.current;
    if (!scene) return;
    drawScene(
      scene.gfx,
      scene.palette,
      scene.width,
      scene.height,
      propsRef.current,
      progressRef.current,
      shimmerRef.current,
    );
  }

  function refreshPalette(): void {
    const container = containerRef.current;
    if (!container) return;
    const palette = resolveStagePalette(container, propsRef.current.accentVar);
    paletteRef.current = palette;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.palette = palette;
    redraw();
  }

  const { unsupported } = usePixiApp(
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
        sceneRef.current = {
          gfx,
          palette,
          width: size.width,
          height: size.height,
        };
        redraw();
      },
      onResize(_app, size) {
        const scene = sceneRef.current;
        if (!scene) return;
        scene.width = size.width;
        scene.height = size.height;
        redraw();
      },
      onTick(_app, deltaMS) {
        const props = propsRef.current;
        let changed = false;
        if (!props.peaks || props.peaks.length === 0) {
          shimmerRef.current += deltaMS;
          changed = true;
        }
        if (props.playing && !prefersReducedMotion()) {
          const cycleSec = Math.max(0.2, Math.min(props.durationSec, 8));
          progressRef.current = (progressRef.current + deltaMS / 1000 / cycleSec) % 1;
          changed = true;
        } else if (!props.playing) {
          progressRef.current = 0;
        }
        if (changed) redraw();
      },
      onDestroy() {
        sceneRef.current = null;
      },
    },
    {
      focusable: false,
      role: 'presentation',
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

  useEffect(() => {
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peaks, durationSec, startSec, endSec, loop, playing]);

  function pointerToSec(event: React.PointerEvent<HTMLDivElement>): number {
    const rect = event.currentTarget.getBoundingClientRect();
    const plotW = Math.max(1, rect.width - PAD_X * 2);
    const duration = Math.max(0.001, propsRef.current.durationSec);
    return clamp((event.clientX - rect.left - PAD_X) / plotW, 0, 1) * duration;
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    const props = propsRef.current;
    if (!props.peaks || props.peaks.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const plotW = Math.max(1, rect.width - PAD_X * 2);
    const duration = Math.max(0.001, props.durationSec);
    const x = event.clientX - rect.left;

    const candidates: Array<{
      handle: DragHandle;
      distance: number;
      priority: number;
    }> = [];
    if (props.onStartSecChange) {
      candidates.push({
        handle: 'start',
        priority: 3,
        distance: Math.abs(x - timeToX(props.startSec, duration, PAD_X, plotW)),
      });
    }
    if (props.onEndSecChange) {
      candidates.push({
        handle: 'end',
        priority: 2,
        distance: Math.abs(
          x - timeToX(props.endSec ?? duration, duration, PAD_X, plotW),
        ),
      });
    }
    if (props.loop?.enabled && props.onLoopChange) {
      candidates.push({
        handle: 'loopStart',
        priority: 1,
        distance: Math.abs(x - timeToX(props.loop.startSec, duration, PAD_X, plotW)),
      });
      candidates.push({
        handle: 'loopEnd',
        priority: 0,
        distance: Math.abs(
          x - timeToX(props.loop.endSec ?? duration, duration, PAD_X, plotW),
        ),
      });
    }
    candidates.sort(
      (a, b) => a.distance - b.distance || a.priority - b.priority,
    );
    const chosen = candidates[0];
    if (!chosen || chosen.distance > HANDLE_HIT_PX) return;

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { handle: chosen.handle, pointerId: event.pointerId };
    props.onEditStart?.();
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const props = propsRef.current;
    if (
      !props.onStartSecChange &&
      !props.onEndSecChange &&
      !props.onLoopChange
    ) {
      return;
    }
    const duration = Math.max(0.001, props.durationSec);
    const sec = pointerToSec(event);

    if (drag.handle === 'start') {
      const maxStart = Math.max(0, Math.min(duration - MIN_GAP_SEC, props.endSec ?? duration) - MIN_GAP_SEC);
      const next = Number(clamp(sec, 0, maxStart).toFixed(3));
      if (next !== props.startSec) props.onStartSecChange?.(next);
      return;
    }
    if (drag.handle === 'end') {
      const minEnd = Math.min(duration, props.startSec + MIN_GAP_SEC);
      const next = Number(clamp(sec, minEnd, duration).toFixed(3));
      if (next !== (props.endSec ?? duration)) props.onEndSecChange?.(next);
      return;
    }
    if (!props.loop?.enabled) return;
    const loopEnd = props.loop.endSec ?? duration;
    if (drag.handle === 'loopStart') {
      const next = Number(
        clamp(
          sec,
          Math.min(props.startSec, loopEnd - MIN_GAP_SEC),
          Math.max(0, loopEnd - MIN_GAP_SEC),
        ).toFixed(3),
      );
      if (next !== props.loop.startSec) props.onLoopChange?.({ startSec: next });
    } else {
      const regionEnd = Math.min(duration, props.endSec ?? duration);
      const next = Number(
        clamp(
          sec,
          Math.min(regionEnd, props.loop.startSec + MIN_GAP_SEC),
          Math.max(props.loop.startSec + MIN_GAP_SEC, regionEnd),
        ).toFixed(3),
      );
      if (next !== loopEnd) props.onLoopChange?.({ endSec: next });
    }
  }

  function endDrag(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    propsRef.current.onEditEnd?.();
  }

  const isLoading = !peaks || peaks.length === 0;
  const loopLabel = loop?.enabled
    ? ` · loop ${loop.startSec.toFixed(2)}–${(loop.endSec ?? durationSec).toFixed(2)}s`
    : '';

  return (
    <div ref={containerRef} className={`flex flex-col gap-1.5 ${className ?? ''}`}>
      <div className="flex items-center justify-between gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-studio-muted">
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block size-1.5 rounded-full"
            style={{ backgroundColor: `var(${accentVar ?? '--primary'})` }}
          />
          Sampler wave
        </span>
        <span className="truncate tabular-nums">
          {isLoading
            ? 'loading sample…'
            : `${startSec.toFixed(2)}s / ${durationSec.toFixed(2)}s${loopLabel}`}
        </span>
      </div>
      <div
        ref={hostRef}
        role="img"
        aria-label={
          ariaLabel ??
          `Waveform with start marker at ${startSec.toFixed(2)} seconds${loopLabel}. Drag the start, end and loop markers to adjust playback.`
        }
        className="relative w-full overflow-hidden rounded-lg border border-studio-border/80 bg-studio-bg shadow-[inset_0_1px_0_rgba(255,255,255,0.05),inset_0_0_24px_rgba(0,0,0,0.35)]"
        style={{
          height,
          touchAction: 'none',
          cursor: isLoading ? 'default' : 'ew-resize',
          opacity: unsupported ? 0 : 1,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      />
      {unsupported && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-studio-border bg-studio-bg p-2">
          <label className="flex items-center gap-2 text-[10px] text-studio-muted">
            Start
            <input
              type="range"
              min={0}
              max={Math.max(0.05, durationSec)}
              step={0.01}
              value={startSec}
              onChange={(event) => onStartSecChange?.(Number(event.target.value))}
              className="w-full accent-[var(--primary)]"
            />
          </label>
          {onEndSecChange && (
            <label className="flex items-center gap-2 text-[10px] text-studio-muted">
              End
              <input
                type="range"
                min={0.02}
                max={Math.max(0.1, durationSec)}
                step={0.01}
                value={endSec ?? durationSec}
                onChange={(event) =>
                  onEndSecChange(Number(event.target.value))
                }
                className="w-full accent-[var(--primary)]"
              />
            </label>
          )}
          {loop?.enabled && (
            <>
              <label className="flex items-center gap-2 text-[10px] text-studio-muted">
                Loop in
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.05, durationSec)}
                  step={0.01}
                  value={loop.startSec}
                  onChange={(event) =>
                    onLoopChange?.({ startSec: Number(event.target.value) })
                  }
                  className="w-full accent-[var(--primary)]"
                />
              </label>
              <label className="flex items-center gap-2 text-[10px] text-studio-muted">
                Loop out
                <input
                  type="range"
                  min={0.02}
                  max={Math.max(0.1, durationSec)}
                  step={0.01}
                  value={loop.endSec ?? durationSec}
                  onChange={(event) =>
                    onLoopChange?.({ endSec: Number(event.target.value) })
                  }
                  className="w-full accent-[var(--primary)]"
                />
              </label>
            </>
          )}
        </div>
      )}
    </div>
  );
}
