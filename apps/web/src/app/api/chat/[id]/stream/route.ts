import { and, eq } from 'drizzle-orm';
import { UI_MESSAGE_STREAM_HEADERS } from 'ai';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { chatSessions, chatStreams } from '@/db/schema';
import { readStreamChunksAfter } from '@/lib/ai/streams';

const POLL_INTERVAL_MS = 500;
const MAX_ACTIVE_AGE_MS = 90_000;

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return new Response(null, { status: 401 });

  const { id } = await context.params;
  const db = getDb();
  const [chatSession] = await db
    .select()
    .from(chatSessions)
    .where(and(eq(chatSessions.id, id), eq(chatSessions.userId, session.user.id)));
  if (!chatSession) return new Response(null, { status: 404 });
  if (!chatSession.activeStreamId) return new Response(null, { status: 204 });

  const streamId = chatSession.activeStreamId;
  const [record] = await db
    .select()
    .from(chatStreams)
    .where(and(eq(chatStreams.id, streamId), eq(chatStreams.sessionId, id)));
  if (!record || record.status !== 'active') return new Response(null, { status: 204 });

  if (Date.now() - record.updatedAt.getTime() > MAX_ACTIVE_AGE_MS) {
    await db
      .update(chatStreams)
      .set({ status: 'failed', updatedAt: new Date() })
      .where(eq(chatStreams.id, streamId));
    await db
      .update(chatSessions)
      .set({ activeStreamId: null, updatedAt: new Date() })
      .where(and(eq(chatSessions.id, id), eq(chatSessions.activeStreamId, streamId)));
    return new Response(null, { status: 204 });
  }

  let cancelled = false;
  let sequence = -1;
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const cancel = () => {
        cancelled = true;
      };
      req.signal.addEventListener('abort', cancel, { once: true });
      try {
        while (!cancelled) {
          const chunks = await readStreamChunksAfter(db, streamId, sequence);
          for (const row of chunks) {
            if (cancelled) break;
            sequence = row.sequence;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(row.chunk)}\n\n`));
          }

          const [current] = await db
            .select({ status: chatStreams.status })
            .from(chatStreams)
            .where(eq(chatStreams.id, streamId));
          if (!current || current.status !== 'active') {
            // A stop request may mark the stream terminal while its tee'd
            // consumer is flushing the final persisted SSE batch.
            await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
            const finalChunks = await readStreamChunksAfter(db, streamId, sequence);
            for (const row of finalChunks) {
              if (cancelled) break;
              sequence = row.sequence;
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(row.chunk)}\n\n`));
            }
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            break;
          }

          await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
        }
        if (!cancelled) controller.close();
      } catch (error) {
        controller.error(error);
      } finally {
        req.signal.removeEventListener('abort', cancel);
      }
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(body, { headers: UI_MESSAGE_STREAM_HEADERS });
}
