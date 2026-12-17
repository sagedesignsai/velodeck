import { and, eq } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { midiArtifacts, projects } from '@/db/schema';
import { getPresignedDownloadUrl } from '@/lib/r2';
import { checkExportQuota } from '@/lib/quota';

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

  const quota = await checkExportQuota(db, session.user.id);
  if (!quota.allowed) {
    return Response.json(
      { error: 'Monthly export quota exceeded', quota },
      { status: 402 },
    );
  }

  const [row] = await db
    .select({
      r2Key: midiArtifacts.r2Key,
      fileName: midiArtifacts.fileName,
    })
    .from(midiArtifacts)
    .innerJoin(projects, eq(midiArtifacts.projectId, projects.id))
    .where(and(eq(midiArtifacts.id, id), eq(projects.userId, session.user.id)));

  if (!row) {
    return Response.json({ error: 'Artifact not found' }, { status: 404 });
  }

  const url = await getPresignedDownloadUrl(row.r2Key);
  return Response.json({ url, fileName: row.fileName });
}
