'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  AudioLines,
  FolderOpen,
  Layers3,
  LogIn,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { VIBE_STARTERS } from '@velodeck/shared';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@velodeck/ui/components/alert-dialog';
import { Button, buttonVariants } from '@velodeck/ui/components/button';
import { Input } from '@velodeck/ui/components/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@velodeck/ui/components/select';
import { Skeleton } from '@velodeck/ui/components/skeleton';
import { PageContainer } from '@/components/app-shell/PageContainer';
import { CreateProjectDialog } from '@/components/projects/CreateProjectDialog';
import { StarterMidiPreview } from '@/components/projects/StarterMidiPreview';
import { useProjects, type ProjectSummary } from '@/hooks/use-projects';
import { STUDIO_SCALE_OPTIONS } from '@/lib/session-options';

const STARTER_ACCENTS: Record<string, string> = {
  amapiano: 'var(--track-melody)',
  lofi: 'var(--track-drums)',
  trap: 'var(--track-chords)',
  house: 'var(--track-bass)',
};

type ProjectSort = 'updated' | 'title' | 'bpm';

const SORT_LABELS: Record<ProjectSort, string> = {
  updated: 'Recently updated',
  title: 'Title A to Z',
  bpm: 'Tempo, low to high',
};

function formatUpdatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getScaleLabel(scale: string): string {
  return STUDIO_SCALE_OPTIONS.find((option) => option.value === scale)?.label ?? scale;
}

function ProjectsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    projects,
    loading,
    error,
    isAuthenticated,
    refresh,
    createProject,
    deleteProject,
  } = useProjects();

  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<ProjectSort>('updated');
  const [pendingDelete, setPendingDelete] = useState<ProjectSummary | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const visibleProjects = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = term
      ? projects.filter((proj) =>
          [proj.title, proj.musicalKey, proj.scale, getScaleLabel(proj.scale)].some(
            (value) => value.toLowerCase().includes(term),
          ),
        )
      : projects;
    return [...filtered].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'bpm') return a.bpm - b.bpm;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [projects, query, sortBy]);

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    setNewDialogOpen(true);
    router.replace('/projects');
  }, [router, searchParams]);

  function openNewDialog() {
    setNewDialogOpen(true);
  }

  async function launchStarter(starter: (typeof VIBE_STARTERS)[number]) {
    if (!isAuthenticated) {
      router.push('/sign-in?redirect=/projects');
      return;
    }
    setCreatingId(starter.id);
    try {
      const { project: created } = await createProject({
        title: starter.title,
        bpm: starter.bpm,
        musicalKey: starter.musicalKey,
        scale: starter.scale,
        starterId: starter.id,
      });
      if (created) {
        router.push(`/studio/${created.id}`);
      }
    } finally {
      setCreatingId(null);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeletingId(pendingDelete.id);
    try {
      await deleteProject(pendingDelete.id);
    } finally {
      setDeletingId(null);
      setPendingDelete(null);
    }
  }

  return (
    <PageContainer width="wide" className="flex flex-col gap-9">
      <section className="grid overflow-hidden rounded-md border border-studio-border bg-studio-card lg:grid-cols-[1.05fr_0.95fr]">
        <div className="flex flex-col items-start justify-center gap-6 p-6 sm:p-9 lg:p-10">
          <div className="space-y-3">
            <h1 className="max-w-[13ch] font-display text-4xl font-semibold leading-[1.04] tracking-tight sm:text-5xl">
              Start with a pocket. Build a track.
            </h1>
            <p className="max-w-xl text-sm leading-6 text-studio-muted sm:text-base">
              Open a saved session, sketch from a four-bar arrangement, or start with a blank studio.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button onClick={openNewDialog} className="gap-2 font-semibold">
              <Plus className="size-4" />
              New project
            </Button>
            <Link
              href="/sandbox"
              className={buttonVariants({
                variant: 'outline',
                className: 'gap-2 border-studio-border bg-transparent',
              })}
            >
              <Play className="size-3.5" />
              Open sandbox
            </Link>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-studio-border pt-4 text-xs text-studio-muted">
            <span className="inline-flex items-center gap-2">
              <Layers3 className="size-3.5 text-primary" />
              Editable tracks
            </span>
            <span className="inline-flex items-center gap-2">
              <AudioLines className="size-3.5 text-primary" />
              MIDI and WAV export
            </span>
          </div>
        </div>

        <div className="flex min-w-0 flex-col justify-between border-t border-studio-border bg-studio-bg/60 p-5 sm:p-7 lg:border-l lg:border-t-0">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium">Pattern preview</p>
              <p className="mt-1 text-xs text-studio-muted">{VIBE_STARTERS[0].title}</p>
            </div>
            <div className="shrink-0 text-right font-mono text-xs text-studio-muted">
              <p>{VIBE_STARTERS[0].bpm} BPM</p>
              <p className="mt-1">{VIBE_STARTERS[0].musicalKey} {VIBE_STARTERS[0].scale}</p>
            </div>
          </div>
          <StarterMidiPreview
            starter={VIBE_STARTERS[0]}
            className="mt-5 h-36 w-full text-studio-muted sm:h-40"
          />
          <div className="mt-4 flex items-center justify-between border-t border-studio-border pt-3 text-[11px] text-studio-muted">
            <span>Four-bar MIDI arrangement</span>
            <span className="font-mono">4 / 4</span>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="sessions-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="sessions-heading" className="font-display text-xl font-semibold tracking-tight">
              Your sessions
            </h2>
            <p className="mt-1 text-xs text-studio-muted">Saved work, ready to pick up.</p>
          </div>
          {isAuthenticated && (
            <span className="font-mono text-xs text-studio-muted">
              {query.trim()
                ? `${visibleProjects.length} of ${projects.length} shown`
                : `${String(projects.length).padStart(2, '0')} saved`}
            </span>
          )}
        </div>

        {isAuthenticated && projects.length > 0 && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-studio-muted" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search sessions by title, key, or scale"
                aria-label="Search sessions"
                className="border-studio-border bg-studio-card pl-8 text-xs"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-studio-muted hover:text-studio-fg"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <Select
              value={sortBy}
              onValueChange={(value) => {
                if (value) setSortBy(value as ProjectSort);
              }}
            >
              <SelectTrigger
                aria-label="Sort sessions"
                className="h-8 w-full border-studio-border bg-studio-card text-xs sm:w-[190px]"
              >
                <SelectValue>{SORT_LABELS[sortBy]}</SelectValue>
              </SelectTrigger>
              <SelectContent className="border border-studio-border bg-studio-card text-studio-fg">
                <SelectGroup>
                  {(Object.keys(SORT_LABELS) as ProjectSort[]).map((option) => (
                    <SelectItem key={option} value={option} className="text-xs">
                      {SORT_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-xs text-destructive sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void refresh()}
              className="shrink-0 gap-1.5 border-destructive/40 bg-transparent text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <RefreshCw className="size-3.5" />
              Try again
            </Button>
          </div>
        )}

        {!isAuthenticated ? (
          <div className="flex flex-col gap-4 rounded-md border border-studio-border bg-studio-card p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">Sign in to keep your sessions close.</p>
              <p className="mt-1 text-sm text-studio-muted">
                Your saved sessions and exports live here.
              </p>
            </div>
            <Link
              href="/sign-in?redirect=/projects"
              className={buttonVariants({
                size: 'sm',
                className: 'shrink-0 gap-2 font-semibold',
              })}
            >
              <LogIn className="size-3.5" />
              Sign in
            </Link>
          </div>
        ) : loading ? (
          <div className="flex flex-col gap-2" role="status">
            <span className="sr-only">Loading sessions</span>
            <Skeleton className="h-[74px] rounded-md" />
            <Skeleton className="h-[74px] rounded-md" />
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col gap-3 rounded-md border border-dashed border-studio-border bg-studio-card/50 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">No saved sessions yet.</p>
              <p className="mt-1 text-sm text-studio-muted">
                Launch a groove below or create a blank project to get started.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={openNewDialog}
              className="shrink-0 gap-2 border-studio-border"
            >
              <Plus className="size-3.5" />
              Create project
            </Button>
          </div>
        ) : visibleProjects.length === 0 ? (
          <div className="flex flex-col gap-3 rounded-md border border-dashed border-studio-border bg-studio-card/50 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">No sessions match your search.</p>
              <p className="mt-1 text-sm text-studio-muted">
                Try a different title, key, or scale.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setQuery('')}
              className="shrink-0 gap-2 border-studio-border"
            >
              Clear search
            </Button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-studio-border bg-studio-card">
            {visibleProjects.map((proj) => (
              <article
                key={proj.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-studio-border px-4 py-3.5 last:border-b-0 sm:px-5 md:grid-cols-[minmax(0,1fr)_88px_136px_auto]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid size-9 shrink-0 place-items-center rounded-md border border-studio-border bg-studio-bg text-primary">
                    <AudioLines className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-medium">{proj.title}</h3>
                    <p className="mt-1 truncate font-mono text-[11px] text-studio-muted">
                      {proj.loopBars} {proj.loopBars === 1 ? 'bar' : 'bars'} · Updated{' '}
                      {formatUpdatedAt(proj.updatedAt)}
                    </p>
                  </div>
                </div>
                <span className="hidden font-mono text-xs text-studio-muted md:block">
                  {proj.bpm} BPM
                </span>
                <span className="hidden truncate text-xs text-studio-muted md:block">
                  {proj.musicalKey} {getScaleLabel(proj.scale)}
                </span>
                <div className="flex items-center justify-end gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8 text-studio-muted hover:text-destructive"
                    onClick={() => setPendingDelete(proj)}
                    aria-label={`Delete ${proj.title}`}
                    title="Delete project"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                  <Link
                    href={`/studio/${proj.id}`}
                    className={buttonVariants({
                      size: 'sm',
                      className: 'gap-2 font-semibold',
                    })}
                  >
                    <FolderOpen className="size-3.5" />
                    <span className="hidden sm:inline">Open studio</span>
                    <span className="sm:hidden">Open</span>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="starters-heading">
        <div className="flex flex-col gap-4">
          <div>
            <h2 id="starters-heading" className="font-display text-xl font-semibold tracking-tight">
              Start with a groove
            </h2>
            <p className="mt-1 text-xs text-studio-muted">
              Four-bar arrangements with harmony, sounds, and a ready musical idea.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          {VIBE_STARTERS.map((starter) => (
            <article
              key={starter.id}
              className="group flex min-w-0 flex-col overflow-hidden rounded-md border border-studio-border bg-studio-card transition-colors hover:border-studio-muted/50"
            >
              <div className="border-b border-studio-border bg-studio-bg/60 px-3 py-2">
                <StarterMidiPreview
                  starter={starter}
                  className="h-[92px] w-full text-studio-muted sm:h-[102px]"
                />
              </div>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="flex min-w-0 items-center gap-2 font-display text-base font-semibold tracking-tight text-studio-fg">
                      <span
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            STARTER_ACCENTS[starter.id] ?? 'var(--primary)',
                        }}
                      />
                      <span className="truncate">{starter.title}</span>
                    </h3>
                    <p className="mt-1 text-[11px] text-studio-muted">
                      {starter.bpm} BPM <span className="px-1 text-studio-border">/</span>{' '}
                      {starter.musicalKey} {getScaleLabel(starter.scale)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md border border-studio-border px-2 py-1 font-mono text-[10px] text-studio-muted">
                    {starter.timeSignature}
                  </span>
                </div>
                <p className="mt-3 min-h-[3.5rem] text-xs leading-5 text-studio-muted">
                  {starter.description}
                </p>
                <div className="mt-3 border-t border-studio-border pt-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-studio-muted">
                    Harmony
                  </p>
                  <p className="mt-1 text-xs leading-5 text-studio-fg">{starter.harmony}</p>
                </div>
                <p className="mt-3 flex-1 text-[11px] leading-[1.6] text-studio-muted">
                  {starter.groove}
                </p>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-studio-border pt-3">
                  <span className="truncate text-[10px] text-studio-muted">
                    {starter.tracks.length} editable{' '}
                    {starter.tracks.length === 1 ? 'track' : 'tracks'}
                  </span>
                  <Button
                    size="sm"
                    disabled={creatingId === starter.id}
                    className="shrink-0 gap-1.5 text-xs font-semibold"
                    onClick={() => void launchStarter(starter)}
                  >
                    {creatingId === starter.id ? (
                      'Creating...'
                    ) : (
                      <>
                        <Plus className="size-3.5" />
                        Launch
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <CreateProjectDialog
        open={newDialogOpen}
        onOpenChange={setNewDialogOpen}
        isAuthenticated={isAuthenticated}
        createProject={createProject}
        onCreated={(project) => {
          setNewDialogOpen(false);
          router.push(`/studio/${project.id}`);
        }}
        onRequireAuth={() => {
          setNewDialogOpen(false);
          router.push('/sign-in?redirect=/projects');
        }}
      />

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && deletingId === null) setPendingDelete(null);
        }}
      >
        <AlertDialogContent className="border border-studio-border bg-studio-card text-studio-fg">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this session?</AlertDialogTitle>
            <AlertDialogDescription className="text-studio-muted">
              {pendingDelete
                ? `“${pendingDelete.title}” will be removed from your projects. This cannot be undone.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingId !== null}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deletingId !== null}
              onClick={() => void confirmDelete()}
            >
              {deletingId !== null ? 'Deleting...' : 'Delete session'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContainer>
  );
}

export default function ProjectsPage() {
  return (
    <Suspense
      fallback={
        <PageContainer width="wide">
          <Skeleton className="h-80 rounded-md" />
        </PageContainer>
      }
    >
      <ProjectsPageContent />
    </Suspense>
  );
}
