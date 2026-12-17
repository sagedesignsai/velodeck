import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { projects, studioGuides } from '@/db/schema';

const ToggleStepSchema = z.object({
  stepId: z.string().min(1),
  completed: z.boolean(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = ToggleStepSchema.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json({ error: 'Invalid payload' }, { status: 400 });
  }

  const { id } = await context.params;
  const db = getDb();
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.userId, session.user.id)));

  if (!project) {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }

  const [guide] = await db
    .select()
    .from(studioGuides)
    .where(eq(studioGuides.projectId, id));

  if (!guide) {
    return Response.json({ error: 'Guide not found' }, { status: 404 });
  }

  const updatedSteps = guide.steps.map((step) =>
    step.id === parsed.data.stepId
      ? { ...step, completed: parsed.data.completed }
      : step,
  );

  const [updated] = await db
    .update(studioGuides)
    .set({ steps: updatedSteps, updatedAt: new Date() })
    .where(eq(studioGuides.id, guide.id))
    .returning();

  return Response.json({ guide: updated });
}
