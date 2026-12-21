'use client';

import { useMemo, useState } from 'react';
import {
  IconCheck,
  IconDeviceSpeaker,
  IconMusic,
  IconPlayerPlay,
  IconSearch,
  IconWaveSine,
} from '@tabler/icons-react';
import type { SandboxTrackPreset } from '@velodeck/shared';
import { Button } from '@velodeck/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@velodeck/ui/components/dialog';
import { Input } from '@velodeck/ui/components/input';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';
import {
  SOUND_CATALOG,
  SOUND_CATEGORIES,
  type SoundCatalogPreset,
  type SoundCategory,
} from './sound-catalog';

interface SoundCatalogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  track: SandboxTrackPreset;
}

const categoryColors: Record<SoundCategory, string> = {
  'Keys & plucks': 'text-track-chords',
  Bass: 'text-track-bass',
  Leads: 'text-track-melody',
  'Pads & textures': 'text-primary',
  Drums: 'text-track-drums',
};

function isSoundCompatible(track: SandboxTrackPreset, sound: SoundCatalogPreset) {
  return track.role === 'drums' ? Boolean(sound.drumKit) : Boolean(sound.synthPatch);
}

function getPreviewNote(sound: SoundCatalogPreset) {
  if (sound.drumKit) return 36;
  if (sound.category === 'Bass') return 36;
  if (sound.category === 'Leads') return 72;
  return 60;
}

