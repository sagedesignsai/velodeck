import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  validateUIMessages,
  type FileUIPart,
  type UIMessage,
} from 'ai';
import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { ProjectContextSchema } from '@velodeck/shared';
import { StudioSnapshotSchema } from '@velodeck/shared';
import {
  getProviderIdFromModelId,
  isChatCapableModelId,
  isModelProviderConfigured,
  type ProviderModelId,
} from '@velodeck/ai-services';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { chatSessions, chatStreams, projects } from '@/db/schema';
import { checkAiQuota, incrementAiUsage } from '@/lib/quota';
import { createProducerAgent, type LocalToolsContext } from '@/lib/agent';
import { resolveAgentProjectContext } from '@/lib/ai/project-context';
import {
  finishChatStream,
  monitorChatStream,
  persistSseChunks,
  registerChatStream,
  releaseChatStream,
} from '@/lib/ai/streams';
import {
  getOrCreateChatSession,
  loadChatMessages,
  persistChatMessages,
  reconcileClientToolOutputs,
} from '@/lib/ai/sessions';
import { logChatError } from '@/lib/ai/errors';
import { createGuestTurnCookie, readGuestTurnCount } from '@/lib/ai/guest-quota';

export const maxDuration = 60;

const ChatRequestSchema = z.object({
  id: z.string().min(1).max(160),
  messages: z.array(z.custom<UIMessage>()).min(1).max(100),
  projectContext: ProjectContextSchema,
  studioSnapshot: StudioSnapshotSchema.optional(),
  guestMessageCount: z.number().int().min(0).optional(),
  modelId: z.string().trim().min(1).max(160).optional(),
  trigger: z.enum(['submit-message', 'regenerate-message']).optional(),
  messageId: z.string().optional(),
});

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
const MAX_ATTACHMENT_COUNT = 3;
const ALLOWED_ATTACHMENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

function validateAttachments(messages: UIMessage[]): string | null {
  const files = messages.flatMap((message) =>
    message.role === 'user'
      ? message.parts.filter((part): part is FileUIPart => part.type === 'file')
      : [],
  );
  if (files.length > MAX_ATTACHMENT_COUNT) {
    return `Attach no more than ${MAX_ATTACHMENT_COUNT} files per request.`;
  }

  for (const file of files) {
    const mediaType = file.mediaType.toLowerCase();
    if (!ALLOWED_ATTACHMENT_TYPES.has(mediaType)) {
      return 'Only PNG, JPEG, WebP, GIF, and PDF attachments are supported.';
    }
    const match = /^data:([^;,]+);base64,([a-z\d+/=\s]+)$/i.exec(file.url);
    if (!match || match[1]?.toLowerCase() !== mediaType) {
      return 'Attachments must be uploaded as valid data URLs.';
    }
    const encoded = match[2]!.replace(/\s/g, '');
    const approximateBytes = Math.floor((encoded.length * 3) / 4);
    if (approximateBytes > MAX_ATTACHMENT_BYTES) {
      return 'Each attachment must be 2 MB or smaller.';
    }
  }
  return null;
}

