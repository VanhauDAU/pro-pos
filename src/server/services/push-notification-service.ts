import webpush from 'web-push';

import {
  PushSubscriptionRepository,
  type PushDelivery,
  type PushSubscriptionRow,
} from '@server/repositories/push-subscription-repository';

export interface StorePushNotification {
  storeId: string;
  kind:
    | 'QR_ORDER'
    | 'CALL_STAFF'
    | 'CHECKOUT_REQUEST'
    | 'TABLE_OPEN_REQUEST'
    | 'ORDER_PAID'
    | 'PRINT_COMPLETED'
    | 'PRINT_FAILED'
    | 'PRINT_UNCERTAIN'
    | 'STAFF_BROADCAST';
  soundType?:
    | 'NEW_QR_ORDER'
    | 'CALL_STAFF'
    | 'CHECKOUT_REQUEST'
    | 'TABLE_OPEN_REQUEST'
    | 'NOTIFICATION_CHIME'
    | 'PAYMENT_SUCCESS';
  title: string;
  body: string;
  url: string;
  tag: string;
  timestamp: number;
  requestId?: string;
  orderId?: string;
  actionTitle?: string;
  badgeCount?: number;
  requireInteraction?: boolean;
  onlyActiveSessions?: boolean;
  excludeDeviceId?: string | null;
  targetUserId?: string | null;
}

const LIFETIME = 60 * 60_000;
const MAX_PUSH_BYTES = 3800;

// Fit long Vietnamese text and emoji in the
// encrypted Web Push envelope without splitting a Unicode code point.
function transportPayload(payload: string) {
  const encoder = new TextEncoder();
  if (encoder.encode(payload).byteLength <= MAX_PUSH_BYTES) return payload;
  const data = JSON.parse(payload) as StorePushNotification;
  const chars = Array.from(data.body);
  let low = 0;
  let high = chars.length;
  const shortened = (count: number) =>
    JSON.stringify({ ...data, body: chars.slice(0, count).join('') + '…' });
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (encoder.encode(shortened(mid)).byteLength <= MAX_PUSH_BYTES) low = mid;
    else high = mid - 1;
  }
  return shortened(low);
}

type Defer = (promise: Promise<unknown>) => void;
type Send = (
  subscription: PushSubscriptionRow,
  payload: string,
  ttl: number,
) => Promise<{ status: number; retryAfter?: string | null }>;

function retryDelay(attempt: number, retryAfter: string | null | undefined, now: number) {
  const delay = Math.min(300_000, 15_000 * 2 ** Math.min(attempt - 1, 5));
  if (!retryAfter) return delay;
  const requested = /^\d+$/.test(retryAfter)
    ? Number(retryAfter) * 1000
    : Date.parse(retryAfter) - now;
  return Number.isFinite(requested) ? Math.max(delay, requested) : delay;
}

export class PushNotificationService {
  private readonly repository: PushSubscriptionRepository;

  constructor(
    private readonly env: CloudflareBindings,
    private readonly send: Send = (sub, payload, ttl) => this.sendPush(sub, payload, ttl),
  ) {
    this.repository = new PushSubscriptionRepository(env.DB);
  }

  isConfigured() {
    return Boolean(
      this.env.VAPID_PUBLIC_KEY && this.env.VAPID_PRIVATE_KEY && this.env.VAPID_SUBJECT,
    );
  }

