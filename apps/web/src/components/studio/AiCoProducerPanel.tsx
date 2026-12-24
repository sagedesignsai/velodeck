'use client';

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { useChat } from '@ai-sdk/react';
import { useRouter } from 'next/navigation';
import {
  convertFileListToFileUIParts,
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
  type FileUIPart,
  type UIDataTypes,
  type UIMessage,
} from 'ai';
import type {
  ActiveStyleProfile,
  DrumKitPatch,
  PreviewNote,
  SandboxTrackPreset,
  StudioAudioReviewInput,
  StudioAudioReviewResult,
  StudioCommand,
  StudioCommandResult,
  StyleEvidence,
  SynthPatch,
  TrackRole,
} from '@velodeck/shared';
import {
  Activity,
  AlertCircle,
  Check,
  ChevronDown,
  Cpu,
  Music2,
  Plus,
  RefreshCw,
  Replace,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import {
  IconClockHour4,
  IconCopy,
  IconEdit,
  IconHistory,
  IconFileText,
  IconPaperclip,
  IconPlayerStop,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import { Bubble, BubbleContent } from '@velodeck/ui/components/bubble';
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@velodeck/ui/components/popover';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@velodeck/ui/components/select';
import { useStudioStore } from '@/stores/use-studio-store';
import { getAuthHeaders } from '@/lib/auth-client';
import type { ProducerUITools } from '@velodeck/ai-services';
import {
  createStudioSnapshot,
  executeStudioCommand,
  executeStudioNotesInspection,
  planStudioCommandExecution,
  rememberStudioCommandReceipt,
  resolveStudioCommandReceipt,
} from '@/lib/ai/studio-commands';
import { executeStudioDeliveryCommand } from '@/lib/ai/studio-delivery';
import {
  ActiveStyleProfileSchema,
  StyleEvidenceSchema,
  StudioAudioReviewResultSchema,
  StudioCommandResultSchema,
  StudioNotesInspectionResultSchema,
  formatStyleEvidenceSummary,
} from '@velodeck/shared';
import { reviewStudioAudio } from '@/lib/ai/studio-audio-review';
import type { StudioNotesInspectionResult } from '@velodeck/shared';
import { TRACK_COLOR_MAP } from '@velodeck/studio-stage';

interface AiCoProducerPanelProps {
  open: boolean;
  onClose: () => void;
  contextChip: string | null;
  onClearContextChip: () => void;
  onRequireAuth: () => void;
  isGuest?: boolean;
  sessionId: string;
  initialMessages?: UIMessage[];
  sessions?: ChatSessionSummary[];
  onStartNewSession?: () => void;
  onSelectSession?: (sessionId: string) => void;
  onSessionTitleChange?: (sessionId: string, title: string) => void;
}

const MIN_DOCK_WIDTH = 340;
const MAX_DOCK_WIDTH = 620;
const QUICK_PROMPTS = [
  'Add a warm bassline that locks with the kick',
  'Make the groove feel more human and swung',
  'Balance the kick and bass so they sit together',
] as const;

interface ChatSessionSummary {
  id: string;
  title: string;
  updatedAt: string | Date;
  activeStreamId?: string | null;
}

interface AiModelOption {
  id: string;
  value: string;
  label: string;
  capabilities?: string[];
  chatCapable?: boolean;
}

interface AiProviderOption {
  id: string;
  label: string;
  configured: boolean;
  models: AiModelOption[];
  tools?: Array<{ id: string; label: string; description: string }>;
}

function isChatCapableModel(model: AiModelOption): boolean {
  return model.chatCapable !== false;
}

interface AiModelCatalogResponse {
  defaultModelId?: string;
  providers?: AiProviderOption[];
}

const SELECTED_MODEL_STORAGE_KEY = 'velodeck-ai-model-id';

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const tokenPattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|https?:\/\/[^\s)]+)/g;
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let index = 0;

  for (const match of text.matchAll(tokenPattern)) {
    const token = match[0];
    const start = match.index ?? 0;
    if (start > cursor) nodes.push(text.slice(cursor, start));
    if (token.startsWith('**')) {
      nodes.push(<strong key={`${keyPrefix}-${index++}`} className="font-semibold text-studio-fg">{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`')) {
      nodes.push(<code key={`${keyPrefix}-${index++}`} className="rounded bg-studio-bg px-1 py-0.5 font-mono text-[0.9em] text-primary">{token.slice(1, -1)}</code>);
    } else if (token.startsWith('*')) {
      nodes.push(<em key={`${keyPrefix}-${index++}`}>{token.slice(1, -1)}</em>);
    } else {
      nodes.push(
        <a
          key={`${keyPrefix}-${index++}`}
          href={token}
          target="_blank"
          rel="noreferrer"
          className="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
        >
          {token}
        </a>,
      );
    }
    cursor = start + token.length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function MarkdownText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let index = 0;
  let cursor = 0;

  while (cursor < lines.length) {
    const line = lines[cursor] ?? '';
    if (!line.trim()) {
      cursor++;
      continue;
    }

    if (line.trimStart().startsWith('```')) {
      const codeLines: string[] = [];
      cursor++;
      while (cursor < lines.length && !lines[cursor]!.trimStart().startsWith('```')) {
        codeLines.push(lines[cursor]!);
        cursor++;
      }
      cursor++;
      blocks.push(
        <pre key={`code-${index++}`} className="my-2 overflow-x-auto rounded-md border border-studio-border bg-studio-bg p-3 text-[11px] leading-5">
          <code className="font-mono text-studio-fg">{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      blocks.push(
        <div key={`heading-${index++}`} className="mb-1 mt-3 text-sm font-semibold leading-5 text-studio-fg first:mt-0">
          {renderInlineMarkdown(heading[2]!, `heading-${index}`)}
        </div>,
      );
      cursor++;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (cursor < lines.length && /^\s*[-*]\s+/.test(lines[cursor]!)) {
        items.push(lines[cursor]!.replace(/^\s*[-*]\s+/, ''));
        cursor++;
      }
      blocks.push(
        <ul key={`list-${index++}`} className="my-2 list-disc space-y-1 pl-5 marker:text-primary">
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInlineMarkdown(item, `list-${index}-${itemIndex}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (cursor < lines.length && /^\s*\d+[.)]\s+/.test(lines[cursor]!)) {
        items.push(lines[cursor]!.replace(/^\s*\d+[.)]\s+/, ''));
        cursor++;
      }
      blocks.push(
        <ol key={`ordered-${index++}`} className="my-2 list-decimal space-y-1 pl-5 marker:text-studio-muted">
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInlineMarkdown(item, `ordered-${index}-${itemIndex}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const paragraph: string[] = [line];
    cursor++;
    while (
      cursor < lines.length &&
      lines[cursor]!.trim() &&
      !/^\s*([-*]\s+|\d+[.)]\s+|```)/.test(lines[cursor]!) &&
      !/^#{1,3}\s+/.test(lines[cursor]!)
    ) {
      paragraph.push(lines[cursor]!);
      cursor++;
    }
    blocks.push(
      <p key={`paragraph-${index++}`} className="my-1.5 leading-[1.65] first:mt-0 last:mb-0">
        {paragraph.map((paragraphLine, lineIndex) => (
          <span key={lineIndex}>
            {lineIndex > 0 && <br />}
            {renderInlineMarkdown(paragraphLine, `paragraph-${index}-${lineIndex}`)}
          </span>
        ))}
      </p>,
    );
  }
  return <div className="text-[12px] text-studio-fg">{blocks}</div>;
}

function getChatErrorDetails(error: Error | undefined): {
  message: string;
  retryable: boolean;
} {
  if (!error) return { message: '', retryable: false };
  try {
    const payload = JSON.parse(error.message) as {
      error?: unknown;
      retryable?: unknown;
    };
    if (typeof payload.error === 'string') {
      return {
        message: payload.error,
        retryable: payload.retryable === true,
      };
    }
  } catch {
    // Network failures and SDK stream errors are not JSON API envelopes.
  }
  return {
    message: 'The response was interrupted. Check your connection and try again.',
    retryable: true,
  };
}

export function AiCoProducerPanel({
  open,
  onClose,
  contextChip,
  onClearContextChip,
  onRequireAuth,
  isGuest = true,
  sessionId,
  initialMessages = [],
  sessions = [],
  onStartNewSession,
  onSelectSession,
  onSessionTitleChange,
}: AiCoProducerPanelProps) {
  type ProducerChatMessage = UIMessage<unknown, UIDataTypes, ProducerUITools>;
  const router = useRouter();
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<FileUIPart[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [guestTurns, setGuestTurns] = useState(0);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [dockWidth, setDockWidth] = useState(420);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [providers, setProviders] = useState<AiProviderOption[]>([]);
  const [selectedModelId, setSelectedModelId] = useState('');
  const [modelsLoading, setModelsLoading] = useState(false);
  const [pendingTracks, setPendingTracks] = useState<SandboxTrackPreset[]>([]);
  const [pendingStyle, setPendingStyle] = useState<{
    profile: ActiveStyleProfile;
    evidence: StyleEvidence;
  } | null>(null);
  const [applyMode, setApplyMode] = useState<'add' | 'replace'>('add');
  const [previousTracks, setPreviousTracks] = useState<SandboxTrackPreset[] | null>(null);
  const [previousStyleProfile, setPreviousStyleProfile] =
    useState<ActiveStyleProfile | null>(null);
  const [pendingApproval, setPendingApproval] = useState<{
    toolCallId: string;
    sessionId: string;
    projectId: string;
    input: unknown;
    description: string;
    command: StudioCommand;
  } | null>(null);
  const [pendingAudioReview, setPendingAudioReview] = useState<{
    toolCallId: string;
    sessionId: string;
    projectId: string;
    input: StudioAudioReviewInput;
  } | null>(null);

  const projectId = useStudioStore((s) => s.projectId);
  const bpm = useStudioStore((s) => s.bpm);
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const checkpoints = useStudioStore((s) => s.checkpoints);
  const activeStyleProfile = useStudioStore((s) => s.activeStyleProfile);
  const restoreCheckpoint = useStudioStore((s) => s.restoreCheckpoint);
  const setTracks = useStudioStore((s) => s.setTracks);
  const tracks = useStudioStore((s) => s.tracks);
  const appliedToolIdsRef = useRef<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const loadedSessionIdRef = useRef<string | null>(null);
  const modelsRequestedRef = useRef(false);
  const selectedModelIdRef = useRef('');
  const localMessageTimesRef = useRef(new Map<string, number>());
  const commandReceiptsRef = useRef(
    new Map<string, { input: unknown; result: StudioCommandResult }>(),
  );

  const {
    messages,
    setMessages,
    sendMessage,
    stop: chatStop,
    status,
    error,
    regenerate,
    addToolOutput,
  } = useChat<ProducerChatMessage>({
    id: sessionId,
    messages: initialMessages as ProducerChatMessage[],
    resume: !isGuest && initialMessages.length > 0,
    transport: new DefaultChatTransport({
      api: '/api/chat',
      headers: () => getAuthHeaders(),
      body: {
        projectContext: {
          id: projectId,
          bpm,
          musicalKey,
          scale,
          timeSignature: '4/4',
        },
        guestMessageCount: guestTurns,
      },
      prepareSendMessagesRequest: async ({ id, messages: chatMessages, body, trigger, messageId }) => ({
        body: {
          ...body,
          id,
          messages: chatMessages,
          trigger,
          messageId,
          modelId: selectedModelIdRef.current || undefined,
          studioSnapshot: createStudioSnapshot(useStudioStore.getState()),
        },
      }),
    }),
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onToolCall: ({ toolCall }) => {
      if (toolCall.dynamic) return;

      if (toolCall.toolName === 'inspect_studio_notes') {
        let inspection: StudioNotesInspectionResult;
        try {
          inspection = executeStudioNotesInspection(toolCall.input);
        } catch {
          inspection = {
            success: false,
            code: 'invalid_state',
            message: 'The live note inspection could not be executed.',
          };
        }
        const validatedInspection = StudioNotesInspectionResultSchema.safeParse(inspection);
        addToolOutput({
          tool: 'inspect_studio_notes',
          toolCallId: toolCall.toolCallId,
          output: validatedInspection.success ? validatedInspection.data : inspection,
        });
        return;
      }

      if (toolCall.toolName === 'review_studio_audio') {
        if (isGuest) {
          addToolOutput({
            tool: 'review_studio_audio',
            toolCallId: toolCall.toolCallId,
            output: {
              success: false,
              code: 'invalid_state',
              message: 'Audio review requires a signed-in project. No audio was sent.',
            },
          });
          return;
        }
        if (pendingTracks.length > 0) {
          addToolOutput({
            tool: 'review_studio_audio',
            toolCallId: toolCall.toolCallId,
            output: {
              success: false,
              code: 'invalid_state',
              message: 'A generated beat is still waiting in the MIDI card. Apply it to the Studio first; no audio was sent.',
            },
          });
          return;
        }
        setPendingAudioReview({
          toolCallId: toolCall.toolCallId,
          sessionId,
          projectId: useStudioStore.getState().projectId,
          input: toolCall.input,
        });
        return;
      }

      if (toolCall.toolName !== 'apply_studio_command') return;
      const input = toolCall.input;
      const command = input.command;
      const receipt = resolveStudioCommandReceipt({
        toolCallId: toolCall.toolCallId,
        sessionId,
        input,
        cache: commandReceiptsRef.current,
        storage: typeof sessionStorage !== 'undefined' ? sessionStorage : undefined,
      });
      if (receipt) {
        commandReceiptsRef.current.set(toolCall.toolCallId, receipt);
        addToolOutput({
          tool: 'apply_studio_command',
          toolCallId: toolCall.toolCallId,
          output: receipt.result,
        });
        return;
      }

      const finishCommand = (result: StudioCommandResult) => {
        const validated = StudioCommandResultSchema.safeParse(result);
        const output = validated.success ? validated.data : result;
        rememberStudioCommandReceipt({
          toolCallId: toolCall.toolCallId,
          sessionId,
          receipt: { input, result: output },
          cache: commandReceiptsRef.current,
          storage: typeof sessionStorage !== 'undefined' ? sessionStorage : undefined,
        });
        addToolOutput({
          tool: 'apply_studio_command',
          toolCallId: toolCall.toolCallId,
          output,
        });
      };

      const plan = planStudioCommandExecution(command);
      if (plan.kind === 'invalid') {
        finishCommand({
          success: false,
          action: 'unknown',
          code: 'invalid_state',
          message: 'The requested Studio command did not pass validation.',
        });
        return;
      }
      if (plan.kind === 'delivery') {
        void executeStudioDeliveryCommand(command, {
          isGuest,
          onRequireAuth,
          onProjectCreated: (createdProjectId) => {
            router.push(`/studio/${createdProjectId}`);
          },
        }).then(finishCommand, () =>
          finishCommand({
            success: false,
            action: plan.command!.action,
            code: 'execution_failed',
            message: 'The Studio delivery workflow failed before completing.',
          }),
        );
        return;
      }
      if (plan.kind === 'approval') {
        setPendingApproval({
          toolCallId: toolCall.toolCallId,
          sessionId,
          projectId: useStudioStore.getState().projectId,
          input,
          description: plan.description ?? 'Apply a destructive Studio change',
          command: plan.command!,
        });
        return;
      }

      let result: StudioCommandResult;
      try {
        result = executeStudioCommand(command);
      } catch {
        result = {
          success: false,
          action: plan.command!.action,
          code: 'execution_failed',
          message: 'The Studio command could not be executed.',
        };
      }
      finishCommand(result);
    },
  });

  useEffect(() => {
    if (loadedSessionIdRef.current === sessionId) return;
    loadedSessionIdRef.current = sessionId;
    setMessages(initialMessages as ProducerChatMessage[]);
  }, [initialMessages, sessionId, setMessages]);

  useEffect(() => {
    for (const message of messages) {
      if (message.role === 'user' && !localMessageTimesRef.current.has(message.id)) {
        localMessageTimesRef.current.set(message.id, Date.now());
      }
    }
    const firstUserText = messages
      .find((message) => message.role === 'user')
      ?.parts.filter((part) => part.type === 'text')
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join(' ')
      .trim()
      .slice(0, 48);
    if (firstUserText && !isGuest) onSessionTitleChange?.(sessionId, firstUserText);
  }, [isGuest, messages, onSessionTitleChange, sessionId]);

  useEffect(() => {
    setAttachments([]);
    setAttachmentError(null);
    setEditingMessageId(null);
    setEditingText('');
    setPendingApproval(null);
    setPendingAudioReview(null);
    setPendingStyle(null);
  }, [sessionId]);

  useEffect(() => {
    if (!open || modelsRequestedRef.current) return;
    modelsRequestedRef.current = true;
    setModelsLoading(true);
    void fetch('/api/ai/models', { headers: getAuthHeaders() })
      .then(async (response) => {
        if (!response.ok) throw new Error('Model list unavailable');
        return (await response.json()) as AiModelCatalogResponse;
      })
      .then((data) => {
        const nextProviders = Array.isArray(data.providers) ? data.providers : [];
        const available = new Set(
          nextProviders.flatMap((provider) =>
            provider.models
              .filter(isChatCapableModel)
              .map((model) => model.value),
          ),
        );
        let stored: string | null = null;
        try {
          stored = localStorage.getItem(SELECTED_MODEL_STORAGE_KEY);
        } catch {
          stored = null;
        }
        const fallback =
          data.defaultModelId ??
          nextProviders.find((provider) => provider.configured)?.models
            .find(isChatCapableModel)?.value ??
          '';
        const next = stored && available.has(stored) ? stored : fallback;
        setProviders(nextProviders);
        setSelectedModelId(next);
        selectedModelIdRef.current = next;
      })
      .catch(() => {
        modelsRequestedRef.current = false;
      })
      .finally(() => {
        setModelsLoading(false);
      });
  }, [open]);

  // Sync live tool outputs into the Zustand store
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

        if (
          (partType.startsWith('tool-generate_') ||
            partType === 'tool-compose_original_beat') &&
          Array.isArray(output.previewStems)
        ) {
          appliedToolIdsRef.current.add(toolCallId);
          const stems = output.previewStems as Array<{
            trackRole: TrackRole;
            bars?: number;
            fileName: string;
            previewNotes: PreviewNote[];
            synthPatch?: SynthPatch;
            drumKit?: DrumKitPatch;
            effects?: SandboxTrackPreset['effects'];
            trackName?: string;
            volume?: number;
          }>;
          const mappedTracks: SandboxTrackPreset[] = stems.map((st) => ({
            id: `ai-trk-${toolCallId}-${st.trackRole}-${st.fileName}`,
            name: st.trackName ?? st.fileName.replace(/\.mid$/i, ''),
            role: st.trackRole,
            fileName: st.fileName,
            bars: st.bars ?? 4,
            volume: st.volume ?? 0.85,
            muted: false,
            solo: false,
            notes: st.previewNotes ?? [],
            synthPatch: st.synthPatch,
            drumKit: st.drumKit,
            effects: st.effects ?? [],
          }));
          const parsedProfile =
            partType === 'tool-compose_original_beat'
              ? ActiveStyleProfileSchema.safeParse(output.styleProfile)
              : null;
          const parsedEvidence =
            partType === 'tool-compose_original_beat'
              ? StyleEvidenceSchema.safeParse(output.styleEvidence)
              : null;
          const generatedStyle =
            parsedProfile?.success && parsedEvidence?.success
              ? { profile: parsedProfile.data, evidence: parsedEvidence.data }
              : null;
          if (mappedTracks.length > 0) {
            const studio = useStudioStore.getState();
            if (
              partType === 'tool-compose_original_beat' &&
              studio.tracks.length === 0
            ) {
              setPreviousTracks(null);
              setPreviousStyleProfile(studio.activeStyleProfile);
              studio.setTracks(mappedTracks);
              if (generatedStyle) {
                studio.setActiveStyleProfile(generatedStyle.profile);
              }
            } else {
              setPendingTracks((current) => [...current, ...mappedTracks]);
              if (generatedStyle) setPendingStyle(generatedStyle);
            }
          }
        }
      }
    }
  }, [messages, pendingTracks.length, setTracks]);

  function resolvePendingApproval(approved: boolean) {
    const pending = pendingApproval;
    if (!pending) return;
    if (pending.sessionId !== sessionId) return;
    setPendingApproval(null);
    let result: StudioCommandResult;
    if (pending.projectId !== useStudioStore.getState().projectId) {
      result = {
        success: false,
        action: pending.command.action,
        code: 'invalid_state',
        message: 'The Studio project changed while approval was pending. Nothing was changed.',
      };
    } else if (!approved) {
      result = {
        success: false,
        action: pending.command.action,
        code: 'approval_denied',
        message: 'The user declined this change; the Studio was not modified.',
      };
    } else {
      try {
        result = executeStudioCommand(pending.command, { approvalGranted: true });
      } catch {
        result = {
          success: false,
          action: pending.command.action,
          code: 'execution_failed',
          message: 'The approved Studio command could not be executed.',
        };
      }
    }
    const validated = StudioCommandResultSchema.safeParse(result);
    const output = validated.success ? validated.data : result;
    rememberStudioCommandReceipt({
      toolCallId: pending.toolCallId,
      sessionId,
      receipt: { input: pending.input, result: output },
      cache: commandReceiptsRef.current,
      storage: typeof sessionStorage !== 'undefined' ? sessionStorage : undefined,
    });
    addToolOutput({
      tool: 'apply_studio_command',
      toolCallId: pending.toolCallId,
      output,
    });
  }

  async function resolvePendingAudioReview(approved: boolean) {
    const pending = pendingAudioReview;
    if (!pending || pending.sessionId !== sessionId) return;
    setPendingAudioReview(null);

    let result: StudioAudioReviewResult;
    if (pending.projectId !== useStudioStore.getState().projectId) {
      result = {
        success: false,
        code: 'invalid_state',
        message: 'The Studio project changed while audio-review approval was pending. No audio was sent.',
      };
    } else if (!approved) {
      result = {
        success: false,
        code: 'invalid_state',
        message: 'Audio review was declined. No audio was sent.',
      };
    } else {
      result = await reviewStudioAudio(pending.input, pending.projectId);
    }

    const validated = StudioAudioReviewResultSchema.safeParse(result);
    addToolOutput({
      tool: 'review_studio_audio',
      toolCallId: pending.toolCallId,
      output: validated.success ? validated.data : {
        success: false,
        code: 'review_unavailable',
        message: 'The audio-review result could not be validated.',
      },
    });
  }

  const isLoading = status === 'submitted' || status === 'streaming';
  const statusLabel =
    status === 'submitted'
      ? 'Thinking'
      : status === 'streaming'
        ? 'Streaming'
        : status === 'error'
          ? 'Needs attention'
          : 'Ready';
  const errorDetails = getChatErrorDetails(error);
  const selectedProvider =
    providers.find((provider) => selectedModelId.startsWith(`${provider.id}:`)) ??
    null;
  const selectedProviderId = selectedProvider?.id ?? '';
  const selectedModelLabel =
    selectedProvider?.models.find((model) => model.value === selectedModelId)?.label ??
    (selectedModelId
      ? selectedModelId.slice(selectedModelId.indexOf(':') + 1)
      : modelsLoading
        ? 'Loading models…'
        : 'Default model');
  const selectedProviderLabel =
    selectedProvider?.label ?? (modelsLoading ? 'Loading…' : 'Default provider');
  const hasConfiguredProvider = providers.some((provider) => provider.configured);
  const modelSelectionDisabled =
    isLoading || modelsLoading || providers.length === 0 || !hasConfiguredProvider;
  const toolSteps = messages.flatMap((message) =>
    message.parts
      .filter((part) => part.type.startsWith('tool-'))
      .map((part, index) => {
        const toolState = 'state' in part ? String(part.state) : 'unknown';
        const output =
          'output' in part && part.output && typeof part.output === 'object'
            ? (part.output as { success?: unknown })
            : undefined;
        return {
          key: `${message.id}-${index}`,
          label: part.type.slice('tool-'.length).replaceAll('_', ' '),
          state:
            toolState === 'output-error' || output?.success === false
              ? 'failed'
              : toolState === 'output-denied'
                ? 'approval needed'
                : toolState === 'output-available'
                  ? 'done'
                  : 'running',
        };
      }),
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

  useEffect(() => {
    selectedModelIdRef.current = selectedModelId;
  }, [selectedModelId]);

  function updateDockWidth(next: number) {
    const clamped = Math.max(MIN_DOCK_WIDTH, Math.min(MAX_DOCK_WIDTH, next));
    setDockWidth(clamped);
    localStorage.setItem('velodeck-ai-dock-width', String(clamped));
  }

  function saveModelSelection(next: string) {
    setSelectedModelId(next);
    selectedModelIdRef.current = next;
    try {
      localStorage.setItem(SELECTED_MODEL_STORAGE_KEY, next);
    } catch {
      // The selection still applies for this session if storage is unavailable.
    }
  }

  function handleProviderChange(providerId: string) {
    const provider = providers.find((item) => item.id === providerId);
    const firstModel = provider?.models.find(isChatCapableModel);
    if (firstModel) saveModelSelection(firstModel.value);
  }

  function handleModelChange(modelValue: string) {
    saveModelSelection(modelValue);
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
    const studio = useStudioStore.getState();
    setPreviousTracks(tracks);
    setPreviousStyleProfile(studio.activeStyleProfile);
    setTracks(applyMode === 'replace' ? pendingTracks : [...tracks, ...pendingTracks]);
    studio.setActiveStyleProfile(pendingStyle?.profile ?? null);
    setPendingTracks([]);
    setPendingStyle(null);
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
    setAttachmentError(null);
    void sendMessage({ text: payload, files: attachments });
    setAttachments([]);
  }

  async function handlePickAttachments(files: FileList | null) {
    if (!files?.length) return;
    const incoming = Array.from(files);
    const allowedTypes = new Set([
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'application/pdf',
    ]);
    if (attachments.length + incoming.length > 3) {
      setAttachmentError('Attach no more than 3 files per message.');
      return;
    }
    if (incoming.some((file) => !allowedTypes.has(file.type))) {
      setAttachmentError('Use PNG, JPEG, WebP, GIF, or PDF files.');
      return;
    }
    if (incoming.some((file) => file.size > 2 * 1024 * 1024)) {
      setAttachmentError('Each attachment must be 2 MB or smaller.');
      return;
    }
    try {
      const converted = await convertFileListToFileUIParts(
        files,
      );
      setAttachments((current) => [...current, ...converted]);
      setAttachmentError(null);
    } catch {
      setAttachmentError('The selected files could not be read.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function stopResponse() {
    if (!isGuest) {
      try {
        await fetch(`/api/chat/${encodeURIComponent(sessionId)}/stop`, {
          method: 'POST',
          headers: { ...getAuthHeaders() },
        });
      } catch {
        // The local stop below still stops waiting for the response.
      }
    }
    // useChat.stop is returned by useChat; request cancellation also stops its
    // local reader while the server route aborts the provider stream.
    chatStop();
  }

  function saveEditedMessage(messageId: string) {
    const messageIndex = messages.findIndex((message) => message.id === messageId);
    if (messageIndex < 0) return;
    const current = messages[messageIndex]!;
    const hasText = current.parts.some((part) => part.type === 'text');
    const parts = hasText
      ? current.parts.map((part) =>
          part.type === 'text' ? { ...part, text: editingText } : part,
        )
      : [...current.parts, { type: 'text' as const, text: editingText }];
    setMessages([...messages.slice(0, messageIndex), { ...current, parts }]);
    setEditingMessageId(null);
    setEditingText('');
    void regenerate({ messageId });
  }

  const chatBody = (
    <div className="flex h-full min-h-0 flex-col bg-studio-card text-studio-fg">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-studio-border px-2.5">
        <span className="grid size-7 shrink-0 place-items-center rounded-md border border-primary/20 bg-primary/10 text-primary">
          <Sparkles className="size-3.5" />
        </span>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-[12px] font-semibold tracking-tight">
            Co-Producer
          </span>
          <span className="hidden truncate text-[10px] text-studio-muted sm:inline">
            {bpm} BPM · {musicalKey} {scale}
          </span>
          <span
            className={`ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[9px] ${
              status === 'error'
                ? 'border-destructive/30 bg-destructive/5 text-destructive'
                : isLoading
                  ? 'border-primary/30 bg-primary/[0.07] text-primary'
                  : 'border-studio-border bg-studio-bg text-studio-muted'
            }`}
            aria-live="polite"
          >
            {isLoading ? (
              <span className="size-1.5 animate-pulse rounded-full bg-primary" />
            ) : status === 'error' ? (
              <AlertCircle className="size-2.5" />
            ) : (
              <span className="size-1.5 rounded-full bg-emerald-400" />
            )}
            {statusLabel}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {isLoading && (
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-primary hover:bg-primary/10"
              onClick={() => void stopResponse()}
              aria-label="Stop response"
              title="Stop response"
            >
              <IconPlayerStop className="size-3.5" />
            </Button>
          )}
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative size-7 text-studio-muted hover:text-studio-fg"
                  aria-label="View past sessions"
                  title="Past sessions"
                />
              }
            >
              <IconHistory className="size-4" />
              {sessions.length > 0 && (
                <span className="absolute -right-0.5 -top-0.5 min-w-3.5 rounded-full bg-studio-elevated px-1 text-center text-[8px] leading-3 text-studio-muted">
                  {sessions.length}
                </span>
              )}
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 border border-studio-border bg-studio-card p-1.5">
              <div className="flex items-center justify-between px-2 py-1.5">
                <span className="text-[11px] font-semibold">Past sessions</span>
                <span className="text-[9px] text-studio-muted">{sessions.length}</span>
              </div>
              <div className="max-h-60 overflow-y-auto">
                {sessions.length === 0 ? (
                  <p className="px-2 py-3 text-[10px] leading-4 text-studio-muted">
                    Your saved co-producer sessions will appear here.
                  </p>
                ) : (
                  sessions.map((chatSession) => (
                    <button
                      key={chatSession.id}
                      type="button"
                      disabled={isLoading}
                      onClick={() => onSelectSession?.(chatSession.id)}
                      className={`flex w-full items-center gap-2 rounded px-2 py-2 text-left transition-colors hover:bg-studio-elevated ${
                        chatSession.id === sessionId ? 'bg-studio-elevated text-studio-fg' : 'text-studio-muted'
                      }`}
                    >
                      <IconClockHour4 className="size-3 shrink-0" />
                      <span className="min-w-0 flex-1 truncate text-[10px]">
                        {chatSession.title || 'Untitled session'}
                      </span>
                      {chatSession.id === sessionId && (
                        <span className="size-1.5 shrink-0 rounded-full bg-primary" />
                      )}
                    </button>
                  ))
                )}
              </div>
            </PopoverContent>
          </Popover>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-studio-muted hover:text-studio-fg"
            onClick={onStartNewSession}
            disabled={isLoading}
            aria-label="Clear conversation and start a new session"
            title="New session"
          >
            <IconTrash className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-studio-muted hover:text-studio-fg"
            onClick={onClose}
            aria-label="Close AI Co-Producer"
            title="Close (Esc)"
          >
            <X className="size-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex min-h-9 shrink-0 items-center gap-2 border-b border-studio-border/70 px-3 py-1.5">
        <Cpu className="size-3.5 shrink-0 text-studio-muted" aria-hidden="true" />
        <span className="shrink-0 text-[9px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
          Model
        </span>
        <Select
          value={selectedProviderId}
          onValueChange={(value) => {
            if (typeof value === 'string') handleProviderChange(value);
          }}
          disabled={modelSelectionDisabled}
        >
          <SelectTrigger
            size="sm"
            aria-label="AI provider"
            className="h-7 min-w-0 flex-1 border-studio-border bg-studio-bg px-2 text-[10px] text-studio-fg"
          >
            <SelectValue>{selectedProviderLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent className="border border-studio-border bg-studio-card text-studio-fg">
            <SelectGroup>
              {providers.map((provider) => (
                <SelectItem
                  key={provider.id}
                  value={provider.id}
                  disabled={!provider.configured}
                  className="text-xs"
                >
                  {provider.label}
                  {provider.configured ? '' : ' (not configured)'}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select
          value={selectedModelId}
          onValueChange={(value) => {
            if (typeof value === 'string') handleModelChange(value);
          }}
          disabled={modelSelectionDisabled || !selectedProvider}
        >
          <SelectTrigger
            size="sm"
            aria-label="AI model"
            className="h-7 min-w-0 flex-[1.2] border-studio-border bg-studio-bg px-2 text-[10px] text-studio-fg"
          >
            <SelectValue>{selectedModelLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent className="border border-studio-border bg-studio-card text-studio-fg">
            <SelectGroup>
              {(selectedProvider?.models ?? [])
                .filter(isChatCapableModel)
                .map((model) => (
                  <SelectItem
                    key={model.value}
                    value={model.value}
                    className="text-xs"
                    title={model.value}
                  >
                    {model.label}
                  </SelectItem>
                ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <button
        type="button"
        onClick={() => setActivityOpen((v) => !v)}
        aria-expanded={activityOpen}
        aria-controls="co-producer-activity"
        className="flex h-7 shrink-0 items-center gap-2 border-b border-studio-border/70 px-3 text-[10px] text-studio-muted transition-colors hover:text-studio-fg"
      >
        <Activity
          className={`size-3.5 ${isLoading ? 'animate-pulse text-primary' : ''}`}
          aria-hidden="true"
        />
        <span aria-live="polite">
          {isLoading ? 'Working on your request…' : 'Agent activity'}
        </span>
        {activeStyleProfile && (
          <span
            className="rounded border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[9px] font-medium text-primary"
            title={`Active style profile: ${activeStyleProfile.label} v${activeStyleProfile.version}`}
          >
            {activeStyleProfile.label}
          </span>
        )}
        <span className="ml-auto font-mono tabular-nums">{toolSteps.length} steps</span>
        <ChevronDown
          className={`size-3.5 transition-transform ${activityOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {activityOpen && (
        <div
          id="co-producer-activity"
          className="max-h-36 shrink-0 overflow-y-auto border-b border-studio-border/70 bg-studio-bg/40 px-3 py-2 text-[10px] text-studio-muted"
        >
          {toolSteps.map((step) => (
            <div key={step.key} className="flex items-center gap-2 py-1">
              {step.state === 'running' ? (
                <Activity className="size-3 shrink-0 animate-pulse text-primary" aria-hidden="true" />
              ) : step.state === 'failed' ? (
                <AlertCircle className="size-3 shrink-0 text-destructive" aria-hidden="true" />
              ) : (
                <Check className="size-3 shrink-0 text-primary" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1 truncate">{step.label}</span>
              <span className={`shrink-0 text-[9px] ${step.state === 'failed' ? 'text-destructive' : 'text-studio-muted'}`}>
                {step.state}
              </span>
            </div>
          ))}
          {toolSteps.length === 0 &&
            'Research, MIDI generation, audio and project edits appear here as they happen.'}
        </div>
      )}

      <Chat className="min-h-0 flex-1 p-4">
        {messages.length === 0 && (
          <div className="mx-auto mt-6 max-w-[320px] text-center">
            <div className="mx-auto mb-4 grid size-12 place-items-center rounded-md border border-primary/20 bg-primary/10 text-primary">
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
                  className="rounded-md border border-studio-border bg-studio-bg/60 px-3 py-2 text-[11px] leading-4 text-studio-muted transition-colors hover:border-primary/40 hover:bg-studio-elevated/60 hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => {
          const textParts = m.parts.filter((part) => part.type === 'text');
          const messageText = textParts
            .map((part) => (part.type === 'text' ? part.text : ''))
            .join('\n');
          const metadata = m.metadata as { createdAt?: string } | undefined;
          const createdAt =
            metadata?.createdAt ??
            (localMessageTimesRef.current.has(m.id)
              ? new Date(localMessageTimesRef.current.get(m.id)!).toISOString()
              : undefined);
          const sentTime = createdAt
            ? new Intl.DateTimeFormat(undefined, {
                hour: 'numeric',
                minute: '2-digit',
              }).format(new Date(createdAt))
            : '';

          return (
            <ChatTurn key={m.id} messageId={m.id} fromUser={m.role === 'user'}>
              {m.role === 'user' ? (
                <div className="group flex w-full flex-col items-end gap-1">
                  {editingMessageId === m.id ? (
                    <div className="w-[min(92%,28rem)] rounded-lg border border-primary/35 bg-studio-elevated p-2 shadow-sm">
                      <textarea
                        autoFocus
                        value={editingText}
                        onChange={(event) => setEditingText(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault();
                            saveEditedMessage(m.id);
                          }
                          if (event.key === 'Escape') {
                            setEditingMessageId(null);
                            setEditingText('');
                          }
                        }}
                        aria-label="Edit message"
                        className="min-h-16 w-full resize-y bg-transparent px-1 py-1 text-xs leading-5 text-studio-fg outline-none"
                      />
                      <div className="flex justify-end gap-1 border-t border-studio-border pt-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[10px]"
                          onClick={() => {
                            setEditingMessageId(null);
                            setEditingText('');
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          className="h-6 px-2 text-[10px]"
                          disabled={!editingText.trim() || isLoading}
                          onClick={() => saveEditedMessage(m.id)}
                        >
                          <Check className="mr-1 size-3" />
                          Save &amp; retry
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {m.parts.map((part, index) => {
                        if (part.type === 'text') {
                          return (
                            <Bubble key={`${m.id}-text-${index}`} variant="default">
                              <BubbleContent className="whitespace-pre-wrap text-xs leading-5">
                                {part.text}
                              </BubbleContent>
                            </Bubble>
                          );
                        }
                        if (part.type === 'file') {
                          return part.mediaType.startsWith('image/') ? (
                            <a
                              key={`${m.id}-file-${index}`}
                              href={part.url}
                              target="_blank"
                              rel="noreferrer"
                              className="block max-w-56 overflow-hidden rounded-md border border-studio-border"
                            >
                              <img
                                src={part.url}
                                alt={part.filename ?? 'Chat attachment'}
                                className="max-h-48 w-full object-cover"
                              />
                            </a>
                          ) : (
                            <a
                              key={`${m.id}-file-${index}`}
                              href={part.url}
                              target="_blank"
                              rel="noreferrer"
                              className="flex max-w-full items-center gap-2 rounded-md border border-studio-border bg-studio-bg px-2.5 py-2 text-[11px] text-studio-fg hover:border-primary/50"
                            >
                              <IconFileText className="size-4 shrink-0 text-primary" />
                              <span className="truncate">{part.filename ?? 'PDF attachment'}</span>
                            </a>
                          );
                        }
                        return null;
                      })}
                      <div className="flex items-center gap-1 pr-1 text-[9px] text-studio-muted">
                        <span className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                          {sentTime}
                        </span>
                        <button
                          type="button"
                          aria-label="Copy message"
                          title="Copy message"
                          className="rounded p-1 opacity-0 transition hover:bg-studio-elevated hover:text-studio-fg focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary group-hover:opacity-100"
                          onClick={() => void navigator.clipboard.writeText(messageText)}
                        >
                          <IconCopy className="size-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Edit and retry message"
                          title="Edit message"
                          disabled={isLoading || !messageText}
                          className="rounded p-1 opacity-0 transition hover:bg-studio-elevated hover:text-studio-fg focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary group-hover:opacity-100 disabled:pointer-events-none"
                          onClick={() => {
                            setEditingMessageId(m.id);
                            setEditingText(messageText);
                          }}
                        >
                          <IconEdit className="size-3" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <article className="w-full min-w-0 px-1 py-1.5">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[9px] font-medium text-primary">
                    <Sparkles className="size-3" />
                    VeloDeck
                    {status === 'streaming' && m.id === messages[messages.length - 1]?.id && (
                      <span className="ml-1 inline-flex items-center gap-1 text-studio-muted">
                        <span className="size-1 animate-pulse rounded-full bg-primary" />
                        writing
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    {m.parts.map((part, index) => {
                      if (part.type === 'text') {
                        return <MarkdownText key={`${m.id}-text-${index}`} text={part.text} />;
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
                      if (part.type === 'file') {
                        return part.mediaType.startsWith('image/') ? (
                          <a
                            key={`${m.id}-file-${index}`}
                            href={part.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block max-w-56 overflow-hidden rounded-md border border-studio-border"
                          >
                            <img
                              src={part.url}
                              alt={part.filename ?? 'Chat attachment'}
                              className="max-h-48 w-full object-cover"
                            />
                          </a>
                        ) : (
                          <a
                            key={`${m.id}-file-${index}`}
                            href={part.url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex max-w-full items-center gap-2 rounded-md border border-studio-border bg-studio-bg px-2.5 py-2 text-[11px] text-studio-fg hover:border-primary/50"
                          >
                            <IconFileText className="size-4 shrink-0 text-primary" />
                            <span className="truncate">{part.filename ?? 'PDF attachment'}</span>
                          </a>
                        );
                      }
                      if (part.type.startsWith('tool-')) {
                        const toolPart = part as unknown as Record<string, unknown>;
                        const output = toolPart.output;
                        const outputFailed =
                          output &&
                          typeof output === 'object' &&
                          'success' in output &&
                          output.success === false;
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
                              language="json"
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
                                toolPart.state === 'output-error' || outputFailed
                                  ? 'error'
                                  : toolPart.state === 'output-denied'
                                    ? 'denied'
                                    : toolPart.state === 'output-available'
                                      ? 'complete'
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
                  </div>
                </article>
              )}
            </ChatTurn>
          );
        })}
      </Chat>

      {error && (
        <div
          role="alert"
          className="mx-4 mb-3 flex items-center gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-3"
        >
          <AlertCircle className="size-4 shrink-0 text-destructive" />
          <p className="min-w-0 flex-1 text-xs leading-5 text-studio-fg">
            {errorDetails.message}
          </p>
          {errorDetails.retryable && (
            <Button
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => void regenerate()}
            >
              <RefreshCw className="mr-1.5 size-3" /> Retry
            </Button>
          )}
        </div>
      )}

      {pendingAudioReview && (
        <div
          role="alertdialog"
          aria-label="Approve AI audio review"
          className="mx-4 mb-3 rounded-md border border-sky-500/40 bg-sky-500/[0.08] p-3"
        >
          <div className="mb-2 flex items-start gap-2 text-xs font-semibold text-studio-fg">
            <Activity className="mt-0.5 size-4 shrink-0 text-sky-400" aria-hidden="true" />
            <div className="min-w-0">
              Send a short mix preview for AI review?
              <p className="mt-1 font-normal leading-5 text-studio-muted">
                VeloDeck will render bars {pendingAudioReview.input.startBar}–
                {pendingAudioReview.input.startBar + pendingAudioReview.input.bars - 1}
                {' '}as WAV and send it to Google Gemini. On Google’s Free tier, Google may use
                submitted content to improve its products. The request also includes the current
                BPM/key/scale, a summary of audible pitched MIDI notes, and—when a style profile
                is active—the profile name with exact note-derived style evidence. VeloDeck will
                not save the preview file. Nothing is sent unless you approve.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[11px]"
              onClick={() => void resolvePendingAudioReview(false)}
            >
              <X className="mr-1 size-3" />
              Not now
            </Button>
            <Button
              size="sm"
              className="h-7 px-2 text-[11px]"
              onClick={() => void resolvePendingAudioReview(true)}
            >
              <Check className="mr-1 size-3" />
              Send preview
            </Button>
          </div>
        </div>
      )}

      {pendingApproval && (
        <div
          role="alertdialog"
          aria-label="Approve Studio change"
          className="mx-4 mb-3 rounded-md border border-amber-500/40 bg-amber-500/[0.08] p-3"
        >
          <div className="mb-2 flex items-start gap-2 text-xs font-semibold text-studio-fg">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
            <div className="min-w-0">
              Approve this Studio change
              <p className="mt-1 font-normal leading-5 text-studio-muted">
                {pendingApproval.description}. Approving applies it now and reports the
                verified result; declining leaves the Studio unchanged.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[11px]"
              onClick={() => resolvePendingApproval(false)}
            >
              <X className="mr-1 size-3" />
              Decline
            </Button>
            <Button
              size="sm"
              className="h-7 px-2 text-[11px]"
              onClick={() => resolvePendingApproval(true)}
            >
              <Check className="mr-1 size-3" />
              Approve change
            </Button>
          </div>
        </div>
      )}

      {pendingTracks.length > 0 && (
        <div className="mx-4 mb-3 rounded-md border border-primary/30 bg-primary/[0.06] p-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold">
            <Music2 className="size-4 text-primary" />
            New MIDI · {pendingTracks.length}{' '}
            {pendingTracks.length === 1 ? 'track' : 'tracks'}
          </div>
          {pendingStyle && (
            <div className="mb-2 rounded-md border border-primary/20 bg-studio-bg/70 px-2.5 py-1.5 text-[10px] leading-4 text-studio-muted">
              <span className="font-semibold text-studio-fg">
                {pendingStyle.profile.label}
              </span>
              <span className="mx-1 text-studio-border">·</span>
              <span>{formatStyleEvidenceSummary(pendingStyle.evidence)}</span>
            </div>
          )}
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
          <div className="mt-2 flex gap-1 rounded-md bg-studio-bg p-1">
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
        <div className="mx-4 mb-2 flex items-center justify-between rounded-md border border-studio-border bg-studio-bg/50 px-3 py-2 text-[11px]">
          <span className="text-studio-muted">AI changes applied</span>
          <button
            type="button"
            className="inline-flex items-center gap-1 text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
            onClick={() => {
              setTracks(previousTracks);
              useStudioStore.getState().setActiveStyleProfile(previousStyleProfile);
              setPreviousTracks(null);
              setPreviousStyleProfile(null);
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
                className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
              >
                <X className="size-2.5" />
              </button>
            </Badge>
          </div>
        )}

        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((file, index) => (
              <div
                key={`${file.filename}-${index}`}
                className="flex max-w-full items-center gap-1.5 rounded-md border border-studio-border bg-studio-bg px-2 py-1 text-[10px]"
              >
                {file.mediaType.startsWith('image/') ? (
                  <img src={file.url} alt="" className="size-5 rounded object-cover" />
                ) : (
                  <IconFileText className="size-4 text-primary" />
                )}
                <span className="max-w-36 truncate">{file.filename ?? 'Attachment'}</span>
                <button
                  type="button"
                  className="rounded p-0.5 text-studio-muted hover:text-studio-fg"
                  aria-label={`Remove ${file.filename ?? 'attachment'}`}
                  onClick={() =>
                    setAttachments((current) =>
                      current.filter((_, fileIndex) => fileIndex !== index),
                    )
                  }
                >
                  <IconX className="size-3" />
                </button>
              </div>
            ))}
          </div>
        )}
        {attachmentError && (
          <p role="alert" className="px-1 text-[10px] text-destructive">
            {attachmentError}
          </p>
        )}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
          className="sr-only"
          onChange={(event) => void handlePickAttachments(event.target.files)}
          aria-label="Attach images or PDF files"
        />
        <PromptInput
          value={input}
          onValueChange={setInput}
          onSubmit={() => handleSend(input)}
          placeholder="Ask for a sound, a new part, or a mix change…"
          sendDisabled={isLoading}
          leadingAction={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 shrink-0 text-studio-muted hover:text-studio-fg"
              aria-label="Attach images or PDF files"
              disabled={attachments.length >= 3}
              onClick={() => fileInputRef.current?.click()}
            >
              <IconPaperclip className="size-3.5" />
            </Button>
          }
          className={`ai-prompt-shell min-w-0 flex-1 [&_[data-slot=input-group]]:border-studio-border [&_[data-slot=input-group]]:bg-studio-bg ${
            isLoading ? 'is-busy' : ''
          }`}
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
