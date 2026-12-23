import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  isModelProviderConfigured,
  modelSupportsCapability,
  submitVideoWithAlibaba,
  type AlibabaVideoModel,
} from '@velodeck/ai-services';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { mediaGenerationJobs, projects } from '@/db/schema';
import {
  checkAiQuota,
  incrementAiUsage,
  incrementMediaUsage,
} from '@/lib/quota';

export const runtime = 'nodejs';

const VideoRequestSchema = z.object({
  projectId: z.string().uuid(),
  modelId: z.enum([
    'alibaba:happywan',
    'alibaba:wan3.0-video',
    'alibaba:happyhorse-1.1-t2v',
  ]),
  prompt: z.string().trim().min(1).max(25_000),
  resolution: z.enum(['480P', '720P', '1080P']).default('720P'),
  ratio: z.enum(['16:9', '9:16', '1:1']).default('16:9'),
  durationSeconds: z.number().int().min(2).max(45).default(5),
});

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Sign in to generate project video.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = VideoRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Invalid video generation request.' }, { status: 400 });
  }
  const {
    projectId,
    modelId,
    prompt,
    resolution,
    ratio,
    durationSeconds,
  } = parsed.data;
  if (!modelSupportsCapability(modelId, 'video-generation')) {
    return Response.json({ error: 'The selected model cannot generate video.' }, { status: 400 });
  }
  if (
    (modelId === 'alibaba:happyhorse-1.1-t2v' &&
      (durationSeconds < 3 || durationSeconds > 15)) ||
    (modelId === 'alibaba:wan3.0-video' && durationSeconds > 30)
  ) {
    return Response.json(
      { error: 'The requested duration is not supported by this model.' },
      { status: 400 },
    );
  }
  if (!isModelProviderConfigured(modelId)) {
    return Response.json(
      { error: 'The selected Alibaba provider is not configured or is disabled.' },
      { status: 503 },
    );
  }

  const db = getDb();
  const [ownedProject] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, session.user.id)));
  if (!ownedProject) {
    return Response.json({ error: 'Project not found.' }, { status: 404 });
  }
  const quota = await checkAiQuota(db, session.user.id);
  if (!quota.allowed) {
    return Response.json(
      { error: 'Monthly AI message quota exceeded.', code: 'quota_exceeded', quota },
      { status: 402 },
    );
  }

  try {
    const model = modelId.slice('alibaba:'.length) as AlibabaVideoModel;
    const providerTask = await submitVideoWithAlibaba({
      model,
      prompt,
      resolution,
      ratio,
      durationSeconds,
    });
    const [job] = await db
      .insert(mediaGenerationJobs)
      .values({
        projectId: ownedProject.id,
        userId: session.user.id,
        provider: 'alibaba',
        model,
        providerTaskId: providerTask.taskId,
        prompt,
        status: providerTask.status,
        durationSeconds,
        resolution,
        ratio,
        providerRequestId: providerTask.requestId,
      })
      .returning({ id: mediaGenerationJobs.id });
    if (!job) {
      return Response.json(
        { error: 'The video task was accepted but could not be tracked.' },
        { status: 503 },
      );
    }
    await incrementAiUsage(db, session.user.id);
    await incrementMediaUsage(db, session.user.id, {
      videoSeconds: durationSeconds,
      toolCalls: 1,
    });
    return Response.json(
      {
        id: job.id,
        status: providerTask.status,
        model,
        durationSeconds,
        resolution,
        ratio,
        ...(providerTask.requestId ? { requestId: providerTask.requestId } : {}),
      },
      { status: 202 },
    );
  } catch (error) {
    const status =
      error instanceof TypeError
        ? 400
        : error && typeof error === 'object' && 'status' in error &&
      typeof error.status === 'number'
        ? error.status === 429
          ? 429
          : 502
        : 503;
    return Response.json(
      { error: 'Video generation could not be started right now.' },
      { status },
    );
  }
}
