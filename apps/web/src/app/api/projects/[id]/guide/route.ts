import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  TargetDawSchema,
  TrackRoleSchema,
  buildHandoffGuideSteps,
} from '@velodeck/shared';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { projects, studioGuides } from '@/db/schema';

const ToggleStepSchema = z.object({
  stepId: z.string().min(1),
  completed: z.boolean(),
});

const GenerateGuideSchema = z.object({
  profile: TargetDawSchema,
  tracks: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        name: z.string().min(1).max(160),
        role: TrackRoleSchema,
        fileName: z.string().min(1).max(255),
        bars: z.number().int().min(1).max(64),
      }),
    )
    .max(64),
});

async function ownedProject(req: Request, projectId: string) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return { error: 'Unauthorized', status: 401 } as const;
  const db = getDb();
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, session.user.id)));
  if (!project) return { error: 'Not found', status: 404 } as const;
  return { db } as const;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const owned = await ownedProject(req, id);
  if ('error' in owned) {
    return Response.json({ error: owned.error }, { status: owned.status });
  }
  const [guide] = await owned.db
    .select()
    .from(studioGuides)
    .where(eq(studioGuides.projectId, id));
  return Response.json({ guide: guide ?? null });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const parsed = GenerateGuideSchema.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json({ error: 'Invalid payload' }, { status: 400 });
  }

  const { id } = await context.params;
  const owned = await ownedProject(req, id);
  if ('error' in owned) {
    return Response.json({ error: owned.error }, { status: owned.status });
  }

  const { profile, tracks } = parsed.data;
  const steps = buildHandoffGuideSteps(profile, tracks);
  const [existing] = await owned.db
    .select()
    .from(studioGuides)
    .where(eq(studioGuides.projectId, id));

  if (existing) {
    const [updated] = await owned.db
      .update(studioGuides)
      .set({ profile, steps, updatedAt: new Date() })
      .where(eq(studioGuides.id, existing.id))
      .returning();
    return Response.json({ guide: updated });
  }

  const [created] = await owned.db
    .insert(studioGuides)
    .values({ projectId: id, profile, steps })
    .returning();
  return Response.json({ guide: created }, { status: 201 });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const parsed = ToggleStepSchema.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json({ error: 'Invalid payload' }, { status: 400 });
  }

  const { id } = await context.params;
  const owned = await ownedProject(req, id);
  if ('error' in owned) {
    return Response.json({ error: owned.error }, { status: owned.status });
  }

  const [guide] = await owned.db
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

  const [updated] = await owned.db
    .update(studioGuides)
    .set({ steps: updatedSteps, updatedAt: new Date() })
    .where(eq(studioGuides.id, guide.id))
    .returning();

  return Response.json({ guide: updated });
}
