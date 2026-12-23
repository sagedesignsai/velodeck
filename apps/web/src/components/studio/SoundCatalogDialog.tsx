'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  IconCheck,
  IconDeviceSpeaker,
  IconGripVertical,
  IconGuitarPick,
  IconMicrophone,
  IconPiano,
  IconPlayerPlay,
  IconSearch,
  IconTrash,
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
import { RecordSampleDialog } from './RecordSampleDialog';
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
import { TRACK_COLOR_MAP } from './track-colors';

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
  const [recordOpen, setRecordOpen] = useState(false);
  const previewSoundPreset = useStudioStore((state) => state.previewSoundPreset);
  const previewLoadingId = useStudioStore((state) => state.previewLoadingId);
  const sampleLoadProgress = useStudioStore((state) => state.sampleLoadProgress);
  const applySoundPreset = useStudioStore((state) => state.applySoundPreset);
  const customPatches = useStudioStore((state) => state.customPatches);
  const deleteCustomPatch = useStudioStore((state) => state.deleteCustomPatch);
  const trackColor = TRACK_COLOR_MAP[track.role];
  const accentVar = trackColor.cssVar;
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
        style={{ ['--catalog-accent' as string]: `var(${accentVar})` }}
        className="border-0 border-studio-border bg-studio-card text-studio-fg shadow-2xl sm:top-4 sm:bottom-4 sm:left-[calc(210px+1rem)] sm:right-4 sm:h-auto sm:max-h-none sm:w-auto sm:max-w-none sm:translate-x-0 sm:translate-y-0 sm:border sm:rounded-lg"
      >
        <DialogHeader className="gap-1 border-studio-border">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: `var(${accentVar})` }}
            />
            <DialogTitle className="text-base font-semibold tracking-tight">
              Choose an instrument
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-studio-muted">
            Pick an engine, then choose a preset or project patch. Notes and
            arrangement clips on{' '}
            <span className="font-medium text-studio-fg">{track.name}</span> stay intact.
            Drag a row onto a track or preview before applying.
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
                  style={
                    active
                      ? {
                          borderColor: `color-mix(in oklch, var(${accentVar}) 42%, transparent)`,
                        }
                      : undefined
                  }
                  className={cn(
                    'flex min-h-11 min-w-[150px] shrink-0 items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors md:w-full',
                    active
                      ? 'bg-studio-elevated text-studio-fg'
                      : 'border-transparent text-studio-muted hover:border-studio-border hover:bg-studio-elevated/60 hover:text-studio-fg',
                  )}
                >
                  <Icon
                    className="size-4 shrink-0"
                    style={{ color: `var(${accentVar})` }}
                    aria-hidden="true"
                  />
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
              className="mt-1 flex min-h-11 shrink-0 items-center gap-1.5 border border-dashed border-studio-border px-3 py-2 text-left text-xs text-studio-muted transition-colors hover:border-primary/60 hover:text-studio-fg md:mt-2 md:w-full"
            >
              <IconUpload className="size-3.5" aria-hidden="true" />
              Upload sample
            </button>
            <button
              type="button"
              onClick={() => setRecordOpen(true)}
              className="flex min-h-11 shrink-0 items-center gap-1.5 border border-dashed border-studio-border px-3 py-2 text-left text-xs text-studio-muted transition-colors hover:border-primary/60 hover:text-studio-fg md:w-full"
            >
              <IconMicrophone className="size-3.5" aria-hidden="true" />
              Record sample
            </button>
          </nav>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-3 border-b border-studio-border px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-primary">
                  {engine.core} engine
                </p>
                <h2 className="truncate text-sm font-semibold text-studio-fg">{engine.name}</h2>
                <p className="mt-0.5 truncate text-[9px] text-studio-muted">
                  {presets.length} compatible {presets.length === 1 ? 'sound' : 'sounds'}
                  {customPresets.filter(
                    (preset) =>
                      preset.engineId === engineId &&
                      isEnginePresetCompatible(track.role, preset),
                  ).length > 0
                    ? ` · ${customPresets.filter(
                        (preset) =>
                          preset.engineId === engineId &&
                          isEnginePresetCompatible(track.role, preset),
                      ).length} project`
                    : ''}
                </p>
              </div>
              <IconSearch className="size-4 shrink-0 text-studio-muted" aria-hidden="true" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
                placeholder="Find a preset..."
                aria-label="Find a preset"
                className="h-11 max-w-[230px] border-studio-border bg-studio-bg text-studio-fg placeholder:text-studio-muted lg:h-8"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5">
              <p className="mb-2 text-[10px] text-studio-muted">{engine.description}</p>
              {presets.length > 0 ? (
                <div className="divide-y divide-studio-border">
                  {presets.map((sound) => {
                    const isSelected = sound.id === selectedSound?.id;
                    const isPreviewLoading = previewLoadingId === sound.id;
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
                        title="Drag onto a track to apply, or preview/apply from here"
                        style={
                          isSelected
                            ? { borderLeftColor: `var(${accentVar})` }
                            : undefined
                        }
                        className={cn(
                          'group flex min-h-[76px] cursor-grab items-center gap-2 border-l-2 px-2 py-2.5 transition-colors active:cursor-grabbing sm:gap-3 sm:px-3',
                          isSelected
                            ? 'bg-studio-elevated/75'
                            : 'border-l-transparent hover:bg-studio-elevated/35',
                        )}
                      >
                        <IconGripVertical
                          className="hidden size-4 shrink-0 text-studio-muted/60 sm:block"
                          aria-hidden="true"
                        />
                        <button
                          type="button"
                          disabled={isPreviewLoading}
                          onClick={() => {
                            setSelectedId(sound.id);
                            previewSoundPreset(track.id, sound, getPreviewNote(sound));
                          }}
                          aria-label={`Preview ${sound.name}`}
                          className="grid size-11 shrink-0 place-items-center border border-studio-border bg-studio-bg text-primary transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:cursor-wait lg:size-9"
                        >
                          {isPreviewLoading ? (
                            <span
                              className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                              aria-hidden="true"
                            />
                          ) : sound.drumKit || sound.engineId === 'drums_percussion' ? (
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
                              <span
                                className="shrink-0 rounded-sm border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.08em] text-studio-fg"
                                style={{
                                  borderColor: `color-mix(in oklch, var(${accentVar}) 42%, transparent)`,
                                  backgroundColor: `color-mix(in oklch, var(${accentVar}) 14%, transparent)`,
                                }}
                              >
                                Custom
                              </span>
                            )}
                            {sound.samplerPatch && (
                              <span className="shrink-0 rounded-sm border border-studio-border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.08em] text-studio-muted">
                                Sample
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
                          disabled={isPreviewLoading}
                          onClick={() =>
                            previewSoundPreset(track.id, sound, getPreviewNote(sound))
                          }
                          aria-label={`Play ${sound.name}`}
                          title={`Play ${sound.name}`}
                          className="size-11 shrink-0 lg:size-9"
                        >
                          {isPreviewLoading ? (
                            <span
                              className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                              aria-hidden="true"
                            />
                          ) : (
                            <IconPlayerPlay className="size-4" aria-hidden="true" />
                          )}
                        </Button>
                        {sound.source === 'Project patch' && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => {
                              if (
                                typeof window !== 'undefined' &&
                                !window.confirm(
                                  `Delete project patch "${sound.name}"? Tracks keep their current sound.`,
                                )
                              ) {
                                return;
                              }
                              deleteCustomPatch(sound.id);
                            }}
                            aria-label={`Delete project patch ${sound.name}`}
                            title="Delete project patch"
                            className="size-11 shrink-0 text-studio-muted hover:text-destructive lg:size-9"
                          >
                            <IconTrash className="size-4" aria-hidden="true" />
                          </Button>
                        )}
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
                  {previewLoadingId
                    ? `Loading preview${
                        sampleLoadProgress && sampleLoadProgress.total > 0
                          ? ` ${sampleLoadProgress.loaded}/${sampleLoadProgress.total}`
                          : '…'
                      }`
                    : selectedSound
                      ? `${engine.name} · drag onto a track or preview first`
                      : 'Choose a compatible preset'}
                </p>
              </div>
              <Button
                type="button"
                onClick={handleApply}
                disabled={!selectedSound}
                className="h-11 shrink-0 gap-2 bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 lg:h-9"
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
        engineId={engineId}
        onUploaded={(preset) => handleUploaded(preset)}
      />
      <RecordSampleDialog
        open={recordOpen}
        onOpenChange={setRecordOpen}
        engineId={engineId}
        onUploaded={(preset) => handleUploaded(preset)}
      />
    </Dialog>
  );
}
