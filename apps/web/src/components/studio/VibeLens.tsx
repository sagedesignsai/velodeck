'use client';

import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  LayoutGrid,
  Layers3,
  Pencil,
  Sparkles,
} from 'lucide-react';
import { VIBE_STARTERS, dawMappings } from '@velodeck/shared';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import { Input } from '@velodeck/ui/components/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@velodeck/ui/components/select';
import { cn } from '@velodeck/ui/lib/utils';
import {
  STUDIO_LOOP_BAR_OPTIONS,
  STUDIO_MUSICAL_KEYS,
  STUDIO_SCALE_OPTIONS,
} from '@/lib/session-options';
import { useStudioStore } from '@/stores/use-studio-store';
import { TempoControl } from './TempoControl';
import type { StudioLens } from './StageLensBar';
import { TRACK_COLOR_MAP } from './track-colors';

interface VibeLensProps {
  onOpenAi: () => void;
  onSelectLens: (lens: StudioLens) => void;
  onApplyStarter: (starterId: string) => void;
}

const STARTER_ACCENTS: Record<
  string,
  { text: string; bg: string; border: string }
> = {
  amapiano: {
    text: 'text-track-melody',
    bg: 'bg-track-melody/10',
    border: 'border-track-melody/30',
  },
  lofi: {
    text: 'text-track-drums',
    bg: 'bg-track-drums/10',
    border: 'border-track-drums/30',
  },
  trap: {
    text: 'text-track-chords',
    bg: 'bg-track-chords/10',
    border: 'border-track-chords/30',
  },
  house: {
    text: 'text-track-bass',
    bg: 'bg-track-bass/10',
    border: 'border-track-bass/30',
  },
};

