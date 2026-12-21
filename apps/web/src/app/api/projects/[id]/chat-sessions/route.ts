import { and, desc, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { chatMessages, chatSessions, projects } from '@/db/schema';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const authSession = await auth.api.getSession({ headers: req.headers });
  if (!authSession) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;
  const db = getDb();
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.userId, authSession.user.id)));
  if (!project) return Response.json({ error: 'Project not found.' }, { status: 404 });

  const sessions = await db
    .select({
      id: chatSessions.id,
      title: chatSessions.title,
      updatedAt: chatSessions.updatedAt,
      activeStreamId: chatSessions.activeStreamId,
    })
    .from(chatSessions)
    .where(
      and(
        eq(chatSessions.projectId, id),
        eq(chatSessions.userId, authSession.user.id),
      ),
    )
    .orderBy(desc(chatSessions.updatedAt));
  return Response.json({ sessions });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const authSession = await auth.api.getSession({ headers: req.headers });
  if (!authSession) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;
  const db = getDb();
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.userId, authSession.user.id)));
  if (!project) return Response.json({ error: 'Project not found.' }, { status: 404 });

  const [created] = await db
    .insert(chatSessions)
    .values({
      id: randomUUID(),
      projectId: id,
      userId: authSession.user.id,
      title: 'New session',
    })
    .returning({
      id: chatSessions.id,
      title: chatSessions.title,
      updatedAt: chatSessions.updatedAt,
    });
  return Response.json({ session: created }, { status: 201 });
}
