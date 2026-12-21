import { and, eq } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { chatSessions, chatStreams } from '@/db/schema';
import { abortChatStream } from '@/lib/ai/streams';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const db = getDb();
  const [chatSession] = await db
    .select()
    .from(chatSessions)
    .where(and(eq(chatSessions.id, id), eq(chatSessions.userId, session.user.id)));
  if (!chatSession) return Response.json({ error: 'Chat not found.' }, { status: 404 });
  if (!chatSession.activeStreamId) return Response.json({ stopped: false });

  const streamId = chatSession.activeStreamId;
  abortChatStream(streamId);
  await db
    .update(chatStreams)
    .set({ status: 'stopped', updatedAt: new Date() })
    .where(and(eq(chatStreams.id, streamId), eq(chatStreams.sessionId, id)));
  await db
    .update(chatSessions)
    .set({ activeStreamId: null, updatedAt: new Date() })
    .where(and(eq(chatSessions.id, id), eq(chatSessions.activeStreamId, streamId)));
  return Response.json({ stopped: true });
}
