'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Clock3,
  Download,
  FileMusic,
  Package,
  RotateCcw,
  Save,
  Sparkles,
} from 'lucide-react';
import {
  expandArrangementNotes,
  encodeMidiFromNotes,
  encodeWavFromAudioBuffer,
  renderTrackOffline,
} from '@velodeck/audio-engine';
import { dawMappings, type SandboxTrackPreset, type StudioGuideStep } from '@velodeck/shared';
import {
  formatMissingSamplesError,
  preloadTrackSamples,
} from '@/lib/sampler-samples';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import { Checkbox } from '@velodeck/ui/components/checkbox';
import { cn } from '@velodeck/ui/lib/utils';
import { getAuthHeaders } from '@/lib/auth-client';
import { useStudioStore } from '@/stores/use-studio-store';
import { TRACK_COLOR_MAP } from './track-colors';

interface DeliverLensProps {
  isGuest?: boolean;
  onRequestExportUpgrade: () => void;
  onSaveProject: () => void;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function DeliverLens({
  isGuest = true,
  onRequestExportUpgrade,
  onSaveProject,
}: DeliverLensProps) {
  const [renderingTrackId, setRenderingTrackId] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const selectTrack = useStudioStore((s) => s.selectTrack);
  const bpm = useStudioStore((s) => s.bpm);
  const loopBars = useStudioStore((s) => s.loopBars);
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const targetDaw = useStudioStore((s) => s.targetDaw);
  const projectId = useStudioStore((s) => s.projectId);
  const isSandbox = useStudioStore((s) => s.isSandbox);
  const guideSteps = useStudioStore((s) => s.guideSteps);
  const checkpoints = useStudioStore((s) => s.checkpoints);
  const toggleGuideStep = useStudioStore((s) => s.toggleGuideStep);
  const restoreCheckpoint = useStudioStore((s) => s.restoreCheckpoint);

  const completedSteps = guideSteps.filter((step) => step.completed).length;
  const guideProgress =
    guideSteps.length > 0 ? Math.round((completedSteps / guideSteps.length) * 100) : 0;

  function exportMidiForTrack(track: SandboxTrackPreset) {
    if (isGuest) {
      onRequestExportUpgrade();
      return;
    }
    const channel = track.role === 'drums' && targetDaw !== 'fl_desktop' ? 9 : 0;
    const midiBlob = encodeMidiFromNotes(
      expandArrangementNotes(track.notes, track.arrangementClips),
      bpm,
      channel,
    );
    downloadBlob(midiBlob, track.fileName);
  }

  function handleExportAllMidi() {
    if (tracks.length === 0) return;
    if (isGuest) {
      onRequestExportUpgrade();
      return;
    }
    for (const track of tracks) {
      const channel = track.role === 'drums' && targetDaw !== 'fl_desktop' ? 9 : 0;
      const midiBlob = encodeMidiFromNotes(
        expandArrangementNotes(track.notes, track.arrangementClips),
        bpm,
        channel,
      );
      downloadBlob(midiBlob, track.fileName);
    }
  }

  async function handleExportWav(track: SandboxTrackPreset) {
    if (isGuest) {
      onRequestExportUpgrade();
      return;
    }
    setRenderingTrackId(track.id);
    setExportError(null);
    try {
      const preload = await preloadTrackSamples([track]);
      if (!preload.ok) {
        setExportError(formatMissingSamplesError(preload.missing));
        return;
      }
      const buffer = await renderTrackOffline(track, bpm, loopBars);
      const wavBlob = encodeWavFromAudioBuffer(buffer);
      downloadBlob(wavBlob, track.fileName.replace(/\.mid$/i, '.wav'));
    } finally {
      setRenderingTrackId(null);
    }
  }

  async function handleToggleStep(step: StudioGuideStep) {
    const nextCompleted = !step.completed;
    toggleGuideStep(step.id);
    if (!isSandbox && !isGuest) {
      await fetch(`/api/projects/${projectId}/guide`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ stepId: step.id, completed: nextCompleted }),
      });
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-studio-bg">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-5 p-4 sm:p-6 lg:p-7">
        <section className="rounded-md border border-studio-border bg-studio-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className="border-primary/30 bg-primary/10 text-primary"
                >
                  <Package className="size-3" />
                  Deliver
                </Badge>
                <span className="text-[11px] text-studio-muted">
                  Stems, guide, and handoff
                </span>
              </div>
              <h1 className="mt-4 font-display text-2xl font-semibold tracking-tight text-studio-fg sm:text-3xl">
                Ready for your DAW.
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-studio-muted">
                Export clean MIDI stems and 48 kHz audio, follow the DAW-specific
                guide, and restore checkpoints before handoff.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 border-studio-border bg-studio-elevated text-xs"
                onClick={handleExportAllMidi}
                disabled={tracks.length === 0}
              >
                <FileMusic className="size-3.5 text-track-drums" />
                Export all MIDI
              </Button>
              <Button size="sm" className="gap-1.5 text-xs" onClick={onSaveProject}>
                <Save className="size-3.5" />
                Save project
              </Button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Badge variant="secondary" className="text-[11px]">
              {dawMappings[targetDaw].label}
            </Badge>
            <Badge variant="secondary" className="font-mono text-[11px]">
              {bpm} BPM
            </Badge>
            <Badge variant="secondary" className="font-mono text-[11px]">
              {musicalKey} {scale}
            </Badge>
            <Badge variant="secondary" className="text-[11px]">
              {tracks.length} stems
            </Badge>
          </div>
        </section>

