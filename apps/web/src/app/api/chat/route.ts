import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  type UIMessage,
} from 'ai';
import { createMCPClient } from '@ai-sdk/mcp';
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
  const session = await auth.api.getSession({ headers: req.headers });
  const parsed = ChatRequestSchema.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid chat request', issues: parsed.error.issues },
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

  if (!isGuest && db) {
    const [ownedProject] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, projectContext.id), eq(projects.userId, userId)));

    if (!ownedProject) {
      return Response.json({ error: 'Project not found' }, { status: 404 });
    }

    const quota = await checkAiQuota(db, userId);
    if (!quota.allowed) {
      return Response.json(
        { error: 'Monthly AI message quota exceeded', quota },
        { status: 402 },
      );
    }
  }

  const mcpUrl = process.env.MIDI_MCP_SERVER_URL;
  const mcpClient = mcpUrl
    ? await createMCPClient({
        transport: {
          type: 'http',
          url: mcpUrl,
          headers: process.env.MIDI_MCP_AUTH_TOKEN
            ? { Authorization: `Bearer ${process.env.MIDI_MCP_AUTH_TOKEN}` }
            : undefined,
        },
      })
    : null;

  try {
    const mcpTools = mcpClient ? await mcpClient.tools() : {};
    const localToolsCtx: LocalToolsContext = {
      db,
      userId,
      projectId: projectContext.id,
      isGuest,
    };

    const agent = createProducerAgent({
      projectContext,
      mcpTools,
      toolsContext: localToolsCtx,
      onEnd: async () => {
        if (mcpClient) {
          await mcpClient.close();
        }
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
      stream: result.toUIMessageStream(),
    });
  } catch (error) {
    if (mcpClient) {
      await mcpClient.close();
    }
    throw error;
  }
}
