'use client';

import { useEffect, useRef, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import type {
  PreviewNote,
  SandboxTrackPreset,
  StudioGuideStep,
  SynthPatch,
  TrackRole,
} from '@velodeck/shared';
import { Sparkles, X } from 'lucide-react';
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

interface AiCoProducerPanelProps {
  open: boolean;
  onClose: () => void;
  contextChip: string | null;
  onClearContextChip: () => void;
  onRequireAuth: () => void;
  isGuest?: boolean;
}

const SUGGESTIONS = [
  'Make the drums bounce like Trap',
  'Add a counter-melody in F minor',
  'Make the bass warmer and punchier',
  'Generate FL Mobile setup guide',
];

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
  const appliedToolIdsRef = useRef<Set<string>>(new Set());

  const { messages, sendMessage, status } = useChat({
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
          const mappedTracks: SandboxTrackPreset[] = stems.map((st, idx) => ({
            id: `ai-trk-${idx}-${st.trackRole}`,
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
          if (mappedTracks.length > 0) setTracks(mappedTracks);
        } else if (partType === 'tool-save_studio_guide' && Array.isArray(output.steps)) {
          appliedToolIdsRef.current.add(toolCallId);
          setGuideSteps(output.steps as StudioGuideStep[]);
        }
      }
    }
  }, [messages, patchBarRange, patchSynthPreset, setGuideSteps, setTracks]);

  const isLoading = status === 'submitted' || status === 'streaming';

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
    <div className="flex h-full flex-col bg-studio-card text-studio-fg">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-studio-border px-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-primary" />
          <span className="text-xs font-semibold">AI Co-Producer</span>
          <Badge variant="outline" className="text-[10px] border-studio-border">
            {targetDaw.replace('_', ' ')}
          </Badge>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={onClose}
          aria-label="Close AI Co-Producer"
        >
          <X className="size-4" />
        </Button>
      </div>

      <Chat className="flex-1 p-3">
        {messages.length === 0 && (
          <div className="rounded-lg border border-studio-border bg-studio-elevated p-3 text-xs text-studio-muted">
            Ask me to generate drums, chord progressions, basslines, tweak a synth patch, or write your DAW Flight-Deck steps.
          </div>
        )}

        {messages.map((m) => (
          <ChatTurn key={m.id} messageId={m.id} fromUser={m.role === 'user'}>
            <Message align={m.role === 'user' ? 'end' : 'start'}>
              <MessageContent className="gap-2">
                {m.parts.map((part, index) => {
                  if (part.type === 'text') {
                    return (
                      <Bubble key={`${m.id}-text-${index}`} variant={m.role === 'user' ? 'default' : 'secondary'}>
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
                    return (
                      <Tool
                        key={`${m.id}-tool-${String(toolPart.toolCallId ?? index)}`}
                        title={part.type.slice('tool-'.length).replaceAll('_', ' ')}
                        output={output === undefined ? undefined : JSON.stringify(output, null, 2)}
                        state={toolPart.state === 'output-error' ? 'error' : toolPart.state === 'output-denied' ? 'denied' : undefined}
                        streaming={status === 'streaming' && toolPart.state !== 'output-available'}
                      />
                    );
                  }
                  return null;
                })}
              </MessageContent>
            </Message>
          </ChatTurn>
        ))}
      </Chat>

      {checkpoints.length > 0 && (
        <div className="border-t border-studio-border bg-studio-bg/60 px-3 py-1.5">
          <Checkpoint
            label={`Checkpoint: ${checkpoints[checkpoints.length - 1]!.label}`}
            onRestore={() => restoreCheckpoint(checkpoints[checkpoints.length - 1]!.id)}
          />
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-studio-border p-2.5">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => handleSend(s)}
              className="shrink-0 rounded-full border border-studio-border bg-studio-elevated px-2.5 py-1 text-[11px] text-studio-muted hover:border-primary/60 hover:text-studio-fg"
            >
              {s}
            </button>
          ))}
        </div>

        {contextChip && (
          <div className="flex items-center gap-1.5">
            <Badge variant="secondary" className="gap-1 text-[10px]">
              {contextChip}
              <button
                type="button"
                onClick={onClearContextChip}
                aria-label="Clear context chip"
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
          placeholder="Describe a beat, chord vibe, or sound tweak..."
          disabled={isLoading}
          className="[&_[data-slot=input-group]]:border-studio-border [&_[data-slot=input-group]]:bg-studio-bg"
        />
      </div>
    </div>
  );

  if (!open) return null;

  return (
    <>
      {/* Desktop Floating Panel */}
      <div className="fixed right-4 bottom-16 z-40 hidden h-[470px] w-[390px] overflow-hidden rounded-xl border border-studio-border shadow-2xl md:block">
        {chatBody}
      </div>

      {/* Mobile Slide-Over Sheet */}
      <div className="md:hidden">
        <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
          <SheetContent side="bottom" className="h-[80vh] border-studio-border bg-studio-card p-0">
            <SheetHeader className="sr-only">
              <SheetTitle>AI Co-Producer</SheetTitle>
            </SheetHeader>
            {chatBody}
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
