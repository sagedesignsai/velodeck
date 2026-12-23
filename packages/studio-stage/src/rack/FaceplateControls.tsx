'use client';

import {
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  clamp,
  normToValue,
  quantizeToStep,
  valueToNorm,
  type KnobCurve,
} from './math';

const ARC_START = -135;
const ARC_SWEEP = 270;

function accentColor(accentVar?: string): string {
  return accentVar ? `var(${accentVar})` : 'var(--primary)';
}

function polar(cx: number, cy: number, radius: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return {
    x: cx + Math.cos(rad) * radius,
    y: cy + Math.sin(rad) * radius,
  };
}

function arcPath(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
): string {
  if (endDeg - startDeg <= 0.2) return '';
  const start = polar(cx, cy, radius, startDeg);
  const end = polar(cx, cy, radius, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function formatFallback(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2).replace(/\.?0+$/, '');
}

export interface FaceplateKnobProps {
  id?: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  format?: (value: number) => string;
  curve?: KnobCurve;
  size?: number;
  bipolar?: boolean;
  disabled?: boolean;
  accentVar?: string;
  ariaLabel?: string;
  onChange: (value: number) => void;
  onEditStart?: () => void;
  onEditEnd?: () => void;
  className?: string;
}

export function FaceplateKnob({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  format,
  curve = 'linear',
  size = 46,
  bipolar = false,
  disabled = false,
  accentVar,
  ariaLabel,
  onChange,
  onEditStart,
  onEditEnd,
  className,
}: FaceplateKnobProps) {
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startNorm: number;
  } | null>(null);
  const accent = accentColor(accentVar);
  const norm = valueToNorm(value, min, max, curve);
  const display = format ? format(value) : formatFallback(value);
  const valueEndDeg = ARC_START + norm * ARC_SWEEP;
  const valueStartDeg = bipolar
    ? ARC_START + 0.5 * ARC_SWEEP
    : ARC_START;
  const arcFrom = bipolar ? Math.min(valueStartDeg, valueEndDeg) : valueStartDeg;
  const arcTo = bipolar ? Math.max(valueStartDeg, valueEndDeg) : valueEndDeg;
  const pointerAngle = ARC_START + norm * ARC_SWEEP;
  const pointerInner = polar(24, 24, 5.5, pointerAngle);
  const pointerOuter = polar(24, 24, 15.5, pointerAngle);
  const ticks = Array.from({ length: 11 }, (_, index) => {
    const angle = ARC_START + (index / 10) * ARC_SWEEP;
    return {
      from: polar(24, 24, 21.4, angle),
      to: polar(24, 24, 22.8, angle),
    };
  });

  function commitNorm(nextNorm: number) {
    const nextValue = quantizeToStep(
      normToValue(clamp(nextNorm, 0, 1), min, max, curve),
      min,
      max,
      step,
    );
    if (nextValue !== value) onChange(nextValue);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    event.currentTarget.focus();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional for synthetic events.
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startNorm: norm,
    };
    onEditStart?.();
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const sensitivity = event.shiftKey ? 0.0015 : 0.006;
    const delta = (drag.startY - event.clientY) * sensitivity;
    commitNorm(drag.startNorm + delta);
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if capture was not set.
    }
    onEditEnd?.();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const baseStep = step && step > 0 ? step : (max - min) / 100;
    const fineFactor = event.shiftKey ? 0.1 : 1;
    let next: number | null = null;
    switch (event.key) {
      case 'ArrowUp':
      case 'ArrowRight':
        next = value + baseStep * fineFactor;
        break;
      case 'ArrowDown':
      case 'ArrowLeft':
        next = value - baseStep * fineFactor;
        break;
      case 'PageUp':
        next = value + (max - min) * 0.1;
        break;
      case 'PageDown':
        next = value - (max - min) * 0.1;
        break;
      case 'Home':
        next = min;
        break;
      case 'End':
        next = max;
        break;
      default:
        return;
    }
    event.preventDefault();
    const snapped = quantizeToStep(next, min, max, step);
    if (snapped !== value) {
      onEditStart?.();
      onChange(snapped);
      onEditEnd?.();
    }
  }

  return (
    <div
      className={[
        'flex select-none flex-col items-center gap-[3px]',
        disabled ? 'opacity-45' : '',
        className ?? '',
      ].join(' ')}
      style={{ width: size + 12 }}
      title={`${label}: ${display}`}
    >
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          viewBox="0 0 48 48"
          className="h-full w-full overflow-visible"
          aria-hidden="true"
        >
          {ticks.map((tick, index) => (
            <line
              key={index}
              x1={tick.from.x}
              y1={tick.from.y}
              x2={tick.to.x}
              y2={tick.to.y}
              stroke="var(--studio-border)"
              strokeWidth="1"
              strokeLinecap="round"
              opacity="0.85"
            />
          ))}
          <path
            d={arcPath(24, 24, 19.2, ARC_START, ARC_START + ARC_SWEEP)}
            fill="none"
            stroke="var(--studio-border)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {arcPath(24, 24, 19.2, arcFrom, arcTo) && (
            <path
              d={arcPath(24, 24, 19.2, arcFrom, arcTo)}
              fill="none"
              stroke={accent}
              strokeWidth="3"
              strokeLinecap="round"
              style={{
                filter: `drop-shadow(0 0 3px color-mix(in oklch, ${accent} 45%, transparent))`,
              }}
            />
          )}
          <circle
            cx="24"
            cy="24"
            r="14.2"
            fill="var(--studio-card)"
            stroke="var(--studio-border)"
            strokeWidth="1.2"
            style={{ filter: 'drop-shadow(0 1px 1px rgba(0, 0, 0, 0.35))' }}
          />
          <circle
            cx="24"
            cy="24"
            r="11.4"
            fill="none"
            stroke="var(--studio-fg)"
            strokeWidth="0.6"
            opacity="0.07"
          />
          <line
            x1={pointerInner.x}
            y1={pointerInner.y}
            x2={pointerOuter.x}
            y2={pointerOuter.y}
            stroke={accent}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="24" cy="24" r="1.6" fill={accent} opacity="0.8" />
        </svg>
        <div
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={ariaLabel ?? label}
          aria-orientation="vertical"
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={display}
          aria-disabled={disabled}
          className="absolute inset-0 cursor-ns-resize rounded-full outline-none before:absolute before:-inset-1.5 before:content-[''] focus-visible:ring-2 focus-visible:ring-primary/70"
          style={{ touchAction: 'none' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onLostPointerCapture={finishDrag}
          onKeyDown={handleKeyDown}
          onDoubleClick={() => {
            if (disabled || defaultValue === undefined) return;
            if (defaultValue !== value) {
              onEditStart?.();
              onChange(defaultValue);
              onEditEnd?.();
            }
          }}
        />
      </div>
      <span className="max-w-full whitespace-nowrap font-mono text-[9px] leading-none tabular-nums text-studio-fg/90">
        {display}
      </span>
      <span className="max-w-full truncate text-center text-[8px] font-semibold uppercase leading-none tracking-[0.08em] text-studio-muted">
        {label}
      </span>
    </div>
  );
}

