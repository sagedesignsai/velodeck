'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconDeviceFloppy,
  IconFolderOpen,
  IconRefresh,
} from '@tabler/icons-react';
import {
  SOUND_ENGINE_PRESETS,
  getCustomPatchSound,
  isStudioPatchCompatible,
  resolveTrackSound,
  type SandboxTrackPreset,
  type SoundEnginePreset,
  type SoundPatchBundle,
  type StudioPatch,
} from '@velodeck/shared';
import { FaceplateButton } from '@velodeck/studio-stage';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';
import { isEnginePresetCompatible } from '../sound-catalog';

interface PatchBarProps {
  track: SandboxTrackPreset;
  accentVar: string;
  onBrowse: () => void;
}

interface PatchCandidate {
  id: string;
  name: string;
  bundle: SoundPatchBundle;
  isCustom: boolean;
}

function customPatchToCandidate(patch: StudioPatch): PatchCandidate {
  return {
    id: patch.id,
    name: patch.name,
    bundle: getCustomPatchSound(patch),
    isCustom: true,
  };
}

function presetToCandidate(preset: SoundEnginePreset): PatchCandidate {
  return {
    id: preset.id,
    name: preset.name,
    bundle: {
      ...(preset.synthPatch ? { synthPatch: preset.synthPatch } : {}),
      ...(preset.samplerPatch ? { samplerPatch: preset.samplerPatch } : {}),
      ...(preset.drumKit ? { drumKit: preset.drumKit } : {}),
    },
    isCustom: false,
  };
}

export function PatchBar({ track, accentVar, onBrowse }: PatchBarProps) {
  const customPatches = useStudioStore((state) => state.customPatches);
  const applySoundPreset = useStudioStore((state) => state.applySoundPreset);
  const saveTrackPatch = useStudioStore((state) => state.saveTrackPatch);
  const initTrackSound = useStudioStore((state) => state.initTrackSound);
  const [savedAt, setSavedAt] = useState(0);

  const identity = useMemo(() => resolveTrackSound(track), [track]);
  const candidates = useMemo<PatchCandidate[]>(() => {
    const builtIns = SOUND_ENGINE_PRESETS.filter(
      (preset) =>
        preset.engineId === identity.engineId &&
        isEnginePresetCompatible(track.role, preset),
    ).map(presetToCandidate);
    const customs = customPatches
      .filter(
        (patch) =>
          patch.engineId === identity.engineId &&
          isStudioPatchCompatible(track.role, patch),
      )
      .map(customPatchToCandidate);
    return [...builtIns, ...customs];
  }, [customPatches, identity.engineId, track.role]);

  useEffect(() => {
    if (!savedAt) return;
    const timeout = window.setTimeout(() => setSavedAt(0), 1600);
    return () => window.clearTimeout(timeout);
  }, [savedAt]);

  const currentIndex = candidates.findIndex(
    (candidate) => candidate.id === identity.presetId,
  );

  function cyclePreset(direction: -1 | 1) {
    if (candidates.length === 0) return;
    const base =
      currentIndex >= 0 ? currentIndex : direction > 0 ? -1 : 0;
    const nextIndex =
      (base + direction + candidates.length) % candidates.length;
    const next = candidates[nextIndex];
    if (next) applySoundPreset(track.id, next.bundle);
  }

  function handleSave() {
    const savedId = saveTrackPatch(track.id);
    if (savedId) setSavedAt(Date.now());
  }

  return (
    <div
      aria-label="Patch bar"
      data-rack-section="patch"
      tabIndex={-1}
      className="sticky top-0 z-20 flex flex-col gap-1.5 border-b border-studio-border bg-studio-card/95 px-2.5 py-2 backdrop-blur outline-none supports-[backdrop-filter]:bg-studio-card/85"
    >
      <div className="flex items-center gap-1">
        <FaceplateButton
          onClick={() => cyclePreset(-1)}
          disabled={candidates.length === 0}
          title="Previous preset"
          ariaLabel="Previous preset"
          accentVar={accentVar}
          className="min-h-11 w-11 shrink-0 px-0 lg:min-h-7 lg:w-8"
        >
          <IconChevronLeft className="size-3.5" aria-hidden="true" />
        </FaceplateButton>

        <button
          type="button"
          onClick={onBrowse}
          title="Open sound catalog"
          className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-studio-border/80 bg-studio-bg/50 px-2 text-left transition-colors hover:border-studio-border hover:bg-studio-elevated/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:min-h-7"
        >
          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-studio-fg">
            {identity.presetName}
          </span>
          <span
            className={cn(
              'shrink-0 rounded-sm px-1 py-0.5 text-[7px] font-semibold uppercase tracking-[0.1em]',
              identity.isCustom
                ? 'text-studio-fg'
                : 'bg-studio-elevated text-studio-muted',
            )}
            style={
              identity.isCustom
                ? {
                    backgroundColor: `color-mix(in oklch, var(${accentVar}) 16%, transparent)`,
                    boxShadow: `inset 0 0 0 1px color-mix(in oklch, var(${accentVar}) 32%, transparent)`,
                  }
                : undefined
            }
          >
            {identity.isCustom ? 'Custom' : 'Preset'}
          </span>
          <IconChevronDown
            className="size-3 shrink-0 text-studio-muted"
            aria-hidden="true"
          />
        </button>

        <FaceplateButton
          onClick={() => cyclePreset(1)}
          disabled={candidates.length === 0}
          title="Next preset"
          ariaLabel="Next preset"
          accentVar={accentVar}
          className="min-h-11 w-11 shrink-0 px-0 lg:min-h-7 lg:w-8"
        >
          <IconChevronRight className="size-3.5" aria-hidden="true" />
        </FaceplateButton>
      </div>

      <div className="grid grid-cols-3 gap-1">
        <FaceplateButton
          onClick={onBrowse}
          title="Browse all sounds"
          accentVar={accentVar}
          className="min-h-11 gap-1.5 px-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] lg:min-h-7"
        >
          <IconFolderOpen className="size-3.5" aria-hidden="true" />
          Browse
        </FaceplateButton>
        <FaceplateButton
          onClick={handleSave}
          active={Boolean(savedAt)}
          title="Save this sound as a project patch"
          accentVar={accentVar}
          className="min-h-11 gap-1.5 px-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] lg:min-h-7"
        >
          <IconDeviceFloppy className="size-3.5" aria-hidden="true" />
          {savedAt ? 'Saved' : 'Save'}
        </FaceplateButton>
        <FaceplateButton
          onClick={() => initTrackSound(track.id)}
          title="Reset to the engine init patch"
          accentVar={accentVar}
          className="min-h-11 gap-1.5 px-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] lg:min-h-7"
        >
          <IconRefresh className="size-3.5" aria-hidden="true" />
          Init
        </FaceplateButton>
      </div>

      <p className="sr-only" aria-live="polite">
        {savedAt ? `${identity.presetName} saved as a project patch.` : ''}
      </p>
    </div>
  );
}
