import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  SendBusesSchema,
  StudioPatchSchema,
  StudioTrackStateSchema,
  createDefaultSendBuses,
} from '@velodeck/shared';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { projects } from '@/db/schema';

const SaveStudioSchema = z.object({
  title: z.string().min(1).max(80).optional(),
  bpm: z.number().int().min(40).max(240),
  loopBars: z.number().int().min(1).max(16),
  musicalKey: z.string().min(1).max(8),
  scale: z.string().min(1).max(32),
  tracks: z.array(StudioTrackStateSchema).max(64),
  customPatches: z.array(StudioPatchSchema).max(128).optional(),
  sendBuses: SendBusesSchema.optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = SaveStudioSchema.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid save payload', issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  const db = getDb();

  const [owned] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.userId, session.user.id)));

  if (!owned) {
    return Response.json({ error: 'Project not found' }, { status: 404 });
  }

  const { title, bpm, loopBars, musicalKey, scale, tracks, customPatches, sendBuses } =
    parsed.data;

  await db
    .update(projects)
    .set({
      ...(title ? { title } : {}),
      bpm,
      loopBars,
      musicalKey,
      scale,
      studioState: {
        version: 2 as const,
        tracks,
        customPatches: customPatches ?? [],
        sendBuses: sendBuses ?? createDefaultSendBuses(),
      },
      updatedAt: new Date(),
    })
    .where(eq(projects.id, id));

  return Response.json({ saved: true });
}
