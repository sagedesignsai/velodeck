import { and, asc, eq } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { chatMessages, chatSessions } from '@/db/schema';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string; sessionId: string }> },
) {
  const authSession = await auth.api.getSession({ headers: req.headers });
  if (!authSession) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { id, sessionId } = await context.params;
  const db = getDb();
  const [chatSession] = await db
    .select({ id: chatSessions.id })
    .from(chatSessions)
    .where(
      and(
        eq(chatSessions.id, sessionId),
        eq(chatSessions.projectId, id),
        eq(chatSessions.userId, authSession.user.id),
      ),
    );
  if (!chatSession) return Response.json({ error: 'Session not found.' }, { status: 404 });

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
  return Response.json({
    messages: rows.map((row) => ({
      id: row.id,
      role: row.role,
      parts: row.parts,
      metadata: { createdAt: row.createdAt.toISOString() },
    })),
  });
}
