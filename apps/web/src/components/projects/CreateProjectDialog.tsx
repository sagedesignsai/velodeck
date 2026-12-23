'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Minus,
  Play,
  Plus,
  Square,
} from 'lucide-react';
import {
  VIBE_STARTERS,
  getScaleIntervals,
  getScaleLabel,
  midiNoteName,
  pitchClassFromName,
  pitchClassName,
  prefersFlatsForRoot,
} from '@velodeck/shared';
import { Button } from '@velodeck/ui/components/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@velodeck/ui/components/dialog';
import { Field, FieldLabel } from '@velodeck/ui/components/field';
import { Input } from '@velodeck/ui/components/input';
import { Slider } from '@velodeck/ui/components/slider';
import { cn } from '@velodeck/ui/lib/utils';
import {
  STUDIO_MAX_BPM,
  STUDIO_MAX_TITLE_LENGTH,
  STUDIO_MIN_BPM,
  STUDIO_MUSICAL_KEYS,
  STUDIO_SCALE_OPTIONS,
  clampStudioBpm,
} from '@/lib/session-options';
import type {
  CreateProjectInput,
  CreateProjectResult,
  ProjectSummary,
} from '@/hooks/use-projects';

const DEFAULT_TITLE = 'Untitled_Groove';
const DEFAULT_BPM = 120;
const DEFAULT_KEY = 'F';
const DEFAULT_SCALE = 'minor';

const FEEL_LABELS: Record<string, string> = {
  amapiano: 'Amapiano',
  lofi: 'Lo-Fi',
  trap: 'Trap',
  house: 'House',
};

const FEEL_DOTS: Record<string, string> = {
  amapiano: 'var(--track-melody)',
  lofi: 'var(--track-drums)',
  trap: 'var(--track-chords)',
  house: 'var(--track-bass)',
};

let sharedAudio: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudio) {
    try {
      sharedAudio = new AudioContext();
    } catch {
      return null;
    }
  }
  if (sharedAudio.state === 'suspended') {
    void sharedAudio.resume().catch(() => undefined);
  }
  return sharedAudio;
}

function playClick(accent: boolean) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(accent ? 1180 : 840, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.08, now + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.06);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
}

function playTone(midi: number) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(440 * 2 ** ((midi - 69) / 12), now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.15, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.55);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
}

function describeTempo(bpm: number): string {
  if (bpm < 70) return 'Slow';
  if (bpm < 96) return 'Boom-bap / hip-hop';
  if (bpm < 113) return 'Afrobeats / amapiano';
  if (bpm < 130) return 'House';
  if (bpm < 152) return 'Trap';
  return 'Drum and bass';
}

interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAuthenticated: boolean;
  createProject: (input: CreateProjectInput) => Promise<CreateProjectResult>;
  onCreated: (project: ProjectSummary) => void;
  onRequireAuth: () => void;
}

