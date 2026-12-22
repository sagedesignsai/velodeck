import { and, eq } from 'drizzle-orm';
import { getBuiltInSample } from '@velodeck/shared';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { sampleAssets } from '@/db/schema';
import { getPresignedDownloadUrl } from '@/lib/r2';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  const builtIn = getBuiltInSample(id);
  if (builtIn) {
    return Response.redirect(new URL(builtIn.url, req.url), 302);
  }

  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [row] = await getDb()
    .select({ r2Key: sampleAssets.r2Key })
    .from(sampleAssets)
    .where(and(eq(sampleAssets.id, id), eq(sampleAssets.userId, session.user.id)));

  if (!row) {
    return Response.json({ error: 'Sample not found' }, { status: 404 });
  }

  try {
    const url = await getPresignedDownloadUrl(row.r2Key);
    return Response.redirect(url, 302);
  } catch {
    return Response.json(
      { error: 'Sample storage is not configured on this server.' },
      { status: 503 },
    );
  }
}