export interface FaceplateSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  format?: (value: number) => string;
  bipolar?: boolean;
  disabled?: boolean;
  accentVar?: string;
  ariaLabel?: string;
  onChange: (value: number) => void;
  onEditStart?: () => void;
  onEditEnd?: () => void;
  className?: string;
}

/** Compact horizontal mod/amount slider with grouped edit history. */
export function FaceplateSlider({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  format,
  bipolar = false,
  disabled = false,
  accentVar,
  ariaLabel,
  onChange,
  onEditStart,
  onEditEnd,
  className,
}: FaceplateSliderProps) {
  const activeRef = useRef(false);
  const accent = accentColor(accentVar);
  const display = format ? format(value) : formatFallback(value);
  const startEdit = () => {
    if (activeRef.current) return;
    activeRef.current = true;
    onEditStart?.();
  };
  const endEdit = () => {
    if (!activeRef.current) return;
    activeRef.current = false;
    onEditEnd?.();
  };
  const clampedValue = clamp(value, min, max);
  const range = Math.max(0.0001, max - min);
  const percent = ((clampedValue - min) / range) * 100;
  const rangeStyle = bipolar
    ? {
        background: `linear-gradient(to right, var(--studio-border) 0%, var(--studio-border) 50%, ${accent} 50%, ${accent} ${Math.max(50, percent)}%, var(--studio-bg) ${Math.max(50, percent)}%)`,
      }
    : undefined;

  return (
    <label
      className={[
        'flex min-w-0 flex-col gap-1',
        disabled ? 'opacity-45' : '',
        className ?? '',
      ].join(' ')}
      title={`${label}: ${display}`}
    >
      <span className="flex items-center justify-between gap-2 text-[8px] font-semibold uppercase tracking-[0.08em] text-studio-muted">
        <span className="truncate">{label}</span>
        <span className="shrink-0 font-mono text-[9px] normal-case tracking-normal tabular-nums text-studio-fg/90">
          {display}
        </span>
      </span>
      <input
        type="range"
        aria-label={ariaLabel ?? label}
        min={min}
        max={max}
        step={step ?? (max - min) / 100}
        value={clampedValue}
        disabled={disabled}
        style={{ accentColor: accent, ...rangeStyle }}
        onPointerDown={startEdit}
        onPointerUp={endEdit}
        onPointerCancel={endEdit}
        onKeyDown={startEdit}
        onKeyUp={endEdit}
        onBlur={endEdit}
        onChange={(event) => {
          const next = quantizeToStep(
            Number(event.currentTarget.value),
            min,
            max,
            step,
          );
          if (next !== value) onChange(next);
        }}
        onDoubleClick={() => {
          if (disabled || defaultValue === undefined) return;
          if (defaultValue !== value) {
            onEditStart?.();
            onChange(defaultValue);
            onEditEnd?.();
          }
        }}
        className="h-11 w-full cursor-ew-resize rounded-full lg:h-5"
      />
    </label>
  );
}

