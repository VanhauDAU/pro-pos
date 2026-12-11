import { ApiError } from '@client/lib/api';

/**
 * Actions whose last attempt has no known outcome (network error, timeout or 5xx), by scope.
 * Module-level so an entry survives the order editor remounting.
 */
const unsettledActions = new Map<string, { fingerprint: string; key: string }>();

/**
 * Runs `send` with one Idempotency-Key per logical action. If the previous attempt in the same
 * `scope` ended without a definite answer and the request is unchanged (same `fingerprint`),
 * its key is reused, so the server replays the first result instead of applying an order, save
 * or payment twice. A success or any 4xx settles the action; the next call gets a fresh key.
 */
export async function runIdempotentAction<T>(
  scope: string,
  fingerprint: string,
  send: (idempotencyKey: string) => Promise<T>,
): Promise<T> {
  const unsettled = unsettledActions.get(scope);
  const key = unsettled?.fingerprint === fingerprint ? unsettled.key : crypto.randomUUID();
  unsettledActions.set(scope, { fingerprint, key });
  try {
    const result = await send(key);
    unsettledActions.delete(scope);
    return result;
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) unsettledActions.delete(scope);
    throw error;
  }
}
