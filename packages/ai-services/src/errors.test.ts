import { describe, expect, it } from 'vitest';
import { classifyChatError, logChatError } from './errors';

describe('chat error classification', () => {
  it('maps unknown failures to a safe internal error', () => {
    expect(classifyChatError(new Error('private provider detail'))).toEqual({
      code: 'internal',
      message: 'The co-producer could not finish this request. Please try again.',
      status: 500,
      retryable: true,
    });
  });

  it('logs only safe metadata for unknown errors', () => {
    const original = console.error;
    const calls: unknown[] = [];
    console.error = (...args: unknown[]) => calls.push(args);
    try {
      const info = logChatError('Test failure', new TypeError('secret'), {
        requestId: 'req-1',
      });
      expect(info.code).toBe('internal');
      expect(calls).toEqual([
        [
          'Test failure',
          {
            requestId: 'req-1',
            errorName: 'TypeError',
            errorCode: 'internal',
            retryable: true,
          },
        ],
      ]);
    } finally {
      console.error = original;
    }
  });
});
