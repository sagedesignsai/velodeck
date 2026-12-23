'use client';

import { Lightbulb, LayoutGrid, Piano, Package, type LucideIcon } from 'lucide-react';

export type StudioLens = 'vibe' | 'arrange' | 'shape' | 'deliver';

export interface StudioLensSpec {
  id: StudioLens;
  label: string;
  icon: LucideIcon;
  hint: string;
}

export const STUDIO_LENSES: readonly StudioLensSpec[] = [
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
    label: 'Export',
    icon: Package,
    hint: 'Save, export, and hand off',
  },
];
