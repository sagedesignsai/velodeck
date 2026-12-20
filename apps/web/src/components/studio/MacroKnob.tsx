'use client';

import { useRef } from 'react';

interface MacroKnobProps {
  label: string;
  value: number; // 0..1
  color: string;
  onChange: (next: number) => void;
  onEditStart?: () => void;
  onEditEnd?: () => void;
}

export function MacroKnob({
  label,
  value,
  color,
  onChange,
  onEditStart,
  onEditEnd,
}: MacroKnobProps) {
  const dragRef = useRef<{ startY: number; startVal: number } | null>(null);
  const clamped = Math.max(0, Math.min(1, value));
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 0.75; // 270 degree sweep
  const totalArc = circumference * arcFraction;
  const filledArc = totalArc * clamped;

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
        aria-valuetext={`${Math.round(clamped * 100)}%`}
        title={`${label}: ${Math.round(clamped * 100)}% (drag or use arrow keys)`}
        className="relative flex size-14 cursor-ns-resize items-center justify-center rounded-full bg-studio-bg/70 hover:bg-studio-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = { startY: e.clientY, startVal: clamped };
          onEditStart?.();
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const deltaY = dragRef.current.startY - e.clientY;
          const next = Math.max(0, Math.min(1, dragRef.current.startVal + deltaY / 110));
          onChange(Number(next.toFixed(2)));
        }}
        onPointerUp={() => {
          dragRef.current = null;
          onEditEnd?.();
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          onEditEnd?.();
        }}
        onLostPointerCapture={() => {
          dragRef.current = null;
          onEditEnd?.();
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(Math.min(1, Number((clamped + 0.05).toFixed(2))));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(Math.max(0, Number((clamped - 0.05).toFixed(2))));
          } else if (e.key === 'Home') {
            e.preventDefault();
            onChange(0);
          } else if (e.key === 'End') {
            e.preventDefault();
            onChange(1);
          }
        }}
      >
        <svg viewBox="0 0 56 56" className="size-14 rotate-[135deg]">
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            stroke="var(--studio-border)"
            strokeWidth="4"
            strokeDasharray={`${totalArc} ${circumference}`}
            strokeLinecap="round"
          />
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="4"
            strokeDasharray={`${filledArc} ${circumference}`}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute font-mono text-[11px] font-semibold text-studio-fg">
          {Math.round(clamped * 100)}
        </span>
      </div>
      <span className="text-[11px] font-medium text-studio-muted">{label}</span>
    </div>
  );
}
