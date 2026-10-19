export interface AuditContext {
  actorUserId: string;
  actorSessionId: string | null;
  deviceId: string | null;
  requestId: string;
}

export interface RevenueReportAccessLogRow {
  id: string;
  actorUserId: string;
  actorName: string;
  deviceName: string | null;
  afterJson: string | null;
  createdAt: number;
}

export class AuditRepository {
  constructor(private readonly db: D1Database) {}

  record(input: {
    storeId: string;
    context: AuditContext;
    action: string;
    entityType: string;
    entityId: string | null;
    before: unknown;
    after: unknown;
    now: number;
  }) {
    return this.db
      .prepare(
        `INSERT INTO audit_logs (
          id, store_id, actor_user_id, actor_session_id, device_id,
          action, entity_type, entity_id, request_id, before_json, after_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.storeId,
        input.context.actorUserId,
        input.context.actorSessionId,
        input.context.deviceId,
        input.action,
        input.entityType,
        input.entityId,
        input.context.requestId,
        input.before === null ? null : JSON.stringify(input.before),
        input.after === null ? null : JSON.stringify(input.after),
        input.now,
      )
      .run();
  }

  enrichByRequest(storeId: string, requestId: string, context: AuditContext) {
    return this.db
      .prepare(
        `UPDATE audit_logs
         SET actor_session_id = ?, device_id = ?
         WHERE store_id = ? AND request_id = ? AND actor_user_id = ?`,
      )
      .bind(context.actorSessionId, context.deviceId, storeId, requestId, context.actorUserId)
      .run();
  }

  async listRevenueReportViews(storeId: string, sinceMs: number, limit = 100) {
    const result = await this.db
      .prepare(
        `SELECT al.id, al.actor_user_id AS actorUserId,
                COALESCE(u.display_name, 'Nhân viên') AS actorName,
                d.name AS deviceName, al.after_json AS afterJson,
                al.created_at AS createdAt
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.actor_user_id
         LEFT JOIN devices d ON d.id = al.device_id
         WHERE al.store_id = ?
           AND al.action = 'REVENUE_REPORT_VIEWED'
           AND al.created_at >= ?
         ORDER BY al.created_at DESC
         LIMIT ?`,
      )
      .bind(storeId, sinceMs, limit)
      .all<RevenueReportAccessLogRow>();
    return result.results;
  }
}
