'use client';

import { useEffect, useRef } from 'react';
import { Graphics } from 'pixi.js';
import { resolveStagePalette, type StagePalette } from '../colors';
import { usePixiApp } from '../use-pixi-app';
import {
  clamp,
  normToValue,
  quantizeToStep,
  valueToNorm,
  type KnobCurve,
} from './math';

export interface RackKnobSpec {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  format?: (value: number) => string;
  curve?: KnobCurve;
  disabled?: boolean;
}

export interface RackKnobBankProps {
  knobs: readonly RackKnobSpec[];
  columns?: number;
  accentVar?: string;
  themeKey?: string;
  onChange: (id: string, value: number) => void;
  onEditStart?: (id: string) => void;
  onEditEnd?: (id: string) => void;
  className?: string;
}

const KNOB_SIZE = 54;
const KNOB_HIT = 58;
const KNOB_TOP = 4;
const CELL_HEIGHT = 86;
const ARC_START_DEG = -135;
const ARC_SWEEP_DEG = 270;

function polar(cx: number, cy: number, radius: number, deg: number): { x: number; y: number } {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + Math.cos(rad) * radius, y: cy + Math.sin(rad) * radius };
}

function strokeArc(
  gfx: Graphics,
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
  color: number,
  width: number,
  alpha = 1,
): void {
  if (endDeg <= startDeg) return;
  const steps = Math.max(2, Math.ceil((endDeg - startDeg) / 6));
  const start = polar(cx, cy, radius, startDeg);
  gfx.moveTo(start.x, start.y);
  for (let index = 1; index <= steps; index++) {
    const point = polar(cx, cy, radius, startDeg + ((endDeg - startDeg) * index) / steps);
    gfx.lineTo(point.x, point.y);
  }
  gfx.stroke({ color, width, alpha, cap: 'round' });
}

function formatFallback(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2).replace(/\.?0+$/, '');
}

function knobDisplay(knob: RackKnobSpec): string {
  return knob.format ? knob.format(knob.value) : formatFallback(knob.value);
}

function dragStep(knob: RackKnobSpec): number {
  return knob.step && knob.step > 0 ? knob.step : (knob.max - knob.min) / 100;
}