  private async sendPush(sub: PushSubscriptionRow, payload: string, ttl: number) {
    const request = webpush.generateRequestDetails(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      payload,
      {
        TTL: ttl,
        urgency: 'high',
        vapidDetails: {
          subject: this.env.VAPID_SUBJECT,
          publicKey: this.env.VAPID_PUBLIC_KEY,
          privateKey: this.env.VAPID_PRIVATE_KEY,
        },
      },
    );
    const headers = new Headers();
    for (const [key, value] of Object.entries(request.headers)) {
      if (key.toLowerCase() !== 'content-length') headers.set(key, String(value));
    }
    const response = await fetch(request.endpoint, {
      method: request.method,
      headers,
      body: new Uint8Array(request.body),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    await response.body?.cancel().catch(() => undefined);
    return { status: response.status, retryAfter: response.headers.get('Retry-After') };
  }

  // Complete the durable write before returning from a mutation. Only network I/O
  // is deferred. A push outage must never cause an already committed sale to be repeated.
  async enqueueStoreNotification(input: StorePushNotification, defer?: Defer) {
    if (!this.isConfigured()) return;
    const key = JSON.stringify([input.storeId, input.kind, input.tag, input.targetUserId ?? null]);
    const enqueue = async () => {
      const now = Date.now();
      const result = await this.repository.enqueue(input, key, now, now + LIFETIME);
      if (result > 0) {
        const task = this.dispatchPending(key);
        if (defer) defer(task);
        else await task;
      }
    };
    try {
      await enqueue();
    } catch {
      console.error(
        JSON.stringify({
          message: 'push enqueue failed',
          storeId: input.storeId,
          kind: input.kind,
        }),
      );
      if (defer) defer(enqueue());
    }
  }

  // The owner test is a one-off diagnostic. Report the immediate provider response.
  async sendStoreNotification(input: StorePushNotification) {
    if (!this.isConfigured()) return { sent: 0, failed: 0, disabled: true };
    const subscriptions = await this.repository.listEligibleSubscriptions(
      input.storeId,
      input.kind,
      Date.now(),
      input.excludeDeviceId,
      input.targetUserId,
    );
    const results = await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          const { status } = await this.send(sub, JSON.stringify(input), 60);
          return status >= 200 && status < 300;
        } catch {
          return false;
        }
      }),
    );
    const sent = results.filter(Boolean).length;
    return { sent, failed: results.length - sent, disabled: false };
  }

  async dispatchPending(eventKey?: string) {
    if (!this.isConfigured()) return;
    // Bound both the claim size and simultaneous network requests. Other workers
    // can drain the remaining rows without re-sending a claimed delivery.
    for (let batch = 0; batch < 5; batch++) {
      const rows = await this.repository.claimDue(Date.now(), eventKey);
      for (let i = 0; i < rows.length; i += 6) {
        await Promise.all(rows.slice(i, i + 6).map((row) => this.deliver(row)));
      }
      if (rows.length < 24) break;
    }
  }

  private async stillRelevant(input: StorePushNotification, now: number) {
    if (input.kind === 'STAFF_BROADCAST') {
      return this.env.DB.prepare(
        `SELECT 1 FROM staff_broadcast_notifications WHERE store_id = ? AND id = ?
        AND status = 'ACTIVE' AND (expires_at IS NULL OR expires_at > ?)`,
      )
        .bind(input.storeId, input.tag.slice('staff-broadcast-'.length), now)
        .first();
    }
    if (input.kind.startsWith('PRINT_')) {
      return this.env.DB.prepare(
        'SELECT 1 FROM print_jobs WHERE store_id = ? AND id = ? AND status = ?',
      )
        .bind(
          input.storeId,
          input.tag.slice('print_job_'.length),
          input.kind.slice('PRINT_'.length),
        )
        .first();
    }
    if (!input.requestId) return true;
    const table =
      input.kind === 'QR_ORDER'
        ? 'guest_order_requests'
        : input.kind === 'TABLE_OPEN_REQUEST'
          ? 'table_open_requests'
          : 'service_requests';
    return this.env.DB.prepare(
      `SELECT 1 FROM ${table} WHERE store_id = ? AND id = ? AND status = ?`,
    )
      .bind(input.storeId, input.requestId, input.kind === 'QR_ORDER' ? 'PENDING' : 'OPEN')
      .first();
  }

  private async deliver(row: PushDelivery) {
    const input = JSON.parse(row.payload) as StorePushNotification;
    const now = Date.now();
    const sub = await this.repository.recipient(row, input, now);
    if (
      !sub ||
      now >= row.expires_at ||
      ((row.attempts > 1 || now - input.timestamp > 30000) &&
        !(await this.stillRelevant(input, now)))
    ) {
      await this.repository.finish(row, 'SKIPPED', null);
      return;
    }
    let status: number | null = null;
    let retryAfter: string | null | undefined;
    try {
      const result = await this.send(
        sub,
        transportPayload(row.payload),
        Math.ceil((row.expires_at - now) / 1000),
      );
      status = result.status;
      retryAfter = result.retryAfter;
    } catch {
      // Network/timeout failures have no HTTP status. Never log keys or payloads.
    }
    if (status !== null && status >= 200 && status < 300) {
      await this.repository.finish(row, 'ACCEPTED', status);
      return;
    }
    if (status === 404 || status === 410) {
      await this.repository.removeExpiredSubscription(row, sub);
      return;
    }
    const retryable =
      status === null || status === 408 || status === 425 || status === 429 || status >= 500;
    const failedAt = Date.now();
    const next = failedAt + retryDelay(row.attempts, retryAfter, failedAt);
    const retry = retryable && next < row.expires_at;
    await this.repository.finish(row, retry ? 'PENDING' : 'FAILED', status, retry ? next : 0);
    console.warn(
      JSON.stringify({
        message: 'push delivery failed',
        storeId: row.store_id,
        kind: input.kind,
        status,
        attempt: row.attempts,
        retry,
      }),
    );
  }
}
