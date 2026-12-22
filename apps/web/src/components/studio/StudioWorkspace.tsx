'use client';

import { useEffect, useRef, useState } from 'react';
import type { UIMessage } from 'ai';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type {
  DrumKitPatch,
  PreviewNote,
  SamplerPatch,
  SandboxTrackPreset,
  StudioGuideStep,
  SynthPatch,
  TargetDaw,
  TrackRole,
} from '@velodeck/shared';
import {
  ArrangementClipSchema,
  TrackEffectSchema,
  TrackScaleOverrideSchema,
} from '@velodeck/shared';
import { useAuth } from '@/hooks/use-auth';
import { getAuthHeaders } from '@/lib/auth-client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@velodeck/ui/components/dialog';
import { Button, buttonVariants } from '@velodeck/ui/components/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@velodeck/ui/components/sheet';
import { useStudioStore } from '@/stores/use-studio-store';
import { StudioHeader } from './StudioHeader';
import { StageLensBar, type StudioLens } from './StageLensBar';
import { TrackMixerRail } from './TrackMixerRail';
import { PlaylistCanvas } from './PlaylistCanvas';
import { RightStudioRack } from './RightStudioRack';
import { VibeLens } from './VibeLens';
import { ShapeLens } from './ShapeLens';
import { DeliverLens } from './DeliverLens';
import { TransportBar } from './TransportBar';
import { AiCoProducerPanel } from './AiCoProducerPanel';

interface StudioWorkspaceProps {
  initialProjectId?: string;
}

const LENS_SHORTCUTS: Record<string, StudioLens> = {
  '1': 'vibe',
  '2': 'arrange',
  '3': 'shape',
  '4': 'deliver',
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.closest('[contenteditable="true"]') !== null
  );
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.closest(
      'button, a, [role="button"], [role="slider"], [role="tab"], [role="combobox"], [role="menuitem"], [role="option"]',
    ) !== null
  );
}

