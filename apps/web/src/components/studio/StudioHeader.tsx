'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  FolderKanban,
  MoreHorizontal,
  Pencil,
  Save,
  Sliders,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { getScaleLabel } from '@velodeck/shared';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import { Input } from '@velodeck/ui/components/input';
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@velodeck/ui/components/popover';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@velodeck/ui/components/select';
import { Slider } from '@velodeck/ui/components/slider';
import { cn } from '@velodeck/ui/lib/utils';
import {
  STUDIO_MAX_TITLE_LENGTH,
  STUDIO_MUSICAL_KEYS,
  STUDIO_SCALE_OPTIONS,
} from '@/lib/session-options';
import { useStudioStore } from '@/stores/use-studio-store';
import { TempoControl } from './TempoControl';
import { STUDIO_LENSES, type StudioLens } from './StageLensBar';

interface StudioHeaderProps {
  activeLens: StudioLens;
  onSelectLens: (lens: StudioLens) => void;
  onSaveProject: () => void;
  onToggleAi: () => void;
  onOpenRack?: () => void;
  isGuest?: boolean;
  isSaving?: boolean;
  isDirty?: boolean;
}

function EditableProjectTitle() {
  const title = useStudioStore((s) => s.title);
  const setTitle = useStudioStore((s) => s.setTitle);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editing) setDraft(title);
  }, [editing, title]);

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  function commit() {
    const next = draft.trim() || 'Untitled Session';
    setTitle(next);
    setDraft(next);
    setEditing(false);
  }

  function cancel() {
    setDraft(title);
    setEditing(false);
  }

  if (editing) {
    return (
      <Input
        ref={inputRef}
        value={draft}
        maxLength={STUDIO_MAX_TITLE_LENGTH}
        aria-label="Project title"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            cancel();
          }
        }}
        className="h-8 w-full min-w-0 border-studio-border bg-studio-bg px-1.5 text-xs font-semibold text-studio-fg shadow-none"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      title="Rename project"
      aria-label={`Rename project: ${title}`}
      className="group flex h-8 w-full min-w-0 items-center gap-1 rounded-md px-1 text-left transition-colors hover:bg-studio-elevated/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
    >
      <span className="truncate text-xs font-semibold text-studio-fg">{title}</span>
      <Pencil
        aria-hidden="true"
        className="size-3 shrink-0 text-studio-muted opacity-40 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100"
      />
    </button>
  );
}

