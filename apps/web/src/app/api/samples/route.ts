import { desc, eq } from 'drizzle-orm';
import {
  BUILT_IN_SAMPLES,
  SampleAttributionSchema,
  SampleLicenseSchema,
  type SampleAsset,
} from '@velodeck/shared';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { sampleAssets } from '@/db/schema';
import { uploadBufferToR2 } from '@/lib/r2';

const MAX_SAMPLE_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set<SampleAsset['mimeType']>([
  'audio/wav',
  'audio/mpeg',
  'audio/ogg',
  'audio/flac',
]);

function normalizeMimeType(raw: string): SampleAsset['mimeType'] | null {
  const type = raw.toLowerCase().split(';')[0]?.trim() ?? '';
  if (type === 'audio/wav' || type === 'audio/wave' || type === 'audio/x-wav') {
    return 'audio/wav';
  }
  if (type === 'audio/mpeg' || type === 'audio/mp3') return 'audio/mpeg';
  if (type === 'audio/ogg' || type === 'audio/vorbis') return 'audio/ogg';
  if (type === 'audio/flac' || type === 'audio/x-flac') return 'audio/flac';
  return null;
}

function toAsset(row: typeof sampleAssets.$inferSelect): SampleAsset {
  const mimeType = ALLOWED_MIME_TYPES.has(row.mimeType as SampleAsset['mimeType'])
    ? (row.mimeType as SampleAsset['mimeType'])
    : 'audio/wav';
  return {
    id: row.id,
    name: row.name,
    fileName: row.fileName,
    mimeType,
    durationSec: row.durationSec,
    ...(row.sampleRate ? { sampleRate: row.sampleRate } : {}),
    audioUrl: `/api/samples/${row.id}/audio`,
    attribution: row.attribution,
  };
}

export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  const builtIns: SampleAsset[] = BUILT_IN_SAMPLES.map(({ asset }) => asset);

  if (!session) {
    return Response.json({ samples: builtIns });
  }

  try {
    const rows = await getDb()
      .select()
      .from(sampleAssets)
      .where(eq(sampleAssets.userId, session.user.id))
      .orderBy(desc(sampleAssets.createdAt));
    return Response.json({ samples: [...builtIns, ...rows.map(toAsset)] });
  } catch {
    // Keep the built-in catalog usable before the sample table is migrated.
    return Response.json({ samples: builtIns });
  }
}

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Sign in to upload samples.' }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: 'Invalid upload payload' }, { status: 400 });
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return Response.json({ error: 'An audio file is required.' }, { status: 400 });
  }
  const mimeType = normalizeMimeType(file.type);
  if (!mimeType) {
    return Response.json(
      { error: 'Unsupported audio format. Use WAV, MP3, OGG or FLAC.' },
      { status: 400 },
    );
  }
  if (file.size <= 0 || file.size > MAX_SAMPLE_BYTES) {
    return Response.json(
      { error: 'The sample must be larger than 0 bytes and no larger than 8 MB.' },
      { status: 400 },
    );
  }

  const baseName = (file.name.replace(/\.[^.]+$/, '') || 'My sample')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, 64);
  const name = (String(form.get('name') ?? '').trim() || baseName).slice(0, 64);
  const durationSec = Number(form.get('durationSec'));
  if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > 120) {
    return Response.json(
      { error: 'The sample duration must be between 0 and 120 seconds.' },
      { status: 400 },
    );
  }
  const rawSampleRate = form.get('sampleRate');
  const sampleRateValue = rawSampleRate === null ? NaN : Number(rawSampleRate);
  const sampleRate =
    Number.isInteger(sampleRateValue) && sampleRateValue >= 8000 && sampleRateValue <= 192000
      ? sampleRateValue
      : undefined;
  const licenseParsed = SampleLicenseSchema.safeParse(String(form.get('license') ?? ''));
  if (!licenseParsed.success) {
    return Response.json({ error: 'Choose a valid sample license.' }, { status: 400 });
  }
  const author = String(form.get('author') ?? '').trim();
  const sourceUrl = String(form.get('sourceUrl') ?? '').trim();
  const creditText = String(form.get('creditText') ?? '').trim();
  const attributionParsed = SampleAttributionSchema.safeParse({
    author,
    license: licenseParsed.data,
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(creditText ? { creditText } : {}),
  });
  if (!attributionParsed.success) {
    return Response.json(
      { error: 'Add the author and a valid source URL for this sample.' },
      { status: 400 },
    );
  }

  const id = crypto.randomUUID();
  const safeFileName =
    file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) ||
    `sample-${id}.${mimeType.split('/')[1]}`;
  const r2Key = `samples/${session.user.id}/${id}/${safeFileName}`;

  try {
    await uploadBufferToR2(r2Key, Buffer.from(await file.arrayBuffer()), mimeType);
  } catch {
    return Response.json(
      { error: 'Sample storage is not configured on this server.' },
      { status: 503 },
    );
  }

  const [row] = await getDb()
    .insert(sampleAssets)
    .values({
      id,
      userId: session.user.id,
      name,
      fileName: file.name.slice(0, 200),
      mimeType,
      r2Key,
      durationSec: Number(durationSec.toFixed(3)),
      ...(sampleRate ? { sampleRate } : {}),
      attribution: attributionParsed.data,
    })
    .returning();

  if (!row) {
    return Response.json({ error: 'Failed to save the sample metadata.' }, { status: 500 });
  }

  return Response.json({ sample: toAsset(row) }, { status: 201 });
}
