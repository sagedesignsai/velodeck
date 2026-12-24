import type { LanguageModel, ModelMessage } from 'ai';
import {
  createProducerAgent,
  type ProducerAgentContext,
  type ProducerAgentMemoryPort,
  type ProducerMemoryFile,
  type ProviderModelId,
} from '@velodeck/ai-services';
import type {
  ActiveStyleProfile,
  ProjectContext,
  StudioCommandResult,
  StudioNotesInspectionResult,
  StudioAudioReviewResult,
} from '@velodeck/shared';
import { useStudioStore } from '@/stores/use-studio-store';
import { resolveAgentProjectContext } from './project-context';
import { createStudioSnapshot } from './studio-commands';
import {
  applyGeneratedTracksFromToolOutput,
  executeHeadlessStudioTool,
  isHeadlessStudioToolName,
  type GeneratedTrackApplyMode,
  type HeadlessApprovalPolicy,
} from './headless-studio';

export interface HeadlessUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export type HeadlessAgentEvent =
  | {
      type: 'turn-start';
      turn: number;
      prompt: string;
    }
  | {
      type: 'request-start';
      request: number;
      projectContext: ProjectContext;
      trackCount: number;
    }
  | { type: 'text-delta'; text: string }
  | { type: 'reasoning-delta'; text: string }
  | {
      type: 'tool-call';
      toolCallId: string;
      toolName: string;
      input: unknown;
    }
  | {
      type: 'tool-result';
      toolCallId: string;
      toolName: string;
      output: unknown;
      source: 'server' | 'headless';
      durationMs?: number;
    }
  | {
      type: 'tool-error';
      toolCallId?: string;
      toolName?: string;
      error: string;
    }
  | {
      type: 'studio-applied';
      toolCallId: string;
      toolName: string;
      mode: 'append' | 'replace';
      trackIds: string[];
      profile: ActiveStyleProfile | null;
    }
  | {
      type: 'step-finish';
      stepNumber: number;
      finishReason: string;
      usage: HeadlessUsage;
    }
  | {
      type: 'request-finish';
      request: number;
      finishReason?: string;
      stoppedBy?: string;
      usage: HeadlessUsage;
    }
  | {
      type: 'turn-finish';
      turn: number;
      text: string;
    }
  | { type: 'error'; message: string };

export interface InMemoryMemoryPort extends ProducerAgentMemoryPort {
  exportFiles(): Record<string, string>;
}

export function createInMemoryMemoryPort(
  seed: Record<string, string> = {},
): InMemoryMemoryPort {
  const files = new Map<string, ProducerMemoryFile>();
  for (const [path, content] of Object.entries(seed)) {
    files.set(path, { path, content, updatedAt: new Date() });
  }

  return {
    listFiles: async () =>
      [...files.values()].sort((a, b) => a.path.localeCompare(b.path)),
    readFile: async (path) => files.get(path) ?? null,
    writeFile: async (path, content, mode) => {
      if (mode === 'create' && files.has(path)) {
        return { saved: false, path, reason: 'exists' };
      }
      if (mode === 'update' && !files.has(path)) {
        return { saved: false, path, reason: 'not_found' };
      }
      files.set(path, { path, content, updatedAt: new Date() });
      return { saved: true, path };
    },
    searchFiles: async (query) => {
      const needle = query.trim().toLowerCase();
      if (!needle) return [];
      return [...files.values()].filter(
        (file) =>
          file.path.toLowerCase().includes(needle) ||
          file.content.toLowerCase().includes(needle),
      );
    },
    searchConversations: async () => [],
    exportFiles: () =>
      Object.fromEntries(
        [...files.values()].map((file) => [file.path, file.content]),
      ),
  };
}

export interface HeadlessAgentRunOptions {
  prompts: string[];
  modelId?: ProviderModelId;
  /** Injected language model for deterministic tests. */
  model?: LanguageModel;
  userId?: string;
  isGuest?: boolean;
  memory?: ProducerAgentMemoryPort | null;
  persistMidiStems?: ProducerAgentContext['persistMidiStems'];
  persistSfx?: ProducerAgentContext['persistSfx'];
  persistSpeechAudio?: ProducerAgentContext['persistSpeechAudio'];
  approvalPolicy?: HeadlessApprovalPolicy;
  applyGenerated?: GeneratedTrackApplyMode;
  maxRequestsPerTurn?: number;
  onEvent?: (event: HeadlessAgentEvent) => void | Promise<void>;
  abortSignal?: AbortSignal;
}

export interface HeadlessAgentRunResult {
  texts: string[];
  messages: ModelMessage[];
  requests: number;
  usage: HeadlessUsage;
}

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

function asJsonValue(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Unknown error';
}

