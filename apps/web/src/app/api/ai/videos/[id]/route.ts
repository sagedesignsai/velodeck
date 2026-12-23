import { and, eq } from 'drizzle-orm';
import {
  downloadAlibabaVideo,
  getVideoTaskWithAlibaba,
} from '@velodeck/ai-services';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { mediaGenerationJobs } from '@/db/schema';
import { getPresignedDownloadUrl, uploadBufferToR2 } from '@/lib/r2';

export const runtime = 'nodejs';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Sign in to view video generation status.' }, { status: 401 });
  }
  const { id } = await params;
  const db = getDb();
  const [job] = await db
    .select()
    .from(mediaGenerationJobs)
    .where(
      and(
        eq(mediaGenerationJobs.id, id),
        eq(mediaGenerationJobs.userId, session.user.id),
      ),
    );
  if (!job) {
    return Response.json({ error: 'Video generation job not found.' }, { status: 404 });
  }

  if (job.status === 'SUCCEEDED' && job.outputR2Key) {
    return Response.json({
      id: job.id,
      status: job.status,
      model: job.model,
      durationSeconds: job.durationSeconds,
      videoUrl: await getPresignedDownloadUrl(job.outputR2Key),
      outputKey: job.outputR2Key,
    });
  }
  if (
    job.status === 'FAILED' ||
    job.status === 'CANCELED' ||
    job.status === 'UNKNOWN'
  ) {
    return Response.json({
      id: job.id,
      status: job.status,
      model: job.model,
      errorCode: job.errorCode,
    });
  }

  try {
    const providerTask = await getVideoTaskWithAlibaba(job.providerTaskId);
    let outputR2Key: string | undefined;
    if (providerTask.status === 'SUCCEEDED' && !providerTask.videoUrl) {
      await db
        .update(mediaGenerationJobs)
        .set({
          status: 'FAILED',
          errorCode: 'missing_video_url',
          updatedAt: new Date(),
        })
        .where(eq(mediaGenerationJobs.id, job.id));
      return Response.json({
        id: job.id,
        status: 'FAILED',
        model: job.model,
        errorCode: 'missing_video_url',
      });
    }
    if (providerTask.status === 'SUCCEEDED' && providerTask.videoUrl) {
      const videoBytes = await downloadAlibabaVideo(providerTask.videoUrl);
      outputR2Key = `projects/${job.projectId}/videos/${job.id}.mp4`;
      await uploadBufferToR2(outputR2Key, videoBytes, 'video/mp4');
    }
    await db
      .update(mediaGenerationJobs)
      .set({
        status: providerTask.status,
        ...(providerTask.errorCode ? { errorCode: providerTask.errorCode } : {}),
        ...(providerTask.requestId
          ? { providerRequestId: providerTask.requestId }
          : {}),
        ...(outputR2Key ? { outputR2Key } : {}),
        updatedAt: new Date(),
      })
      .where(eq(mediaGenerationJobs.id, job.id));

    return Response.json({
      id: job.id,
      status: providerTask.status,
      model: job.model,
      durationSeconds: job.durationSeconds,
      ...(providerTask.errorCode ? { errorCode: providerTask.errorCode } : {}),
      ...(outputR2Key
        ? {
            outputKey: outputR2Key,
            videoUrl: await getPresignedDownloadUrl(outputR2Key),
          }
        : {}),
    });
  } catch (error) {
    const status =
      error && typeof error === 'object' && 'status' in error &&
      typeof error.status === 'number'
        ? error.status === 429
          ? 429
          : 502
        : 503;
    return Response.json(
      { error: 'Video generation status is temporarily unavailable.' },
      { status },
    );
  }
}
