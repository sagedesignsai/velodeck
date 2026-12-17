'use client';

import { useEffect, useRef, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import type { PreviewNote, SynthPatch } from '@velodeck/shared';
import { Send, Sparkles, X, RotateCcw } from 'lucide-react';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import { Bubble, BubbleContent } from '@velodeck/ui/components/bubble';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@velodeck/ui/components/input-group';
import { Message, MessageContent } from '@velodeck/ui/components/message';
import {
  MessageScroller,
  MessageScrollerViewport,
} from '@velodeck/ui/components/message-scroller';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@velodeck/ui/components/sheet';
import { useStudioStore } from '@/stores/use-studio-store';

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
  const appliedToolIdsRef = useRef<Set<string>>(new Set());

  const { messages, sendMessage, status } = useChat({
    transport: new DefaultChatTransport({
      api: '/api/chat',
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
        }
      }
    }
  }, [messages, patchBarRange, patchSynthPreset]);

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
          <Sparkles className="size-4 text-[#EC4899]" />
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

      <MessageScroller className="flex-1 p-3">
        <MessageScrollerViewport className="flex flex-col gap-3">
          {messages.length === 0 && (
            <div className="rounded-lg border border-studio-border bg-studio-elevated p-3 text-xs text-studio-muted">
              Ask me to generate drums, chord progressions, basslines, tweak a synth patch, or write your DAW Flight-Deck steps.
            </div>
          )}

          {messages.map((m) => (
            <Message key={m.id} align={m.role === 'user' ? 'end' : 'start'}>
              <MessageContent>
                <Bubble variant={m.role === 'user' ? 'default' : 'secondary'}>
                  <BubbleContent className="whitespace-pre-wrap text-xs">
                    {m.parts
                      .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
                      .map((p) => p.text)
                      .join('')}
                  </BubbleContent>
                </Bubble>
              </MessageContent>
            </Message>
          ))}
        </MessageScrollerViewport>
      </MessageScroller>

      {checkpoints.length > 0 && (
        <div className="flex items-center justify-between border-t border-studio-border bg-studio-bg/60 px-3 py-1.5 text-[11px]">
          <span className="text-studio-muted">
            Checkpoint: {checkpoints[checkpoints.length - 1]!.label}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 gap-1 px-2 text-[11px]"
            onClick={() => restoreCheckpoint(checkpoints[checkpoints.length - 1]!.id)}
          >
            <RotateCcw className="size-3" />
            Restore
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-studio-border p-2.5">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => handleSend(s)}
              className="shrink-0 rounded-full border border-studio-border bg-studio-elevated px-2.5 py-1 text-[11px] text-studio-muted hover:border-[#EC4899]/60 hover:text-studio-fg"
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

        <InputGroup className="border-studio-border bg-studio-bg">
          <InputGroupTextarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Describe a beat, chord vibe, or sound tweak..."
            rows={2}
            className="text-xs"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend(input);
              }
            }}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-sm"
              disabled={isLoading || !input.trim()}
              onClick={() => handleSend(input)}
              aria-label="Send prompt"
            >
              <Send className="size-3.5" />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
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
