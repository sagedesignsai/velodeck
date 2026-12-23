'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { Graphics } from 'pixi.js';
import {
  sampleWavetable,
  type SynthOscMode,
  type SynthWaveform,
  type Waveform,
} from '@velodeck/shared';
import { resolveStagePalette, type StagePalette } from '../colors';
import { usePixiApp } from '../use-pixi-app';
import {
  buildEnvelopePoints,
  buildLogFrequencies,
  clamp,
  computeEqResponse,
  computeFilterResponse,
  sampleWaveform,
  sampleWaveformSeries,
  type FilterResponseMode,
} from './math';

interface GraphBaseProps {
  accentVar?: string;
  themeKey?: string;
  height?: number;
  className?: string;
  ariaLabel?: string;
}

type DrawGraph = (
  gfx: Graphics,
  palette: StagePalette,
  width: number,
  height: number,
) => void;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function drawFrame(
  gfx: Graphics,
  palette: StagePalette,
  width: number,
  height: number,
): void {
  gfx
    .roundRect(0.5, 0.5, Math.max(1, width - 1), Math.max(1, height - 1), 8)
    .fill({ color: palette.bg, alpha: 0.72 });
  gfx
    .roundRect(0.5, 0.5, Math.max(1, width - 1), Math.max(1, height - 1), 8)
    .stroke({ color: palette.border, width: 1, alpha: 0.8 });
}

function drawPolyline(
  gfx: Graphics,
  points: readonly { x: number; y: number }[],
  color: number,
  width: number,
  alpha = 1,
): void {
  if (points.length < 2) return;
  gfx.moveTo(points[0]!.x, points[0]!.y);
  for (let index = 1; index < points.length; index++) {
    gfx.lineTo(points[index]!.x, points[index]!.y);
  }
  gfx.stroke({ color, width, alpha, cap: 'round', join: 'round' });
}

