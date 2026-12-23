import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  ArrangementClipSchema,
  StudioSessionStateSchema,
  TrackEffectSchema,
  TrackScaleOverrideSchema,
  type DrumKitPatch,
  type SamplerPatch,
  type StudioSessionState,
  type StudioTrackState,
  type SynthPatch,
} from '@velodeck/shared';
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
  bpm: z.number().int().min(40).max(240).optional(),
  loopBars: z.number().int().min(1).max(16).optional(),
  musicalKey: z.string().min(1).max(8).optional(),
  scale: z.string().min(1).max(32).optional(),
});

type ArtifactRow = typeof midiArtifacts.$inferSelect;

/** Builds a Studio state from the last legacy artifact pack. */
function legacyTracksFromArtifacts(artifacts: ArtifactRow[]): StudioTrackState[] {
  const latestPackId = artifacts[0]?.packId;
  if (!latestPackId) return [];
  return artifacts
    .filter((artifact) => artifact.packId === latestPackId)
    .map((artifact) => {
      const meta = (artifact.dawMappingMeta ?? {}) as Record<string, unknown>;
      const clips = ArrangementClipSchema.array().safeParse(meta.arrangementClips);
      const effects = TrackEffectSchema.array().safeParse(meta.effects);
      const scaleOverride = TrackScaleOverrideSchema.safeParse(meta.scaleOverride);
      const patch = artifact.synthPatch;
      const isSampler = Boolean(
        patch &&
          typeof patch === 'object' &&
          'engine' in patch &&
          patch.engine === 'sampler',
      );
      const isDrum = artifact.trackRole === 'drums' && !isSampler;
      return {
        id: artifact.id,
        name:
          typeof meta.trackName === 'string'
            ? meta.trackName
            : artifact.fileName.replace(/\.mid$/i, ''),
        role: artifact.trackRole,
        fileName: artifact.fileName,
        bars: artifact.bars,
        volume: typeof meta.volume === 'number' ? meta.volume : 0.85,
        muted: false,
        solo: false,
        notes: artifact.previewNotes ?? [],
        ...(clips.success ? { arrangementClips: clips.data } : {}),
        ...(effects.success ? { effects: effects.data } : {}),
        ...(scaleOverride.success ? { scaleOverride: scaleOverride.data } : {}),
        ...(patch && isDrum
          ? { drumKit: patch as DrumKitPatch }
          : patch && isSampler
            ? { samplerPatch: patch as SamplerPatch }
            : patch
              ? { synthPatch: patch as SynthPatch }
              : {}),
      };
    });
}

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

  const parsedState = StudioSessionStateSchema.safeParse(project.studioState);
  let studioState: StudioSessionState;
  if (parsedState.success) {
    studioState = parsedState.data;
  } else {
    const legacyArtifacts = await db
      .select()
      .from(midiArtifacts)
      .where(eq(midiArtifacts.projectId, id))
      .orderBy(desc(midiArtifacts.createdAt));
    studioState = {
      version: 1,
      tracks: legacyTracksFromArtifacts(legacyArtifacts),
    };
  }

  const [guides, chatSession] = await Promise.all([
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
    project: {
      id: project.id,
      title: project.title,
      bpm: project.bpm,
      loopBars: project.loopBars,
      musicalKey: project.musicalKey,
      scale: project.scale,
      timeSignature: project.timeSignature,
    },
    studioState,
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

  return Response.json({ deleted: true });
}
