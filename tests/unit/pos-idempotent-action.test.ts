import { describe, expect, it, vi } from 'vitest';

import { runIdempotentAction } from '@client/features/pos/idempotent-action';
import { ApiError } from '@client/lib/api';

function apiError(status: number) {
  return new ApiError(
    { error: { code: 'TEST', message: 'test', requestId: 'req-1', details: null } },
    status,
  );
}

async function keyOfAttempt(scope: string, fingerprint: string, failWith?: unknown) {
  let sentKey = '';
  await runIdempotentAction(scope, fingerprint, async (key) => {
    sentKey = key;
    if (failWith) throw failWith;
    return 'ok';
  }).catch(() => undefined);
  return sentKey;
}

describe('runIdempotentAction', () => {
  it('reuses the key when the same request is retried after a lost response', async () => {
    const first = await keyOfAttempt('save:a', 'body-1', new TypeError('Failed to fetch'));
    const retry = await keyOfAttempt('save:a', 'body-1');
    expect(retry).toBe(first);
  });

  it('reuses the key after a 5xx, whose outcome is unknown', async () => {
    const first = await keyOfAttempt('save:b', 'body-1', apiError(503));
    expect(await keyOfAttempt('save:b', 'body-1')).toBe(first);
  });

  it('uses a fresh key once the action succeeded', async () => {
    const first = await keyOfAttempt('save:c', 'body-1');
    expect(await keyOfAttempt('save:c', 'body-1')).not.toBe(first);
  });

  it('uses a fresh key after a definite 4xx answer', async () => {
    const first = await keyOfAttempt('save:d', 'body-1', apiError(409));
    expect(await keyOfAttempt('save:d', 'body-1')).not.toBe(first);
  });

  it('uses a fresh key when the request body changed', async () => {
    const first = await keyOfAttempt('save:e', 'body-1', new TypeError('Failed to fetch'));
    expect(await keyOfAttempt('save:e', 'body-2')).not.toBe(first);
  });

  it('keeps scopes apart', async () => {
    const first = await keyOfAttempt('save:f', 'body-1', new TypeError('Failed to fetch'));
    expect(await keyOfAttempt('checkout:f', 'body-1')).not.toBe(first);
  });
});

it('shares a double tap and remembers only a digest and key on a lost response', async () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    setItem: (key: string, value: string) => storage.set(key, value),
    getItem: (key: string) => storage.get(key) ?? null,
    removeItem: (key: string) => storage.delete(key),
  });
  try {
    const keys: string[] = [];
    const send = async (key: string) => {
      keys.push(key);
      throw new Error('lost');
    };
    const attempts = await Promise.allSettled([
      runIdempotentAction('open:table', 'secret request', send),
      runIdempotentAction('open:table', 'secret request', send),
    ]);
    expect(attempts.every((a) => a.status === 'rejected')).toBe(true);
    expect(keys).toHaveLength(1);
    expect(storage.size).toBe(1);
    expect([...storage.values()].join('')).not.toContain('secret request');
    vi.resetModules();
    const reloaded = await import('@client/features/pos/idempotent-action');
    const replayed = await reloaded.runIdempotentAction(
      'open:table',
      'secret request',
      async (key) => key,
    );
    expect(replayed).toBe(keys[0]);
    expect(storage.size).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});
