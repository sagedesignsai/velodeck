import { neon, neonConfig } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { authRequestErrorStore } from '@/lib/auth-request-error';
import * as schema from './schema';

const READ_QUERY_PATTERN = /^\s*(?:select|show)\b/i;
const MAX_READ_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 300;
const MAX_RETRY_DELAY_MS = 2_000;

const TRANSIENT_NETWORK_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ETIMEDOUT',
  'EPIPE',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET',
  'UND_ERR_CLOSED',
]);

function collectErrors(
  error: unknown,
  seen = new Set<unknown>(),
  depth = 0,
): unknown[] {
  if (error === null || error === undefined || depth > 6 || seen.has(error)) {
    return [];
  }
  seen.add(error);
  const chain: unknown[] = [error];
  if (typeof error !== 'object') return chain;

  const record = error as { cause?: unknown; errors?: unknown };
  if (Array.isArray(record.errors)) {
    for (const inner of record.errors) {
      chain.push(...collectErrors(inner, seen, depth + 1));
    }
  }
  if (record.cause !== undefined) {
    chain.push(...collectErrors(record.cause, seen, depth + 1));
  }
  return chain;
}

function getErrorCode(error: unknown): string | undefined {
  for (const item of collectErrors(error)) {
    if (!item || typeof item !== 'object') continue;
    const code = (item as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return undefined;
}

function isTransientFetchFailure(error: unknown): boolean {
  for (const item of collectErrors(error)) {
    if (!(item instanceof Error)) continue;
    if (item.name === 'AbortError') continue;
    const code = getErrorCode(item);
    if (code && TRANSIENT_NETWORK_CODES.has(code)) return true;
    const message = item.message.toLowerCase();
    if (message.includes('fetch failed') || message.includes('network connection lost')) {
      return true;
    }
  }
  return false;
}

/** True when a query failed because the database could not be reached. */
export function isDatabaseConnectionError(error: unknown): boolean {
  for (const item of collectErrors(error)) {
    if (!(item instanceof Error)) continue;
    if (item.name === 'NeonDbError') {
      const neonError = item as Error & { sourceError?: unknown };
      if (neonError.sourceError) return true;
      if (/^Error connecting to database/i.test(item.message)) return true;
    }
    if (isTransientFetchFailure(item)) return true;
  }
  return false;
}

/** Safe details for logs. It omits SQL text and parameters, which may contain tokens. */
export function describeDatabaseError(error: unknown): Record<string, unknown> {
  const chain = collectErrors(error);
  const root = chain[chain.length - 1];
  const rootError = root instanceof Error ? root : undefined;
  return {
    name: error instanceof Error ? error.name : 'UnknownError',
    causeName: rootError?.name,
    causeCode: getErrorCode(error),
    causeMessage: rootError?.message.slice(0, 200),
  };
}

function isRetryableRead(body: BodyInit | null | undefined): boolean {
  if (typeof body !== 'string') return false;
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return false;
  }
  if (!payload || typeof payload !== 'object') return false;
  const query = (payload as { query?: unknown }).query;
  return typeof query === 'string' && READ_QUERY_PATTERN.test(query);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let retryFetchConfigured = false;

function configureRetryFetch(): void {
  if (retryFetchConfigured) return;
  retryFetchConfigured = true;

  neonConfig.fetchFunction = async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    const canRetry = isRetryableRead(init?.body);
    const attempts = canRetry ? MAX_READ_ATTEMPTS : 1;

    for (let attempt = 1; ; attempt += 1) {
      try {
        return await globalThis.fetch(input, init);
      } catch (error) {
        if (
          attempt >= attempts ||
          init?.signal?.aborted ||
          !isTransientFetchFailure(error)
        ) {
          const store = authRequestErrorStore.getStore();
          if (store) store.databaseError = error;
          throw error;
        }
        const delay = Math.min(
          BASE_RETRY_DELAY_MS * 2 ** (attempt - 1),
          MAX_RETRY_DELAY_MS,
        );
        await wait(delay);
      }
    }
  };
}

export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL environment variable is not set');
  }
  configureRetryFetch();
  const sql = neon(url);
  return drizzle(sql, { schema });
}

export type VeloDeckDb = ReturnType<typeof getDb>;
export { schema };
