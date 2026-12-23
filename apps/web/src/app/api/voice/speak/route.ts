import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  getAlibabaProviderStatus,
  synthesizeSpeechWav,
  synthesizeWithAlibaba,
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

const SpeakRequestSchema = z.object({
  projectId: z.string().uuid(),
  text: z.string().min(1).max(1000),
  voiceId: z.string().trim().min(1).max(120).optional(),
  format: z.enum(['mp3', 'wav', 'opus']).default('wav'),
});

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Sign in to synthesize speech.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = SpeakRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Invalid speak payload' }, { status: 400 });
  }

  const db = getDb();
  const [ownedProject] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, parsed.data.projectId), eq(projects.userId, session.user.id)));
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
    const result = getAlibabaProviderStatus().configured
      ? await synthesizeWithAlibaba({
          text: parsed.data.text,
          voice: parsed.data.voiceId,
          format: parsed.data.format,
        })
      : {
          bytes: new Uint8Array(
            await synthesizeSpeechWav({
              transcript: parsed.data.text,
              voiceId: parsed.data.voiceId,
            }),
          ),
          contentType: 'audio/wav',
          format: 'wav' as const,
          characters: parsed.data.text.length,
          usage: {
            inputTokens: undefined,
            outputTokens: undefined,
          },
          model: 'cartesia',
        };
    const extension = result.format;
    const key = `projects/${ownedProject.id}/voice/${randomUUID()}.${extension}`;
    await uploadBufferToR2(key, result.bytes, result.contentType);
    const audioUrl = await getPresignedDownloadUrl(key);
    await incrementAiUsage(db, session.user.id);
    await incrementMediaUsage(db, session.user.id, {
      audioCharacters: result.characters,
      toolCalls: 1,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
    });

    return new Response(Buffer.from(result.bytes), {
      status: 200,
      headers: {
        'Content-Type': result.contentType,
        'Cache-Control': 'no-store',
        'X-VeloDeck-Audio-Url': audioUrl,
        'X-VeloDeck-Audio-Key': key,
        'X-VeloDeck-Audio-Characters': String(result.characters),
        ...(result.requestId ? { 'X-VeloDeck-Provider-Request-Id': result.requestId } : {}),
      },
    });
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
      { error: 'Speech synthesis is unavailable right now.' },
      { status },
    );
  }
}
