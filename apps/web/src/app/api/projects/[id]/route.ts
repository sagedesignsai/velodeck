import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { TargetDawSchema } from '@velodeck/shared';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import {
  chatMessages,
  chatSessions,
  midiArtifacts,
  projects,
  studioGuides,
} from '@/db/schema';

const UpdateProjectSchema = z.object({
  title: z.string().min(1).max(80).optional(),
  targetDaw: TargetDawSchema.optional(),
  bpm: z.number().int().min(40).max(240).optional(),
  loopBars: z.number().int().min(1).max(16).optional(),
  musicalKey: z.string().min(1).max(8).optional(),
  scale: z.string().min(1).max(32).optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.userId, session.user.id)));

  if (!project) {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }

  const [artifacts, guides, chatSession] = await Promise.all([
    db
      .select()
      .from(midiArtifacts)
      .where(eq(midiArtifacts.projectId, id))
      .orderBy(desc(midiArtifacts.createdAt)),
    db.select().from(studioGuides).where(eq(studioGuides.projectId, id)),
    db
      .select()
      .from(chatSessions)
      .where(and(eq(chatSessions.projectId, id), eq(chatSessions.userId, session.user.id))),
  ]);
  const activeChatSession = chatSession.sort(
    (left, right) => right.updatedAt.getTime() - left.updatedAt.getTime(),
  )[0] ?? null;
  const messages = await db
    .select()
    .from(chatMessages)
    .where(
      activeChatSession
        ? and(
            eq(chatMessages.projectId, id),
            eq(chatMessages.sessionId, activeChatSession.id),
          )
        : eq(chatMessages.projectId, id),
    )
    .orderBy(asc(chatMessages.createdAt));

  return Response.json({
    project,
    artifacts,
    guide: guides[0] ?? null,
    chatSession: activeChatSession
      ? { id: activeChatSession.id, activeStreamId: activeChatSession.activeStreamId }
      : null,
    messages,
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = UpdateProjectSchema.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json({ error: 'Invalid update payload' }, { status: 400 });
  }

  const { id } = await context.params;
  const db = getDb();
  const [updated] = await db
    .update(projects)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(projects.id, id), eq(projects.userId, session.user.id)))
    .returning();

  if (!updated) {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }

  return Response.json({ project: updated });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const [deleted] = await db
    .delete(projects)
    .where(and(eq(projects.id, id), eq(projects.userId, session.user.id)))
    .returning({ id: projects.id });

  if (!deleted) {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }

  return Response.json({ deletedId: deleted.id });
}
