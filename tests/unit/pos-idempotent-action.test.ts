import { describe, expect, it } from 'vitest';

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
