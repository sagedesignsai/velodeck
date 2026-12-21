import { and, asc, eq } from 'drizzle-orm';
import type { UIMessage } from 'ai';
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
