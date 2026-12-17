import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  type UIMessage,
} from 'ai';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { ProjectContextSchema } from '@velodeck/shared';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { chatMessages, projects } from '@/db/schema';
import { checkAiQuota, incrementAiUsage } from '@/lib/quota';
import { createProducerAgent, type LocalToolsContext } from '@/lib/agent';

export const maxDuration = 60;

const ChatRequestSchema = z.object({
  messages: z.array(z.custom<UIMessage>()),
  projectContext: ProjectContextSchema,
  guestMessageCount: z.number().int().min(0).optional(),
});

export async function POST(req: Request) {
  const requestId = randomUUID();
  let session: Awaited<ReturnType<typeof auth.api.getSession>>;
  try {
    session = await auth.api.getSession({ headers: req.headers });
  } catch {
    console.error('Chat session lookup failed.', { requestId });
    return Response.json(
      { error: 'Authentication is temporarily unavailable. Please try again.', requestId },
      { status: 503 },
    );
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Request body must be valid JSON.', requestId }, { status: 400 });
  }
  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid chat request.', requestId },
      { status: 400 },
    );
  }

  const { messages, projectContext, guestMessageCount = 0 } = parsed.data;
  const isGuest = !session;

  // Allow up to 2 free guest sandbox AI inferences before BetterAuth sign-in
  if (isGuest && guestMessageCount >= 2) {
    return Response.json(
      { error: 'Sign in required to continue after 2 free sandbox prompts.' },
      { status: 401 },
    );
  }

  const db = isGuest ? null : getDb();
  const userId = session?.user.id ?? 'guest-sandbox';

  try {
    if (!isGuest && db) {
      const [ownedProject] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, projectContext.id), eq(projects.userId, userId)));

      if (!ownedProject) {
        return Response.json({ error: 'Project not found.', requestId }, { status: 404 });
      }

      const quota = await checkAiQuota(db, userId);
      if (!quota.allowed) {
        return Response.json(
          { error: 'Monthly AI message quota exceeded.', quota, requestId },
          { status: 402 },
        );
      }
    }
  } catch {
    console.error('Chat project or quota lookup failed.', { requestId });
    return Response.json(
      { error: 'Project services are temporarily unavailable. Please try again.', requestId },
      { status: 503 },
    );
  }

  const localToolsCtx: LocalToolsContext = {
    db,
    userId,
    projectId: projectContext.id,
    isGuest,
  };

  try {
    const agent = createProducerAgent({
      projectContext,
      toolsContext: localToolsCtx,
      onEnd: async () => {
        if (!isGuest && db) {
          await incrementAiUsage(db, userId);
          const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
          if (lastUserMsg) {
            await db
              .insert(chatMessages)
              .values({
                id: lastUserMsg.id,
                projectId: projectContext.id,
                role: 'user',
                parts: lastUserMsg.parts,
              })
              .onConflictDoNothing();
          }
        }
      },
    });

    const result = await agent.stream({
      messages: await convertToModelMessages(messages),
    });

    return createUIMessageStreamResponse({
      stream: result.toUIMessageStream({
        redactToolErrors: true,
        onError: (error) => {
          console.error('Chat agent stream failed.', {
            requestId,
            errorName: error instanceof Error ? error.name : 'UnknownError',
          });
          return 'The co-producer could not finish this request. Please try again.';
        },
      }),
    });
  } catch (error) {
    console.error('Chat agent failed before streaming.', {
      requestId,
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    return Response.json(
      { error: 'The co-producer is temporarily unavailable. Please try again.', requestId },
      { status: 503 },
    );
  }
}
