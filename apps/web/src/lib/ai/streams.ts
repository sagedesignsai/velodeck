import { and, asc, eq, gt } from 'drizzle-orm';
import type { UIMessage } from 'ai';
import type { VeloDeckDb } from '@/db';
import {
  chatSessions,
  chatStreamChunks,
  chatStreams,
} from '@/db/schema';
import { persistChatMessages } from './sessions';

const streamControllers = new Map<string, AbortController>();

export function registerChatStream(streamId: string, controller: AbortController) {
  streamControllers.set(streamId, controller);
}

export function abortChatStream(streamId: string) {
  streamControllers.get(streamId)?.abort();
}

export function releaseChatStream(streamId: string) {
  streamControllers.delete(streamId);
}

export function monitorChatStream(
  db: VeloDeckDb,
  streamId: string,
  abortController: AbortController,
): () => void {
  let active = true;
  void (async () => {
    while (active && !abortController.signal.aborted) {
      try {
        const [record] = await db
          .select({ status: chatStreams.status })
          .from(chatStreams)
          .where(eq(chatStreams.id, streamId));
        if (!record || record.status !== 'active') {
          abortController.abort();
          break;
        }
      } catch {
        // A temporary DB outage should not interrupt the model response.
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  })();
  return () => {
    active = false;
  };
}

export async function persistSseChunks(
  db: VeloDeckDb,
  streamId: string,
  stream: ReadableStream<string>,
): Promise<void> {
  const reader = stream.getReader();
  let buffer = '';
  let sequence = 0;
  let pending: Array<{ sequence: number; chunk: Record<string, unknown> }> = [];
  const flush = async () => {
    if (pending.length === 0) return;
    const batch = pending;
    pending = [];
    await db.insert(chatStreamChunks).values(
      batch.map((item) => ({
        streamId,
        sequence: item.sequence,
        chunk: item.chunk,
      })),
    );
    await db
      .update(chatStreams)
      .set({
        lastSequence: batch[batch.length - 1]!.sequence,
        updatedAt: new Date(),
      })
      .where(eq(chatStreams.id, streamId));
  };
  const persistEvent = async (data: string) => {
    if (!data || data === '[DONE]') return;
    let chunk: unknown;
    try {
      chunk = JSON.parse(data);
    } catch {
      // Ignore malformed or incomplete SSE events.
      return;
    }
    if (!chunk || typeof chunk !== 'object' || Array.isArray(chunk)) return;
    pending.push({ sequence, chunk: chunk as Record<string, unknown> });
    sequence++;
    if (pending.length >= 16) await flush();
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? '';
      for (const event of events) {
        const data = event
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n');
        await persistEvent(data);
      }
    }
    const tail = buffer.trim();
    if (tail.startsWith('data:')) {
      const data = tail.slice(5).trimStart();
      await persistEvent(data);
    }
    await flush();
  } finally {
    reader.releaseLock();
  }
}

export async function finishChatStream(
  db: VeloDeckDb,
  input: {
    streamId: string;
    sessionId: string;
    projectId: string;
    messages: UIMessage[];
    status: 'completed' | 'stopped' | 'failed';
  },
): Promise<void> {
  await persistChatMessages(
    db,
    { id: input.sessionId, projectId: input.projectId },
    input.messages,
  );
  await db
    .update(chatStreams)
    .set({ status: input.status, updatedAt: new Date() })
    .where(
      and(
        eq(chatStreams.id, input.streamId),
        eq(chatStreams.status, 'active'),
      ),
    );
  await db
    .update(chatSessions)
    .set({ activeStreamId: null, updatedAt: new Date() })
    .where(
      and(
        eq(chatSessions.id, input.sessionId),
        eq(chatSessions.activeStreamId, input.streamId),
      ),
    );
}

export async function readStreamChunksAfter(
  db: VeloDeckDb,
  streamId: string,
  sequence: number,
) {
  return db
    .select({
      sequence: chatStreamChunks.sequence,
      chunk: chatStreamChunks.chunk,
    })
    .from(chatStreamChunks)
    .where(
      and(
        eq(chatStreamChunks.streamId, streamId),
        gt(chatStreamChunks.sequence, sequence),
      ),
    )
    .orderBy(asc(chatStreamChunks.sequence))
    .limit(100);
}
