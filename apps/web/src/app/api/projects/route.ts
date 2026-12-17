import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { SongSectionSchema, TargetDawSchema } from '@velodeck/shared';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { projects } from '@/db/schema';

const CreateProjectSchema = z.object({
  title: z.string().min(1).max(80),
  targetDaw: TargetDawSchema.default('fl_desktop'),
  bpm: z.number().int().min(40).max(240).default(120),
  musicalKey: z.string().min(1).max(8).default('F'),
  scale: z.string().min(1).max(32).default('minor'),
  timeSignature: z.string().default('4/4'),
  songStructure: z.array(SongSectionSchema).default([{ section: 'chorus', bars: 4 }]),
});

export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  const list = await db
    .select()
    .from(projects)
    .where(eq(projects.userId, session.user.id))
    .orderBy(desc(projects.updatedAt));

  return Response.json({ projects: list });
}

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = CreateProjectSchema.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid project payload', issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const db = getDb();
  const [created] = await db
    .insert(projects)
    .values({
      userId: session.user.id,
      ...parsed.data,
    })
    .returning();

  return Response.json({ project: created }, { status: 201 });
}
