import type { ApiErrorEnvelope, ApiSuccessEnvelope } from '@contracts/api';

import { beginMutation, endMutation } from './request-activity';
import { posApiContext, recordPosApiMetric } from './pos-performance';

export class ApiError extends Error {
  readonly code: string;
  readonly requestId: string;
  readonly details: unknown;
  readonly status: number;

  constructor(envelope: ApiErrorEnvelope, status: number) {
    super(envelope.error.message);
    this.name = 'ApiError';
    this.code = envelope.error.code;
    this.requestId = envelope.error.requestId;
    this.details = envelope.error.details;
    this.status = status;
  }
}

/** The request never got an answer: offline, Wi-Fi dropped, DNS, or the server timed out. */
export class NetworkError extends Error {
  readonly timedOut: boolean;

  constructor(timedOut: boolean, cause?: unknown) {
    super(
      timedOut
        ? 'Máy chủ phản hồi quá lâu. Kiểm tra kết nối mạng rồi thử lại.'
        : 'Mất kết nối mạng. Kiểm tra Wi-Fi hoặc 4G rồi thử lại.',
      { cause },
    );
    this.name = 'NetworkError';
    this.timedOut = timedOut;
  }
}

interface ApiRequestOptions {
  skipMutationTracking?: boolean;
  actionId?: string;
  /**
   * Give up after this long. Defaults to POS_REQUEST_TIMEOUT_MS for `/api/v1/pos/` calls so a
   * stalled connection never leaves a save or payment spinning forever; 0 disables it.
   */
  timeoutMs?: number;
}

const POS_REQUEST_TIMEOUT_MS = 25_000;

function requestTimeoutMs(path: string, supplied: number | undefined) {
  if (supplied !== undefined) return supplied;
  return path.startsWith('/api/v1/pos/') ? POS_REQUEST_TIMEOUT_MS : 0;
}

/** Caller's signal plus a timeout, where the browser can combine them. */
function withTimeout(signal: AbortSignal | null | undefined, timeoutMs: number) {
  if (
    timeoutMs <= 0 ||
    typeof AbortSignal === 'undefined' ||
    typeof AbortSignal.timeout !== 'function'
  ) {
    return signal ?? undefined;
  }
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : signal;
}

function isTimeout(error: unknown) {
  return error instanceof DOMException && error.name === 'TimeoutError';
}

function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** A proxy or gateway page (HTML 502/503) instead of the API's JSON envelope. */
function invalidResponseError(status: number) {
  return new ApiError(
    {
      error: {
        code: 'INVALID_RESPONSE',
        message:
          status >= 500
            ? `Máy chủ đang gián đoạn (mã ${status}). Vui lòng thử lại sau giây lát.`
            : `Máy chủ trả về dữ liệu không hợp lệ (mã ${status}).`,
        requestId: '',
      },
    },
    status,
  );
}

function requestActionId(method: string, supplied?: string) {
  if (supplied) return supplied;
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) ? crypto.randomUUID() : null;
}

function rememberMutationId(headers: Headers) {
  const mutationId = headers.get('Idempotency-Key');
  if (!mutationId || typeof sessionStorage === 'undefined') return;
  try {
    const key = 'propos:recent-mutations';
    const now = Date.now();
    const previous = JSON.parse(sessionStorage.getItem(key) ?? '[]') as Array<{
      id: string;
      at: number;
    }>;
    const recent = previous.filter((item) => now - item.at < 60_000).slice(-99);
    recent.push({ id: mutationId, at: now });
    sessionStorage.setItem(key, JSON.stringify(recent));
  } catch {
    // Session storage is an optimization only.
  }
}

function logRequestMetric(input: {
  path: string;
  method: string;
  status: number;
  durationMs: number;
  actionId: string | null;
  requestId: string | null;
  attempt: number;
}) {
  if (!import.meta.env.DEV) return;
  const level = input.durationMs > 500 ? 'warn' : 'debug';
  console[level]('[API]', input);
}

let staffLogoutRedirecting = false;

export function forceStaffLogout(reason = 'SESSION_EXPIRED') {
  if (typeof window === 'undefined' || staffLogoutRedirecting) return;
  staffLogoutRedirecting = true;
  try {
    window.sessionStorage.clear();
  } catch {
    // Ignore storage errors in restricted contexts
  }
  const target = `/?tab=employee&authError=${encodeURIComponent(reason)}`;
  window.location.replace(target);
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit & ApiRequestOptions,
): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const isMutation =
    !init?.skipMutationTracking && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  if (isMutation) beginMutation();
  try {
    const actionId = requestActionId(method, init?.actionId);
    const requestInit: RequestInit = {
      ...init,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(actionId ? { 'X-Action-ID': actionId } : {}),
        ...init?.headers,
      },
    };
    const timeoutMs = requestTimeoutMs(path, init?.timeoutMs);
    const execute = async (attempt: number) => {
      const startedAt = performance.now();
      let response: Response;
      try {
        response = await fetch(path, {
          ...requestInit,
          signal: withTimeout(init?.signal, timeoutMs) ?? null,
        });
      } catch (error) {
        if (isAbort(error) && !init?.signal?.aborted && timeoutMs > 0) {
          // AbortSignal.any reports the timeout as an abort of the combined signal.
          throw new NetworkError(true, error);
        }
        if (isAbort(error)) throw error;
        throw new NetworkError(isTimeout(error), error);
      }
      let payload: ApiSuccessEnvelope<T> | ApiErrorEnvelope;
      try {
        payload = (await response.json()) as ApiSuccessEnvelope<T> | ApiErrorEnvelope;
      } catch (error) {
        if (init?.signal?.aborted) throw error;
        if (isAbort(error) || isTimeout(error)) throw new NetworkError(true, error);
        throw invalidResponseError(response.status);
      }
      const durationMs = performance.now() - startedAt;
      logRequestMetric({
        path,
        method,
        status: response.status,
        durationMs: Math.round(durationMs),
        actionId,
        requestId: response.headers.get('X-Request-ID'),
        attempt,
      });
      if (path.startsWith('/api/v1/pos/')) {
        recordPosApiMetric({
          context: posApiContext(path),
          method,
          status: response.status,
          durationMs,
        });
      }
      if (!response.ok || 'error' in payload) {
        if (
          response.status === 401 &&
          typeof window !== 'undefined' &&
          (window.location.pathname.startsWith('/pos') || path.startsWith('/api/v1/pos/'))
        ) {
          forceStaffLogout('SESSION_EXPIRED');
        }
        throw new ApiError(payload as ApiErrorEnvelope, response.status);
      }
      if (isMutation) rememberMutationId(new Headers(requestInit.headers));
      return payload.data;
    };
    try {
      return await execute(1);
    } catch (error) {
      const headers = new Headers(requestInit.headers);
      // Same Idempotency-Key, so a retry after a lost answer is replayed, not applied twice.
      // A timeout is not retried: the cashier already waited, and a re-tap reuses the key.
      const outcomeUnknown =
        (error instanceof NetworkError && !error.timedOut) ||
        (error instanceof ApiError && error.code === 'INVALID_RESPONSE' && error.status >= 500);
      const canSafelyRetry = isMutation && headers.has('Idempotency-Key') && outcomeUnknown;
      if (!canSafelyRetry) throw error;
      return execute(2);
    }
  } finally {
    if (isMutation) endMutation();
  }
}

export function jsonRequest<T>(
  path: string,
  body: unknown,
  init?: RequestInit & ApiRequestOptions,
) {
  return apiRequest<T>(path, {
    ...init,
    method: init?.method ?? 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
    body: JSON.stringify(body),
  });
}