export async function POST(req: Request) {
  const requestId = randomUUID();
  let session: Awaited<ReturnType<typeof auth.api.getSession>>;
  try {
    session = await auth.api.getSession({ headers: req.headers });
  } catch (error) {
    const info = logChatError('Chat session lookup failed.', error, { requestId });
    return Response.json(
      { error: 'Authentication is temporarily unavailable. Please try again.', code: info.code, retryable: info.retryable, requestId },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { error: 'Request body must be valid JSON.', code: 'invalid_request', retryable: false, requestId },
      { status: 400 },
    );
  }
  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid chat request.', code: 'invalid_request', retryable: false, requestId },
      { status: 400 },
    );
  }

  const {
    id: requestedSessionId,
    messages: incomingMessages,
    projectContext: requestedProjectContext,
    studioSnapshot,
    guestMessageCount = 0,
    modelId: requestedModelId,
    trigger = 'submit-message',
    messageId,
  } = parsed.data;
  let selectedModelId: ProviderModelId | undefined;
  if (requestedModelId) {
    if (
      !getProviderIdFromModelId(requestedModelId) ||
      !isChatCapableModelId(requestedModelId)
    ) {
      return Response.json(
        {
          error: 'The selected AI model is not supported.',
          code: 'invalid_model',
          retryable: false,
          requestId,
        },
        { status: 400 },
      );
    }
    if (!isModelProviderConfigured(requestedModelId)) {
      return Response.json(
        {
          error: 'The selected AI provider is not configured on this server.',
          code: 'provider_not_configured',
          retryable: false,
          requestId,
        },
        { status: 400 },
      );
    }
    selectedModelId = requestedModelId as ProviderModelId;
  }
  const isGuest = !session;
  const guestTurnsUsed = isGuest
    ? Math.max(guestMessageCount, readGuestTurnCount(req.headers.get('cookie')))
    : 0;
  if (isGuest && guestTurnsUsed >= 2) {
    return Response.json(
      {
        error: 'Sign in required to continue after 2 free sandbox prompts.',
        code: 'authentication_required',
        retryable: false,
      },
      { status: 401 },
    );
  }

  const db = isGuest ? null : getDb();
  const userId = session?.user.id ?? 'guest-sandbox';
  let projectContext = requestedProjectContext;
  let chatSession: { id: string; projectId: string } | null = null;
  let streamId: string | undefined;
  let streamAbortController: AbortController | undefined;
  let stopStreamMonitor: (() => void) | undefined;
  let shouldChargeRequest = false;

  try {
    if (!isGuest && db && session) {
      const [ownedProject] = await db
        .select({
          id: projects.id,
          bpm: projects.bpm,
          musicalKey: projects.musicalKey,
          scale: projects.scale,
        })
        .from(projects)
        .where(
          and(
            eq(projects.id, requestedProjectContext.id),
            eq(projects.userId, userId),
          ),
        );
      if (!ownedProject) {
        return Response.json(
          { error: 'Project not found.', code: 'not_found', retryable: false, requestId },
          { status: 404 },
        );
      }

      projectContext = resolveAgentProjectContext({
        requested: requestedProjectContext,
        stored: ownedProject,
        snapshot: studioSnapshot,
      });
      chatSession = await getOrCreateChatSession(db, {
        id: requestedSessionId,
        projectId: ownedProject.id,
        userId,
      });
      if (!chatSession) {
        return Response.json(
          { error: 'Chat session not found.', code: 'not_found', retryable: false, requestId },
          { status: 404 },
        );
      }

      const [activeSession] = await db
        .select({ activeStreamId: chatSessions.activeStreamId })
        .from(chatSessions)
        .where(eq(chatSessions.id, chatSession.id));
      if (activeSession?.activeStreamId) {
        return Response.json(
          {
            error: 'A response is already in progress for this session.',
            code: 'stream_active',
            retryable: true,
            requestId,
          },
          { status: 409 },
        );
      }

      const quota = await checkAiQuota(db, userId);
      if (!quota.allowed) {
        return Response.json(
          {
            error: 'Monthly AI message quota exceeded.',
            code: 'quota_exceeded',
            retryable: false,
            quota,
            requestId,
          },
          { status: 402 },
        );
      }
    }
  } catch (error) {
    const info = logChatError('Chat project or quota lookup failed.', error, { requestId });
    return Response.json(
      {
        error: 'Project services are temporarily unavailable. Please try again.',
        code: info.code,
        retryable: true,
        requestId,
      },
      { status: 503 },
    );
  }

  const localToolsCtx: LocalToolsContext = {
    db,
    userId,
    projectId: projectContext.id,
    isGuest,
    studioSnapshot,
  };

  let validatedIncoming: UIMessage[];
  try {
    validatedIncoming = await validateUIMessages({ messages: incomingMessages });
  } catch {
    return Response.json(
      {
        error: 'One or more chat messages are invalid.',
        code: 'invalid_request',
        retryable: false,
        requestId,
      },
      { status: 400 },
    );
  }
  const latestUserMessage = [...validatedIncoming]
    .reverse()
    .find((message) => message.role === 'user');
  if (!latestUserMessage) {
    return Response.json(
      { error: 'A user message is required.', code: 'invalid_request', retryable: false, requestId },
      { status: 400 },
    );
  }
  const attachmentError = validateAttachments([latestUserMessage]);
  if (attachmentError) {
    return Response.json(
      { error: attachmentError, code: 'invalid_request', retryable: false, requestId },
      { status: 400 },
    );
  }
  if (studioSnapshot && studioSnapshot.project.id !== projectContext.id) {
    return Response.json(
      {
        error: 'The Studio state does not match this chat project. Refresh the Studio and try again.',
        code: 'studio_state_mismatch',
        retryable: true,
        requestId,
      },
      { status: 409 },
    );
  }

  let originalMessages = validatedIncoming.slice(
    0,
    validatedIncoming.findIndex((message) => message.id === latestUserMessage.id) + 1,
  );
  if (isGuest) originalMessages = validatedIncoming;
  if (!isGuest && db && chatSession) {
    try {
      const storedMessages = await loadChatMessages(db, chatSession.id);
      const targetMessageId =
        trigger === 'regenerate-message' ? messageId ?? latestUserMessage.id : latestUserMessage.id;
      const targetIndex = storedMessages.findIndex((message) => message.id === targetMessageId);
      const isNewUserMessage = !storedMessages.some(
        (message) => message.id === latestUserMessage.id,
      );
      const reconciled = reconcileClientToolOutputs(storedMessages, validatedIncoming);
      if (reconciled.changed.length > 0) {
        await persistChatMessages(db, chatSession, reconciled.changed);
      }
      if (reconciled.changed.length > 0 && !isNewUserMessage) {
        originalMessages = reconciled.messages;
      } else if (targetIndex >= 0 && trigger === 'regenerate-message') {
        const target = storedMessages[targetIndex]!;
        originalMessages = storedMessages.slice(
          0,
          targetIndex + (target.role === 'user' ? 1 : 0),
        );
      } else {
        originalMessages = [
          ...reconciled.messages.filter(
            (message) => message.id !== latestUserMessage.id,
          ),
          latestUserMessage,
        ];
      }
      if (isNewUserMessage) {
        await persistChatMessages(db, chatSession, [latestUserMessage]);
        const firstText = latestUserMessage.parts
          .filter((part) => part.type === 'text')
          .map((part) => part.text)
          .join(' ')
          .trim()
          .slice(0, 48);
        await db
          .update(chatSessions)
          .set({
            ...(firstText ? { title: firstText } : {}),
            updatedAt: new Date(),
          })
          .where(eq(chatSessions.id, chatSession.id));
        shouldChargeRequest = true;
      }
    } catch (error) {
      const info = logChatError('Chat history could not be loaded.', error, { requestId });
      return Response.json(
        {
          error: 'Chat history is temporarily unavailable. Please try again.',
          code: info.code,
          retryable: true,
          requestId,
        },
        { status: 503 },
      );
    }
  }
  if (isGuest) {
    projectContext = resolveAgentProjectContext({
      requested: requestedProjectContext,
      snapshot: studioSnapshot,
    });
  }

  try {
    const agent = createProducerAgent({
      projectContext,
      toolsContext: localToolsCtx,
      modelId: selectedModelId,
    });
    const modelMessages = await convertToModelMessages(originalMessages);
    streamAbortController = new AbortController();
    streamId = randomUUID();
    if (!isGuest && db && chatSession) {
      await db.insert(chatStreams).values({
        id: streamId,
        sessionId: chatSession.id,
        status: 'active',
      });
      const [claimedSession] = await db
        .update(chatSessions)
        .set({ activeStreamId: streamId, updatedAt: new Date() })
        .where(
          and(
            eq(chatSessions.id, chatSession.id),
            isNull(chatSessions.activeStreamId),
          ),
        )
        .returning({ id: chatSessions.id });
      if (!claimedSession) {
        await db.delete(chatStreams).where(eq(chatStreams.id, streamId));
        return Response.json(
          {
            error: 'A response is already in progress for this session.',
            code: 'stream_active',
            retryable: true,
            requestId,
          },
          { status: 409 },
        );
      }
      registerChatStream(streamId, streamAbortController);
      stopStreamMonitor = monitorChatStream(db, streamId, streamAbortController);
      if (shouldChargeRequest) await incrementAiUsage(db, userId);
    }

    const result = await agent.stream({
      messages: modelMessages,
      abortSignal: streamAbortController.signal,
    });
    let completedMessages = originalMessages;
    let completedStatus: 'completed' | 'stopped' | 'failed' = 'completed';
    let resolveStreamEnd: (() => void) | undefined;
    const streamEnd = new Promise<void>((resolve) => {
      resolveStreamEnd = resolve;
    });
    const stream = result.toUIMessageStream({
      originalMessages,
      generateMessageId: randomUUID,
      redactToolErrors: true,
      onError: (error) =>
        logChatError('Chat agent stream failed.', error, { requestId }).message,
      onEnd: async ({ messages, isAborted, isCancelled, outcome }) => {
        stopStreamMonitor?.();
        if (!isGuest && db && chatSession) {
          completedMessages = messages;
          completedStatus =
            isAborted || isCancelled || outcome.status === 'aborted'
              ? 'stopped'
              : outcome.status === 'failed'
                ? 'failed'
                : 'completed';
          resolveStreamEnd?.();
        }
      },
    });

    return createUIMessageStreamResponse({
      stream,
      ...(isGuest
        ? {
            headers: {
              'set-cookie': createGuestTurnCookie(
                guestTurnsUsed + 1,
                new URL(req.url).protocol === 'https:',
              ),
            },
          }
        : {}),
      consumeSseStream: ({ stream: sseStream }) => {
        if (!isGuest && db) {
          void (async () => {
            try {
              await persistSseChunks(db, streamId!, sseStream);
              await streamEnd;
              if (chatSession) {
                await finishChatStream(db, {
                  streamId: streamId!,
                  sessionId: chatSession.id,
                  projectId: chatSession.projectId,
                  messages: completedMessages,
                  status: completedStatus,
                });
              }
            } catch (error) {
              logChatError('Chat stream persistence failed.', error, { requestId, streamId });
              if (chatSession) {
                try {
                  await finishChatStream(db, {
                    streamId: streamId!,
                    sessionId: chatSession.id,
                    projectId: chatSession.projectId,
                    messages: completedMessages,
                    status: 'failed',
                  });
                } catch (cleanupError) {
                  logChatError('Chat stream cleanup failed.', cleanupError, {
                    requestId,
                    streamId,
                  });
                }
              }
            } finally {
              if (streamId) releaseChatStream(streamId);
            }
          })();
        }
      },
    });
  } catch (error) {
    if (!isGuest && db && chatSession && streamId) {
      try {
        streamAbortController?.abort();
        await finishChatStream(db, {
          streamId,
          sessionId: chatSession.id,
          projectId: chatSession.projectId,
          messages: originalMessages,
          status: 'failed',
        });
      } catch (cleanupError) {
        logChatError('Chat stream cleanup failed.', cleanupError, { requestId, streamId });
      } finally {
        stopStreamMonitor?.();
        releaseChatStream(streamId);
      }
    }
    const info = logChatError('Chat agent failed before streaming.', error, { requestId });
    return Response.json(
      {
        error: info.message,
        code: info.code,
        retryable: info.retryable,
        requestId,
      },
      { status: info.status },
    );
  }
}