export function VibeLens({ onOpenAi, onSelectLens, onApplyStarter }: VibeLensProps) {
  const title = useStudioStore((s) => s.title);
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const targetDaw = useStudioStore((s) => s.targetDaw);
  const loopBars = useStudioStore((s) => s.loopBars);
  const tracks = useStudioStore((s) => s.tracks);
  const guideSteps = useStudioStore((s) => s.guideSteps);
  const checkpoints = useStudioStore((s) => s.checkpoints);
  const setTitle = useStudioStore((s) => s.setTitle);
  const beginEditHistory = useStudioStore((s) => s.beginEditHistory);
  const endEditHistory = useStudioStore((s) => s.endEditHistory);
  const setMusicalKey = useStudioStore((s) => s.setMusicalKey);
  const setScale = useStudioStore((s) => s.setScale);
  const setLoopBars = useStudioStore((s) => s.setLoopBars);

  const completedSteps = guideSteps.filter((step) => step.completed).length;
  const guideProgress =
    guideSteps.length > 0 ? Math.round((completedSteps / guideSteps.length) * 100) : 0;
  const keyOptions = (STUDIO_MUSICAL_KEYS as readonly string[]).includes(musicalKey)
    ? [...STUDIO_MUSICAL_KEYS]
    : [musicalKey, ...STUDIO_MUSICAL_KEYS];
  const scaleLabel =
    STUDIO_SCALE_OPTIONS.find((option) => option.value === scale)?.label ?? scale;
  const scaleOptions = STUDIO_SCALE_OPTIONS.some((option) => option.value === scale)
    ? [...STUDIO_SCALE_OPTIONS]
    : [{ value: scale, label: scale }, ...STUDIO_SCALE_OPTIONS];
  const loopOptions = (STUDIO_LOOP_BAR_OPTIONS as readonly number[]).includes(loopBars)
    ? [...STUDIO_LOOP_BAR_OPTIONS]
    : [...STUDIO_LOOP_BAR_OPTIONS, loopBars].sort((a, b) => a - b);

  return (
    <div className="h-full overflow-y-auto bg-studio-bg">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-5 p-4 sm:p-6 lg:p-7">
        <section className="grid gap-4 lg:grid-cols-[1.3fr_0.7fr]">
          <div className="relative overflow-hidden rounded-2xl border border-studio-border bg-studio-card p-5 sm:p-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-primary/10 to-transparent"
            />
            <div className="relative">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className="border-primary/30 bg-primary/10 text-primary"
                >
                  Vibe
                </Badge>
                <span className="text-[11px] text-studio-muted">Direction &amp; mood</span>
              </div>

              <div className="group relative mt-4">
                <label className="block">
                  <span className="sr-only">Session title</span>
                  <Input
                    value={title}
                    onFocus={beginEditHistory}
                    onChange={(event) => setTitle(event.target.value)}
                    onBlur={() => {
                      if (!title.trim()) setTitle('Untitled Session');
                      endEditHistory();
                    }}
                    maxLength={80}
                    placeholder="Untitled session"
                    className="h-auto w-full border-0 border-b border-transparent bg-transparent px-0 py-0 pr-8 font-display text-2xl font-semibold tracking-tight text-studio-fg shadow-none transition-colors placeholder:text-studio-muted/60 hover:border-studio-border focus-visible:border-primary focus-visible:ring-0 dark:bg-transparent sm:text-3xl"
                  />
                </label>
                <Pencil
                  aria-hidden="true"
                  className="pointer-events-none absolute right-1 top-1/2 size-4 -translate-y-1/2 text-studio-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                />
              </div>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-studio-muted">
                Set the pocket, key, and energy of the session. Start from a curated
                vibe or bring a reference to the Co-Producer.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                <Badge variant="secondary" className="font-mono text-[11px]">
                  4/4
                </Badge>
                <Badge variant="secondary" className="text-[11px]">
                  {dawMappings[targetDaw].label}
                </Badge>
                <Badge variant="secondary" className="text-[11px]">
                  {tracks.length} stems
                </Badge>
              </div>

              <div className="mt-5 grid gap-3 border-t border-studio-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="min-w-0">
                  <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
                    Tempo
                  </span>
                  <TempoControl className="w-full justify-between" />
                </div>

                <div className="min-w-0">
                  <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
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
                      className="h-9 w-full border-studio-border bg-studio-bg text-xs"
                    >
                      <SelectValue>{musicalKey}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {keyOptions.map((key) => (
                          <SelectItem key={key} value={key} className="text-xs">
                            {key}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <div className="min-w-0">
                  <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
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
                      className="h-9 w-full border-studio-border bg-studio-bg text-xs"
                    >
                      <SelectValue>{scaleLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {scaleOptions.map((option) => (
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

                <div className="min-w-0">
                  <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
                    Loop length
                  </span>
                  <Select
                    value={String(loopBars)}
                    onValueChange={(value) => {
                      const next = Number(value);
                      if (Number.isFinite(next)) setLoopBars(next);
                    }}
                  >
                    <SelectTrigger
                      aria-label="Loop length in bars"
                      className="h-9 w-full border-studio-border bg-studio-bg text-xs"
                    >
                      <SelectValue>
                        {loopBars} {loopBars === 1 ? 'bar' : 'bars'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {loopOptions.map((bars) => (
                          <SelectItem
                            key={bars}
                            value={String(bars)}
                            className="text-xs"
                          >
                            {bars} {bars === 1 ? 'bar' : 'bars'}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button size="sm" className="gap-1.5 text-xs" onClick={onOpenAi}>
                  <Sparkles className="size-3.5" />
                  Open Co-Producer
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 border-studio-border bg-studio-elevated text-xs"
                  onClick={() => onSelectLens('arrange')}
                >
                  <LayoutGrid className="size-3.5" />
                  Open Arrange
                </Button>
              </div>
            </div>
          </div>

          <aside className="flex flex-col gap-4 rounded-2xl border border-studio-border bg-studio-card p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-studio-muted">
                Session snapshot
              </h2>
              <Layers3 className="size-4 text-studio-muted" />
            </div>

            <div className="flex flex-col gap-1.5">
              {tracks.map((track) => {
                const color = TRACK_COLOR_MAP[track.role];
                return (
                  <div
                    key={track.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-studio-border/70 bg-studio-bg/50 px-2.5 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={cn('size-2 shrink-0 rounded-full', color.bgClass)}
                      />
                      <span className="truncate text-xs font-medium text-studio-fg">
                        {track.name}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-studio-muted">
                      {track.notes.length} notes
                    </span>
                  </div>
                );
              })}
              {tracks.length === 0 && (
                <p className="text-xs text-studio-muted">
                  No tracks yet. Ask the Co-Producer or load a starter below.
                </p>
              )}
            </div>

            <div className="border-t border-studio-border pt-3">
              <div className="flex items-center justify-between text-[11px] text-studio-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-3.5 text-primary" />
                  DAW guide
                </span>
                <span className="font-mono">
                  {completedSteps}/{guideSteps.length}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-studio-elevated">
                <div
                  className="h-full rounded-full bg-primary transition-[width]"
                  style={{ width: `${guideProgress}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-studio-border pt-3 text-[11px] text-studio-muted">
              <span className="inline-flex items-center gap-1.5">
                <Clock3 className="size-3.5" />
                Checkpoints
              </span>
              <span className="font-mono">{checkpoints.length}</span>
            </div>

            <Button
              size="sm"
              variant="outline"
              className="mt-auto w-full gap-1.5 border-studio-border bg-studio-elevated text-xs"
              onClick={() => onSelectLens('deliver')}
            >
              Prepare stems in Deliver
              <ArrowRight className="size-3.5" />
            </Button>
          </aside>
        </section>

        <section aria-labelledby="vibe-starters-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                id="vibe-starters-heading"
                className="font-display text-lg font-semibold tracking-tight text-studio-fg"
              >
                Vibe starters
              </h2>
              <p className="mt-1 text-xs text-studio-muted">
                Four-bar starting points with MIDI, sound patches, and DAW guide steps.
              </p>
            </div>
            <span className="font-mono text-[11px] text-studio-muted">
              {VIBE_STARTERS.length} presets
            </span>
          </div>

          <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {VIBE_STARTERS.map((starter) => {
              const accent = STARTER_ACCENTS[starter.id] ?? STARTER_ACCENTS.amapiano!;
              const isCurrent = title === starter.title;
              return (
                <article
                  key={starter.id}
                  className={cn(
                    'flex flex-col rounded-2xl border bg-studio-card p-4 transition-colors hover:bg-studio-elevated/40',
                    isCurrent ? accent.border : 'border-studio-border',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={cn(
                        'grid size-8 place-items-center rounded-lg',
                        accent.bg,
                        accent.text,
                      )}
                    >
                      <Sparkles className="size-4" />
                    </span>
                    <div className="flex items-center gap-1.5">
                      {isCurrent && (
                        <Badge variant="secondary" className="text-[10px]">
                          Current
                        </Badge>
                      )}
                      <span className="font-mono text-[10px] text-studio-muted">
                        {starter.bpm} BPM
                      </span>
                    </div>
                  </div>

                  <h3 className="mt-3 text-sm font-semibold text-studio-fg">
                    {starter.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-3 text-xs leading-5 text-studio-muted">
                    {starter.description}
                  </p>

                  <dl className="mt-3 flex-1 space-y-2 border-t border-studio-border pt-3 text-[11px]">
                    <div>
                      <dt className="text-studio-muted/80">Harmony</dt>
                      <dd className="mt-0.5 font-mono text-studio-fg/90">
                        {starter.harmony}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-studio-muted/80">Groove</dt>
                      <dd className="mt-0.5 leading-4 text-studio-fg/80">
                        {starter.groove}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-studio-border pt-3 text-[10px] text-studio-muted">
                    <span className="font-mono">
                      {starter.musicalKey} {starter.scale}
                    </span>
                    <span>{starter.tracks.length} stems</span>
                  </div>

                  <Button
                    size="sm"
                    variant={isCurrent ? 'secondary' : 'outline'}
                    className="mt-3 w-full gap-1.5 border-studio-border text-xs"
                    aria-label={`${isCurrent ? 'Reload' : 'Load'} ${starter.title} starter`}
                    onClick={() => onApplyStarter(starter.id)}
                  >
                    {isCurrent ? 'Reload starter' : 'Load starter'}
                    <ArrowRight className="size-3.5" />
                  </Button>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
