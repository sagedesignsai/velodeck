'use client';

import Link from 'next/link';
import { Sparkles, Save, Minus, Plus, FolderKanban } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { dawMappings, type TargetDaw } from '@velodeck/shared';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@velodeck/ui/components/select';
import { useStudioStore } from '@/stores/use-studio-store';

interface StudioHeaderProps {
  onSaveProject: () => void;
  onToggleAi: () => void;
  isGuest?: boolean;
  isSaving?: boolean;
  isDirty?: boolean;
}

const DAW_OPTIONS: { value: TargetDaw; label: string }[] = [
  { value: 'fl_desktop', label: dawMappings.fl_desktop.label },
  { value: 'fl_mobile', label: dawMappings.fl_mobile.label },
  { value: 'garageband', label: dawMappings.garageband.label },
  { value: 'general_midi', label: dawMappings.general_midi.label },
];

export function StudioHeader({
  onSaveProject,
  onToggleAi,
  isGuest = true,
  isSaving = false,
  isDirty = false,
}: StudioHeaderProps) {
  const title = useStudioStore((s) => s.title);
  const targetDaw = useStudioStore((s) => s.targetDaw);
  const bpm = useStudioStore((s) => s.bpm);
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const setBpm = useStudioStore((s) => s.setBpm);
  const setTargetDaw = useStudioStore((s) => s.setTargetDaw);

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-studio-border bg-studio-card px-3">
      <div className="flex items-center gap-3 min-w-0">
        <Link href="/" className="flex items-center gap-2 shrink-0">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 64 64"
            className="size-7"
            fill="none"
            aria-hidden="true"
          >
            <rect width="64" height="64" rx="16" fill="var(--studio-bg)" />
            <rect x="1.5" y="1.5" width="61" height="61" rx="14.5" stroke="var(--studio-border)" strokeWidth="1.5" />
            <rect x="13" y="16" width="18" height="6" rx="3" fill="var(--track-drums)" />
            <rect x="17" y="25" width="24" height="6" rx="3" fill="var(--track-bass)" />
            <rect x="22" y="34" width="14" height="6" rx="3" fill="var(--track-chords)" />
            <rect x="13" y="43" width="28" height="6" rx="3" fill="var(--track-melody)" />
          </svg>
          <span className="hidden text-sm font-bold tracking-tight sm:inline">
            Velo<span className="text-primary">Deck</span>
          </span>
        </Link>

        <span className="truncate text-xs font-medium text-studio-muted">
          {title}
        </span>

        {isDirty && !isGuest && (
          <span
            role="status"
            aria-label="Unsaved changes"
            title="Unsaved changes"
            className="size-1.5 shrink-0 rounded-full bg-primary"
          />
        )}

        {isGuest && (
          <Badge variant="outline" className="hidden border-track-drums/40 text-track-drums md:inline-flex">
            Sandbox Mode
          </Badge>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Select
          value={targetDaw}
          onValueChange={(val) => {
            if (val) setTargetDaw(val as TargetDaw);
          }}
        >
          <SelectTrigger className="h-8 w-[156px] border-studio-border bg-studio-elevated text-xs">
            <SelectValue>{dawMappings[targetDaw].label}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {DAW_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value} className="text-xs">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>

        <div
          role="group"
          aria-label="Tempo"
          className="hidden items-center gap-1 rounded-md border border-studio-border bg-studio-elevated px-1.5 py-0.5 sm:flex"
        >
          <Button
            variant="ghost"
            size="icon"
            className="size-6"
            onClick={() => setBpm(bpm - 1)}
            aria-label="Decrease BPM"
            title="Decrease tempo"
          >
            <Minus className="size-3" />
          </Button>
          <span className="min-w-[54px] text-center font-mono text-xs font-semibold tabular-nums">
            {bpm} BPM
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="size-6"
            onClick={() => setBpm(bpm + 1)}
            aria-label="Increase BPM"
            title="Increase tempo"
          >
            <Plus className="size-3" />
          </Button>
        </div>

        <Badge variant="secondary" className="hidden font-mono text-xs lg:inline-flex">
          {musicalKey} {scale}
        </Badge>

        <ThemeToggle />

        <Link
          href="/projects"
          className="hidden h-8 items-center gap-1.5 rounded-md border border-studio-border bg-studio-elevated px-2.5 text-xs font-medium text-studio-fg hover:bg-studio-bg md:inline-flex"
        >
          <FolderKanban className="size-3.5 text-studio-muted" />
          <span>Projects</span>
        </Link>

        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 border-studio-border bg-studio-elevated text-xs"
          onClick={onToggleAi}
          aria-keyshortcuts="Control+J Meta+J"
          title="Toggle AI Co-Producer (Ctrl/Cmd+J)"
        >
          <Sparkles className="size-3.5 text-primary" />
          <span className="hidden sm:inline">AI Co-Producer</span>
        </Button>

        <Button
          size="sm"
          disabled={isSaving}
          className="h-8 gap-1.5 text-xs font-semibold"
          onClick={onSaveProject}
          aria-keyshortcuts="Control+S Meta+S"
          title="Save project (Ctrl/Cmd+S)"
        >
          <Save className="size-3.5" />
          <span>
            {isSaving ? 'Saving...' : isGuest ? 'Save' : isDirty ? 'Save*' : 'Saved'}
          </span>
        </Button>
      </div>
    </header>
  );
}
