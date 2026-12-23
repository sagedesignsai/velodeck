'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  IconCheck,
  IconDeviceSpeaker,
  IconGuitarPick,
  IconPiano,
  IconPlayerPlay,
  IconSearch,
  IconUpload,
  IconWaveSine,
} from '@tabler/icons-react';
import {
  BUILT_IN_SAMPLES,
  SOUND_ENGINES,
  getCustomPatchSound,
  type SampleAsset,
  type SandboxTrackPreset,
  type SoundEngineId,
  type StudioPatch,
} from '@velodeck/shared';
import { Button } from '@velodeck/ui/components/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@velodeck/ui/components/dialog';
import { Input } from '@velodeck/ui/components/input';
import { cn } from '@velodeck/ui/lib/utils';
import { getAuthHeaders } from '@/lib/auth-client';
import { useStudioStore } from '@/stores/use-studio-store';
import { SampleUploadDialog } from './SampleUploadDialog';
import {
  SOUND_ENGINE_PRESETS,
  isEnginePresetCompatible,
  samplerPresetFromAsset,
  type SoundCatalogPreset,
} from './sound-catalog';
import {
  beginSoundDrag,
  endSoundDrag,
} from './sound-drag';

interface SoundCatalogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  track: SandboxTrackPreset;
}

const ENGINE_ICONS = {
  piano: IconPiano,
  drums: IconDeviceSpeaker,
  pluck: IconGuitarPick,
  synth: IconWaveSine,
} as const;

function initialEngine(track: SandboxTrackPreset): SoundEngineId {
  const patch =
    track.samplerPatch?.soundEngineId ??
    track.drumKit?.soundEngineId ??
    track.synthPatch?.soundEngineId;
  if (patch && SOUND_ENGINES.some((engine) => engine.id === patch)) return patch;
  return track.role === 'drums'
    ? 'drums_percussion'
    : track.role === 'melody'
      ? 'plucks'
      : track.samplerPatch
        ? 'piano_keys'
        : 'synth';
}

function getPreviewNote(sound: SoundCatalogPreset) {
  return sound.previewNote;
}

function customPatchToCatalogPreset(patch: StudioPatch): SoundCatalogPreset {
  return {
    id: patch.id,
    engineId: patch.engineId,
    name: patch.name,
    description: 'Project patch saved from the rack.',
    tags: ['custom', 'project patch'],
    role: patch.role ?? (patch.engineId === 'drums_percussion' ? 'drums' : 'melody'),
    previewNote: patch.engineId === 'drums_percussion' ? 36 : 60,
    source: 'Project patch',
    ...getCustomPatchSound(patch),
  };
}