export function StudioWorkspace({ initialProjectId }: StudioWorkspaceProps = {}) {
  const router = useRouter();
  const { isAuthenticated, isPending: isAuthPending } = useAuth();
  const isGuest = !isAuthenticated;
  const projectId = useStudioStore((s) => s.projectId);

  const [projectLoadState, setProjectLoadState] = useState<{
    projectId: string | null;
    status: 'loading' | 'ready' | 'error';
    message?: string;
  }>(() =>
    initialProjectId
      ? { projectId: initialProjectId, status: 'loading' }
      : { projectId: null, status: 'ready' },
  );
  const [lens, setLens] = useState<StudioLens>('arrange');
  const [aiOpen, setAiOpen] = useState(false);
  const [mobileRackOpen, setMobileRackOpen] = useState(false);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [contextChip, setContextChip] = useState<string | null>(null);
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [loadedChatMessages, setLoadedChatMessages] = useState<UIMessage[]>([]);
  const [chatSessions, setChatSessions] = useState<
    Array<{ id: string; title: string; updatedAt: string; activeStreamId?: string | null }>
  >([]);

  const togglePlay = useStudioStore((s) => s.togglePlay);
  const selectTrack = useStudioStore((s) => s.selectTrack);
  const isInKeyMode = useStudioStore((s) => s.isInKeyMode);
  const setInKeyMode = useStudioStore((s) => s.setInKeyMode);
  const hydrateProject = useStudioStore((s) => s.hydrateProject);
  const applyVibeStarter = useStudioStore((s) => s.applyVibeStarter);
  const isDirty = useStudioStore((s) => s.isDirty);
  const isSaving = useStudioStore((s) => s.isSaving);
  const setSaving = useStudioStore((s) => s.setSaving);
  const markSaved = useStudioStore((s) => s.markSaved);

  // Load DB-backed project when initialProjectId is provided
  useEffect(() => {
    if (!initialProjectId) {
      setProjectLoadState({ projectId: null, status: 'ready' });
      return;
    }
    if (isAuthPending) return;
    if (!isAuthenticated) {
      setProjectLoadState({
        projectId: initialProjectId,
        status: 'error',
        message: 'Sign in to open this saved project.',
      });
      return;
    }

    let cancelled = false;
    setProjectLoadState({ projectId: initialProjectId, status: 'loading' });

    async function loadProject() {
      try {
        const res = await fetch(`/api/projects/${initialProjectId}`, {
          headers: { ...getAuthHeaders() },
        });
        if (!res.ok) {
          throw new Error(
            res.status === 404
              ? 'This project was not found or you do not have access to it.'
              : `Project loading failed (${res.status}).`,
          );
        }
        const data = (await res.json()) as {
          project: {
            id: string;
            title: string;
            targetDaw: TargetDaw;
            bpm: number;
            loopBars: number;
            musicalKey: string;
            scale: string;
          };
          artifacts: Array<{
            id: string;
            packId: string;
            trackRole: TrackRole;
            bars: number;
            fileName: string;
            previewNotes: PreviewNote[];
            synthPatch?: SynthPatch | DrumKitPatch | SamplerPatch | null;
            dawMappingMeta?: {
              trackName?: string;
              volume?: number;
              arrangementClips?: unknown;
              effects?: unknown;
              scaleOverride?: unknown;
            };
          }>;
          guide: { steps: StudioGuideStep[] } | null;
          chatSession: { id: string; activeStreamId: string | null } | null;
          messages: Array<{
            id: string;
            role: 'user' | 'assistant';
            parts: unknown[];
            createdAt?: string;
          }>;
        };
        if (cancelled) return;
        if (!data.project || data.project.id !== initialProjectId) {
          throw new Error('The requested project could not be loaded.');
        }

        // Group by latest packId. An empty artifact list is a valid blank project.
        const latestPackId = data.artifacts[0]?.packId;
        const latestArtifacts = latestPackId
          ? data.artifacts.filter((a) => a.packId === latestPackId)
          : [];

        const loadedTracks: SandboxTrackPreset[] = latestArtifacts.map((a) => {
          const isSampler =
            Boolean(
              a.synthPatch &&
                'engine' in a.synthPatch &&
                a.synthPatch.engine === 'sampler',
            );
          const isDrum = a.trackRole === 'drums' && !isSampler;
          const parsedClips = ArrangementClipSchema.array().safeParse(
            a.dawMappingMeta?.arrangementClips,
          );
          const parsedEffects = TrackEffectSchema.array().safeParse(
            a.dawMappingMeta?.effects,
          );
          const parsedScaleOverride = TrackScaleOverrideSchema.safeParse(
            a.dawMappingMeta?.scaleOverride,
          );
          return {
            id: a.id,
            name: a.dawMappingMeta?.trackName ?? a.fileName.replace(/\.mid$/i, ''),
            role: a.trackRole,
            fileName: a.fileName,
            bars: a.bars,
            volume: a.dawMappingMeta?.volume ?? 0.85,
            muted: false,
            solo: false,
            notes: a.previewNotes ?? [],
            ...(parsedClips.success ? { arrangementClips: parsedClips.data } : {}),
            ...(parsedEffects.success ? { effects: parsedEffects.data } : {}),
            ...(parsedScaleOverride.success
              ? { scaleOverride: parsedScaleOverride.data }
              : {}),
            ...(isDrum
              ? { drumKit: (a.synthPatch as DrumKitPatch) ?? undefined }
              : isSampler
                ? { samplerPatch: (a.synthPatch as SamplerPatch) ?? undefined }
                : { synthPatch: (a.synthPatch as SynthPatch) ?? undefined }),
          };
        });

        hydrateProject({
          projectId: data.project.id,
          title: data.project.title,
          targetDaw: data.project.targetDaw,
          bpm: data.project.bpm,
          loopBars: data.project.loopBars,
          musicalKey: data.project.musicalKey,
          scale: data.project.scale,
          tracks: loadedTracks,
          guideSteps: data.guide?.steps ?? [],
          isSandbox: false,
        });
        setChatSessionId(data.chatSession?.id ?? `velodeck:${data.project.id}`);
        setLoadedChatMessages(
          data.messages.map((message) => ({
            id: message.id,
            role: message.role,
            parts: message.parts,
            ...(message.createdAt
              ? { metadata: { createdAt: message.createdAt } }
              : {}),
          })) as UIMessage[],
        );
        setProjectLoadState({ projectId: initialProjectId, status: 'ready' });

        // Chat session listing is supplemental and must not block Studio hydration.
        try {
          const sessionsResponse = await fetch(
            `/api/projects/${data.project.id}/chat-sessions`,
            { headers: { ...getAuthHeaders() } },
          );
          if (sessionsResponse.ok && !cancelled) {
            const sessionsData = (await sessionsResponse.json()) as {
              sessions: Array<{
                id: string;
                title: string;
                updatedAt: string;
                activeStreamId: string | null;
              }>;
            };
            setChatSessions(sessionsData.sessions);
          }
        } catch {
          // Keep the project usable if chat-session history is temporarily unavailable.
        }
      } catch (error) {
        if (cancelled) return;
        setProjectLoadState({
          projectId: initialProjectId ?? null,
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'The Studio project could not be loaded.',
        });
      }
    }

    void loadProject();
    return () => {
      cancelled = true;
    };
  }, [initialProjectId, isAuthenticated, isAuthPending, hydrateProject]);

  async function handleStartNewChatSession() {
    if (isGuest) {
      setLoadedChatMessages([]);
      setChatSessionId(`guest:${globalThis.crypto.randomUUID()}`);
      return;
    }
    const response = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/chat-sessions`,
      {
        method: 'POST',
        headers: { ...getAuthHeaders() },
      },
    );
    if (!response.ok) return;
    const data = (await response.json()) as {
      session: { id: string; title: string; updatedAt: string };
    };
    setChatSessionId(data.session.id);
    setLoadedChatMessages([]);
    setChatSessions((current) => [data.session, ...current]);
  }

  async function handleSelectChatSession(sessionId: string) {
    if (isGuest || sessionId === chatSessionId) return;
    const response = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/chat-sessions/${encodeURIComponent(sessionId)}`,
      { headers: { ...getAuthHeaders() } },
    );
    if (!response.ok) return;
    const data = (await response.json()) as { messages: UIMessage[] };
    setLoadedChatMessages(data.messages);
    setChatSessionId(sessionId);
  }

  function handleChatSessionTitleChange(sessionId: string, title: string) {
    setChatSessions((current) => {
      const existing = current.find((item) => item.id === sessionId);
      if (existing?.title === title) return current;
      if (!existing) {
        return [
          { id: sessionId, title, updatedAt: new Date().toISOString() },
          ...current,
        ];
      }
      return current.map((item) =>
        item.id === sessionId
          ? { ...item, title, updatedAt: new Date().toISOString() }
          : item,
      );
    });
  }

  async function handleSaveProject() {
    if (isGuest) {
      setAuthDialogOpen(true);
      return;
    }

    const state = useStudioStore.getState();
    const title = state.title.trim() || 'Untitled Session';
    setSaving(true);
    try {
      let targetId = state.projectId;

      if (state.isSandbox) {
        const createRes = await fetch('/api/projects', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            title,
            targetDaw: state.targetDaw,
            bpm: state.bpm,
            loopBars: state.loopBars,
            musicalKey: state.musicalKey,
            scale: state.scale,
          }),
        });
        if (!createRes.ok) return;
        const created = (await createRes.json()) as { project: { id: string } };
        targetId = created.project.id;
      }

      const saveRes = await fetch(`/api/projects/${targetId}/save`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          title,
          targetDaw: state.targetDaw,
          bpm: state.bpm,
          loopBars: state.loopBars,
          musicalKey: state.musicalKey,
          scale: state.scale,
          tracks: state.tracks.map((t) => ({
            id: t.id,
            name: t.name,
            role: t.role,
            fileName: t.fileName,
            bars: t.bars,
            volume: t.volume,
            notes: t.notes,
            arrangementClips: t.arrangementClips,
            synthPatch: t.synthPatch,
            samplerPatch: t.samplerPatch,
            drumKit: t.drumKit,
            effects: t.effects,
            scaleOverride: t.scaleOverride,
          })),
          guideSteps: state.guideSteps,
        }),
      });

      if (saveRes.ok) {
        markSaved();
        if (state.isSandbox) {
          router.push(`/studio/${targetId}`);
        }
      }
    } finally {
      setSaving(false);
    }
  }

  function handleSelectLens(nextLens: StudioLens) {
    setInKeyMode(false);
    setLens(nextLens);
  }

  function handleToggleEditor() {
    if (lens !== 'shape') {
      setInKeyMode(true);
      setLens('shape');
      return;
    }
    if (!isInKeyMode) {
      setInKeyMode(true);
      return;
    }
    setInKeyMode(false);
    setLens('arrange');
  }

  function handleOpenTrack(trackId: string) {
    selectTrack(trackId);
    setInKeyMode(false);
    setLens('shape');
  }

  function handleApplyStarter(starterId: string) {
    applyVibeStarter(starterId);
    setInKeyMode(false);
    setLens('arrange');
  }

  function handleAskAiEditBars(trackId: string, barStart: number, barEnd: number) {
    selectTrack(trackId);
    setContextChip(`Bars ${barStart}-${barEnd}`);
    setAiOpen(true);
  }

  const saveRef = useRef(handleSaveProject);
  saveRef.current = handleSaveProject;

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const editable = isEditableTarget(e.target);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveRef.current();
        return;
      }

      if (editable) return;

      if (
        (e.metaKey || e.ctrlKey) &&
        (e.key.toLowerCase() === 'z' || (e.ctrlKey && e.key.toLowerCase() === 'y'))
      ) {
        e.preventDefault();
        if (e.key.toLowerCase() === 'y' || e.shiftKey) {
          useStudioStore.getState().redo();
        } else {
          useStudioStore.getState().undo();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setAiOpen((v) => !v);
        return;
      }

      if (e.altKey && !e.metaKey && !e.ctrlKey) {
        const nextLens = LENS_SHORTCUTS[e.key];
        if (nextLens) {
          e.preventDefault();
          setLens(nextLens);
        }
        return;
      }

      if (e.code === 'Space' && !isInteractiveTarget(e.target)) {
        e.preventDefault();
        togglePlay();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay]);

  if (
    initialProjectId &&
    (projectLoadState.projectId !== initialProjectId ||
      projectLoadState.status !== 'ready')
  ) {
    const loadError =
      projectLoadState.projectId === initialProjectId &&
      projectLoadState.status === 'error';

    return (
      <div className="flex h-full min-h-0 w-full items-center justify-center bg-studio-bg px-6 text-studio-fg">
        <div className="max-w-md space-y-3 text-center">
          <h1 className="font-display text-xl font-semibold">
            {loadError ? 'Could not open project' : 'Loading project…'}
          </h1>
          <p className="text-sm leading-6 text-studio-muted" role={loadError ? 'alert' : 'status'}>
            {loadError
              ? projectLoadState.message ?? 'The project could not be loaded.'
              : 'Loading the saved Studio state. The demo arrangement will not be shown as a fallback.'}
          </p>
          {loadError && (
            <Link
              href="/projects"
              className={buttonVariants({ variant: 'outline', className: 'mt-2' })}
            >
              Back to projects
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-studio-bg text-studio-fg">
      <StudioHeader
        isGuest={isGuest}
        isSaving={isSaving}
        isDirty={isDirty}
        onSaveProject={() => void handleSaveProject()}
        onToggleAi={() => setAiOpen((v) => !v)}
      />

      <StageLensBar activeLens={lens} onSelectLens={handleSelectLens} />

      <div className="flex flex-1 overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {lens === 'vibe' && (
            <VibeLens
              onOpenAi={() => setAiOpen(true)}
              onSelectLens={handleSelectLens}
              onApplyStarter={handleApplyStarter}
            />
          )}

          {lens === 'arrange' && (
            <div className="flex flex-1 overflow-hidden">
              <TrackMixerRail />
              <PlaylistCanvas onOpenTrack={handleOpenTrack} />
            </div>
          )}

          {lens === 'shape' && (
            <div className="flex flex-1 overflow-hidden">
              <TrackMixerRail />
              <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                <ShapeLens onAskAiEditBars={handleAskAiEditBars} />
              </div>
            </div>
          )}

          {lens === 'deliver' && (
            <DeliverLens
              isGuest={isGuest}
              onRequestExportUpgrade={() => setAuthDialogOpen(true)}
              onSaveProject={() => void handleSaveProject()}
            />
          )}
        </div>

        {!aiOpen && (lens === 'arrange' || lens === 'shape') && (
          <div className="hidden lg:flex">
            <RightStudioRack
              isGuest={isGuest}
              onAskAiAboutSound={(trackName) => {
                setContextChip(`Sound: ${trackName}`);
                setAiOpen(true);
              }}
              onRequestExportUpgrade={() => setAuthDialogOpen(true)}
            />
          </div>
        )}

        <AiCoProducerPanel
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          contextChip={contextChip}
          onClearContextChip={() => setContextChip(null)}
          onRequireAuth={() => setAuthDialogOpen(true)}
          isGuest={isGuest}
          sessionId={chatSessionId ?? `velodeck:${projectId}`}
          initialMessages={loadedChatMessages}
          sessions={chatSessions}
          onStartNewSession={() => void handleStartNewChatSession()}
          onSelectSession={(id) => void handleSelectChatSession(id)}
          onSessionTitleChange={handleChatSessionTitleChange}
        />
      </div>

      <TransportBar
        editorOpen={lens === 'shape'}
        onToggleEditor={handleToggleEditor}
        aiOpen={aiOpen}
        onToggleAi={() => setAiOpen((v) => !v)}
        onToggleMobileRack={() => setMobileRackOpen((v) => !v)}
      />

      <div className="lg:hidden">
        <Sheet open={mobileRackOpen} onOpenChange={setMobileRackOpen}>
          <SheetContent side="right" className="w-[320px] border-studio-border bg-studio-card p-0">
            <SheetHeader className="sr-only">
              <SheetTitle>Studio Rack &amp; DAW Guide</SheetTitle>
            </SheetHeader>
            <RightStudioRack
              isGuest={isGuest}
              onAskAiAboutSound={(trackName) => {
                setMobileRackOpen(false);
                setContextChip(`Sound: ${trackName}`);
                setAiOpen(true);
              }}
              onRequestExportUpgrade={() => {
                setMobileRackOpen(false);
                setAuthDialogOpen(true);
              }}
            />
          </SheetContent>
        </Sheet>
      </div>

      <Dialog open={authDialogOpen} onOpenChange={setAuthDialogOpen}>
        <DialogContent className="border border-studio-border bg-studio-card text-studio-fg sm:max-w-lg">
          <DialogHeader className="border-studio-border">
            <DialogTitle>Save &amp; Export Your VeloDeck Session</DialogTitle>
            <DialogDescription className="text-studio-muted">
              Sign in with BetterAuth to save your sandbox beat to Neon Postgres,
              unlock 15 monthly AI prompts, and export DAW-ready `.mid` &amp; `.wav` stems.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 border-studio-border">
            <Button variant="outline" onClick={() => setAuthDialogOpen(false)}>
              Keep Jamming
            </Button>
            <Link
              href="/sign-in?redirect=/sandbox"
              className={buttonVariants({ className: 'font-semibold' })}
            >
              Continue to Sign In
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