export function RackKnobBank({
  knobs,
  columns = 3,
  accentVar,
  themeKey,
  onChange,
  onEditStart,
  onEditEnd,
  className,
}: RackKnobBankProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({ knobs, columns, accentVar, onChange, onEditStart, onEditEnd });
  propsRef.current = { knobs, columns, accentVar, onChange, onEditStart, onEditEnd };

  const sceneRef = useRef<{
    gfx: Graphics;
    palette: StagePalette;
    width: number;
    height: number;
  } | null>(null);
  const paletteRef = useRef<StagePalette | null>(null);
  const dragRef = useRef<{
    id: string;
    pointerId: number;
    startY: number;
    startNorm: number;
    lastValue: number;
    knob: RackKnobSpec;
  } | null>(null);

  const safeColumns = Math.max(1, Math.floor(columns));
  const rows = Math.max(1, Math.ceil(knobs.length / safeColumns));
  const height = rows * CELL_HEIGHT;

  function drawKnobs(): void {
    const scene = sceneRef.current;
    if (!scene) return;
    const props = propsRef.current;
    const { gfx, palette, width } = scene;
    const cols = Math.max(1, Math.floor(props.columns));
    const cellWidth = Math.max(1, width) / cols;
    gfx.clear();

    props.knobs.forEach((knob, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const cx = col * cellWidth + cellWidth / 2;
      const cy = row * CELL_HEIGHT + KNOB_TOP + KNOB_HIT / 2;
      const disabledAlpha = knob.disabled ? 0.35 : 1;
      const radius = KNOB_SIZE / 2 - 3;
      const norm = valueToNorm(knob.value, knob.min, knob.max, knob.curve);

      // Outer tick marks around the 270-degree sweep.
      for (let tick = 0; tick <= 10; tick++) {
        const deg = ARC_START_DEG + (ARC_SWEEP_DEG * tick) / 10;
        const outer = polar(cx, cy, radius + 5, deg);
        const inner = polar(cx, cy, radius + 2.5, deg);
        gfx.moveTo(inner.x, inner.y);
        gfx.lineTo(outer.x, outer.y);
        gfx.stroke({
          color: palette.border,
          width: 1,
          alpha: 0.55 * disabledAlpha,
        });
      }

      // Recessed knob well.
      gfx
        .circle(cx, cy, radius)
        .fill({ color: palette.bg, alpha: 0.9 * disabledAlpha });

      // Track arc + value arc.
      strokeArc(
        gfx,
        cx,
        cy,
        radius,
        ARC_START_DEG,
        ARC_START_DEG + ARC_SWEEP_DEG,
        palette.border,
        3.5,
        0.95 * disabledAlpha,
      );
      if (norm > 0.004) {
        strokeArc(
          gfx,
          cx,
          cy,
          radius,
          ARC_START_DEG,
          ARC_START_DEG + ARC_SWEEP_DEG * norm,
          palette.accent,
          3.5,
          disabledAlpha,
        );
      }

      // Knob cap.
      gfx
        .circle(cx, cy, radius - 7)
        .fill({ color: palette.elevated, alpha: 0.92 * disabledAlpha });
      gfx
        .circle(cx, cy, radius - 7)
        .stroke({ color: palette.border, width: 1, alpha: 0.9 * disabledAlpha });
      gfx
        .circle(cx, cy, radius - 11)
        .stroke({ color: palette.border, width: 1, alpha: 0.4 * disabledAlpha });

      // Pointer line.
      const pointerAngle = ARC_START_DEG + ARC_SWEEP_DEG * norm;
      const pointerStart = polar(cx, cy, 5, pointerAngle);
      const pointerEnd = polar(cx, cy, radius - 9, pointerAngle);
      gfx.moveTo(pointerStart.x, pointerStart.y);
      gfx.lineTo(pointerEnd.x, pointerEnd.y);
      gfx.stroke({
        color: palette.fg,
        width: 2.2,
        alpha: disabledAlpha,
        cap: 'round',
      });
    });
  }

  function refreshPalette(): void {
    const container = containerRef.current;
    if (!container) return;
    const palette = resolveStagePalette(container, propsRef.current.accentVar);
    paletteRef.current = palette;
    const scene = sceneRef.current;
    if (scene) {
      scene.palette = palette;
      drawKnobs();
    }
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
        drawKnobs();
      },
      onResize(_app, size) {
        const scene = sceneRef.current;
        if (!scene) return;
        scene.width = size.width;
        scene.height = size.height;
        drawKnobs();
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
    drawKnobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knobs, columns]);

  function commitValue(knob: RackKnobSpec, rawValue: number): number {
    return quantizeToStep(rawValue, knob.min, knob.max, knob.step);
  }

  function handleKeyDown(event: React.KeyboardEvent, knob: RackKnobSpec): void {
    if (knob.disabled) return;
    const step = dragStep(knob) * (event.shiftKey ? 0.25 : 1);
    let next: number | null = null;
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
      next = knob.value + step;
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
      next = knob.value - step;
    } else if (event.key === 'PageUp') {
      next = knob.value + step * 10;
    } else if (event.key === 'PageDown') {
      next = knob.value - step * 10;
    } else if (event.key === 'Home') {
      next = knob.min;
    } else if (event.key === 'End') {
      next = knob.max;
    }
    if (next === null) return;
    event.preventDefault();
    const quantized = commitValue(knob, next);
    if (quantized === knob.value) return;
    propsRef.current.onEditStart?.(knob.id);
    propsRef.current.onChange(knob.id, quantized);
    propsRef.current.onEditEnd?.(knob.id);
  }

  const fallbackGrid = unsupported ? (
    <div
      className="grid gap-x-2 gap-y-3 py-2"
      style={{ gridTemplateColumns: `repeat(${safeColumns}, minmax(0, 1fr))` }}
    >
      {knobs.map((knob) => {
        const id = `rack-knob-${knob.id}`;
        return (
          <label
            key={knob.id}
            htmlFor={id}
            className="flex flex-col items-center gap-1 text-center"
          >
            <span className="font-mono text-[10px] tabular-nums text-studio-fg">
              {knobDisplay(knob)}
            </span>
            <input
              id={id}
              type="range"
              min={knob.min}
              max={knob.max}
              step={knob.step ?? 'any'}
              value={knob.value}
              disabled={knob.disabled}
              aria-label={knob.label}
              aria-valuetext={knobDisplay(knob)}
              onPointerDown={() => onEditStart?.(knob.id)}
              onPointerUp={() => onEditEnd?.(knob.id)}
              onPointerCancel={() => onEditEnd?.(knob.id)}
              onChange={(event) => {
                const next = commitValue(knob, Number(event.target.value));
                onChange(knob.id, next);
              }}
              className="w-full accent-[var(--primary)]"
            />
            <span className="text-[10px] font-medium text-studio-muted">{knob.label}</span>
          </label>
        );
      })}
    </div>
  ) : null;

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ position: 'relative', width: '100%', height }}
    >
      <div
        ref={hostRef}
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          opacity: unsupported ? 0 : 1,
        }}
      />
      {fallbackGrid ?? (
        <div
          role="group"
          style={{
            position: 'relative',
            display: 'grid',
            width: '100%',
            height: '100%',
            gridTemplateColumns: `repeat(${safeColumns}, minmax(0, 1fr))`,
            gridAutoRows: `${CELL_HEIGHT}px`,
          }}
        >
          {knobs.map((knob) => {
            const display = knobDisplay(knob);
            return (
              <div
                key={knob.id}
                className="flex select-none flex-col items-center"
                style={{ paddingTop: KNOB_TOP }}
              >
                <button
                  type="button"
                  role="slider"
                  aria-label={knob.label}
                  aria-valuemin={knob.min}
                  aria-valuemax={knob.max}
                  aria-valuenow={knob.value}
                  aria-valuetext={display}
                  aria-disabled={knob.disabled || undefined}
                  disabled={knob.disabled}
                  title={`${knob.label}: ${display} (drag, Shift for fine, double-click to reset)`}
                  className="relative flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:cursor-not-allowed"
                  style={{
                    width: KNOB_HIT,
                    height: KNOB_HIT,
                    touchAction: 'none',
                    cursor: knob.disabled ? 'not-allowed' : 'ns-resize',
                  }}
                  onPointerDown={(event) => {
                    if (knob.disabled) return;
                    event.preventDefault();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    dragRef.current = {
                      id: knob.id,
                      pointerId: event.pointerId,
                      startY: event.clientY,
                      startNorm: valueToNorm(knob.value, knob.min, knob.max, knob.curve),
                      lastValue: knob.value,
                      knob,
                    };
                    onEditStart?.(knob.id);
                  }}
                  onPointerMove={(event) => {
                    const drag = dragRef.current;
                    if (!drag || drag.id !== knob.id || drag.pointerId !== event.pointerId) {
                      return;
                    }
                    const rangeScale = event.shiftKey ? 0.25 : 1;
                    const deltaNorm = ((drag.startY - event.clientY) / 150) * rangeScale;
                    const nextNorm = clamp(drag.startNorm + deltaNorm, 0, 1);
                    const raw = normToValue(
                      nextNorm,
                      drag.knob.min,
                      drag.knob.max,
                      drag.knob.curve,
                    );
                    const next = commitValue(drag.knob, raw);
                    if (next === drag.lastValue) return;
                    drag.lastValue = next;
                    propsRef.current.onChange(knob.id, next);
                  }}
                  onPointerUp={(event) => {
                    const drag = dragRef.current;
                    if (!drag || drag.id !== knob.id || drag.pointerId !== event.pointerId) {
                      return;
                    }
                    dragRef.current = null;
                    onEditEnd?.(knob.id);
                  }}
                  onPointerCancel={(event) => {
                    const drag = dragRef.current;
                    if (!drag || drag.id !== knob.id || drag.pointerId !== event.pointerId) {
                      return;
                    }
                    dragRef.current = null;
                    onEditEnd?.(knob.id);
                  }}
                  onLostPointerCapture={(event) => {
                    const drag = dragRef.current;
                    if (!drag || drag.id !== knob.id || drag.pointerId !== event.pointerId) {
                      return;
                    }
                    dragRef.current = null;
                    onEditEnd?.(knob.id);
                  }}
                  onDoubleClick={() => {
                    if (knob.disabled) return;
                    const next = commitValue(knob, knob.defaultValue);
                    if (next === knob.value) return;
                    onEditStart?.(knob.id);
                    onChange(knob.id, next);
                    onEditEnd?.(knob.id);
                  }}
                  onKeyDown={(event) => handleKeyDown(event, knob)}
                >
                  <span className="pointer-events-none max-w-[52px] truncate text-center font-mono text-[10px] font-semibold leading-none tabular-nums text-studio-fg">
                    {display}
                  </span>
                </button>
                <span className="mt-0.5 max-w-full truncate px-0.5 text-center text-[10px] font-medium leading-tight text-studio-muted">
                  {knob.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
