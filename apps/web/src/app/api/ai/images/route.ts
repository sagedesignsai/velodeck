import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  isModelProviderConfigured,
  modelSupportsCapability,
  generateImageWithAlibaba,
} from '@velodeck/ai-services';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { projects } from '@/db/schema';
import {
  checkAiQuota,
  incrementAiUsage,
  incrementMediaUsage,
} from '@/lib/quota';
import { getPresignedDownloadUrl, uploadBufferToR2 } from '@/lib/r2';

export const runtime = 'nodejs';

const ImageRequestSchema = z.object({
  projectId: z.string().uuid(),
  modelId: z.enum([
    'alibaba:qwen-image-3.0-pro',
    'alibaba:wan2.7-image',
    'alibaba:wan2.7-image-pro',
  ]),
  prompt: z.string().trim().min(1).max(5_000),
  size: z.string().trim().min(1).max(24).optional(),
});

function isValidImageSize(modelId: string, size: string | undefined): boolean {
  if (!size) return true;
  if (modelId === 'alibaba:qwen-image-3.0-pro') {
    const match = /^(\d{3,4})\*(\d{3,4})$/.exec(size);
    if (!match) return false;
    const width = Number(match[1]);
    const height = Number(match[2]);
    const area = width * height;
    return (
      width >= 256 &&
      height >= 256 &&
      width <= 2048 &&
      height <= 2048 &&
      area >= 512 * 512 &&
      area <= 2048 * 2048 &&
      width / height >= 1 / 8 &&
      width / height <= 8
    );
  }
  return (
    size === '1K' ||
    size === '2K' ||
    (modelId === 'alibaba:wan2.7-image-pro' && size === '4K')
  );
}

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Sign in to generate project images.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = ImageRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Invalid image generation request.' }, { status: 400 });
  }
  const { projectId, modelId, prompt, size } = parsed.data;
  if (!modelSupportsCapability(modelId, 'image-generation')) {
    return Response.json({ error: 'The selected model cannot generate images.' }, { status: 400 });
  }
  if (!isValidImageSize(modelId, size)) {
    return Response.json(
      { error: 'The requested image size is not supported by this model.' },
      { status: 400 },
    );
  }
  if (
    modelId === 'alibaba:qwen-image-3.0-pro' &&
    prompt.length > 4_500
  ) {
    return Response.json(
      { error: 'Qwen Image 3.0 Pro supports prompts up to 4,500 characters.' },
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
    const result = await generateImageWithAlibaba({
      model: modelId.slice('alibaba:'.length) as
        | 'qwen-image-3.0-pro'
        | 'wan2.7-image'
        | 'wan2.7-image-pro',
      prompt,
      size,
    });
    if (result.images.length > 4) {
      return Response.json(
        { error: 'The image provider returned too many images.' },
        { status: 502 },
      );
    }
    const images = await Promise.all(
      result.images.map(async (image) => {
        const id = randomUUID();
        const key = `projects/${ownedProject.id}/images/${id}.png`;
        await uploadBufferToR2(key, image.bytes, image.contentType);
        return {
          id,
          key,
          url: await getPresignedDownloadUrl(key),
          contentType: image.contentType,
          byteLength: image.bytes.byteLength,
          ...(image.width ? { width: image.width } : {}),
          ...(image.height ? { height: image.height } : {}),
        };
      }),
    );
    await incrementAiUsage(db, session.user.id);
    await incrementMediaUsage(db, session.user.id, {
      imageCount: result.usage.imageCount ?? result.images.length,
      toolCalls: 1,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
    });
    return Response.json(
      {
        model: result.model,
        images,
        usage: result.usage,
        ...(result.requestId ? { requestId: result.requestId } : {}),
      },
      { status: 201 },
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
      { error: 'Image generation is unavailable right now.' },
      { status },
    );
  }
}