export interface FaceplateFaderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  format?: (value: number) => string;
  curve?: KnobCurve;
  disabled?: boolean;
  accentVar?: string;
  ariaLabel?: string;
  height?: number;
  onChange: (value: number) => void;
  onEditStart?: () => void;
  onEditEnd?: () => void;
  className?: string;
}

/** Vertical hardware-style fader used for envelope and performance controls. */
export function FaceplateFader({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  format,
  curve = 'linear',
  disabled = false,
  accentVar,
  ariaLabel,
  height = 74,
  onChange,
  onEditStart,
  onEditEnd,
  className,
}: FaceplateFaderProps) {
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startNorm: number;
  } | null>(null);
  const accent = accentColor(accentVar);
  const display = format ? format(value) : formatFallback(value);
  const norm = valueToNorm(value, min, max, curve);
  const thumbBottom = Math.max(0, Math.min(height - 8, norm * (height - 8)));

  function commitNorm(nextNorm: number) {
    const nextValue = quantizeToStep(
      normToValue(clamp(nextNorm, 0, 1), min, max, curve),
      min,
      max,
      step,
    );
    if (nextValue !== value) onChange(nextValue);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    event.currentTarget.focus();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional for synthetic events.
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startNorm: norm,
    };
    onEditStart?.();
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = (drag.startY - event.clientY) / Math.max(1, height);
    commitNorm(drag.startNorm + delta);
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if capture was not set.
    }
    onEditEnd?.();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const baseStep = step && step > 0 ? step : (max - min) / 100;
    const fine = event.shiftKey ? 0.1 : 1;
    let next: number | null = null;
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
      next = value + baseStep * fine;
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
      next = value - baseStep * fine;
    } else if (event.key === 'PageUp') {
      next = value + (max - min) * 0.1;
    } else if (event.key === 'PageDown') {
      next = value - (max - min) * 0.1;
    } else if (event.key === 'Home') {
      next = min;
    } else if (event.key === 'End') {
      next = max;
    }
    if (next === null) return;
    event.preventDefault();
    const snapped = quantizeToStep(next, min, max, step);
    if (snapped !== value) {
      onEditStart?.();
      onChange(snapped);
      onEditEnd?.();
    }
  }

  return (
    <div
      className={[
        'flex select-none flex-col items-center gap-1',
        disabled ? 'opacity-45' : '',
        className ?? '',
      ].join(' ')}
      title={`${label}: ${display}`}
    >
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={ariaLabel ?? label}
        aria-orientation="vertical"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={display}
        aria-disabled={disabled}
        className="relative w-7 cursor-ns-resize rounded-md border border-studio-border bg-studio-bg/70 outline-none before:absolute before:inset-x-[-8px] before:inset-y-0 before:content-[''] focus-visible:ring-2 focus-visible:ring-primary/70"
        style={{ height, touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onLostPointerCapture={finishDrag}
        onKeyDown={handleKeyDown}
        onDoubleClick={() => {
          if (disabled || defaultValue === undefined) return;
          if (defaultValue !== value) {
            onEditStart?.();
            onChange(defaultValue);
            onEditEnd?.();
          }
        }}
      >
        <span
          aria-hidden="true"
          className="absolute inset-x-[11px] top-1 bottom-1 rounded-full bg-studio-border/70"
        />
        <span
          aria-hidden="true"
          className="absolute inset-x-[11px] bottom-1 rounded-full"
          style={{
            height: Math.max(0, thumbBottom),
            backgroundColor: `color-mix(in oklch, ${accent} 62%, transparent)`,
          }}
        />
        <span
          aria-hidden="true"
          className="absolute left-1 right-1 h-2 rounded-sm border border-studio-border bg-studio-card shadow-sm"
          style={{
            bottom: thumbBottom,
            boxShadow: `inset 0 0 0 1px color-mix(in oklch, ${accent} 28%, transparent)`,
          }}
        />
      </div>
      <span className="font-mono text-[8px] leading-none tabular-nums text-studio-fg/90">
        {display}
      </span>
      <span className="max-w-[48px] truncate text-center text-[7px] font-semibold uppercase leading-none tracking-[0.08em] text-studio-muted">
        {label}
      </span>
    </div>
  );
}

export interface FaceplateSelectOption<T extends string> {
  value: T;
  label: string;
}

export interface FaceplateSelectProps<T extends string> {
  label?: string;
  options: readonly FaceplateSelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accentVar?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

export function FaceplateSelect<T extends string>({
  label,
  options,
  value,
  onChange,
  accentVar,
  ariaLabel,
  disabled = false,
  className,
}: FaceplateSelectProps<T>) {
  const accent = accentColor(accentVar);
  return (
    <label className={['flex min-w-0 flex-col gap-1', className ?? ''].join(' ')}>
      {label && (
        <span className="text-[8px] font-semibold uppercase tracking-[0.08em] text-studio-muted">
          {label}
        </span>
      )}
      <select
        aria-label={ariaLabel ?? label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.value as T)}
        className="min-h-11 w-full min-w-0 rounded-md border border-studio-border bg-studio-bg/70 px-1.5 text-[10px] font-medium text-studio-fg outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:opacity-45 lg:min-h-7"
        style={{ borderColor: `color-mix(in oklch, ${accent} 22%, var(--studio-border))` }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export interface FaceplateSegmentedOption<T extends string> {
  value: T;
  label: string;
  title?: string;
}

export interface FaceplateSegmentedProps<T extends string> {
  options: readonly FaceplateSegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accentVar?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}

export function FaceplateSegmented<T extends string>({
  options,
  value,
  onChange,
  accentVar,
  ariaLabel,
  className,
  disabled = false,
}: FaceplateSegmentedProps<T>) {
  const accent = accentColor(accentVar);
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={[
        'flex items-center gap-0.5 rounded-md border border-studio-border bg-studio-bg/60 p-0.5',
        className ?? '',
      ].join(' ')}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            title={option.title ?? option.label}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={[
              'min-h-11 flex-1 truncate rounded px-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:opacity-40 lg:min-h-7',
              active
                ? 'text-studio-fg'
                : 'text-studio-muted hover:text-studio-fg',
            ].join(' ')}
            style={
              active
                ? {
                    backgroundColor: `color-mix(in oklch, ${accent} 16%, transparent)`,
                    boxShadow: `inset 0 0 0 1px color-mix(in oklch, ${accent} 34%, transparent)`,
                  }
                : undefined
            }
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export interface FaceplateToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  accentVar?: string;
  title?: string;
  disabled?: boolean;
  className?: string;
}

export function FaceplateToggle({
  label,
  checked,
  onChange,
  accentVar,
  title,
  disabled = false,
  className,
}: FaceplateToggleProps) {
  const accent = accentColor(accentVar);
  return (
    <button
      type="button"
      aria-pressed={checked}
      title={title ?? label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        'inline-flex min-h-11 items-center gap-1.5 rounded-md border px-2 text-[9px] font-semibold uppercase tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:opacity-40 lg:min-h-7',
        checked
          ? 'text-studio-fg'
          : 'border-studio-border bg-studio-bg/60 text-studio-muted hover:text-studio-fg',
        className ?? '',
      ].join(' ')}
      style={
        checked
          ? {
              borderColor: `color-mix(in oklch, ${accent} 38%, transparent)`,
              backgroundColor: `color-mix(in oklch, ${accent} 12%, transparent)`,
            }
          : undefined
      }
    >
      <span
        aria-hidden="true"
        className="inline-block size-1.5 rounded-full"
        style={{
          backgroundColor: checked ? accent : 'var(--studio-border)',
          boxShadow: checked
            ? `0 0 5px color-mix(in oklch, ${accent} 65%, transparent)`
            : undefined,
        }}
      />
      {label}
    </button>
  );
}

export interface FaceplateSectionProps {
  title: string;
  kicker?: string;
  meta?: ReactNode;
  accentVar?: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

export function FaceplateSection({
  title,
  kicker,
  meta,
  accentVar,
  children,
  className,
  bodyClassName,
}: FaceplateSectionProps) {
  const accent = accentColor(accentVar);
  return (
    <section
      className={[
        'flex flex-col gap-2 border-b border-studio-border/55 px-3 py-3 last:border-b-0',
        className ?? '',
      ].join(' ')}
    >
      <div className="flex min-h-6 items-center gap-2 border-b border-studio-border/35 pb-1.5">
        <span
          aria-hidden="true"
          className="h-3 w-[2px] shrink-0 rounded-full"
          style={{ backgroundColor: accent }}
        />
        <h3 className="min-w-0 truncate text-[9px] font-semibold uppercase tracking-[0.16em] text-studio-muted">
          {kicker && (
            <span className="mr-1.5 text-studio-fg/80">{kicker}</span>
          )}
          {title}
        </h3>
        {meta && (
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {meta}
          </div>
        )}
      </div>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export interface FaceplateButtonProps {
  children: ReactNode;
  onClick?: () => void;
  active?: boolean;
  accentVar?: string;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  ariaPressed?: boolean;
  className?: string;
  type?: 'button' | 'submit';
}

/** Compact hardware-style push button used across faceplates. */
export function FaceplateButton({
  children,
  onClick,
  active = false,
  accentVar,
  disabled = false,
  title,
  ariaLabel,
  ariaPressed,
  className,
  type = 'button',
}: FaceplateButtonProps) {
  const accent = accentColor(accentVar);
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      className={[
        'inline-flex min-h-11 items-center justify-center gap-1 rounded-md border px-2 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:opacity-35 lg:min-h-7',
        active
          ? 'text-studio-fg'
          : 'border-studio-border bg-studio-bg/60 text-studio-muted hover:border-studio-border hover:bg-studio-elevated/70 hover:text-studio-fg',
        className ?? '',
      ].join(' ')}
      style={
        active
          ? {
              borderColor: `color-mix(in oklch, ${accent} 45%, transparent)`,
              backgroundColor: `color-mix(in oklch, ${accent} 14%, transparent)`,
            }
          : undefined
      }
    >
      {children}
    </button>
  );
}