        <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
          <section className="rounded-md border border-studio-border bg-studio-card">
            {exportError && (
              <p role="alert" className="border-b border-studio-border px-4 py-2 text-xs text-destructive">
                {exportError}
              </p>
            )}
            <div className="flex items-center justify-between gap-3 border-b border-studio-border px-4 py-3">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-studio-muted">
                  Stem pack
                </h2>
                <p className="mt-0.5 text-[11px] text-studio-muted">
                  Select a stem to keep its sound controls in sync.
                </p>
              </div>
              <span className="font-mono text-[11px] text-studio-muted">
                {String(tracks.length).padStart(2, '0')} tracks
              </span>
            </div>

            <div className="divide-y divide-studio-border">
              {tracks.map((track) => {
                const color = TRACK_COLOR_MAP[track.role];
                const isSelected = track.id === selectedTrackId;
                const isRendering = renderingTrackId === track.id;
                return (
                  <div
                    key={track.id}
                    className={cn(
                      'flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-center sm:justify-between',
                      isSelected && 'bg-studio-elevated/40',
                    )}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        aria-hidden="true"
                        className={cn('mt-1 size-2.5 shrink-0 rounded-full', color.bgClass)}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium text-studio-fg">
                            {track.name}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn('text-[10px]', color.badgeClass)}
                          >
                            {track.role}
                          </Badge>
                          {track.muted && (
                            <Badge variant="secondary" className="text-[10px]">
                              Muted
                            </Badge>
                          )}
                          {track.solo && (
                            <Badge variant="secondary" className="text-[10px]">
                              Solo
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 truncate font-mono text-[11px] text-studio-muted">
                          {track.fileName}
                        </p>
                        <p className="mt-1 text-[11px] text-studio-muted">
                          {track.bars} bars · {track.notes.length} notes ·{' '}
                          {Math.round(track.volume * 100)}% level
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 border-studio-border bg-studio-bg text-xs"
                        onClick={() => {
                          selectTrack(track.id);
                          exportMidiForTrack(track);
                        }}
                      >
                        <FileMusic className="size-3.5 text-track-drums" />
                        MIDI
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isRendering}
                        className="h-8 gap-1.5 border-studio-border bg-studio-bg text-xs"
                        onClick={() => {
                          selectTrack(track.id);
                          void handleExportWav(track);
                        }}
                      >
                        <Download className="size-3.5 text-primary" />
                        {isRendering ? 'Rendering…' : 'WAV'}
                      </Button>
                    </div>
                  </div>
                );
              })}
              {tracks.length === 0 && (
                <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
                  <Package className="size-5 text-studio-muted" />
                  <p className="text-sm font-medium text-studio-fg">No stems yet</p>
                  <p className="max-w-sm text-xs text-studio-muted">
                    Generate a part with the Co-Producer or load a vibe starter, then
                    return here to export.
                  </p>
                </div>
              )}
            </div>
          </section>