function readTokenCount(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object') {
    const total = (value as { total?: unknown }).total;
    if (typeof total === 'number' && Number.isFinite(total)) return total;
  }
  return 0;
}

function normalizeUsage(usage: unknown): HeadlessUsage {
  const record =
    usage && typeof usage === 'object'
      ? (usage as Record<string, unknown>)
      : {};
  const inputTokens = readTokenCount(record.inputTokens);
  const outputTokens = readTokenCount(record.outputTokens);
  const totalTokens = readTokenCount(record.totalTokens) || inputTokens + outputTokens;
  return { inputTokens, outputTokens, totalTokens };
}

function addUsage(total: HeadlessUsage, next: HeadlessUsage): void {
  total.inputTokens += next.inputTokens;
  total.outputTokens += next.outputTokens;
  total.totalTokens += next.totalTokens;
}

const defaultPersistMidiStems: NonNullable<
  ProducerAgentContext['persistMidiStems']
> = async (stems, { packId }) => ({
  success: true,
  persisted: false,
  packId,
  reason: 'Preview only: no persistence port was configured for this run.',
  failedFiles: stems.filter(
    (stem) => !/^[a-zA-Z0-9_-]+\.mid$/i.test(stem.fileName),
  ).map((stem) => stem.fileName),
});

interface PendingClientToolCall {
  toolCallId: string;
  toolName: string;
  input: unknown;
}

/**
 * Runs the real VeloDeck producer agent loop headlessly against the live
 * Zustand Studio store. Browser-bound tools are executed in-process, and each
 * request gets a fresh snapshot just like the browser chat route does.
 */