export function SoundCatalogDialog({
  open,
  onOpenChange,
  track,
}: SoundCatalogDialogProps) {
  const [engineId, setEngineId] = useState<SoundEngineId>(() => initialEngine(track));
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uploadedPresets, setUploadedPresets] = useState<SoundCatalogPreset[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const previewSoundPreset = useStudioStore((state) => state.previewSoundPreset);
  const applySoundPreset = useStudioStore((state) => state.applySoundPreset);
  const customPatches = useStudioStore((state) => state.customPatches);
  const engine = SOUND_ENGINES.find((item) => item.id === engineId) ?? SOUND_ENGINES[0]!;

  useEffect(() => {
    if (!open) return;
    setEngineId(initialEngine(track));
    let cancelled = false;
    const builtInIds = new Set(BUILT_IN_SAMPLES.map((sample) => sample.asset.id));
    void (async () => {
      try {
        const response = await fetch('/api/samples', {
          headers: { ...getAuthHeaders() },
        });
        if (!response.ok) return;
        const data = (await response.json()) as { samples?: SampleAsset[] };
        if (cancelled || !data.samples) return;
        setUploadedPresets(
          data.samples
            .filter((sample) => !builtInIds.has(sample.id))
            .map((sample) => samplerPresetFromAsset(sample, initialEngine(track))),
        );
      } catch {
        // Built-in engines remain available when the sample list cannot be fetched.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, track]);

  const availableEngines = useMemo(
    () => SOUND_ENGINES.filter((item) => item.compatibleRoles.includes(track.role)),
    [track.role],
  );
  const customPresets = useMemo(
    () => customPatches.map(customPatchToCatalogPreset),
    [customPatches],
  );
  const allPresets = useMemo(
    () => [...customPresets, ...SOUND_ENGINE_PRESETS, ...uploadedPresets],
    [customPresets, uploadedPresets],
  );
  const presets = useMemo(() => {
    const list = allPresets.filter(
      (item) => item.engineId === engineId && isEnginePresetCompatible(track.role, item),
    );
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return list;
    return list.filter((item) =>
      `${item.name} ${item.description} ${item.tags.join(' ')} ${item.source}`
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [allPresets, engineId, query, track.role]);
  const selectedSound = presets.find((item) => item.id === selectedId) ?? presets[0];

  function handleOpenChange(nextOpen: boolean) {
    onOpenChange(nextOpen);
    if (!nextOpen) {
      setQuery('');
      setSelectedId(null);
    }
  }

  function handleApply() {
    if (!selectedSound) return;
    applySoundPreset(track.id, selectedSound);
    handleOpenChange(false);
  }

  function handleUploaded(preset: SoundCatalogPreset) {
    setUploadedPresets((current) => [
      preset,
      ...current.filter((item) => item.id !== preset.id),
    ]);
    setEngineId(preset.engineId);
    setSelectedId(preset.id);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange} modal={false}>
      <DialogContent
        showOverlay={false}
        className="border-0 border-studio-border bg-studio-card text-studio-fg shadow-2xl sm:top-4 sm:bottom-4 sm:left-[calc(210px+1rem)] sm:right-4 sm:h-auto sm:max-h-none sm:w-auto sm:max-w-none sm:translate-x-0 sm:translate-y-0 sm:border sm:rounded-lg"
      >
        <DialogHeader className="border-studio-border">
          <DialogTitle className="text-base font-semibold tracking-tight">
            Choose an instrument
          </DialogTitle>
          <DialogDescription className="text-xs text-studio-muted">
            Pick an engine, then choose a preset. Notes and arrangement clips on{' '}
            <span className="font-medium text-studio-fg">{track.name}</span> stay intact.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="flex min-h-0 flex-1 flex-col overflow-hidden p-0 sm:p-0 md:flex-row">
          <nav
            aria-label="Sound engines"
            className="flex shrink-0 gap-1 overflow-x-auto border-b border-studio-border bg-studio-bg p-2 md:w-56 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r md:p-3"
          >
            <p className="hidden px-2 pb-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-studio-muted md:block">
              Engines
            </p>
            {availableEngines.map((item) => {
              const Icon = ENGINE_ICONS[item.icon];
              const count = allPresets.filter(
                (preset) =>
                  preset.engineId === item.id &&
                  isEnginePresetCompatible(track.role, preset),
              ).length;
              const active = item.id === engineId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setEngineId(item.id);
                    setSelectedId(null);
                  }}
                  aria-pressed={active}
                  className={cn(
                    'flex min-w-[150px] shrink-0 items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors md:w-full',
                    active
                      ? 'border-primary/40 bg-studio-elevated text-studio-fg'
                      : 'border-transparent text-studio-muted hover:border-studio-border hover:bg-studio-elevated/60 hover:text-studio-fg',
                  )}
                >
                  <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">{item.name}</span>
                    <span className="mt-0.5 block truncate text-[9px]">{item.tagline}</span>
                  </span>
                  <span className="rounded bg-studio-bg px-1.5 py-0.5 text-[9px]">{count}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="mt-1 flex shrink-0 items-center gap-1.5 border border-dashed border-studio-border px-3 py-2 text-left text-xs text-studio-muted transition-colors hover:border-primary/60 hover:text-studio-fg md:mt-2 md:w-full"
            >
              <IconUpload className="size-3.5" aria-hidden="true" />
              Upload sample
            </button>
          </nav>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-3 border-b border-studio-border px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-primary">
                  {engine.core} engine
                </p>
                <h2 className="truncate text-sm font-semibold text-studio-fg">{engine.name}</h2>
              </div>
              <IconSearch className="size-4 shrink-0 text-studio-muted" aria-hidden="true" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
                placeholder="Find a preset..."
                aria-label="Find a preset"
                className="h-8 max-w-[230px] border-studio-border bg-studio-bg text-studio-fg placeholder:text-studio-muted"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5">
              <p className="mb-2 text-[10px] text-studio-muted">{engine.description}</p>
              {presets.length > 0 ? (
                <div className="divide-y divide-studio-border">
                  {presets.map((sound) => {
                    const isSelected = sound.id === selectedSound?.id;
                    const isCurrent =
                      track.synthPatch?.presetId === sound.id ||
                      track.samplerPatch?.presetId === sound.id ||
                      track.drumKit?.presetId === sound.id ||
                      (track.synthPatch?.patchName === sound.synthPatch?.patchName &&
                        track.samplerPatch?.patchName === sound.samplerPatch?.patchName &&
                        track.drumKit?.kitName === sound.drumKit?.kitName);
                    return (
                      <div
                        key={sound.id}
                        draggable
                        onDragStart={(event) => beginSoundDrag(event, sound)}
                        onDragEnd={endSoundDrag}
                        className={cn(
                          'group flex min-h-[70px] cursor-grab items-center gap-3 border-l-2 px-2 py-2.5 transition-colors active:cursor-grabbing sm:gap-4 sm:px-3',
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
                          className="grid size-9 shrink-0 place-items-center border border-studio-border bg-studio-bg text-primary transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                        >
                          {sound.drumKit || sound.engineId === 'drums_percussion' ? (
                            <IconDeviceSpeaker className="size-4" aria-hidden="true" />
                          ) : sound.engineId === 'plucks' ? (
                            <IconGuitarPick className="size-4" aria-hidden="true" />
                          ) : sound.engineId === 'piano_keys' ? (
                            <IconPiano className="size-4" aria-hidden="true" />
                          ) : (
                            <IconWaveSine className="size-4" aria-hidden="true" />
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
                            {sound.source === 'Project patch' && (
                              <span className="shrink-0 rounded-sm border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.08em] text-primary">
                                Custom
                              </span>
                            )}
                            {isCurrent && (
                              <span className="shrink-0 border border-studio-border px-1.5 py-0.5 text-[9px] text-studio-muted">
                                On track
                              </span>
                            )}
                          </span>
                          <span className="mt-1 block truncate text-[11px] text-studio-muted">
                            {sound.description}
                          </span>
                          <span className="mt-1 block truncate text-[9px] text-studio-muted/80">
                            {sound.tags.slice(0, 4).join(' · ')}
                          </span>
                        </button>
                        <span className="hidden w-28 shrink-0 truncate text-right text-[10px] text-studio-muted lg:block">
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
                  <IconSearch className="size-6 text-studio-muted" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium text-studio-fg">No presets found</p>
                  <p className="mt-1 max-w-xs text-xs text-studio-muted">
                    Try another search or choose a different engine.
                  </p>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-4 border-t border-studio-border bg-studio-bg px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-studio-fg">
                  {selectedSound?.name ?? 'No preset selected'}
                </p>
                <p className="mt-0.5 text-[10px] text-studio-muted">
                  {selectedSound
                    ? `${engine.name} · drag onto a track or preview first`
                    : 'Choose a compatible preset'}
                </p>
              </div>
              <Button
                type="button"
                onClick={handleApply}
                disabled={!selectedSound}
                className="h-9 shrink-0 gap-2 bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                <IconCheck className="size-4" aria-hidden="true" />
                Apply preset
              </Button>
            </div>
          </div>
        </DialogBody>
      </DialogContent>
      <SampleUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={(preset) => handleUploaded(preset)}
      />
    </Dialog>
  );
}
