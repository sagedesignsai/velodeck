import { and, eq, ilike, sql } from 'drizzle-orm';
import type { VeloDeckDb } from '@/db';
import { chatMessages, chatSessions, userMemories } from '@/db/schema';

const MAX_MEMORY_FILE_LENGTH = 12_000;
const MAX_MEMORY_RESULTS = 8;

export interface MemoryFile {
  path: string;
  content: string;
  updatedAt: Date;
}

export async function listMemoryFiles(
  db: VeloDeckDb,
  userId: string,
): Promise<MemoryFile[]> {
  return db
    .select({
      path: userMemories.path,
      content: userMemories.content,
      updatedAt: userMemories.updatedAt,
    })
    .from(userMemories)
    .where(eq(userMemories.userId, userId))
    .orderBy(userMemories.path);
}

export async function readMemoryFile(
  db: VeloDeckDb,
  userId: string,
  path: string,
): Promise<MemoryFile | null> {
  const [file] = await db
    .select({
      path: userMemories.path,
      content: userMemories.content,
      updatedAt: userMemories.updatedAt,
    })
    .from(userMemories)
    .where(and(eq(userMemories.userId, userId), eq(userMemories.path, path)));
  return file ?? null;
}

export async function writeMemoryFile(
  db: VeloDeckDb,
  userId: string,
  path: string,
  content: string,
  mode: 'create' | 'update',
): Promise<{ saved: boolean; path: string; reason?: 'exists' | 'not_found' }> {
  const normalizedPath = normalizeMemoryPath(path);
  const normalizedContent = content.trim().slice(0, MAX_MEMORY_FILE_LENGTH);
  const [existing] = await db
    .select({ id: userMemories.id })
    .from(userMemories)
    .where(
      and(
        eq(userMemories.userId, userId),
        eq(userMemories.path, normalizedPath),
      ),
    );

  if (mode === 'create' && existing) {
    return { saved: false, path: normalizedPath, reason: 'exists' };
  }
  if (mode === 'update' && !existing) {
    return { saved: false, path: normalizedPath, reason: 'not_found' };
  }

  await db
    .insert(userMemories)
    .values({ userId, path: normalizedPath, content: normalizedContent })
    .onConflictDoUpdate({
      target: [userMemories.userId, userMemories.path],
      set: { content: normalizedContent, updatedAt: new Date() },
    });

  return { saved: true, path: normalizedPath };
}

export async function searchMemoryFiles(
  db: VeloDeckDb,
  userId: string,
  query: string,
): Promise<MemoryFile[]> {
  const needle = query.trim().slice(0, 120);
  if (!needle) return [];
  return db
    .select({
      path: userMemories.path,
      content: userMemories.content,
      updatedAt: userMemories.updatedAt,
    })
    .from(userMemories)
    .where(
      and(
        eq(userMemories.userId, userId),
        ilike(userMemories.content, `%${needle}%`),
      ),
    )
    .limit(MAX_MEMORY_RESULTS);
}

export async function searchPastConversations(
  db: VeloDeckDb,
  userId: string,
  query: string,
) {
  const needle = query.trim().slice(0, 120);
  if (!needle) return [];
  return db
    .select({
      id: chatMessages.id,
      role: chatMessages.role,
      parts: chatMessages.parts,
      createdAt: chatMessages.createdAt,
    })
    .from(chatMessages)
    .innerJoin(chatSessions, eq(chatMessages.sessionId, chatSessions.id))
    .where(
      and(
        eq(chatSessions.userId, userId),
        sql`${chatMessages.parts}::text ILIKE ${`%${needle}%`}`,
      ),
    )
    .orderBy(chatMessages.createdAt)
    .limit(MAX_MEMORY_RESULTS);
}

export function normalizeMemoryPath(path: string): string {
  const normalized = path
    .trim()
    .replaceAll('\\', '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/');
  if (
    !normalized ||
    normalized.length > 160 ||
    normalized.split('/').some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    throw new Error('Invalid memory path.');
  }
  return normalized;
}
