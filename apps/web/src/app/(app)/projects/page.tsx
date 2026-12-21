'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AudioLines,
  FolderOpen,
  Layers3,
  LogIn,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { dawMappings, VIBE_STARTERS, type TargetDaw } from '@velodeck/shared';
import { Button, buttonVariants } from '@velodeck/ui/components/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@velodeck/ui/components/dialog';
import { Field, FieldGroup, FieldLabel } from '@velodeck/ui/components/field';
import { Input } from '@velodeck/ui/components/input';
import { Skeleton } from '@velodeck/ui/components/skeleton';
import { cn } from '@velodeck/ui/lib/utils';
import { PageContainer } from '@/components/app-shell/PageContainer';
import { StarterMidiPreview } from '@/components/projects/StarterMidiPreview';
import { useProjects } from '@/hooks/use-projects';

const DAW_LIST: { id: TargetDaw; label: string }[] = [
  { id: 'fl_desktop', label: dawMappings.fl_desktop.label },
  { id: 'fl_mobile', label: dawMappings.fl_mobile.label },
  { id: 'garageband', label: dawMappings.garageband.label },
  { id: 'general_midi', label: dawMappings.general_midi.label },
];

const STARTER_ACCENTS: Record<string, string> = {
  amapiano: '#b7ef6b',
  lofi: '#f5ad64',
  trap: '#f1bc53',
  house: '#ed82cb',
};

function ProjectsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { projects, loading, isAuthenticated, createProject, deleteProject } =
    useProjects();

  const [selectedDaw, setSelectedDaw] = useState<TargetDaw>('fl_mobile');
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [customTitle, setCustomTitle] = useState('Untitled_Groove');
  const [customBpm, setCustomBpm] = useState(120);
  const [customKey, setCustomKey] = useState('F');
  const [customScale, setCustomScale] = useState('minor');

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    setNewDialogOpen(true);
    router.replace('/projects');
  }, [router, searchParams]);

  async function launchStarter(starter: (typeof VIBE_STARTERS)[number]) {
    if (!isAuthenticated) {
      router.push('/sign-in?redirect=/projects');
      return;
    }
    setCreatingId(starter.id);
    try {
      const created = await createProject({
        title: starter.title,
        targetDaw: selectedDaw,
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

  async function handleCreateCustom(e: React.FormEvent) {
    e.preventDefault();
    if (!isAuthenticated) {
      router.push('/sign-in?redirect=/projects');
      return;
    }
    setCreatingId('custom');
    try {
      const created = await createProject({
        title: customTitle.trim() || 'Untitled_Groove',
        targetDaw: selectedDaw,
        bpm: customBpm,
        musicalKey: customKey,
        scale: customScale,
        starterId: 'blank',
      });
      if (created) {
        setNewDialogOpen(false);
        router.push(`/studio/${created.id}`);
      }
    } finally {
      setCreatingId(null);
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
            <Button
              onClick={() => setNewDialogOpen(true)}
              className="gap-2 bg-[#b7ef6b] font-semibold text-[#11160f] hover:bg-[#c7f88a]"
            >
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
              <Layers3 className="size-3.5 text-[#b7ef6b]" />
              Four editable stems
            </span>
            <span className="inline-flex items-center gap-2">
              <AudioLines className="size-3.5 text-[#b7ef6b]" />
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
              {String(projects.length).padStart(2, '0')} saved
            </span>
          )}
        </div>

        {!isAuthenticated ? (
          <div className="flex flex-col gap-4 rounded-md border border-studio-border bg-studio-card p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">Sign in to keep your sessions close.</p>
              <p className="mt-1 text-sm text-studio-muted">
                Your cloud projects, stem packs, and DAW checklists live here.
              </p>
            </div>
            <Link
              href="/sign-in?redirect=/projects"
              className={buttonVariants({
                size: 'sm',
                className:
                  'shrink-0 gap-2 bg-[#b7ef6b] font-semibold text-[#11160f] hover:bg-[#c7f88a]',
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
              onClick={() => setNewDialogOpen(true)}
              className="shrink-0 gap-2 border-studio-border"
            >
              <Plus className="size-3.5" />
              Create project
            </Button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-studio-border bg-studio-card">
            {projects.map((proj) => (
              <article
                key={proj.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-studio-border px-4 py-3.5 last:border-b-0 sm:px-5 md:grid-cols-[minmax(0,1fr)_100px_160px_auto]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid size-9 shrink-0 place-items-center rounded-md border border-studio-border bg-studio-bg text-[#b7ef6b]">
                    <AudioLines className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-medium">{proj.title}</h3>
                    <p className="mt-1 truncate font-mono text-[11px] text-studio-muted md:hidden">
                      {proj.bpm} BPM · {proj.musicalKey} {proj.scale}
                    </p>
                  </div>
                </div>
                <span className="hidden font-mono text-xs text-studio-muted md:block">
                  {proj.bpm} BPM
                </span>
                <span className="hidden truncate text-xs text-studio-muted md:block">
                  {dawMappings[proj.targetDaw]?.label ?? proj.targetDaw}
                </span>
                <div className="flex items-center justify-end gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8 text-studio-muted hover:text-destructive"
                    onClick={() => void deleteProject(proj.id)}
                    aria-label={`Delete ${proj.title}`}
                    title="Delete project"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                  <Link
                    href={`/studio/${proj.id}`}
                    className={buttonVariants({
                      size: 'sm',
                      className:
                        'gap-2 bg-[#b7ef6b] font-semibold text-[#11160f] hover:bg-[#c7f88a]',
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
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h2 id="starters-heading" className="font-display text-xl font-semibold tracking-tight">
              Start with a groove
            </h2>
            <p className="mt-1 text-xs text-studio-muted">
              Four-bar arrangements with harmony, patches, and mix guidance already in place.
            </p>
          </div>
          <div
            className="flex w-fit max-w-full flex-wrap gap-1 rounded-md border border-studio-border bg-studio-card p-1"
            role="group"
            aria-label="Choose a target DAW"
          >
            {DAW_LIST.map((daw) => (
              <button
                key={daw.id}
                type="button"
                aria-pressed={selectedDaw === daw.id}
                onClick={() => setSelectedDaw(daw.id)}
                className={cn(
                  'rounded-md px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b7ef6b] focus-visible:ring-offset-2 focus-visible:ring-offset-studio-card',
                  selectedDaw === daw.id
                    ? 'bg-[#b7ef6b] text-[#11160f]'
                    : 'text-studio-muted hover:bg-studio-elevated hover:text-studio-fg',
                )}
              >
                {daw.label}
              </button>
            ))}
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
                        style={{ backgroundColor: STARTER_ACCENTS[starter.id] ?? '#b7ef6b' }}
                      />
                      <span className="truncate">{starter.title}</span>
                    </h3>
                    <p className="mt-1 text-[11px] text-studio-muted">
                      {starter.bpm} BPM <span className="px-1 text-studio-border">/</span>{' '}
                      {starter.musicalKey} {starter.scale}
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
                    {dawMappings[selectedDaw].label} · 4 stems
                  </span>
                  <Button
                    size="sm"
                    disabled={creatingId === starter.id}
                    className="shrink-0 gap-1.5 bg-[#b7ef6b] text-xs font-semibold text-[#11160f] hover:bg-[#c7f88a]"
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

      <Dialog open={newDialogOpen} onOpenChange={setNewDialogOpen}>
        <DialogContent className="border border-studio-border bg-studio-card text-studio-fg sm:max-w-2xl sm:rounded-md">
          <DialogHeader className="border-studio-border">
            <DialogTitle>Create New Project</DialogTitle>
            <DialogDescription className="text-studio-muted">
              Start with an empty arrangement, then build your beat with the Studio or AI co-producer.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCustom} className="flex min-h-0 flex-1 flex-col">
            <DialogBody>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="proj-title">Project Title</FieldLabel>
                  <Input
                    id="proj-title"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    className="border-studio-border bg-studio-bg"
                  />
                </Field>
                <div className="grid grid-cols-3 gap-3">
                  <Field>
                    <FieldLabel htmlFor="proj-bpm">BPM</FieldLabel>
                    <Input
                      id="proj-bpm"
                      type="number"
                      min={40}
                      max={240}
                      value={customBpm}
                      onChange={(e) => setCustomBpm(Number(e.target.value))}
                      className="border-studio-border bg-studio-bg"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="proj-key">Key</FieldLabel>
                    <Input
                      id="proj-key"
                      value={customKey}
                      onChange={(e) => setCustomKey(e.target.value)}
                      className="border-studio-border bg-studio-bg"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="proj-scale">Scale</FieldLabel>
                    <Input
                      id="proj-scale"
                      value={customScale}
                      onChange={(e) => setCustomScale(e.target.value)}
                      className="border-studio-border bg-studio-bg"
                    />
                  </Field>
                </div>
                <p className="text-xs leading-5 text-studio-muted">
                  Blank project — no demo tracks or MIDI patterns will be added. Choose a vibe starter
                  on the Projects page when you want a pre-built arrangement.
                </p>
              </FieldGroup>
            </DialogBody>
            <DialogFooter className="border-studio-border">
              <Button
                type="submit"
                disabled={creatingId === 'custom'}
                className="bg-[#b7ef6b] font-semibold text-[#11160f] hover:bg-[#c7f88a]"
              >
                {creatingId === 'custom' ? 'Creating...' : 'Create Blank Project'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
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