function useRackGraphSurface(
  props: GraphBaseProps,
  draw: DrawGraph,
  deps: readonly unknown[],
  tick?: (deltaMS: number) => boolean,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const tickRef = useRef(tick);
  tickRef.current = tick;
  const propsRef = useRef(props);
  propsRef.current = props;

  const sceneRef = useRef<{
    gfx: Graphics;
    palette: StagePalette;
    width: number;
    height: number;
  } | null>(null);
  const paletteRef = useRef<StagePalette | null>(null);

  function redraw(): void {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.gfx.clear();
    drawRef.current(scene.gfx, scene.palette, scene.width, scene.height);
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
          paletteRef.current ?? resolveStagePalette(container, propsRef.current.accentVar);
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
        if (tickRef.current?.(deltaMS)) redraw();
      },
      onDestroy() {
        sceneRef.current = null;
      },
    },
    {
      focusable: false,
      role: 'img',
      ariaLabel: propsRef.current.ariaLabel,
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
  }, [props.themeKey, props.accentVar]);

  useEffect(() => {
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { containerRef, hostRef, unsupported };
}

function GraphFrame({
  containerRef,
  hostRef,
  unsupported,
  height,
  className,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  hostRef: RefObject<HTMLDivElement | null>;
  unsupported: boolean;
  height: number;
  className?: string;
}) {
  return (
    <div
      ref={containerRef}
      className={className}
      style={{ position: 'relative', width: '100%', height }}
    >
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      {unsupported && (
        <div className="absolute inset-0 grid place-items-center text-[10px] text-studio-muted">
          Preview unavailable
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Waveform scope
// ---------------------------------------------------------------------------

export interface RackWaveformProps extends GraphBaseProps {
  type: Waveform;
  gain?: number;
  detuneCents?: number;
  playing?: boolean;
  cycles?: number;
}

export function RackWaveform({
  type,
  gain = 0.8,
  detuneCents = 0,
  playing = false,
  cycles = 2.4,
  accentVar,
  themeKey,
  height = 68,
  className,
  ariaLabel,
}: RackWaveformProps) {
  const phaseRef = useRef(0);
  const baseProps: GraphBaseProps = { accentVar, themeKey, height, className, ariaLabel };

  const { containerRef, hostRef, unsupported } = useRackGraphSurface(
    baseProps,
    (gfx, palette, width, h) => {
      drawFrame(gfx, palette, width, h);
      const pad = 10;
      const plotW = Math.max(1, width - pad * 2);
      const plotH = Math.max(1, h - pad * 2);
      const midY = pad + plotH / 2;

      // Center line.
      gfx.moveTo(pad, midY);
      gfx.lineTo(width - pad, midY);
      gfx.stroke({ color: palette.border, width: 1, alpha: 0.4 });

      const count = Math.max(32, Math.floor(plotW / 2));
      const samples = sampleWaveformSeries(type, count, cycles, phaseRef.current);
      const amplitude = Math.max(0.18, Math.min(1, gain)) * (plotH / 2) * 0.86;
      const points = samples.map((sample, index) => ({
        x: pad + (index / (samples.length - 1)) * plotW,
        y: midY - sample * amplitude,
      }));

      drawPolyline(gfx, points, palette.accent, 5, 0.16);
      drawPolyline(gfx, points, palette.accent, 1.8, 1);

      // Small phase tick for detune hint.
      const detuneNorm = Math.max(-1, Math.min(1, detuneCents / 100));
      gfx
        .circle(pad + plotW * (0.5 + detuneNorm * 0.35), midY, 2.2)
        .fill({ color: palette.fg, alpha: 0.45 });
    },
    [type, gain, detuneCents, cycles],
    (deltaMS) => {
      if (!playing || prefersReducedMotion()) return false;
      phaseRef.current = (phaseRef.current + deltaMS * 0.00032) % 1;
      return true;
    },
  );

  return (
    <GraphFrame
      containerRef={containerRef}
      hostRef={hostRef}
      unsupported={unsupported}
      height={height}
      className={className}
    />
  );
}

// ---------------------------------------------------------------------------
// Synth oscillator / FM / wavetable scope
// ---------------------------------------------------------------------------

export interface RackSynthWaveformProps extends GraphBaseProps {
  mode: SynthOscMode;
  waveform: SynthWaveform;
  gain?: number;
  fmRatio?: number;
  fmIndex?: number;
  wavetableId?: string;
  wtPosition?: number;
  playing?: boolean;
  cycles?: number;
}

function sampleSynthScope(
  options: {
    mode: SynthOscMode;
    waveform: SynthWaveform;
    fmRatio: number;
    fmIndex: number;
    wavetableId: string;
    wtPosition: number;
  },
  phase: number,
): number {
  const t = phase - Math.floor(phase);
  if (options.mode === 'wavetable') {
    return sampleWavetable(options.wavetableId, options.wtPosition, phase);
  }
  const base =
    options.waveform === 'pulse'
      ? t < 0.25
        ? 1
        : -1
      : options.waveform === 'noise'
        ? Math.sin(2 * Math.PI * t * 7.1) * Math.sin(2 * Math.PI * t * 3.7) +
          0.35 * Math.sin(2 * Math.PI * t * 13.3)
        : sampleWaveform(options.waveform, phase);
  if (options.mode !== 'fm') return base;
  const modulator = Math.sin(2 * Math.PI * t * options.fmRatio);
  const index = Math.max(0, Math.min(12, options.fmIndex)) * 0.35;
  return Math.sin(2 * Math.PI * t + modulator * index);
}

export function RackSynthWaveform({
  mode,
  waveform,
  gain = 0.8,
  fmRatio = 2,
  fmIndex = 2,
  wavetableId = 'warm-saw',
  wtPosition = 0.35,
  playing = false,
  cycles = 2,
  accentVar,
  themeKey,
  height = 80,
  className,
  ariaLabel,
}: RackSynthWaveformProps) {
  const phaseRef = useRef(0);
  const baseProps: GraphBaseProps = { accentVar, themeKey, height, className, ariaLabel };

  const { containerRef, hostRef, unsupported } = useRackGraphSurface(
    baseProps,
    (gfx, palette, width, h) => {
      drawFrame(gfx, palette, width, h);
      const pad = 10;
      const plotW = Math.max(1, width - pad * 2);
      const plotH = Math.max(1, h - pad * 2);
      const midY = pad + plotH / 2;

      gfx.moveTo(pad, midY);
      gfx.lineTo(width - pad, midY);
      gfx.stroke({ color: palette.border, width: 1, alpha: 0.4 });
      for (const fraction of [0.25, 0.5, 0.75]) {
        const x = pad + plotW * fraction;
        gfx.moveTo(x, pad);
        gfx.lineTo(x, pad + plotH);
        gfx.stroke({ color: palette.border, width: 1, alpha: 0.15 });
      }

      const count = Math.max(48, Math.floor(plotW / 1.8));
      const amplitude = Math.max(0.12, Math.min(1, gain)) * (plotH / 2) * 0.86;
      const points = Array.from({ length: count }, (_, index) => {
        const t = index / (count - 1);
        const sample = sampleSynthScope(
          {
            mode,
            waveform,
            fmRatio,
            fmIndex,
            wavetableId,
            wtPosition,
          },
          t * cycles + phaseRef.current,
        );
        return {
          x: pad + t * plotW,
          y: midY - Math.max(-1, Math.min(1, sample)) * amplitude,
        };
      });

      drawPolyline(gfx, points, palette.accent, 5, 0.16);
      drawPolyline(gfx, points, palette.accent, 1.8, 1);

      gfx
        .circle(width - pad - 2, pad + 2, 2.2)
        .fill({ color: palette.accent, alpha: 0.8 });
    },
    [mode, waveform, gain, fmRatio, fmIndex, wavetableId, wtPosition, cycles],
    (deltaMS) => {
      if (!playing || prefersReducedMotion()) return false;
      phaseRef.current = (phaseRef.current + deltaMS * 0.00028) % 1;
      return true;
    },
  );

  return (
    <GraphFrame
      containerRef={containerRef}
      hostRef={hostRef}
      unsupported={unsupported}
      height={height}
      className={className}
    />
  );
}

// ---------------------------------------------------------------------------
// Filter response graph
// ---------------------------------------------------------------------------

export interface RackFilterCurveProps extends GraphBaseProps {
  mode: FilterResponseMode;
  cutoffHz: number;
  resonance: number;
  onChange?: (next: { cutoffHz: number; resonance: number }) => void;
  onEditStart?: () => void;
  onEditEnd?: () => void;
}

export function RackFilterCurve({
  mode,
  cutoffHz,
  resonance,
  accentVar,
  themeKey,
  height = 74,
  className,
  ariaLabel,
  onChange,
  onEditStart,
  onEditEnd,
}: RackFilterCurveProps) {
  const baseProps: GraphBaseProps = { accentVar, themeKey, height, className, ariaLabel };
  const interactive = Boolean(onChange);
  const propsRef = useRef({
    mode,
    cutoffHz,
    resonance,
    onChange,
    onEditStart,
    onEditEnd,
  });
  propsRef.current = {
    mode,
    cutoffHz,
    resonance,
    onChange,
    onEditStart,
    onEditEnd,
  };

  const { containerRef, hostRef, unsupported } = useRackGraphSurface(
    baseProps,
    (gfx, palette, width, h) => {
      drawFrame(gfx, palette, width, h);
      const padX = 10;
      const padY = 9;
      const plotW = Math.max(1, width - padX * 2);
      const plotH = Math.max(1, h - padY * 2);
      const minDb = -36;
      const maxDb = 18;

      // Frequency grid lines.
      for (const freq of [100, 1000, 10000]) {
        const x = padX + (Math.log(freq / 20) / Math.log(20000 / 20)) * plotW;
        gfx.moveTo(x, padY);
        gfx.lineTo(x, padY + plotH);
        gfx.stroke({ color: palette.border, width: 1, alpha: 0.3 });
      }
      // 0 dB reference.
      const zeroY = padY + (1 - (0 - minDb) / (maxDb - minDb)) * plotH;
      gfx.moveTo(padX, zeroY);
      gfx.lineTo(width - padX, zeroY);
      gfx.stroke({ color: palette.border, width: 1, alpha: 0.5 });

      const freqs = buildLogFrequencies(20, 20000, Math.max(64, Math.floor(plotW / 2)));
      const response = computeFilterResponse(mode, cutoffHz, resonance, freqs);
      const points = response.map((db, index) => {
        const x = padX + (index / (freqs.length - 1)) * plotW;
        const clamped = Math.max(minDb, Math.min(maxDb, db));
        const y = padY + (1 - (clamped - minDb) / (maxDb - minDb)) * plotH;
        return { x, y };
      });

      drawPolyline(gfx, points, palette.accent, 5, 0.14);
      drawPolyline(gfx, points, palette.accent, 1.8, 1);

      // Cutoff marker and interactive cutoff/resonance handle.
      const cutoffClamped = Math.max(20, Math.min(20000, cutoffHz));
      const cutoffX =
        padX + (Math.log(cutoffClamped / 20) / Math.log(20000 / 20)) * plotW;
      gfx.moveTo(cutoffX, padY);
      gfx.lineTo(cutoffX, padY + plotH);
      gfx.stroke({ color: palette.fg, width: 1, alpha: 0.28 });
      const resonanceNorm = clamp(
        Math.log(clamp(resonance, 0.1, 20) / 0.1) / Math.log(20 / 0.1),
        0,
        1,
      );
      const handleY = padY + (1 - resonanceNorm) * plotH;
      if (interactive) {
        gfx.circle(cutoffX, handleY, 6.2).fill({ color: palette.bg, alpha: 0.95 });
        gfx.circle(cutoffX, handleY, 4.2).fill({ color: palette.accent });
        gfx.circle(cutoffX, handleY, 4.2).stroke({ color: palette.fg, width: 1, alpha: 0.85 });
      } else {
        gfx.circle(cutoffX, zeroY, 2.6).fill({ color: palette.accent });
      }
    },
    [mode, cutoffHz, resonance, interactive],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let dragging = false;
    const apply = (event: PointerEvent) => {
      const current = propsRef.current;
      if (!current.onChange) return;
      const rect = container.getBoundingClientRect();
      const padX = 10;
      const padY = 9;
      const plotW = Math.max(1, rect.width - padX * 2);
      const plotH = Math.max(1, rect.height - padY * 2);
      const nx = clamp((event.clientX - rect.left - padX) / plotW, 0, 1);
      const ny = clamp(1 - (event.clientY - rect.top - padY) / plotH, 0, 1);
      const cutoffHz = Math.round(20 * Math.pow(20000 / 20, nx));
      const resonance = Number((0.1 * Math.pow(20 / 0.1, ny)).toFixed(2));
      if (
        Math.abs(cutoffHz - current.cutoffHz) < 0.5 &&
        Math.abs(resonance - current.resonance) < 0.01
      ) {
        return;
      }
      current.onChange({ cutoffHz, resonance });
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!propsRef.current.onChange) return;
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      dragging = true;
      try {
        container.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is optional for touch and synthetic events.
      }
      propsRef.current.onEditStart?.();
      apply(event);
      event.preventDefault();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (dragging) apply(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      try {
        container.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if capture was not set.
      }
      propsRef.current.onEditEnd?.();
    };
    if (propsRef.current.onChange) container.style.cursor = 'crosshair';
    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);
    return () => {
      container.style.cursor = '';
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <GraphFrame
      containerRef={containerRef}
      hostRef={hostRef}
      unsupported={unsupported}
      height={height}
      className={className}
    />
  );
}

// ---------------------------------------------------------------------------
// ADSR envelope graph
// ---------------------------------------------------------------------------

export interface RackEnvelopeCurveProps extends GraphBaseProps {
  attackMs: number;
  decayMs: number;
  sustain: number;
  releaseMs: number;
  onChange?: (next: {
    attackMs: number;
    decayMs: number;
    sustain: number;
    releaseMs: number;
  }) => void;
  onEditStart?: () => void;
  onEditEnd?: () => void;
}

export function RackEnvelopeCurve({
  attackMs,
  decayMs,
  sustain,
  releaseMs,
  accentVar,
  themeKey,
  height = 68,
  className,
  ariaLabel,
  onChange,
  onEditStart,
  onEditEnd,
}: RackEnvelopeCurveProps) {
  const baseProps: GraphBaseProps = { accentVar, themeKey, height, className, ariaLabel };
  const interactive = Boolean(onChange);
  const propsRef = useRef({
    attackMs,
    decayMs,
    sustain,
    releaseMs,
    onChange,
    onEditStart,
    onEditEnd,
  });
  propsRef.current = {
    attackMs,
    decayMs,
    sustain,
    releaseMs,
    onChange,
    onEditStart,
    onEditEnd,
  };

  const { containerRef, hostRef, unsupported } = useRackGraphSurface(
    baseProps,
    (gfx, palette, width, h) => {
      drawFrame(gfx, palette, width, h);
      const padX = 10;
      const padY = 8;
      const plotW = Math.max(1, width - padX * 2);
      const plotH = Math.max(1, h - padY * 2);
      const breakpoints = buildEnvelopePoints(attackMs, decayMs, sustain, releaseMs);
      const points = breakpoints.map((point) => ({
        x: padX + point.x * plotW,
        y: padY + (1 - point.y) * plotH,
      }));

      // Filled envelope area.
      const bottom = padY + plotH;
      gfx.moveTo(points[0]!.x, bottom);
      for (const point of points) gfx.lineTo(point.x, point.y);
      gfx.lineTo(points[points.length - 1]!.x, bottom);
      gfx.closePath();
      gfx.fill({ color: palette.accent, alpha: 0.1 });

      drawPolyline(gfx, points, palette.accent, 1.8, 1);
      for (const point of points.slice(1, -1)) {
        if (interactive) {
          gfx.circle(point.x, point.y, 6).fill({ color: palette.bg, alpha: 0.95 });
          gfx.circle(point.x, point.y, 4).fill({ color: palette.accent });
          gfx.circle(point.x, point.y, 4).stroke({ color: palette.fg, width: 1, alpha: 0.85 });
        } else {
          gfx.circle(point.x, point.y, 2.2).fill({ color: palette.fg, alpha: 0.7 });
        }
      }

      // Baseline.
      gfx.moveTo(padX, bottom);
      gfx.lineTo(width - padX, bottom);
      gfx.stroke({ color: palette.border, width: 1, alpha: 0.45 });
    },
    [attackMs, decayMs, sustain, releaseMs, interactive],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let handle: 1 | 2 | 3 | null = null;
    let totalMs = 1;
    let holdMs = 1;

    const apply = (event: PointerEvent) => {
      const current = propsRef.current;
      if (!current.onChange || handle === null) return;
      const rect = container.getBoundingClientRect();
      const padX = 10;
      const padY = 8;
      const plotW = Math.max(1, rect.width - padX * 2);
      const plotH = Math.max(1, rect.height - padY * 2);
      const nx = clamp((event.clientX - rect.left - padX) / plotW, 0, 1);
      const ny = clamp(1 - (event.clientY - rect.top - padY) / plotH, 0, 1);
      const next = {
        attackMs: current.attackMs,
        decayMs: current.decayMs,
        sustain: current.sustain,
        releaseMs: current.releaseMs,
      };
      if (handle === 1) {
        next.attackMs = Math.round(
          clamp(
            nx * totalMs - current.decayMs - holdMs - current.releaseMs,
            1,
            4000,
          ),
        );
      } else if (handle === 2) {
        next.decayMs = Math.round(
          clamp(
            nx * totalMs - current.attackMs - holdMs - current.releaseMs,
            1,
            6000,
          ),
        );
        next.sustain = Number(ny.toFixed(2));
      } else {
        next.releaseMs = Math.round(clamp((1 - nx) * totalMs, 5, 8000));
        next.sustain = Number(ny.toFixed(2));
      }
      if (
        next.attackMs === current.attackMs &&
        next.decayMs === current.decayMs &&
        next.sustain === current.sustain &&
        next.releaseMs === current.releaseMs
      ) {
        return;
      }
      current.onChange(next);
    };

    const onPointerDown = (event: PointerEvent) => {
      const current = propsRef.current;
      if (!current.onChange) return;
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      const rect = container.getBoundingClientRect();
      const padX = 10;
      const padY = 8;
      const plotW = Math.max(1, rect.width - padX * 2);
      const plotH = Math.max(1, rect.height - padY * 2);
      const points = buildEnvelopePoints(
        current.attackMs,
        current.decayMs,
        current.sustain,
        current.releaseMs,
      );
      const pointerX = event.clientX - rect.left;
      const pointerY = event.clientY - rect.top;
      const candidates: Array<{ handle: 1 | 2 | 3; distance: number }> = [1, 2, 3].map(
        (index) => {
          const point = points[index]!;
          const x = padX + point.x * plotW;
          const y = padY + (1 - point.y) * plotH;
          return {
            handle: index as 1 | 2 | 3,
            distance: Math.hypot(pointerX - x, pointerY - y),
          };
        },
      );
      candidates.sort((a, b) => a.distance - b.distance);
      const nearest = candidates[0];
      if (!nearest || nearest.distance > Math.max(24, plotW * 0.09)) return;

      const hold = clamp(
        (current.attackMs + current.decayMs + current.releaseMs) * 0.16,
        90,
        420,
      );
      holdMs = hold;
      totalMs = Math.max(
        1,
        current.attackMs + current.decayMs + hold + current.releaseMs,
      );
      handle = nearest.handle;
      try {
        container.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is optional for touch and synthetic events.
      }
      current.onEditStart?.();
      apply(event);
      event.preventDefault();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (handle !== null) apply(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (handle === null) return;
      handle = null;
      try {
        container.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if capture was not set.
      }
      propsRef.current.onEditEnd?.();
    };
    if (propsRef.current.onChange) container.style.cursor = 'pointer';
    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);
    return () => {
      container.style.cursor = '';
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <GraphFrame
      containerRef={containerRef}
      hostRef={hostRef}
      unsupported={unsupported}
      height={height}
      className={className}
    />
  );
}

// ---------------------------------------------------------------------------
// Drum decay graph
// ---------------------------------------------------------------------------

export interface RackDecayCurveProps extends GraphBaseProps {
  decayMs: number;
  tone: number;
}

export function RackDecayCurve({
  decayMs,
  tone,
  accentVar,
  themeKey,
  height = 64,
  className,
  ariaLabel,
}: RackDecayCurveProps) {
  const baseProps: GraphBaseProps = { accentVar, themeKey, height, className, ariaLabel };

  const { containerRef, hostRef, unsupported } = useRackGraphSurface(
    baseProps,
    (gfx, palette, width, h) => {
      drawFrame(gfx, palette, width, h);
      const padX = 10;
      const padY = 8;
      const plotW = Math.max(1, width - padX * 2);
      const plotH = Math.max(1, h - padY * 2);
      const bottom = padY + plotH;
      const decayNorm = Math.max(0.04, Math.min(1, decayMs / 1500));
      const points = Array.from({ length: 48 }, (_, index) => {
        const t = index / 47;
        const amplitude = Math.exp(-(3.2 + (1 - decayNorm) * 1.4) * t);
        return {
          x: padX + t * plotW,
          y: bottom - amplitude * plotH,
        };
      });

      gfx.moveTo(points[0]!.x, bottom);
      for (const point of points) gfx.lineTo(point.x, point.y);
      gfx.lineTo(points[points.length - 1]!.x, bottom);
      gfx.closePath();
      gfx.fill({ color: palette.accent, alpha: 0.07 + Math.max(0, Math.min(1, tone)) * 0.07 });
      drawPolyline(gfx, points, palette.accent, 1.8, 1);

      // Tone marker.
      const markerX = padX + Math.max(0, Math.min(1, tone)) * plotW;
      gfx.moveTo(markerX, padY);
      gfx.lineTo(markerX, bottom);
      gfx.stroke({ color: palette.fg, width: 1, alpha: 0.25 });
    },
    [decayMs, tone],
  );

  return (
    <GraphFrame
      containerRef={containerRef}
      hostRef={hostRef}
      unsupported={unsupported}
      height={height}
      className={className}
    />
  );
}

// ---------------------------------------------------------------------------
// Saturation, EQ and compressor graphs
// ---------------------------------------------------------------------------

function sampleDriveCurve(
  mode: 'saturation' | 'distortion',
  drive: number,
  x: number,
): number {
  const d = clamp(drive, 0, 1);
  const k = 0.001 + d * (mode === 'distortion' ? 42 : 24);
  const norm = Math.max(1e-6, Math.tanh(k));
  const shaped = Math.tanh(x * k) / norm;
  return mode === 'distortion'
    ? clamp(shaped * 1.15, -1, 1)
    : clamp(shaped, -1, 1);
}

export interface RackSaturationCurveProps extends GraphBaseProps {
  mode: 'saturation' | 'distortion';
  drive: number;
}

export function RackSaturationCurve({
  mode,
  drive,
  accentVar,
  themeKey,
  height = 58,
  className,
  ariaLabel,
}: RackSaturationCurveProps) {
  const baseProps: GraphBaseProps = { accentVar, themeKey, height, className, ariaLabel };
  const { containerRef, hostRef, unsupported } = useRackGraphSurface(
    baseProps,
    (gfx, palette, width, h) => {
      drawFrame(gfx, palette, width, h);
      const pad = 10;
      const plotW = Math.max(1, width - pad * 2);
      const plotH = Math.max(1, h - pad * 2);
      const midY = pad + plotH / 2;

      gfx
        .moveTo(pad, midY)
        .lineTo(width - pad, midY)
        .stroke({ color: palette.border, width: 1, alpha: 0.4 });
      gfx
        .moveTo(pad + plotW / 2, pad)
        .lineTo(pad + plotW / 2, pad + plotH)
        .stroke({ color: palette.border, width: 1, alpha: 0.25 });
      drawPolyline(
        gfx,
        [
          { x: pad, y: pad + plotH },
          { x: pad + plotW, y: pad },
        ],
        palette.border,
        1,
        0.35,
      );

      const count = 96;
      const points = Array.from({ length: count }, (_, index) => {
        const t = index / (count - 1);
        const x = t * 2 - 1;
        return {
          x: pad + t * plotW,
          y: midY - sampleDriveCurve(mode, drive, x) * (plotH / 2) * 0.86,
        };
      });
      drawPolyline(gfx, points, palette.accent, 5, 0.14);
      drawPolyline(gfx, points, palette.accent, 1.8, 1);
    },
    [mode, drive],
  );
  return (
    <GraphFrame
      containerRef={containerRef}
      hostRef={hostRef}
      unsupported={unsupported}
      height={height}
      className={className}
    />
  );
}

export interface RackEqCurveProps extends GraphBaseProps {
  lowGainDb: number;
  midGainDb: number;
  midFreqHz: number;
  highGainDb: number;
}

export function RackEqCurve({
  lowGainDb,
  midGainDb,
  midFreqHz,
  highGainDb,
  accentVar,
  themeKey,
  height = 58,
  className,
  ariaLabel,
}: RackEqCurveProps) {
  const baseProps: GraphBaseProps = { accentVar, themeKey, height, className, ariaLabel };
  const { containerRef, hostRef, unsupported } = useRackGraphSurface(
    baseProps,
    (gfx, palette, width, h) => {
      drawFrame(gfx, palette, width, h);
      const padX = 10;
      const padY = 8;
      const plotW = Math.max(1, width - padX * 2);
      const plotH = Math.max(1, h - padY * 2);
      const minDb = -18;
      const maxDb = 18;

      for (const freq of [100, 1000, 10000]) {
        const x = padX + (Math.log(freq / 20) / Math.log(20000 / 20)) * plotW;
        gfx
          .moveTo(x, padY)
          .lineTo(x, padY + plotH)
          .stroke({ color: palette.border, width: 1, alpha: 0.28 });
      }
      const zeroY = padY + (1 - (0 - minDb) / (maxDb - minDb)) * plotH;
      gfx
        .moveTo(padX, zeroY)
        .lineTo(width - padX, zeroY)
        .stroke({ color: palette.border, width: 1, alpha: 0.5 });

      const freqs = buildLogFrequencies(20, 20000, Math.max(64, Math.floor(plotW / 2)));
      const response = computeEqResponse(
        lowGainDb,
        midGainDb,
        midFreqHz,
        highGainDb,
        freqs,
      );
      const points = response.map((db, index) => {
        const x = padX + (index / (freqs.length - 1)) * plotW;
        const clamped = clamp(db, minDb, maxDb);
        const y = padY + (1 - (clamped - minDb) / (maxDb - minDb)) * plotH;
        return { x, y };
      });
      drawPolyline(gfx, points, palette.accent, 5, 0.14);
      drawPolyline(gfx, points, palette.accent, 1.8, 1);
    },
    [lowGainDb, midGainDb, midFreqHz, highGainDb],
  );
  return (
    <GraphFrame
      containerRef={containerRef}
      hostRef={hostRef}
      unsupported={unsupported}
      height={height}
      className={className}
    />
  );
}

export interface RackCompressorCurveProps extends GraphBaseProps {
  thresholdDb: number;
  ratio: number;
  makeupDb: number;
}

export function RackCompressorCurve({
  thresholdDb,
  ratio,
  makeupDb,
  accentVar,
  themeKey,
  height = 58,
  className,
  ariaLabel,
}: RackCompressorCurveProps) {
  const baseProps: GraphBaseProps = { accentVar, themeKey, height, className, ariaLabel };
  const { containerRef, hostRef, unsupported } = useRackGraphSurface(
    baseProps,
    (gfx, palette, width, h) => {
      drawFrame(gfx, palette, width, h);
      const pad = 9;
      const plotW = Math.max(1, width - pad * 2);
      const plotH = Math.max(1, h - pad * 2);
      const minDb = -60;
      const maxDb = 24;
      const toY = (db: number) =>
        pad + (1 - (clamp(db, minDb, maxDb) - minDb) / (maxDb - minDb)) * plotH;

      for (const db of [-48, -24, 0]) {
        const y = toY(db);
        gfx
          .moveTo(pad, y)
          .lineTo(width - pad, y)
          .stroke({ color: palette.border, width: 1, alpha: 0.22 });
      }
      drawPolyline(
        gfx,
        [
          { x: pad, y: toY(minDb) },
          { x: pad + plotW, y: toY(0) },
        ],
        palette.border,
        1,
        0.4,
      );

      const thresholdX =
        pad +
        clamp((thresholdDb - minDb) / (0 - minDb), 0, 1) * plotW;
      gfx
        .moveTo(thresholdX, pad)
        .lineTo(thresholdX, pad + plotH)
        .stroke({ color: palette.fg, width: 1, alpha: 0.25 });

      const safeRatio = Math.max(1, ratio);
      const points = Array.from({ length: 72 }, (_, index) => {
        const t = index / 71;
        const inputDb = minDb + t * (0 - minDb);
        const over = inputDb - thresholdDb;
        const outDb =
          (over > 0 ? thresholdDb + over / safeRatio : inputDb) + makeupDb;
        return {
          x: pad + t * plotW,
          y: toY(outDb),
        };
      });
      drawPolyline(gfx, points, palette.accent, 5, 0.14);
      drawPolyline(gfx, points, palette.accent, 1.8, 1);
    },
    [thresholdDb, ratio, makeupDb],
  );
  return (
    <GraphFrame
      containerRef={containerRef}
      hostRef={hostRef}
      unsupported={unsupported}
      height={height}
      className={className}
    />
  );
}

// ---------------------------------------------------------------------------
// Effect mini scopes
// ---------------------------------------------------------------------------

export type RackEffectScopeKind =
  | 'delay'
  | 'tapeEcho'
  | 'reverb'
  | 'chorus'
  | 'phaser';

export interface RackEffectScopeProps extends GraphBaseProps {
  kind: RackEffectScopeKind;
  timeMs?: number;
  feedback?: number;
  decaySec?: number;
  rateHz?: number;
  depthMs?: number;
  depth?: number;
  toneHz?: number;
}

export function RackEffectScope({
  kind,
  timeMs = 280,
  feedback = 0.3,
  decaySec = 1.4,
  rateHz = 0.8,
  depthMs = 9,
  depth = 0.6,
  toneHz = 4800,
  accentVar,
  themeKey,
  height = 58,
  className,
  ariaLabel,
}: RackEffectScopeProps) {
  const baseProps: GraphBaseProps = { accentVar, themeKey, height, className, ariaLabel };

  const { containerRef, hostRef, unsupported } = useRackGraphSurface(
    baseProps,
    (gfx, palette, width, h) => {
      drawFrame(gfx, palette, width, h);
      const padX = 10;
      const padY = 8;
      const plotW = Math.max(1, width - padX * 2);
      const plotH = Math.max(1, h - padY * 2);
      const bottom = padY + plotH;

      if (kind === 'delay' || kind === 'tapeEcho') {
        const fb = Math.max(0, Math.min(0.85, feedback));
        const tapCount = 5;
        const spacing = Math.max(0.1, Math.min(0.28, 0.18 + timeMs / 6000));
        const topPoints: Array<{ x: number; y: number }> = [];
        for (let index = 0; index < tapCount; index++) {
          const ratio = Math.min(0.94, 0.06 + index * spacing);
          const x = padX + ratio * plotW;
          const amplitude = Math.pow(fb, index);
          const barH = Math.max(3, amplitude * plotH);
          const barW = kind === 'tapeEcho' ? 5 : 4;
          gfx
            .roundRect(x - barW / 2, bottom - barH, barW, barH, 2)
            .fill({
              color: palette.accent,
              alpha: Math.max(0.2, 1 - index * 0.14),
            });
          topPoints.push({ x, y: bottom - barH });
        }
        if (kind === 'tapeEcho') {
          drawPolyline(gfx, topPoints, palette.accent, 1.4, 0.65);
          // Warm tone marker.
          const toneX = padX + (Math.log(Math.max(300, toneHz) / 300) / Math.log(12000 / 300)) * plotW;
          gfx.moveTo(toneX, padY);
          gfx.lineTo(toneX, bottom);
          gfx.stroke({ color: palette.fg, width: 1, alpha: 0.22 });
        }
        return;
      }

      if (kind === 'reverb') {
        const rate = 2.6 + Math.min(7, Math.max(0.2, decaySec) * 1.4);
        const points = Array.from({ length: 48 }, (_, index) => {
          const t = index / 47;
          const amplitude = Math.exp(-rate * t);
          return {
            x: padX + t * plotW,
            y: bottom - amplitude * plotH,
          };
        });
        gfx.moveTo(points[0]!.x, bottom);
        for (const point of points) gfx.lineTo(point.x, point.y);
        gfx.lineTo(points[points.length - 1]!.x, bottom);
        gfx.closePath();
        gfx.fill({ color: palette.accent, alpha: 0.09 });
        drawPolyline(gfx, points, palette.accent, 1.8, 1);
        return;
      }

      if (kind === 'phaser') {
        const cycles = Math.max(0.35, Math.min(4, rateHz));
        const safeDepth = Math.max(0, Math.min(1, depth));
        const amplitude = (0.2 + safeDepth * 0.68) * (plotH / 2);
        const midY = padY + plotH / 2;
        const layerCount = 1 + Math.round(Math.max(0, Math.min(0.85, feedback)) * 4);
        for (let layer = layerCount - 1; layer >= 0; layer--) {
          const phase = layer * 0.65;
          const points = Array.from({ length: 64 }, (_, index) => {
            const t = index / 63;
            return {
              x: padX + t * plotW,
              y:
                midY -
                Math.sin(t * Math.PI * 2 * cycles + phase) *
                  amplitude *
                  (1 - layer * 0.13),
            };
          });
          drawPolyline(
            gfx,
            points,
            palette.accent,
            layer === 0 ? 1.8 : 1,
            layer === 0 ? 1 : Math.max(0.12, 0.42 - layer * 0.07),
          );
        }
        return;
      }

      // Chorus / LFO.
      const cycles = Math.max(0.5, Math.min(4, rateHz));
      const amplitude = (0.28 + Math.max(0, Math.min(1, depthMs / 30)) * 0.55) * (plotH / 2);
      const midY = padY + plotH / 2;
      const primary = Array.from({ length: 64 }, (_, index) => {
        const t = index / 63;
        return {
          x: padX + t * plotW,
          y: midY - Math.sin(t * Math.PI * 2 * cycles) * amplitude,
        };
      });
      const secondary = primary.map((point, index) => ({
        x: point.x,
        y: midY - Math.sin((index / 63) * Math.PI * 2 * cycles + Math.PI / 2) * amplitude * 0.72,
      }));
      drawPolyline(gfx, secondary, palette.accent, 1.2, 0.4);
      drawPolyline(gfx, primary, palette.accent, 1.8, 1);
    },
    [kind, timeMs, feedback, decaySec, rateHz, depthMs, depth, toneHz],
  );

  return (
    <GraphFrame
      containerRef={containerRef}
      hostRef={hostRef}
      unsupported={unsupported}
      height={height}
      className={className}
    />
  );
}
