import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  ArrangementClipSchema,
  DrumKitPatchSchema,
  PreviewNoteSchema,
  SamplerPatchSchema,
  StudioGuideStepSchema,
  SynthPatchSchema,
  TargetDawSchema,
  TrackEffectSchema,
  TrackRoleSchema,
  TrackScaleOverrideSchema,
  SOUND_SYSTEM_VERSION,
} from '@velodeck/shared';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { midiArtifacts, projects, studioGuides } from '@/db/schema';

const SaveStudioSchema = z.object({
  title: z.string().min(1).max(80).optional(),
  targetDaw: TargetDawSchema,
  bpm: z.number().int().min(40).max(240),
  loopBars: z.number().int().min(1).max(16),
  musicalKey: z.string().min(1).max(8),
  scale: z.string().min(1).max(32),
  tracks: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      role: TrackRoleSchema,
      fileName: z.string(),
      bars: z.number().int().min(1),
      volume: z.number().min(0).max(1),
      notes: z.array(PreviewNoteSchema),
      arrangementClips: z.array(ArrangementClipSchema).optional(),
      synthPatch: SynthPatchSchema.optional(),
      samplerPatch: SamplerPatchSchema.optional(),
      drumKit: DrumKitPatchSchema.optional(),
      effects: z.array(TrackEffectSchema).optional(),
      scaleOverride: TrackScaleOverrideSchema.optional(),
    }),
  ),
  guideSteps: z.array(StudioGuideStepSchema).optional(),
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

  const { title, targetDaw, bpm, loopBars, musicalKey, scale, tracks, guideSteps } =
    parsed.data;

  await db
    .update(projects)
    .set({
      ...(title ? { title } : {}),
      targetDaw,
      bpm,
      loopBars,
      musicalKey,
      scale,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, id));

  const packId = crypto.randomUUID();
  if (tracks.length > 0) {
    await db.insert(midiArtifacts).values(
      tracks.map((t) => ({
        projectId: id,
        packId,
        version: 1,
        trackRole: t.role,
        section: 'chorus',
        bars: t.bars,
        fileName: t.fileName,
        r2Key: `projects/${id}/${packId}/${t.fileName}`,
        previewNotes: t.notes,
        synthPatch: t.samplerPatch ?? t.synthPatch ?? t.drumKit,
        dawMappingMeta: {
          trackName: t.name,
          volume: t.volume,
          arrangementClips: t.arrangementClips ?? [],
          effects: t.effects ?? [],
          soundSystemVersion: SOUND_SYSTEM_VERSION,
          ...(t.scaleOverride ? { scaleOverride: t.scaleOverride } : {}),
        },
      })),
    );
  }

  if (guideSteps) {
    const [existingGuide] = await db
      .select({ id: studioGuides.id })
      .from(studioGuides)
      .where(eq(studioGuides.projectId, id));

    if (existingGuide) {
      await db
        .update(studioGuides)
        .set({ steps: guideSteps, updatedAt: new Date() })
        .where(eq(studioGuides.id, existingGuide.id));
    } else {
      await db.insert(studioGuides).values({
        projectId: id,
        steps: guideSteps,
      });
    }
  }

  return Response.json({ saved: true, packId });
}
