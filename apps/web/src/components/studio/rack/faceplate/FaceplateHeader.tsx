'use client';

import type { CSSProperties, ReactNode } from 'react';

interface FaceplateHeaderProps {
  label: string;
  title: string;
  signal?: readonly string[];
  meta?: ReactNode;
  accentVar: string;
}

export function FaceplateHeader({
  label,
  title,
  signal,
  meta,
  accentVar,
}: FaceplateHeaderProps) {
  const style = {
    '--rack-accent': `var(${accentVar})`,
  } as CSSProperties;
  return (
    <div
      className="rack-brushed flex items-center gap-2.5 border-b border-studio-border/60 px-3 py-2"
      style={style}
    >
      <span
        aria-hidden="true"
        className="h-7 w-[3px] shrink-0 rounded-full"
        style={{ backgroundColor: `var(${accentVar})` }}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[8px] font-semibold uppercase tracking-[0.22em] text-studio-muted">
          {label}
        </p>
        <p className="truncate text-[11px] font-semibold leading-tight text-studio-fg">
          {title}
        </p>
      </div>
      {signal && signal.length > 0 && (
        <div className="hidden min-w-0 items-center gap-1 font-mono text-[8px] uppercase tracking-[0.1em] text-studio-muted xl:flex">
          {signal.map((item, index) => (
            <span key={`${item}-${index}`} className="flex items-center gap-1">
              {index > 0 && (
                <span aria-hidden="true" className="opacity-50">
                  →
                </span>
              )}
              <span>{item}</span>
            </span>
          ))}
        </div>
      )}
      {meta && <div className="shrink-0">{meta}</div>}
    </div>
  );
}
