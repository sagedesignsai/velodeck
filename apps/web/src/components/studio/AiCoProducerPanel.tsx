'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import type {
  PreviewNote,
  SandboxTrackPreset,
  StudioGuideStep,
  SynthPatch,
  TrackRole,
} from '@velodeck/shared';
import {
  Activity,
  AlertCircle,
  Check,
  ChevronDown,
  Music2,
  Plus,
  RefreshCw,
  Replace,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import { Bubble, BubbleContent } from '@velodeck/ui/components/bubble';
import { Message, MessageContent } from '@velodeck/ui/components/message';
import {
  Chat,
  ChatTurn,
  Checkpoint,
  PromptInput,
  Reasoning,
  Tool,
} from '@velodeck/ui/components/ai-elements';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@velodeck/ui/components/sheet';
import { useStudioStore } from '@/stores/use-studio-store';
import { getAuthHeaders } from '@/lib/auth-client';
import { TRACK_COLOR_MAP } from './track-colors';

interface AiCoProducerPanelProps {
  open: boolean;
  onClose: () => void;
  contextChip: string | null;
  onClearContextChip: () => void;
  onRequireAuth: () => void;
  isGuest?: boolean;
}

const MIN_DOCK_WIDTH = 340;
const MAX_DOCK_WIDTH = 620;
const QUICK_PROMPTS = [
  'Add a warm bassline that locks with the kick',
  'Make the groove feel more human and swung',
  'Write a DAW guide for my target DAW',
] as const;

export function AiCoProducerPanel({
  open,
  onClose,
  contextChip,
  onClearContextChip,
  onRequireAuth,
  isGuest = true,
}: AiCoProducerPanelProps) {
  const [input, setInput] = useState('');
  const [guestTurns, setGuestTurns] = useState(0);
  const [dockWidth, setDockWidth] = useState(420);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [pendingTracks, setPendingTracks] = useState<SandboxTrackPreset[]>([]);
  const [applyMode, setApplyMode] = useState<'add' | 'replace'>('add');
  const [previousTracks, setPreviousTracks] = useState<SandboxTrackPreset[] | null>(null);

  const projectId = useStudioStore((s) => s.projectId);
  const targetDaw = useStudioStore((s) => s.targetDaw);
  const bpm = useStudioStore((s) => s.bpm);
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const checkpoints = useStudioStore((s) => s.checkpoints);
  const restoreCheckpoint = useStudioStore((s) => s.restoreCheckpoint);
  const patchSynthPreset = useStudioStore((s) => s.patchSynthPreset);
  const patchBarRange = useStudioStore((s) => s.patchBarRange);
  const setTracks = useStudioStore((s) => s.setTracks);
  const setGuideSteps = useStudioStore((s) => s.setGuideSteps);
  const tracks = useStudioStore((s) => s.tracks);
  const appliedToolIdsRef = useRef<Set<string>>(new Set());

  const { messages, sendMessage, status, error, regenerate } = useChat({
    transport: new DefaultChatTransport({
      api: '/api/chat',
      headers: () => getAuthHeaders(),
      body: {
        projectContext: {
          id: projectId,
          targetDaw,
          bpm,
          musicalKey,
          scale,
          timeSignature: '4/4',
        },
        guestMessageCount: guestTurns,
      },
    }),
  });

  // Sync live tool outputs (patch_synth_preset, patch_bar_range) into Zustand store
  useEffect(() => {
    for (const msg of messages) {
      if (msg.role !== 'assistant') continue;
      for (const part of msg.parts as Array<Record<string, unknown>>) {
        const partType = String(part.type ?? '');
        const toolCallId = String(part.toolCallId ?? '');
        if (!toolCallId || appliedToolIdsRef.current.has(toolCallId)) continue;
        if (part.state !== 'output-available') continue;

        const output = part.output as Record<string, unknown> | undefined;
        if (!output) continue;

        if (partType === 'tool-patch_synth_preset' && output.trackId && output.synthPatch) {
          appliedToolIdsRef.current.add(toolCallId);
          patchSynthPreset(String(output.trackId), output.synthPatch as SynthPatch);
        } else if (partType === 'tool-patch_bar_range' && output.trackId && Array.isArray(output.notes)) {
          appliedToolIdsRef.current.add(toolCallId);
          patchBarRange(
            String(output.trackId),
            Number(output.barStart ?? 1),
            Number(output.barEnd ?? 4),
            output.notes as PreviewNote[],
          );
        } else if (partType === 'tool-save_midi_artifacts' && Array.isArray(output.stems)) {
          appliedToolIdsRef.current.add(toolCallId);
          const stems = output.stems as Array<{
            trackRole: TrackRole;
            bars?: number;
            fileName: string;
            previewNotes: PreviewNote[];
            synthPatch?: SynthPatch;
          }>;
          const mappedTracks: SandboxTrackPreset[] = stems.map((st) => ({
            id: `ai-trk-${toolCallId}-${st.trackRole}-${st.fileName}`,
            name: st.fileName.replace(/\.mid$/i, ''),
            role: st.trackRole,
            fileName: st.fileName,
            bars: st.bars ?? 4,
            volume: 0.85,
            muted: false,
            solo: false,
            notes: st.previewNotes ?? [],
            synthPatch: st.synthPatch,
          }));
          if (mappedTracks.length > 0) setPendingTracks((current) => [...current, ...mappedTracks]);
        } else if (partType === 'tool-save_studio_guide' && Array.isArray(output.steps)) {
          appliedToolIdsRef.current.add(toolCallId);
          setGuideSteps(output.steps as StudioGuideStep[]);
        }
      }
    }
  }, [messages, patchBarRange, patchSynthPreset, setGuideSteps, setTracks]);

  const isLoading = status === 'submitted' || status === 'streaming';
  const toolSteps = messages.flatMap((message) =>
    message.parts
      .filter((part) => part.type.startsWith('tool-'))
      .map((part, index) => ({
        key: `${message.id}-${index}`,
        label: part.type.slice('tool-'.length).replaceAll('_', ' '),
      })),
  );

  useEffect(() => {
    const saved = Number(localStorage.getItem('velodeck-ai-dock-width'));
    if (saved >= MIN_DOCK_WIDTH && saved <= MAX_DOCK_WIDTH) setDockWidth(saved);
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const updateViewport = () => setIsMobileViewport(media.matches);
    updateViewport();
    media.addEventListener('change', updateViewport);
    return () => media.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    if (!open) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing) return;
      onClose();
    }
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [open, onClose]);

  function updateDockWidth(next: number) {
    const clamped = Math.max(MIN_DOCK_WIDTH, Math.min(MAX_DOCK_WIDTH, next));
    setDockWidth(clamped);
    localStorage.setItem('velodeck-ai-dock-width', String(clamped));
  }

  function resizeDock(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = dockWidth;
    const move = (e: PointerEvent) => {
      updateDockWidth(startWidth + startX - e.clientX);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }

  function applyTracks() {
    if (!pendingTracks.length) return;
    setPreviousTracks(tracks);
    setTracks(applyMode === 'replace' ? pendingTracks : [...tracks, ...pendingTracks]);
    setPendingTracks([]);
  }

  function handleSend(text: string) {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;
    if (isGuest && guestTurns >= 2) {
      onRequireAuth();
      return;
    }
    const payload = contextChip ? `[${contextChip}] ${trimmed}` : trimmed;
    if (isGuest) setGuestTurns((n) => n + 1);
    setInput('');
    void sendMessage({ text: payload });
  }

  const chatBody = (
    <div className="flex h-full min-h-0 flex-col bg-studio-card text-studio-fg">
      <div className="flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-studio-border px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
            <Sparkles className="size-[18px]" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold tracking-tight">
                Co-Producer
              </span>
              <span
                className={
                  isLoading
                    ? 'size-1.5 shrink-0 animate-pulse rounded-full bg-primary'
                    : 'size-1.5 shrink-0 rounded-full bg-studio-muted/50'
                }
                aria-hidden="true"
              />
            </div>
            <div className="truncate text-[11px] text-studio-muted">
              {targetDaw.replaceAll('_', ' ')} · {bpm} BPM · {musicalKey} {scale}
            </div>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0 text-studio-muted"
          onClick={onClose}
          aria-label="Close AI Co-Producer"
          title="Close (Esc)"
        >
          <X className="size-4" />
        </Button>
      </div>

      <button
        type="button"
        onClick={() => setActivityOpen((v) => !v)}
        aria-expanded={activityOpen}
        aria-controls="co-producer-activity"
        className="flex h-9 shrink-0 items-center gap-2 border-b border-studio-border/70 px-4 text-[11px] text-studio-muted transition-colors hover:text-studio-fg sm:px-5"
      >
        <Activity
          className={`size-3.5 ${isLoading ? 'animate-pulse text-primary' : ''}`}
          aria-hidden="true"
        />
        <span aria-live="polite">
          {isLoading ? 'Working on your request…' : 'Agent activity'}
        </span>
        <span className="ml-auto font-mono tabular-nums">{toolSteps.length} steps</span>
        <ChevronDown
          className={`size-3.5 transition-transform ${activityOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {activityOpen && (
        <div
          id="co-producer-activity"
          className="max-h-36 shrink-0 overflow-y-auto border-b border-studio-border/70 bg-studio-bg/40 px-4 py-2 text-[11px] text-studio-muted sm:px-5"
        >
          {toolSteps.map((step) => (
            <div key={step.key} className="flex items-center gap-2 py-1">
              <Check className="size-3 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">{step.label}</span>
            </div>
          ))}
          {toolSteps.length === 0 &&
            'Research, MIDI generation, audio and project edits appear here as they happen.'}
        </div>
      )}

      <Chat className="min-h-0 flex-1 p-4">
        {messages.length === 0 && (
          <div className="mx-auto mt-6 max-w-[320px] text-center">
            <div className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
              <Music2 className="size-5" />
            </div>
            <p className="text-sm font-medium">What should we make?</p>
            <p className="mt-2 text-xs leading-5 text-studio-muted">
              Describe a sound, ask for a new part, or get help shaping your
              arrangement.
            </p>
            <div className="mt-4 flex flex-col gap-1.5 text-left">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleSend(prompt)}
                  className="rounded-lg border border-studio-border bg-studio-bg/60 px-3 py-2 text-[11px] leading-4 text-studio-muted transition-colors hover:border-primary/40 hover:bg-studio-elevated/60 hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <ChatTurn key={m.id} messageId={m.id} fromUser={m.role === 'user'}>
            <Message align={m.role === 'user' ? 'end' : 'start'}>
              <MessageContent className="gap-2">
                {m.parts.map((part, index) => {
                  if (part.type === 'text') {
                    return (
                      <Bubble
                        key={`${m.id}-text-${index}`}
                        variant={m.role === 'user' ? 'default' : 'secondary'}
                      >
                        <BubbleContent className="whitespace-pre-wrap text-xs">
                          {part.text}
                        </BubbleContent>
                      </Bubble>
                    );
                  }
                  if (part.type === 'reasoning') {
                    return (
                      <Reasoning
                        key={`${m.id}-reasoning-${index}`}
                        text={part.text}
                        streaming={status === 'streaming' && part.state === 'streaming'}
                      />
                    );
                  }
                  if (part.type.startsWith('tool-')) {
                    const toolPart = part as unknown as Record<string, unknown>;
                    const output = toolPart.output;
                    const audioOutput = output as
                      | { url?: string; audioBase64?: string }
                      | undefined;
                    return (
                      <div
                        key={`${m.id}-tool-${String(toolPart.toolCallId ?? index)}`}
                        className="space-y-2"
                      >
                        <Tool
                          title={part.type.slice('tool-'.length).replaceAll('_', ' ')}
                          output={
                            output === undefined
                              ? undefined
                              : JSON.stringify(
                                  audioOutput?.audioBase64
                                    ? { ...audioOutput, audioBase64: '[audio preview]' }
                                    : output,
                                  null,
                                  2,
                                )
                          }
                          state={
                            toolPart.state === 'output-error'
                              ? 'error'
                              : toolPart.state === 'output-denied'
                                ? 'denied'
                                : undefined
                          }
                          streaming={
                            status === 'streaming' &&
                            toolPart.state !== 'output-available'
                          }
                        />
                        {(audioOutput?.url || audioOutput?.audioBase64) && (
                          <audio
                            controls
                            preload="none"
                            className="h-9 w-full"
                            src={
                              audioOutput.url ??
                              `data:${part.type.includes('sfx') ? 'audio/mpeg' : 'audio/wav'};base64,${audioOutput.audioBase64}`
                            }
                          />
                        )}
                      </div>
                    );
                  }
                  return null;
                })}
              </MessageContent>
            </Message>
          </ChatTurn>
        ))}
      </Chat>

      {error && (
        <div
          role="alert"
          className="mx-4 mb-3 flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3"
        >
          <AlertCircle className="size-4 shrink-0 text-destructive" />
          <p className="min-w-0 flex-1 text-xs leading-5 text-studio-fg">
            The response was interrupted. Check your connection and try again.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => void regenerate()}
          >
            <RefreshCw className="mr-1.5 size-3" /> Retry
          </Button>
        </div>
      )}

      {pendingTracks.length > 0 && (
        <div className="mx-4 mb-3 rounded-xl border border-primary/30 bg-primary/[0.06] p-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold">
            <Music2 className="size-4 text-primary" />
            New MIDI · {pendingTracks.length}{' '}
            {pendingTracks.length === 1 ? 'track' : 'tracks'}
          </div>
          {pendingTracks.map((track) => {
            const color = TRACK_COLOR_MAP[track.role];
            return (
              <div
                key={track.id}
                className="flex items-center justify-between gap-2 border-t border-studio-border/70 py-2 text-xs"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`size-2 shrink-0 rounded-full ${color.bgClass}`}
                  />
                  <span className="truncate">{track.name}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-studio-muted">
                  {track.bars} bars · {track.notes.length} notes
                </span>
              </div>
            );
          })}
          <div className="mt-2 flex gap-1 rounded-lg bg-studio-bg p-1">
            <button
              type="button"
              aria-pressed={applyMode === 'add'}
              onClick={() => setApplyMode('add')}
              className={`flex-1 rounded-md px-2 py-1.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 ${
                applyMode === 'add'
                  ? 'bg-studio-elevated text-studio-fg'
                  : 'text-studio-muted hover:text-studio-fg'
              }`}
            >
              <Plus className="mr-1 inline size-3" />
              Add tracks
            </button>
            <button
              type="button"
              aria-pressed={applyMode === 'replace'}
              onClick={() => setApplyMode('replace')}
              className={`flex-1 rounded-md px-2 py-1.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 ${
                applyMode === 'replace'
                  ? 'bg-studio-elevated text-studio-fg'
                  : 'text-studio-muted hover:text-studio-fg'
              }`}
            >
              <Replace className="mr-1 inline size-3" />
              Replace arrangement
            </button>
          </div>
          <Button className="mt-2 w-full" size="sm" onClick={applyTracks}>
            Apply to studio
          </Button>
        </div>
      )}

      {previousTracks && (
        <div className="mx-4 mb-2 flex items-center justify-between rounded-lg border border-studio-border bg-studio-bg/50 px-3 py-2 text-[11px]">
          <span className="text-studio-muted">AI changes applied</span>
          <button
            type="button"
            className="inline-flex items-center gap-1 text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
            onClick={() => {
              setTracks(previousTracks);
              setPreviousTracks(null);
            }}
          >
            <Undo2 className="size-3" />
            Undo
          </button>
        </div>
      )}

      {checkpoints.length > 0 && (
        <div className="border-t border-studio-border bg-studio-bg/60 px-3 py-1.5">
          <Checkpoint
            label={`Checkpoint: ${checkpoints[checkpoints.length - 1]!.label}`}
            onRestore={() => restoreCheckpoint(checkpoints[checkpoints.length - 1]!.id)}
          />
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-studio-border p-2.5">
        {contextChip && (
          <div className="flex items-center gap-1.5">
            <Badge variant="secondary" className="gap-1 text-[10px]">
              {contextChip}
              <button
                type="button"
                onClick={onClearContextChip}
                aria-label="Clear context chip"
                className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
              >
                <X className="size-2.5" />
              </button>
            </Badge>
          </div>
        )}

        <PromptInput
          value={input}
          onValueChange={setInput}
          onSubmit={() => handleSend(input)}
          placeholder="Ask for a sound, a new part, or a mix change…"
          disabled={isLoading}
          className="[&_[data-slot=input-group]]:border-studio-border [&_[data-slot=input-group]]:bg-studio-bg"
        />
        {isGuest && (
          <p className="px-1 text-[10px] text-studio-muted">
            Guest preview · {Math.max(0, 2 - guestTurns)} of 2 prompts left
          </p>
        )}
      </div>
    </div>
  );

  if (!open) return null;

  return (
    <>
      {/* Desktop Floating Panel */}
      {!isMobileViewport && (
        <div
          role="complementary"
          aria-label="AI Co-Producer"
          className="relative hidden h-full shrink-0 border-l border-studio-border shadow-2xl md:block"
          style={{ width: dockWidth }}
        >
          <div
            role="separator"
            tabIndex={0}
            aria-label="Resize Co-Producer dock"
            aria-orientation="vertical"
            aria-valuemin={MIN_DOCK_WIDTH}
            aria-valuemax={MAX_DOCK_WIDTH}
            aria-valuenow={dockWidth}
            title="Drag or use arrow keys to resize"
            onPointerDown={resizeDock}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') {
                event.preventDefault();
                updateDockWidth(dockWidth + 16);
              } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                updateDockWidth(dockWidth - 16);
              } else if (event.key === 'Home') {
                event.preventDefault();
                updateDockWidth(MIN_DOCK_WIDTH);
              } else if (event.key === 'End') {
                event.preventDefault();
                updateDockWidth(MAX_DOCK_WIDTH);
              }
            }}
            className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-col-resize transition-colors hover:bg-primary/50 focus-visible:bg-primary/70 focus-visible:outline-none"
          />
          {chatBody}
        </div>
      )}

      {/* Mobile Slide-Over Sheet */}
      {isMobileViewport && (
        <Sheet
          open={open}
          onOpenChange={(v) => {
            if (!v) onClose();
          }}
        >
          <SheetContent
            side="bottom"
            className="h-[80vh] border-studio-border bg-studio-card p-0"
          >
            <SheetHeader className="sr-only">
              <SheetTitle>AI Co-Producer</SheetTitle>
            </SheetHeader>
            {chatBody}
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}
