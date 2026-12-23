import { and, eq } from 'drizzle-orm';
import {
  getAlibabaProviderStatus,
  transcribeAudioBuffer,
  transcribeWithAlibaba,
} from '@velodeck/ai-services';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { projects } from '@/db/schema';
import {
  checkAiQuota,
  incrementAiUsage,
  incrementMediaUsage,
} from '@/lib/quota';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

function audioFormat(file: File): {
  format: 'wav' | 'mp3' | 'opus';
  mimeType: string;
} | null {
  const type = file.type.toLowerCase().split(';')[0]?.trim();
  if (type === 'audio/wav' || type === 'audio/wave' || type === 'audio/x-wav') {
    return { format: 'wav', mimeType: 'audio/wav' };
  }
  if (type === 'audio/mpeg' || type === 'audio/mp3') {
    return { format: 'mp3', mimeType: 'audio/mpeg' };
  }
  if (type === 'audio/opus' || type === 'audio/ogg') {
    return { format: 'opus', mimeType: 'audio/opus' };
  }
  const extension = file.name.toLowerCase().split('.').pop();
  if (extension === 'wav') return { format: 'wav', mimeType: 'audio/wav' };
  if (extension === 'mp3') return { format: 'mp3', mimeType: 'audio/mpeg' };
  if (extension === 'opus') return { format: 'opus', mimeType: 'audio/opus' };
  return null;
}

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Sign in to transcribe audio.' }, { status: 401 });
  }

  const contentLength = Number(req.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES + 64_000) {
    return Response.json({ error: 'Audio must be 10 MB or smaller.' }, { status: 413 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return Response.json({ error: 'Invalid audio upload.' }, { status: 400 });
  }
  const file = formData.get('audio');
  const projectId = formData.get('projectId');
  if (!(file instanceof File) || typeof projectId !== 'string') {
    return Response.json(
      { error: 'A project ID and audio file are required.' },
      { status: 400 },
    );
  }
  if (file.size <= 0 || file.size > MAX_AUDIO_BYTES) {
    return Response.json({ error: 'Audio must be between 1 byte and 10 MB.' }, { status: 413 });
  }
  const alibabaConfigured = getAlibabaProviderStatus().configured;
  const format = audioFormat(file);
  if (alibabaConfigured && !format) {
    return Response.json(
      { error: 'Use a WAV, MP3, or OPUS audio file.' },
      { status: 415 },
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
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = alibabaConfigured
      ? await transcribeWithAlibaba({
          bytes,
          mimeType: format!.mimeType,
          format: format!.format,
        })
      : {
          transcript: await transcribeAudioBuffer(bytes, file.type || 'audio/webm'),
          model: 'deepgram',
          usage: {
            inputTokens: undefined,
            outputTokens: undefined,
            durationSeconds: undefined,
          },
          sentences: undefined,
          requestId: undefined,
          durationSeconds: undefined,
        };
    await incrementAiUsage(db, session.user.id);
    await incrementMediaUsage(db, session.user.id, {
      audioSeconds: result.durationSeconds,
      toolCalls: 1,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
    });
    return Response.json({
      transcript: result.transcript,
      model: result.model,
      usage: result.usage,
      ...(result.sentences ? { sentences: result.sentences } : {}),
      ...(result.requestId ? { requestId: result.requestId } : {}),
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
      { error: 'Speech recognition is unavailable right now.' },
      { status },
    );
  }
}