          <div className="flex flex-col gap-4">
            <section className="rounded-md border border-studio-border bg-studio-card p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-studio-muted">
                  DAW guide
                </h2>
                <span className="font-mono text-[11px] text-studio-muted">
                  {completedSteps}/{guideSteps.length} done
                </span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-studio-elevated">
                <div
                  className="h-full rounded-full bg-primary transition-[width]"
                  style={{ width: `${guideProgress}%` }}
                />
              </div>

              <div className="mt-3 flex flex-col gap-2.5">
                {guideSteps.map((step) => {
                  const color = TRACK_COLOR_MAP[step.trackRole];
                  return (
                    <div
                      key={step.id}
                      className="flex flex-col gap-1.5 rounded-md border border-studio-border bg-studio-elevated/60 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={step.completed}
                            onCheckedChange={() => void handleToggleStep(step)}
                          />
                          <span className="text-xs font-semibold text-studio-fg">
                            {step.stockPlugin}
                          </span>
                        </div>
                        <Badge
                          variant="outline"
                          className={cn('text-[10px]', color.badgeClass)}
                        >
                          {step.trackRole}
                        </Badge>
                      </div>
                      <p className="font-mono text-[11px] text-studio-muted">
                        {step.presetPath}
                      </p>
                      <p className="text-xs leading-5 text-studio-fg/90">
                        {step.placementInstruction}
                      </p>
                      <p className="text-[11px] leading-4 text-primary">
                        Tip: {step.mixTip}
                      </p>
                    </div>
                  );
                })}
                {guideSteps.length === 0 && (
                  <p className="text-xs text-studio-muted">
                    Ask the Co-Producer for a DAW guide to populate this checklist.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-md border border-studio-border bg-studio-card p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-studio-muted">
                  Checkpoints
                </h2>
                <Clock3 className="size-4 text-studio-muted" />
              </div>

              <div className="mt-3 flex flex-col gap-2">
                {[...checkpoints].reverse().slice(0, 4).map((checkpoint) => (
                  <div
                    key={checkpoint.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-studio-border bg-studio-elevated/60 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-studio-fg">
                        {checkpoint.label}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-studio-muted">
                        {new Date(checkpoint.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · {checkpoint.tracks.length} stems
                      </p>
                    </div>
                    <Button
                      size="xs"
                      variant="outline"
                      className="shrink-0 gap-1 border-studio-border text-[11px]"
                      onClick={() => restoreCheckpoint(checkpoint.id)}
                    >
                      <RotateCcw className="size-3" />
                      Restore
                    </Button>
                  </div>
                ))}
                {checkpoints.length === 0 && (
                  <div className="flex items-start gap-2 rounded-md border border-dashed border-studio-border px-3 py-3 text-[11px] leading-5 text-studio-muted">
                    <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
                    Checkpoints appear here whenever the Co-Producer edits a bar range or
                    you load a vibe starter.
                  </div>
                )}
              </div>
            </section>

            {isGuest && (
              <div className="flex items-start gap-3 rounded-md border border-primary/25 bg-primary/5 p-4">
                <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <p className="text-xs font-semibold text-studio-fg">
                    Sign in to export stems
                  </p>
                  <p className="mt-1 text-[11px] leading-5 text-studio-muted">
                    Saving projects and downloading MIDI/WAV stems require an account.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
