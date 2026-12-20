'use client';

import { Lightbulb, LayoutGrid, Piano, Package, type LucideIcon } from 'lucide-react';
import { Button } from '@velodeck/ui/components/button';
import { cn } from '@velodeck/ui/lib/utils';

export type StudioLens = 'vibe' | 'arrange' | 'shape' | 'deliver';

interface LensSpec {
  id: StudioLens;
  label: string;
  icon: LucideIcon;
  hint: string;
}

const LENSES: readonly LensSpec[] = [
  {
    id: 'vibe',
    label: 'Vibe',
    icon: Lightbulb,
    hint: 'Set the direction and mood',
  },
  {
    id: 'arrange',
    label: 'Arrange',
    icon: LayoutGrid,
    hint: 'Shape sections and clips',
  },
  {
    id: 'shape',
    label: 'Shape',
    icon: Piano,
    hint: 'Edit notes and drum pads',
  },
  {
    id: 'deliver',
    label: 'Deliver',
    icon: Package,
    hint: 'Prepare DAW-ready stems',
  },
];

interface StageLensBarProps {
  activeLens: StudioLens;
  onSelectLens: (lens: StudioLens) => void;
}

export function StageLensBar({ activeLens, onSelectLens }: StageLensBarProps) {
  const active = LENSES.find((lens) => lens.id === activeLens) ?? LENSES[1]!;

  return (
    <nav
      aria-label="Studio lenses"
      className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-studio-border bg-studio-card px-2 sm:px-3"
    >
      <div className="flex items-center gap-1" role="group" aria-label="Studio lenses">
        {LENSES.map((lens, index) => {
          const Icon = lens.icon;
          const isActive = lens.id === activeLens;
          return (
            <Button
              key={lens.id}
              type="button"
              size="xs"
              variant={isActive ? 'secondary' : 'ghost'}
              aria-pressed={isActive}
              aria-keyshortcuts={`Alt+${index + 1}`}
              title={`${lens.hint} (Alt+${index + 1})`}
              onClick={() => onSelectLens(lens.id)}
              className={cn(
                'h-7 gap-1.5 px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                isActive
                  ? 'bg-studio-elevated text-studio-fg ring-1 ring-inset ring-studio-border hover:bg-studio-elevated'
                  : 'text-studio-muted hover:bg-studio-elevated/60 hover:text-studio-fg',
              )}
            >
              <Icon
                className={cn(
                  'size-3.5 shrink-0',
                  isActive ? 'text-primary' : 'text-studio-muted',
                )}
                aria-hidden="true"
              />
              <span>{lens.label}</span>
            </Button>
          );
        })}
      </div>

      <span className="hidden truncate text-[10px] font-medium uppercase tracking-[0.12em] text-studio-muted sm:block">
        {active.hint}
      </span>
    </nav>
  );
}
