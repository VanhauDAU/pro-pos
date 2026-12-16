import { ApiError } from '@client/lib/api';

interface Attempt {
  fingerprint: string;
  key: string;
  pending?: Promise<unknown>;
}

// Keep the recovery key across route changes. Only persist a cryptographic digest
// of the session and request, never a CSRF token, payment body or customer data.
const attempts = new Map<string, Attempt>();
const RECOVERY_WINDOW = 12 * 60 * 60_000;

async function remember(scope: string, attempt: Attempt) {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(attempt.fingerprint),
    );
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(
      '',
    );
    const saved = JSON.parse(sessionStorage.getItem(scope) ?? 'null');
    if (
      saved?.hash === hash &&
      typeof saved.key === 'string' &&
      Date.now() - saved.at < RECOVERY_WINDOW
    ) {
      attempt.key = saved.key;
    }
    if (attempts.get(scope) === attempt)
      sessionStorage.setItem(scope, JSON.stringify({ hash, key: attempt.key, at: Date.now() }));
  } catch {
    // In-memory retries still work with disabled storage or Web Crypto.
  }
}

function settle(scope: string, attempt: Attempt) {
  if (attempts.get(scope) !== attempt) return;
  attempts.delete(scope);
  try {
    sessionStorage.removeItem(scope);
  } catch {
    /* Storage is optional. */
  }
}

export function runIdempotentAction<T>(
  scope: string,
  fingerprint: string,
  send: (idempotencyKey: string) => Promise<T>,
): Promise<T> {
  const name = 'propos:pending:' + scope;
  const previous = attempts.get(name);
  const attempt: Attempt =
    previous?.fingerprint === fingerprint ? previous : { fingerprint, key: crypto.randomUUID() };
  if (attempt.pending) return attempt.pending as Promise<T>;
  attempts.set(name, attempt);
  const pending = (async () => {
    try {
      await remember(name, attempt);
      const result = await send(attempt.key);
      settle(name, attempt);
      return result;
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408
      )
        settle(name, attempt);
      throw error;
    } finally {
      delete attempt.pending;
    }
  })();
  attempt.pending = pending;
  return pending;
}