export function SoundCatalogDialog({
  open,
  onOpenChange,
  track,
}: SoundCatalogDialogProps) {
  const [category, setCategory] = useState<SoundCategory | 'All'>('All');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const previewSoundPreset = useStudioStore((state) => state.previewSoundPreset);
  const applySoundPreset = useStudioStore((state) => state.applySoundPreset);

  const compatibleSounds = useMemo(
    () => SOUND_CATALOG.filter((sound) => isSoundCompatible(track, sound)),
    [track],
  );
  const filteredSounds = compatibleSounds.filter((sound) => {
    const matchesCategory = category === 'All' || sound.category === category;
    const searchText = `${sound.name} ${sound.description} ${sound.source}`.toLowerCase();
    return matchesCategory && searchText.includes(query.trim().toLowerCase());
  });
  const selectedSound =
    filteredSounds.find((sound) => sound.id === selectedId) ?? filteredSounds[0];

  function resetBrowserState() {
    setQuery('');
    setCategory('All');
    setSelectedId(null);
  }

  function handleOpenChange(nextOpen: boolean) {
    onOpenChange(nextOpen);
    if (!nextOpen) resetBrowserState();
  }

  function handleApply() {
    if (!selectedSound) return;
    applySoundPreset(track.id, selectedSound);
    handleOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[min(760px,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-[960px] flex-col gap-0 overflow-hidden border border-studio-border bg-studio-card p-0 text-studio-fg shadow-2xl">
        <DialogHeader className="border-b border-studio-border px-5 py-4 pr-12 sm:px-7">
          <DialogTitle className="text-base font-semibold tracking-tight">
            Choose a sound
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs text-studio-muted">
            Preview a sound, then apply it to{' '}
            <span className="font-medium text-studio-fg">{track.name}</span>. Your notes and
            clips will stay as they are.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <nav
            aria-label="Sound categories"
            className="flex shrink-0 gap-1 overflow-x-auto border-b border-studio-border bg-studio-bg p-2 md:w-48 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r md:p-3"
          >
            <button
              type="button"
              onClick={() => setCategory('All')}
              aria-pressed={category === 'All'}
              className={cn(
                'shrink-0 px-3 py-2 text-left text-xs transition-colors md:w-full',
                category === 'All'
                  ? 'bg-studio-elevated text-studio-fg'
                  : 'text-studio-muted hover:bg-studio-elevated/60 hover:text-studio-fg',
              )}
            >
              All sounds
            </button>
            {SOUND_CATEGORIES.filter((item) =>
              compatibleSounds.some((sound) => sound.category === item),
            ).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                aria-pressed={category === item}
                className={cn(
                  'shrink-0 px-3 py-2 text-left text-xs transition-colors md:w-full',
                  category === item
                    ? 'bg-studio-elevated text-studio-fg'
                    : 'text-studio-muted hover:bg-studio-elevated/60 hover:text-studio-fg',
                )}
              >
                {item}
                <span className="ml-2 text-[10px] text-studio-muted">
                  {compatibleSounds.filter((sound) => sound.category === item).length}
                </span>
              </button>
            ))}
          </nav>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b border-studio-border px-4 py-3 sm:px-5">
              <IconSearch className="size-4 shrink-0 text-studio-muted" aria-hidden="true" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
                placeholder="Find a sound..."
                aria-label="Find a sound"
                className="h-8 border-studio-border bg-studio-bg text-studio-fg placeholder:text-studio-muted"
              />
              <span className="hidden whitespace-nowrap text-[10px] text-studio-muted sm:block">
                {filteredSounds.length} sounds
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5">
              {filteredSounds.length > 0 ? (
                <div className="divide-y divide-studio-border">
                  {filteredSounds.map((sound) => {
                    const isSelected = sound.id === selectedSound?.id;
                    const isCurrent =
                      track.synthPatch?.patchName === sound.synthPatch?.patchName &&
                      track.drumKit?.kitName === sound.drumKit?.kitName;
                    return (
                      <div
                        key={sound.id}
                        className={cn(
                          'group flex min-h-[74px] items-center gap-3 border-l-2 px-2 py-2.5 transition-colors sm:gap-4 sm:px-3',
                          isSelected
                            ? 'border-l-primary bg-studio-elevated/75'
                            : 'border-l-transparent hover:bg-studio-elevated/35',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(sound.id);
                            previewSoundPreset(track.id, sound, getPreviewNote(sound));
                          }}
                          aria-label={`Preview ${sound.name}`}
                          className={cn(
                            'grid size-9 shrink-0 place-items-center border border-studio-border bg-studio-bg transition-colors hover:border-primary/60 hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                            categoryColors[sound.category],
                          )}
                        >
                          {sound.drumKit ? (
                            <IconDeviceSpeaker className="size-4" aria-hidden="true" />
                          ) : sound.category === 'Bass' ? (
                            <IconWaveSine className="size-4" aria-hidden="true" />
                          ) : (
                            <IconMusic className="size-4" aria-hidden="true" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedId(sound.id)}
                          aria-pressed={isSelected}
                          className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                        >
                          <span className="flex items-center gap-2">
                            <span className="truncate text-xs font-semibold text-studio-fg">
                              {sound.name}
                            </span>
                            {isCurrent && (
                              <span className="shrink-0 border border-studio-border px-1.5 py-0.5 text-[9px] text-studio-muted">
                                On track
                              </span>
                            )}
                          </span>
                          <span className="mt-1 block truncate text-[11px] text-studio-muted">
                            {sound.description}
                          </span>
                        </button>

                        <span className="hidden w-24 shrink-0 truncate text-right text-[10px] text-studio-muted lg:block">
                          {sound.source}
                        </span>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() =>
                            previewSoundPreset(track.id, sound, getPreviewNote(sound))
                          }
                          aria-label={`Play ${sound.name}`}
                          title={`Play ${sound.name}`}
                        >
                          <IconPlayerPlay className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex min-h-48 flex-col items-center justify-center px-6 text-center">
                  <IconMusic className="size-6 text-studio-muted" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium text-studio-fg">No sounds found</p>
                  <p className="mt-1 max-w-xs text-xs text-studio-muted">
                    Try another search or choose a different category.
                  </p>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-4 border-t border-studio-border bg-studio-bg px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-studio-fg">
                  {selectedSound?.name ?? 'No sound selected'}
                </p>
                <p className="mt-0.5 text-[10px] text-studio-muted">
                  {selectedSound
                    ? `${selectedSound.category} · preview before applying`
                    : 'Choose a compatible sound'}
                </p>
              </div>
              <Button
                type="button"
                onClick={handleApply}
                disabled={!selectedSound}
                className="h-9 shrink-0 gap-2 bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                <IconCheck className="size-4" aria-hidden="true" />
                Apply sound
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
