import type { StorePushNotification } from '@server/services/push-notification-service';

export interface PushDelivery {
  id: number;
  subscription_id: string;
  store_id: string;
  user_id: string;
  device_id: string | null;
  payload: string;
  attempts: number;
  expires_at: number;
}

export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export class PushSubscriptionRepository {
  constructor(private readonly db: D1Database) {}

  upsert(input: {
    storeId: string;
    userId: string;
    deviceId: string | null;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent: string | null;
    now: number;
  }) {
    return this.db
      .prepare(
        `INSERT INTO push_subscriptions (
          id, store_id, user_id, device_id, endpoint, p256dh, auth,
          user_agent, created_at, last_seen_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(endpoint) DO UPDATE SET
          store_id = excluded.store_id, user_id = excluded.user_id,
          device_id = excluded.device_id, p256dh = excluded.p256dh, auth = excluded.auth,
          user_agent = excluded.user_agent, last_seen_at = excluded.last_seen_at`,
      )
      .bind(
        crypto.randomUUID(),
        input.storeId,
        input.userId,
        input.deviceId,
        input.endpoint,
        input.p256dh,
        input.auth,
        input.userAgent,
        input.now,
        input.now,
      )
      .run();
  }

  async listStore(storeId: string) {
    const result = await this.db
      .prepare(`SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE store_id = ?`)
      .bind(storeId)
      .all<PushSubscriptionRow>();
    return result.results;
  }

  async listActiveStoreDeviceSubscriptions(
    storeId: string,
    now: number,
    excludeDeviceId?: string | null,
  ) {
    let query = `
      SELECT DISTINCT ps.id, ps.endpoint, ps.p256dh, ps.auth
      FROM push_subscriptions ps
      INNER JOIN auth_sessions s
        ON s.store_id = ps.store_id
       AND s.user_id = ps.user_id
      WHERE ps.store_id = ?
        AND s.status = 'ACTIVE'
        AND s.expires_at > ?
        AND s.idle_expires_at > ?
        AND (ps.device_id IS NULL OR s.device_id IS NULL OR ps.device_id = s.device_id)
    `;
    const params: unknown[] = [storeId, now, now];
    if (excludeDeviceId) {
      query += ` AND (ps.device_id IS NULL OR ps.device_id != ?)`;
      params.push(excludeDeviceId);
    }
    const result = await this.db
      .prepare(query)
      .bind(...params)
      .all<PushSubscriptionRow>();
    return result.results;
  }

  private eligibility(
    storeId: string,
    kind: string,
    now: number,
    excludeDeviceId?: string | null,
    targetUserId?: string | null,
    onlyActiveSessions = false,
  ) {
    let query = `
      FROM push_subscriptions ps
      JOIN users u ON u.id = ps.user_id AND u.status = 'ACTIVE'
      JOIN store_memberships sm ON sm.store_id = ps.store_id AND sm.user_id = ps.user_id
        AND sm.status = 'ACTIVE' AND sm.deleted_at IS NULL
      JOIN stores st ON st.id = ps.store_id AND st.status = 'ACTIVE'
      LEFT JOIN staff_notification_settings sns
        ON sns.store_id = ps.store_id AND sns.user_id = ps.user_id
      LEFT JOIN auth_sessions s
        ON s.store_id = ps.store_id
       AND s.user_id = ps.user_id
       AND s.status = 'ACTIVE'
       AND s.expires_at > ?
       AND s.idle_expires_at > ?
       AND (ps.device_id IS NULL OR s.device_id IS NULL OR ps.device_id = s.device_id)
      WHERE ps.store_id = ?
        AND (ps.device_id IS NULL OR EXISTS (SELECT 1 FROM devices d
          WHERE d.id = ps.device_id AND d.store_id = ps.store_id AND d.status = 'ACTIVE'))
        AND COALESCE(sns.enabled, 1) = 1
        AND (
          (? = 'ORDER_PAID' AND COALESCE(sns.notify_order_paid, 1) = 1) OR
          (? = 'QR_ORDER' AND COALESCE(sns.notify_qr_order, 1) = 1) OR
          (? = 'CALL_STAFF' AND COALESCE(sns.notify_call_staff, 1) = 1) OR
          (? = 'CHECKOUT_REQUEST' AND COALESCE(sns.notify_checkout_request, 1) = 1) OR
          (? = 'TABLE_OPEN_REQUEST' AND COALESCE(sns.notify_table_open_request, 1) = 1) OR
          (? IN ('PRINT_COMPLETED', 'PRINT_FAILED', 'PRINT_UNCERTAIN') AND COALESCE(sns.notify_print_status, 1) = 1) OR
          (? = 'STAFF_BROADCAST')
        )
        AND (
          COALESCE(sns.only_active_sessions, 1) = 0
          OR s.id IS NOT NULL
        )
    `;
    const params: unknown[] = [now, now, storeId, kind, kind, kind, kind, kind, kind, kind];
    if (excludeDeviceId) {
      query += ` AND (ps.device_id IS NULL OR ps.device_id != ?)`;
      params.push(excludeDeviceId);
    }
    if (onlyActiveSessions) query += ` AND s.id IS NOT NULL`;
    if (targetUserId) {
      query += ` AND ps.user_id = ?`;
      params.push(targetUserId);
    }
    return { query, params };
  }

  async listEligibleSubscriptions(
    storeId: string,
    kind: string,
    now: number,
    excludeDeviceId?: string | null,
    targetUserId?: string | null,
  ) {
    const { query, params } = this.eligibility(storeId, kind, now, excludeDeviceId, targetUserId);
    const result = await this.db
      .prepare(`SELECT DISTINCT ps.id, ps.endpoint, ps.p256dh, ps.auth ${query}`)
      .bind(...params)
      .all<PushSubscriptionRow>();
    return result.results;
  }

  async enqueue(input: StorePushNotification, eventKey: string, now: number, expiresAt: number) {
    const { query, params } = this.eligibility(
      input.storeId,
      input.kind,
      now,
      input.excludeDeviceId,
      input.targetUserId,
      input.onlyActiveSessions,
    );
    const delivery = this.db
      .prepare(
        `
      INSERT INTO push_deliveries
        (event_key, subscription_id, store_id, user_id, device_id, payload, next_attempt_at, expires_at)
      SELECT DISTINCT ?, ps.id, ps.store_id, ps.user_id, ps.device_id, ?, ?, ?
      ${query}
      ON CONFLICT(event_key, subscription_id) DO NOTHING
    `,
      )
      .bind(eventKey, JSON.stringify(input), now, expiresAt, ...params);
    return (await delivery.run()).meta.changes;
  }

  // Atomic claim. If a worker dies, the row becomes eligible again after its lease.
  async claimDue(now: number, eventKey?: string) {
    const result = await this.db
      .prepare(
        `
      UPDATE push_deliveries SET attempts = attempts + 1, next_attempt_at = ?
      WHERE id IN (
        SELECT id FROM push_deliveries WHERE status = 'PENDING'
        AND next_attempt_at <= ? AND expires_at > ?
        ${eventKey ? 'AND event_key = ?' : ''}
        ORDER BY next_attempt_at, id LIMIT 24
      )
      RETURNING id, subscription_id, store_id, user_id, device_id, payload, attempts, expires_at
    `,
      )
      .bind(now + 90000, now, now, ...(eventKey ? [eventKey] : []))
      .all<PushDelivery>();
    return result.results;
  }

  async recipient(row: PushDelivery, input: StorePushNotification, now: number) {
    const { query, params } = this.eligibility(
      row.store_id,
      input.kind,
      now,
      input.excludeDeviceId,
      row.user_id,
      input.onlyActiveSessions,
    );
    return this.db
      .prepare(
        `SELECT ps.id, ps.endpoint, ps.p256dh, ps.auth
      ${query} AND ps.id = ? AND ps.device_id IS ? LIMIT 1`,
      )
      .bind(...params, row.subscription_id, row.device_id)
      .first<PushSubscriptionRow>();
  }

  finish(
    row: PushDelivery,
    status: 'ACCEPTED' | 'SKIPPED' | 'FAILED' | 'PENDING',
    httpStatus: number | null,
    nextAttempt: number = 0,
  ) {
    return this.db
      .prepare(
        `UPDATE push_deliveries SET status = ?, last_http_status = ?, next_attempt_at = ?,
      payload = CASE WHEN ? = 'PENDING' THEN payload ELSE NULL END
      WHERE id = ? AND attempts = ? AND status = 'PENDING'`,
      )
      .bind(status, httpStatus, nextAttempt, status, row.id, row.attempts)
      .run();
  }

  removeExpiredSubscription(row: PushDelivery, subscription: PushSubscriptionRow) {
    return this.db
      .prepare(
        `DELETE FROM push_subscriptions
      WHERE id = ? AND store_id = ? AND user_id = ? AND device_id IS ? AND p256dh = ? AND auth = ?`,
      )
      .bind(
        row.subscription_id,
        row.store_id,
        row.user_id,
        row.device_id,
        subscription.p256dh,
        subscription.auth,
      )
      .run();
  }

  cleanupDeliveries(now: number) {
    return this.db.prepare('DELETE FROM push_deliveries WHERE expires_at <= ?').bind(now).run();
  }

  removeByEndpoint(endpoint: string, storeId: string, userId: string) {
    return this.db
      .prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND store_id = ? AND user_id = ?')
      .bind(endpoint, storeId, userId)
      .run();
  }

  removeByDevice(storeId: string, deviceId: string) {
    return this.db
      .prepare('DELETE FROM push_subscriptions WHERE store_id = ? AND device_id = ?')
      .bind(storeId, deviceId)
      .run();
  }

  removeByUser(storeId: string, userId: string) {
    return this.db
      .prepare('DELETE FROM push_subscriptions WHERE store_id = ? AND user_id = ?')
      .bind(storeId, userId)
      .run();
  }
}