export function CreateProjectDialog({
  open,
  onOpenChange,
  isAuthenticated,
  createProject,
  onCreated,
  onRequireAuth,
}: CreateProjectDialogProps) {
  const [title, setTitle] = useState(DEFAULT_TITLE);
  const [bpm, setBpm] = useState(DEFAULT_BPM);
  const [bpmDraft, setBpmDraft] = useState(String(DEFAULT_BPM));
  const [musicalKey, setMusicalKey] = useState<string>(DEFAULT_KEY);
  const [scale, setScale] = useState<string>(DEFAULT_SCALE);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [activeBeat, setActiveBeat] = useState(-1);
  const bpmRef = useRef(bpm);
  const tapTimesRef = useRef<number[]>([]);
  bpmRef.current = bpm;

  const rootPc = pitchClassFromName(musicalKey);
  const preferFlats = prefersFlatsForRoot(rootPc);
  const intervals = getScaleIntervals(scale);
  const scaleLabel = getScaleLabel(scale);

  const octaveKeys = useMemo(
    () =>
      Array.from({ length: 12 }, (_, step) => {
        const midi = 48 + rootPc + step;
        return {
          midi,
          label: midiNoteName(midi, preferFlats),
          shortLabel: pitchClassName(midi % 12, preferFlats),
          inScale: intervals.includes(step),
          isRoot: step === 0,
        };
      }),
    [intervals, preferFlats, rootPc],
  );

  useEffect(() => {
    if (!metronomeOn) {
      setActiveBeat(-1);
      return;
    }
    let beat = 0;
    let nextAt = performance.now();
    let timer: number | undefined;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      playClick(beat % 4 === 0);
      setActiveBeat(beat % 4);
      beat += 1;
      nextAt += 60000 / bpmRef.current;
      const delay = Math.max(20, nextAt - performance.now());
      timer = window.setTimeout(run, delay);
    };
    const startTimer = window.setTimeout(run, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [metronomeOn]);

  useEffect(() => {
    if (!open) {
      setMetronomeOn(false);
      setError(null);
    }
  }, [open]);

  function updateTitle(value: string) {
    setTitle(value);
    if (error) setError(null);
  }

  function updateBpm(next: number) {
    const clamped = clampStudioBpm(next);
    setBpm(clamped);
    setBpmDraft(String(clamped));
    if (error) setError(null);
  }

  function commitBpmDraft() {
    const parsed = Number.parseInt(bpmDraft, 10);
    if (Number.isFinite(parsed)) {
      updateBpm(parsed);
    } else {
      setBpmDraft(String(bpm));
    }
  }

  function selectKey(key: string) {
    setMusicalKey(key);
    if (error) setError(null);
  }

  function selectScale(nextScale: string) {
    setScale(nextScale);
    if (error) setError(null);
  }

  function applyFeel(feel: (typeof VIBE_STARTERS)[number]) {
    updateBpm(feel.bpm);
    selectKey(feel.musicalKey);
    selectScale(feel.scale);
  }

  function handleTapTempo() {
    const now = performance.now();
    const taps = tapTimesRef.current.filter((time) => now - time < 2000);
    taps.push(now);
    tapTimesRef.current = taps;
    if (taps.length < 2) return;
    let total = 0;
    for (let index = 1; index < taps.length; index++) {
      total += (taps[index] ?? now) - (taps[index - 1] ?? now);
    }
    const average = total / (taps.length - 1);
    if (average > 0) updateBpm(Math.round(60000 / average));
  }

  function resetForm() {
    setTitle(DEFAULT_TITLE);
    setBpm(DEFAULT_BPM);
    setBpmDraft(String(DEFAULT_BPM));
    setMusicalKey(DEFAULT_KEY);
    setScale(DEFAULT_SCALE);
    setError(null);
    setMetronomeOn(false);
    tapTimesRef.current = [];
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && creating) return;
    if (!nextOpen) {
      setMetronomeOn(false);
      tapTimesRef.current = [];
    }
    if (nextOpen) setError(null);
    onOpenChange(nextOpen);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (creating) return;
    if (!isAuthenticated) {
      setMetronomeOn(false);
      onRequireAuth();
      return;
    }
    setError(null);
    setCreating(true);
    try {
      const created = await createProject({
        title:
          title.trim().slice(0, STUDIO_MAX_TITLE_LENGTH) || DEFAULT_TITLE,
        bpm: clampStudioBpm(bpm),
        musicalKey,
        scale,
        starterId: 'blank',
      });
      if (!created.project) {
        setError(
          created.error ??
            'Could not create the session. Check your connection and try again.',
        );
        return;
      }
      resetForm();
      onCreated(created.project);
    } catch {
      setError('Could not create the session. Check your connection and try again.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="border border-studio-border bg-studio-card text-studio-fg sm:max-w-3xl sm:rounded-lg">
        <DialogHeader className="border-studio-border bg-studio-bg/40">
          <p className="flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-primary">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
            New session
          </p>
          <DialogTitle className="font-display text-lg font-semibold tracking-tight">
            Shape the starting point
          </DialogTitle>
          <DialogDescription className="text-studio-muted">
            Choose a name, a pulse, and a key. Everything stays editable in the studio.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogBody className="gap-5">
            <Field>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="create-project-title">Session name</FieldLabel>
                <span className="font-mono text-[10px] text-studio-muted">
                  {title.length}/{STUDIO_MAX_TITLE_LENGTH}
                </span>
              </div>
              <Input
                id="create-project-title"
                value={title}
                maxLength={STUDIO_MAX_TITLE_LENGTH}
                onChange={(event) => updateTitle(event.target.value)}
                placeholder={DEFAULT_TITLE}
                autoFocus
                className="h-9 border-studio-border bg-studio-bg text-sm"
              />
            </Field>

            <div className="flex flex-col gap-2">
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-studio-muted">
                Start from a feel
              </span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {VIBE_STARTERS.map((feel) => {
                  const active =
                    feel.bpm === bpm &&
                    feel.musicalKey === musicalKey &&
                    feel.scale === scale;
                  return (
                    <button
                      key={feel.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => applyFeel(feel)}
                      className={cn(
                        'flex min-w-0 flex-col items-start gap-1 rounded-md border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
                        active
                          ? 'border-primary/70 bg-primary/10'
                          : 'border-studio-border bg-studio-card hover:border-studio-muted/60 hover:bg-studio-bg',
                      )}
                    >
                      <span className="flex w-full items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="size-1.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor:
                              FEEL_DOTS[feel.id] ?? 'var(--primary)',
                          }}
                        />
                        <span className="truncate text-[11px] font-medium">
                          {FEEL_LABELS[feel.id] ?? feel.id}
                        </span>
                      </span>
                      <span className="truncate font-mono text-[9px] text-studio-muted">
                        {feel.bpm} · {feel.musicalKey} {getScaleLabel(feel.scale)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <section
                aria-labelledby="create-tempo-heading"
                className="flex flex-col gap-3 rounded-md border border-studio-border bg-studio-bg/50 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3
                    id="create-tempo-heading"
                    className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-studio-muted"
                  >
                    Tempo
                  </h3>
                  <span className="truncate text-[11px] text-studio-muted">
                    {describeTempo(bpm)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-baseline gap-1.5">
                    <span className="sr-only">Tempo in BPM</span>
                    <Input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={bpmDraft}
                      onChange={(event) => {
                        setBpmDraft(
                          event.target.value.replace(/\D/g, '').slice(0, 3),
                        );
                        if (error) setError(null);
                      }}
                      onBlur={commitBpmDraft}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          event.currentTarget.blur();
                        } else if (event.key === 'Escape') {
                          event.preventDefault();
                          event.stopPropagation();
                          setBpmDraft(String(bpm));
                          event.currentTarget.blur();
                        } else if (event.key === 'ArrowUp') {
                          event.preventDefault();
                          updateBpm(bpm + 1);
                        } else if (event.key === 'ArrowDown') {
                          event.preventDefault();
                          updateBpm(bpm - 1);
                        }
                      }}
                      aria-label="Tempo in BPM"
                      className="h-10 w-[4.25rem] border-0 bg-transparent px-0 font-mono text-4xl font-semibold tabular-nums shadow-none focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent"
                    />
                    <span
                      aria-hidden="true"
                      className="font-mono text-[10px] font-medium text-studio-muted"
                    >
                      BPM
                    </span>
                  </label>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-8 border-studio-border bg-studio-card"
                      onClick={() => updateBpm(bpm - 1)}
                      aria-label="Decrease BPM"
                      title="Decrease tempo"
                    >
                      <Minus className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-8 border-studio-border bg-studio-card"
                      onClick={() => updateBpm(bpm + 1)}
                      aria-label="Increase BPM"
                      title="Increase tempo"
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  </div>
                </div>

                <Slider
                  value={[bpm]}
                  min={STUDIO_MIN_BPM}
                  max={STUDIO_MAX_BPM}
                  step={1}
                  onValueChange={(values) => {
                    const next = Array.isArray(values) ? values[0] : values;
                    if (typeof next === 'number') updateBpm(next);
                  }}
                  aria-label="Tempo in BPM"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={metronomeOn ? 'default' : 'outline'}
                    className={cn(
                      'gap-1.5',
                      metronomeOn
                        ? 'font-semibold'
                        : 'border-studio-border bg-studio-card',
                    )}
                    onClick={() => {
                      if (!metronomeOn) getAudioContext();
                      setMetronomeOn((on) => !on);
                    }}
                    aria-pressed={metronomeOn}
                  >
                    {metronomeOn ? (
                      <Square className="size-3 fill-current" />
                    ) : (
                      <Play className="size-3 fill-current" />
                    )}
                    {metronomeOn ? 'Stop click' : 'Preview click'}
                  </Button>
                  <div
                    className="flex items-center gap-1.5 rounded-full border border-studio-border bg-studio-card px-2.5 py-1.5"
                    aria-hidden="true"
                  >
                    {[0, 1, 2, 3].map((beat) => (
                      <span
                        key={beat}
                        className={cn(
                          'rounded-full transition-all duration-100',
                          beat === 0 ? 'size-2.5' : 'size-2',
                          activeBeat === beat
                            ? 'scale-125 bg-primary'
                            : beat === 0
                              ? 'bg-studio-muted/50'
                              : 'bg-studio-border',
                        )}
                      />
                    ))}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-[11px] text-studio-muted hover:text-studio-fg"
                    onClick={handleTapTempo}
                    title="Tap four times to set the tempo"
                  >
                    Tap tempo
                  </Button>
                </div>
              </section>

              <section
                aria-labelledby="create-key-heading"
                className="flex flex-col gap-3 rounded-md border border-studio-border bg-studio-bg/50 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3
                    id="create-key-heading"
                    className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-studio-muted"
                  >
                    Key
                  </h3>
                  <span className="font-mono text-[11px] text-studio-muted">
                    {musicalKey} {scaleLabel}
                  </span>
                </div>

                <div
                  role="group"
                  aria-label="Musical key"
                  className="grid grid-cols-6 gap-1"
                >
                  {STUDIO_MUSICAL_KEYS.map((keyName) => (
                    <button
                      key={keyName}
                      type="button"
                      aria-pressed={keyName === musicalKey}
                      onClick={() => selectKey(keyName)}
                      className={cn(
                        'flex h-8 items-center justify-center rounded-md border font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
                        keyName === musicalKey
                          ? 'border-primary bg-primary font-semibold text-primary-foreground'
                          : 'border-studio-border bg-studio-card text-studio-fg hover:border-studio-muted/60 hover:bg-studio-elevated',
                      )}
                    >
                      {keyName}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-studio-muted">
                    Scale
                  </span>
                  <div
                    role="group"
                    aria-label="Scale"
                    className="grid grid-cols-3 gap-1"
                  >
                    {STUDIO_SCALE_OPTIONS.map((option) => {
                      const optionIntervals = getScaleIntervals(option.value);
                      const active = option.value === scale;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => selectScale(option.value)}
                          className={cn(
                            'flex min-w-0 flex-col items-start gap-1.5 rounded-md border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
                            active
                              ? 'border-primary/70 bg-primary/10 text-primary'
                              : 'border-studio-border bg-studio-card text-studio-fg hover:border-studio-muted/60 hover:bg-studio-elevated',
                          )}
                        >
                          <span className="w-full truncate text-[10px] font-medium leading-none">
                            {option.label}
                          </span>
                          <span
                            aria-hidden="true"
                            className="flex items-center gap-[2px]"
                          >
                            {Array.from({ length: 12 }, (_, step) => (
                              <span
                                key={step}
                                className={cn(
                                  'h-1 w-1 rounded-full',
                                  optionIntervals.includes(step)
                                    ? 'bg-current'
                                    : 'bg-studio-border',
                                )}
                              />
                            ))}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-studio-muted">
                      Octave preview
                    </span>
                    <span className="text-[10px] text-studio-muted">
                      Tap a key to hear it
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label={`${musicalKey} ${scaleLabel} octave preview`}
                    className="grid grid-cols-12 items-end gap-1 rounded-md border border-studio-border bg-studio-card/70 px-2 pb-2 pt-3"
                  >
                    {octaveKeys.map((note) => (
                      <button
                        key={note.midi}
                        type="button"
                        onClick={() => playTone(note.midi)}
                        aria-label={`Play ${note.label}${note.isRoot ? ', root note' : ''}`}
                        className="group flex min-w-0 flex-col items-center justify-end gap-1.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'w-full rounded-sm border transition-[height,background-color,border-color] duration-150',
                            note.isRoot
                              ? 'h-16 border-primary bg-primary'
                              : note.inScale
                                ? 'h-14 border-primary/60 bg-primary/30 group-hover:bg-primary/50'
                                : 'h-8 border-studio-border bg-studio-bg group-hover:bg-studio-elevated',
                          )}
                        />
                        <span
                          className={cn(
                            'truncate font-mono text-[8px] leading-none',
                            note.isRoot
                              ? 'font-semibold text-primary'
                              : note.inScale
                                ? 'text-studio-fg'
                                : 'text-studio-muted',
                          )}
                        >
                          {note.shortLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            </div>

            {!isAuthenticated && (
              <p className="rounded-md border border-studio-border bg-studio-bg/50 px-3 py-2 text-[11px] leading-4 text-studio-muted">
                You are signed out. Creating a session will ask you to sign in first.
              </p>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </DialogBody>
          <DialogFooter className="border-studio-border bg-studio-bg/40 sm:flex-row sm:items-center sm:justify-between">
            <p className="hidden font-mono text-[10px] tracking-wide text-studio-muted sm:block">
              Blank session · {musicalKey} {scaleLabel} · {bpm} BPM
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                className="border-studio-border"
                onClick={() => handleOpenChange(false)}
                disabled={creating}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={creating}
                className="gap-2 font-semibold"
              >
                {creating ? 'Creating...' : 'Create session'}
                {!creating && <ArrowRight className="size-3.5" />}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
