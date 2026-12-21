import { and, asc, eq } from 'drizzle-orm';
import type { UIMessage } from 'ai';
import { z } from 'zod';
import {
  StudioAudioReviewInputSchema,
  StudioAudioReviewResultSchema,
  StudioCommandResultSchema,
  StudioCommandToolInputSchema,
  StudioNotesInspectionResultSchema,
  StudioNotesInspectionSchema,
} from '@velodeck/shared';
import type { VeloDeckDb } from '@/db';
import { chatMessages, chatSessions } from '@/db/schema';

export async function getOrCreateChatSession(
  db: VeloDeckDb,
  input: { id: string; projectId: string; userId: string },
) {
  const [existing] = await db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.id, input.id));

  if (existing) {
    if (existing.projectId !== input.projectId || existing.userId !== input.userId) {
      return null;
    }
    return existing;
  }

  const [created] = await db
    .insert(chatSessions)
    .values({
      id: input.id,
      projectId: input.projectId,
      userId: input.userId,
    })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [raced] = await db
    .select()
    .from(chatSessions)
    .where(
      and(
        eq(chatSessions.projectId, input.projectId),
        eq(chatSessions.userId, input.userId),
      ),
    );
  return raced?.id === input.id ? raced : null;
}

export async function loadChatMessages(
  db: VeloDeckDb,
  sessionId: string,
): Promise<UIMessage[]> {
  const rows = await db
    .select({
      id: chatMessages.id,
      role: chatMessages.role,
      parts: chatMessages.parts,
      createdAt: chatMessages.createdAt,
    })
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, sessionId))
    .orderBy(asc(chatMessages.createdAt));

  return rows.map((row) => ({
      id: row.id,
      role: row.role,
      parts: row.parts,
      metadata: { createdAt: row.createdAt.toISOString() },
    })) as UIMessage[];
}

export async function persistChatMessages(
  db: VeloDeckDb,
  session: { id: string; projectId: string },
  messages: UIMessage[],
): Promise<void> {
  for (const message of messages) {
    if (message.role !== 'user' && message.role !== 'assistant') continue;
    const [existing] = await db
      .select({ sessionId: chatMessages.sessionId })
      .from(chatMessages)
      .where(eq(chatMessages.id, message.id));
    if (existing && existing.sessionId !== session.id) {
      throw new Error('A message ID is already in use by another session.');
    }
    if (existing) {
      await db
        .update(chatMessages)
        .set({ role: message.role, parts: message.parts })
        .where(
          and(
            eq(chatMessages.id, message.id),
            eq(chatMessages.sessionId, session.id),
          ),
        );
    } else {
      await db
        .insert(chatMessages)
        .values({
          id: message.id,
          sessionId: session.id,
          projectId: session.projectId,
          role: message.role,
          parts: message.parts,
        })
        .onConflictDoNothing();
    }
  }
}

interface ClientToolContract<TInput, TOutput> {
  inputSchema: z.ZodType<TInput>;
  outputSchema: z.ZodType<TOutput>;
  /** Optional semantic check tying the accepted output to the stored call. */
  matchesCall?: (input: TInput, output: TOutput) => boolean;
  /** Whether a bounded errorText output may replace the pending call. */
  acceptsErrorOutput: boolean;
}

const CLIENT_TOOL_CONTRACTS: Record<
  string,
  ClientToolContract<unknown, unknown>
> = {
  'tool-apply_studio_command': {
    inputSchema: StudioCommandToolInputSchema,
    outputSchema: StudioCommandResultSchema,
    matchesCall: (input, output) =>
      (output as { action?: unknown }).action ===
        (input as { command?: { action?: unknown } }).command?.action,
    acceptsErrorOutput: true,
  },
  'tool-inspect_studio_notes': {
    inputSchema: StudioNotesInspectionSchema,
    outputSchema: StudioNotesInspectionResultSchema,
    matchesCall: (input, output) =>
      (output as { success?: unknown; trackId?: unknown }).success !== true ||
      (output as { trackId?: unknown }).trackId ===
        (input as { trackId?: unknown }).trackId,
    acceptsErrorOutput: true,
  },
  'tool-review_studio_audio': {
    inputSchema: StudioAudioReviewInputSchema,
    outputSchema: StudioAudioReviewResultSchema,
    matchesCall: (input, output) =>
      (output as { success?: unknown }).success !== true ||
      ((output as { startBar?: unknown }).startBar ===
        (input as { startBar?: unknown }).startBar &&
        (output as { bars?: unknown }).bars ===
          (input as { bars?: unknown }).bars),
    acceptsErrorOutput: true,
  },
};

const MAX_CLIENT_ERROR_TEXT_LENGTH = 500;

/**
 * Accept only client-side tool outputs that correspond to a tool call the
 * server already persisted, with matching inputs and contract-valid outputs.
 * Assistant prose, tool inputs, and message order are never replaced from the
 * client's copy, and server-side tools never adopt client outputs.
 */
export function reconcileClientToolOutputs(
  storedMessages: UIMessage[],
  incomingMessages: UIMessage[],
): { messages: UIMessage[]; changed: UIMessage[] } {
  const messages = [...storedMessages];
  const changed: UIMessage[] = [];

  for (const incoming of incomingMessages) {
    if (incoming.role !== 'assistant') continue;
    const messageIndex = messages.findIndex((message) => message.id === incoming.id);
    if (messageIndex < 0) continue;
    const stored = messages[messageIndex]!;
    if (stored.role !== 'assistant') continue;

    let didChange = false;
    const parts = stored.parts.map((storedPart) => {
      const contract = CLIENT_TOOL_CONTRACTS[storedPart.type];
      if (!contract) return storedPart;
      const storedTool = storedPart as unknown as Record<string, unknown>;
      const incomingPart = incoming.parts.find((part) => {
        if (part.type !== storedPart.type) return false;
        const candidate = part as unknown as Record<string, unknown>;
        return candidate.toolCallId === storedTool.toolCallId;
      });
      if (!incomingPart) return storedPart;
      const incomingTool = incomingPart as unknown as Record<string, unknown>;
      const state = incomingTool.state;
      const errorOutputAllowed =
        contract.acceptsErrorOutput &&
        state === 'output-error' &&
        JSON.stringify(incomingTool.input) === JSON.stringify(storedTool.input) &&
        typeof incomingTool.errorText === 'string' &&
        incomingTool.errorText.length <= MAX_CLIENT_ERROR_TEXT_LENGTH;
      const outputAccepted =
        state === 'output-available' &&
        JSON.stringify(incomingTool.input) === JSON.stringify(storedTool.input);
      if (
        storedTool.state !== 'input-available' ||
        (!outputAccepted && !errorOutputAllowed)
      ) {
        return storedPart;
      }

      const parsedInput = contract.inputSchema.safeParse(storedTool.input);
      if (!parsedInput.success) return storedPart;
      if (!outputAccepted) {
        didChange = true;
        return incomingPart;
      }

      const parsedOutput = contract.outputSchema.safeParse(incomingTool.output);
      if (
        !parsedOutput.success ||
        (contract.matchesCall &&
          !contract.matchesCall(parsedInput.data, parsedOutput.data))
      ) {
        return storedPart;
      }
      didChange = true;
      return incomingPart;
    });

    if (!didChange) continue;
    const updated = { ...stored, parts };
    messages[messageIndex] = updated;
    changed.push(updated);
  }

  return { messages, changed };
}