function KeyScaleFields() {
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const isScaleLocked = useStudioStore((s) => s.isScaleLocked);
  const setMusicalKey = useStudioStore((s) => s.setMusicalKey);
  const setScale = useStudioStore((s) => s.setScale);

  return (
    <div className="grid grid-cols-2 gap-2">
      <div>
        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
          Key
        </span>
        <Select
          value={musicalKey}
          onValueChange={(value) => {
            if (value) setMusicalKey(value);
          }}
        >
          <SelectTrigger
            aria-label="Session key"
            className="h-8 w-full border-studio-border bg-studio-bg text-xs"
          >
            <SelectValue>{musicalKey}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {STUDIO_MUSICAL_KEYS.map((key) => (
                <SelectItem key={key} value={key} className="text-xs">
                  {key}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      <div>
        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
          Scale
        </span>
        <Select
          value={scale}
          onValueChange={(value) => {
            if (value) setScale(value);
          }}
        >
          <SelectTrigger
            aria-label="Session scale"
            className="h-8 w-full border-studio-border bg-studio-bg text-xs"
          >
            <SelectValue>{getScaleLabel(scale)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {STUDIO_SCALE_OPTIONS.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                  className="text-xs"
                >
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      <p className="col-span-2 text-[10px] leading-relaxed text-studio-muted">
        Scale Lock stays {isScaleLocked ? 'on' : 'off'} when you change the key or
        scale.
      </p>
    </div>
  );
}

function SessionKeyScalePopover({ triggerClassName }: { triggerClassName?: string }) {
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="secondary"
            size="sm"
            className={cn(
              'h-8 gap-1.5 px-2 font-mono text-xs lg:inline-flex',
              triggerClassName,
            )}
            title="Change the session key and scale"
            aria-label={`Session key and scale: ${musicalKey} ${getScaleLabel(scale)}`}
          >
            {musicalKey} {getScaleLabel(scale)}
          </Button>
        }
      />
      <PopoverContent
        align="end"
        className="w-72 border border-studio-border bg-studio-card p-3 text-studio-fg"
      >
        <PopoverHeader>
          <PopoverTitle className="text-sm font-semibold text-studio-fg">
            Session key &amp; scale
          </PopoverTitle>
        </PopoverHeader>
        <KeyScaleFields />
      </PopoverContent>
    </Popover>
  );
}

function StudioMenu({
  onOpenRack,
  onClose,
}: {
  onOpenRack?: () => void;
  onClose: () => void;
}) {
  const masterVolume = useStudioStore((s) => s.masterVolume);
  const setMasterVolume = useStudioStore((s) => s.setMasterVolume);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
          Session
        </span>
        <TempoControl className="w-full justify-between" />
        <KeyScaleFields />
      </div>

      <div className="flex flex-col gap-2 border-t border-studio-border pt-3">
        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
          <Volume2 className="size-3.5" aria-hidden="true" />
          Master volume
        </div>
        <Slider
          value={[Math.round(masterVolume * 100)]}
          max={100}
          aria-label="Master Volume"
          onValueChange={(vals) => {
            const v = Array.isArray(vals) ? vals[0] : vals;
            if (typeof v === 'number') setMasterVolume(v / 100);
          }}
        />
      </div>

      {onOpenRack && (
        <Button
          variant="outline"
          size="sm"
          className="h-9 justify-start gap-2 border-studio-border bg-studio-elevated text-xs text-studio-fg"
          onClick={() => {
            onClose();
            onOpenRack();
          }}
        >
          <Sliders className="size-3.5 text-studio-muted" aria-hidden="true" />
          Studio rack
        </Button>
      )}

      <div className="flex items-center justify-between border-t border-studio-border pt-2">
        <span className="text-[11px] text-studio-muted">Theme</span>
        <ThemeToggle />
      </div>

      <Link
        href="/projects"
        onClick={onClose}
        className="flex h-9 items-center gap-2 rounded-md border border-studio-border bg-studio-elevated px-2.5 text-xs font-medium text-studio-fg transition-colors hover:bg-studio-bg"
      >
        <FolderKanban className="size-3.5 text-studio-muted" aria-hidden="true" />
        Project library
      </Link>
    </div>
  );
}

export function StudioHeader({
  activeLens,
  onSelectLens,
  onSaveProject,
  onToggleAi,
  onOpenRack,
  isGuest = true,
  isSaving = false,
  isDirty = false,
}: StudioHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="shrink-0 border-b border-studio-border bg-studio-card pt-[env(safe-area-inset-top)]">
      <div className="flex h-12 items-center gap-1.5 px-2 sm:h-11 sm:gap-2 sm:px-3">
        <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-1.5">
          <Link
            href="/projects"
            aria-label="Projects"
            title="Projects"
            className="grid size-9 shrink-0 place-items-center rounded-md text-studio-muted transition-colors hover:bg-studio-elevated hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 sm:size-8"
          >
            <FolderKanban className="size-4" aria-hidden="true" />
          </Link>

          <div className="min-w-0 max-w-[110px] flex-1 sm:max-w-[210px] xl:max-w-[240px]">
            <EditableProjectTitle />
          </div>

          {isDirty && !isGuest && (
            <span
              role="status"
              aria-label="Unsaved changes"
              title="Unsaved changes"
              className="size-1.5 shrink-0 rounded-full bg-primary"
            />
          )}

          {isGuest && (
            <Badge
              variant="outline"
              className="hidden shrink-0 border-track-drums/40 text-track-drums md:inline-flex"
            >
              Sandbox
            </Badge>
          )}
        </div>

        <div
          role="group"
          aria-label="Studio lenses"
          className="flex shrink-0 items-center gap-0.5 rounded-md border border-studio-border bg-studio-bg p-0.5"
        >
          {STUDIO_LENSES.map((lens, index) => {
            const Icon = lens.icon;
            const isActive = lens.id === activeLens;
            return (
              <button
                key={lens.id}
                type="button"
                aria-pressed={isActive}
                aria-keyshortcuts={`Alt+${index + 1}`}
                title={`${lens.hint} (Alt+${index + 1})`}
                onClick={() => onSelectLens(lens.id)}
                className={cn(
                  'flex h-8 w-8 items-center justify-center gap-1.5 rounded px-0 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 sm:w-9 xl:w-auto xl:px-2',
                  isActive
                    ? 'bg-studio-elevated text-studio-fg shadow-sm ring-1 ring-inset ring-studio-border'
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
                <span className="hidden xl:inline">{lens.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <TempoControl className="hidden lg:inline-flex" />
          <SessionKeyScalePopover triggerClassName="hidden lg:inline-flex" />

          <div className="hidden lg:inline-flex">
            <ThemeToggle />
          </div>

          <Button
            size="sm"
            variant="outline"
            className="hidden h-8 gap-1.5 border-studio-border bg-studio-elevated px-2.5 text-xs sm:inline-flex"
            onClick={onToggleAi}
            aria-keyshortcuts="Control+J Meta+J"
            title="Toggle AI Co-Producer (Ctrl/Cmd+J)"
          >
            <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
            <span className="hidden xl:inline">AI Co-Producer</span>
            <span className="sr-only xl:hidden">AI Co-Producer</span>
          </Button>

          <Button
            size="sm"
            disabled={isSaving}
            variant={isDirty || isGuest ? 'default' : 'outline'}
            className={cn(
              'h-9 w-9 px-0 text-xs font-semibold sm:h-8 sm:w-auto sm:px-2.5',
              !isDirty && !isGuest && 'border-studio-border bg-studio-elevated text-studio-fg',
            )}
            onClick={onSaveProject}
            aria-keyshortcuts="Control+S Meta+S"
            aria-label={
              isSaving
                ? 'Saving project'
                : isGuest
                  ? 'Save project'
                  : isDirty
                    ? 'Save project with changes'
                    : 'Project saved'
            }
            title={
              isSaving
                ? 'Saving project...'
                : isGuest
                  ? 'Save project (Ctrl/Cmd+S)'
                  : isDirty
                    ? 'Save changes (Ctrl/Cmd+S)'
                    : 'Saved (Ctrl/Cmd+S)'
            }
          >
            <Save className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">
              {isSaving ? 'Saving...' : isGuest ? 'Save' : isDirty ? 'Save' : 'Saved'}
            </span>
          </Button>

          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9 text-studio-muted hover:text-studio-fg sm:size-8 lg:hidden"
                  aria-label="Studio menu"
                  title="Studio menu"
                >
                  <MoreHorizontal className="size-4" aria-hidden="true" />
                </Button>
              }
            />
            <PopoverContent
              align="end"
              className="w-72 border border-studio-border bg-studio-card p-3 text-studio-fg"
            >
              <StudioMenu
                onOpenRack={onOpenRack}
                onClose={() => setMenuOpen(false)}
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </header>
  );
}
