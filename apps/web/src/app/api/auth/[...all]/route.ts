import { toNextJsHandler } from 'better-auth/next-js';
import { auth } from '@/lib/auth';
import { describeDatabaseError, isDatabaseConnectionError } from '@/db';
import { authRequestErrorStore } from '@/lib/auth-request-error';

const handlers = toNextJsHandler(auth);

function databaseUnavailableResponse(req: Request, error: unknown): Response {
  console.error('Auth request failed: database is unreachable.', {
    path: new URL(req.url).pathname,
    method: req.method,
    ...describeDatabaseError(error),
  });
  return Response.json(
    {
      error: 'Authentication is temporarily unavailable. Please try again.',
      code: 'database_unavailable',
      retryable: true,
    },
    {
      status: 503,
      headers: { 'Retry-After': '2' },
    },
  );
}

async function handleAuthRequest(req: Request): Promise<Response> {
  return authRequestErrorStore.run({}, async () => {
    try {
      const response =
        req.method === 'POST' ? await handlers.POST(req) : await handlers.GET(req);
      const state = authRequestErrorStore.getStore();
      if (state?.databaseError && response.status >= 500) {
        return databaseUnavailableResponse(req, state.databaseError);
      }
      return response;
    } catch (error) {
      const state = authRequestErrorStore.getStore();
      if (state?.databaseError || isDatabaseConnectionError(error)) {
        return databaseUnavailableResponse(req, state?.databaseError ?? error);
      }
      throw error;
    }
  });
}

export const GET = handleAuthRequest;
export const POST = handleAuthRequest;