export async function runHeadlessAgent(
  options: HeadlessAgentRunOptions,
): Promise<HeadlessAgentRunResult> {
  const emit = async (event: HeadlessAgentEvent) => {
    await options.onEvent?.(event);
  };

  const isGuest = options.isGuest ?? false;
  const defaultMemory = createInMemoryMemoryPort();
  const memory =
    options.memory === undefined ? defaultMemory : options.memory;
  const persistMidiStems =
    options.persistMidiStems ?? defaultPersistMidiStems;
  const messages: ModelMessage[] = [];
  const texts: string[] = [];
  const totalUsage: HeadlessUsage = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };
  const maxRequestsPerTurn = options.maxRequestsPerTurn ?? 16;
  let requestCount = 0;

  for (const [turnIndex, prompt] of options.prompts.entries()) {
    const turn = turnIndex + 1;
    await emit({ type: 'turn-start', turn, prompt });
    messages.push({ role: 'user', content: prompt });

    let finalText = '';
    let requestsThisTurn = 0;

    while (true) {
      if (requestsThisTurn >= maxRequestsPerTurn) {
        throw new Error(
          `Headless agent exceeded ${maxRequestsPerTurn} requests in one turn; the tool loop may be stuck.`,
        );
      }
      requestsThisTurn += 1;
      requestCount += 1;

      const state = useStudioStore.getState();
      const snapshot = createStudioSnapshot(state);
      const baseContext: ProjectContext = {
        id: state.projectId,
        bpm: state.bpm,
        musicalKey: state.musicalKey,
        scale: state.scale,
        timeSignature: '4/4',
      };
      const projectContext = resolveAgentProjectContext({
        requested: baseContext,
        snapshot,
      });

      await emit({
        type: 'request-start',
        request: requestCount,
        projectContext,
        trackCount: snapshot.tracks.length,
      });

      const toolsContext: ProducerAgentContext = {
        userId: options.userId ?? 'headless-user',
        projectId: state.projectId,
        isGuest,
        studioSnapshot: snapshot,
        memory: isGuest ? null : memory,
        persistMidiStems,
        ...(options.persistSfx ? { persistSfx: options.persistSfx } : {}),
        ...(options.persistSpeechAudio
          ? { persistSpeechAudio: options.persistSpeechAudio }
          : {}),
      };

      const agent = createProducerAgent({
        projectContext,
        toolsContext,
        ...(options.modelId ? { modelId: options.modelId } : {}),
        ...(options.model ? { model: options.model } : {}),
      });

      const result = await agent.stream({
        messages: [...messages],
        ...(options.abortSignal ? { abortSignal: options.abortSignal } : {}),
      });

      let finishReason: string | undefined;
      let stoppedBy: string | undefined;
      let requestUsage: HeadlessUsage = {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
      };
      let stepNumber = 0;

      for await (const part of result.fullStream) {
        if (part.type === 'text-delta') {
          await emit({ type: 'text-delta', text: part.text });
          continue;
        }
        if (part.type === 'reasoning-delta') {
          await emit({ type: 'reasoning-delta', text: part.text });
          continue;
        }
        if (part.type === 'tool-call') {
          await emit({
            type: 'tool-call',
            toolCallId: part.toolCallId,
            toolName: part.toolName,
            input: part.input,
          });
          continue;
        }
        if (part.type === 'tool-result') {
          await emit({
            type: 'tool-result',
            toolCallId: part.toolCallId,
            toolName: part.toolName,
            output: part.output,
            source: 'server',
          });
          const application = applyGeneratedTracksFromToolOutput(
            part.toolName,
            part.toolCallId,
            part.output,
            options.applyGenerated,
          );
          if (application.applied) {
            await emit({
              type: 'studio-applied',
              toolCallId: part.toolCallId,
              toolName: part.toolName,
              mode: application.mode,
              trackIds: application.trackIds,
              profile: application.profile,
            });
          }
          continue;
        }
        if (part.type === 'tool-error') {
          await emit({
            type: 'tool-error',
            toolCallId: part.toolCallId,
            toolName: part.toolName,
            error: errorMessage(part.error),
          });
          continue;
        }
        if (part.type === 'finish-step') {
          const usage = normalizeUsage(part.usage);
          addUsage(requestUsage, usage);
          stepNumber += 1;
          await emit({
            type: 'step-finish',
            stepNumber,
            finishReason: String(part.finishReason),
            usage,
          });
          continue;
        }
        if (part.type === 'finish') {
          finishReason = String(part.finishReason);
          stoppedBy = part.stoppedBy ? String(part.stoppedBy) : undefined;
          continue;
        }
        if (part.type === 'error') {
          const message = errorMessage(part.error);
          await emit({ type: 'error', message });
          throw new Error(`Agent stream failed: ${message}`);
        }
      }

      const steps = await result.steps;
      addUsage(totalUsage, requestUsage);
      await emit({
        type: 'request-finish',
        request: requestCount,
        ...(finishReason ? { finishReason } : {}),
        ...(stoppedBy ? { stoppedBy } : {}),
        usage: requestUsage,
      });

      const lastStepText = steps.at(-1)?.text;
      if (lastStepText) finalText = lastStepText;

      for (const step of steps) {
        messages.push(...step.response.messages);
      }

      const calls: PendingClientToolCall[] = [];
      const completedCallIds = new Set<string>();
      for (const step of steps) {
        for (const item of step.content) {
          if (item.type === 'tool-call') {
            calls.push({
              toolCallId: item.toolCallId,
              toolName: item.toolName,
              input: item.input,
            });
          } else if (
            item.type === 'tool-result' ||
            item.type === 'tool-error'
          ) {
            completedCallIds.add(item.toolCallId);
          }
        }
      }
      const pending = calls.filter(
        (call) => !completedCallIds.has(call.toolCallId),
      );

      if (pending.length === 0) break;

      const toolResults: Array<{
        toolCallId: string;
        toolName: string;
        output: unknown;
      }> = [];
      for (const call of pending) {
        if (!isHeadlessStudioToolName(call.toolName)) {
          throw new Error(
            `Tool "${call.toolName}" was not executed by the server and has no headless handler.`,
          );
        }
        const startedAt = Date.now();
        let output: unknown;
        try {
          output = executeHeadlessStudioTool(call.toolName, call.input, {
            approvalPolicy: options.approvalPolicy,
          });
        } catch (error) {
          output =
            call.toolName === 'inspect_studio_notes'
              ? ({
                  success: false,
                  code: 'invalid_state',
                  message: `The live note inspection could not be executed: ${errorMessage(error)}`,
                } satisfies StudioNotesInspectionResult)
              : call.toolName === 'review_studio_audio'
                ? ({
                    success: false,
                    code: 'review_unavailable',
                    message: 'Audio review failed in headless mode.',
                  } satisfies StudioAudioReviewResult)
                : ({
                    success: false,
                    action: 'unknown',
                    code: 'execution_failed',
                    message: `The Studio command could not be executed: ${errorMessage(error)}`,
                  } satisfies StudioCommandResult);
        }
        const durationMs = Date.now() - startedAt;
        await emit({
          type: 'tool-result',
          toolCallId: call.toolCallId,
          toolName: call.toolName,
          output,
          source: 'headless',
          durationMs,
        });
        toolResults.push({ ...call, output });
      }

      messages.push({
        role: 'tool',
        content: toolResults.map((item) => ({
          type: 'tool-result' as const,
          toolCallId: item.toolCallId,
          toolName: item.toolName,
          output: { type: 'json' as const, value: asJsonValue(item.output) },
        })),
      });
    }

    texts.push(finalText);
    await emit({ type: 'turn-finish', turn, text: finalText });
  }

  return {
    texts,
    messages,
    requests: requestCount,
    usage: totalUsage,
  };
}
