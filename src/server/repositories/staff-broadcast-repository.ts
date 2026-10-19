import type {
  BroadcastButtonDto,
  ButtonStatDto,
  CreateStaffBroadcastInput,
  PosActiveBroadcastDto,
  StaffBroadcastDetailDto,
  StaffBroadcastRecipientDto,
  StaffBroadcastSummaryDto,
} from '@contracts/staff-broadcast';

interface RawBroadcastRow {
  id: string;
  title: string;
  message: string;
  priority: 'NORMAL' | 'IMPORTANT' | 'URGENT';
  targetType: 'ALL' | 'SPECIFIC';
  targetUserIdsJson: string;
  buttonsJson: string;
  status: 'ACTIVE' | 'CANCELLED' | 'EXPIRED';
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
  createdByName: string;
  deliveredCount: number;
  respondedCount: number;
}

interface RawRecipientRow {
  userId: string;
  displayName: string;
  username: string;
  roleName: string;
  status: string | null;
  deliveredAt: number | null;
  respondedAt: number | null;
  clickedButtonId: string | null;
  clickedButtonLabel: string | null;
}

export class StaffBroadcastRepository {
  constructor(private readonly db: D1Database) {}

  async create(
    storeId: string,
    createdByUserId: string,
    input: CreateStaffBroadcastInput,
    now: number,
  ): Promise<string> {
    const id = `sbn_${crypto.randomUUID()}`;
    const targetUserIdsJson = JSON.stringify(input.targetUserIds ?? []);
    const buttonsJson = JSON.stringify(input.buttons ?? []);

    await this.db
      .prepare(
        `INSERT INTO staff_broadcast_notifications (
          id, store_id, created_by_user_id, title, message, priority,
          target_type, target_user_ids, buttons, status, expires_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)`,
      )
      .bind(
        id,
        storeId,
        createdByUserId,
        input.title,
        input.message,
        input.priority,
        input.targetType,
        targetUserIdsJson,
        buttonsJson,
        input.expiresAt ?? null,
        now,
        now,
      )
      .run();

    return id;
  }

  async list(storeId: string): Promise<StaffBroadcastSummaryDto[]> {
    // 1. Get total active store staff count (excluding owner)
    const activeStaffCountResult = await this.db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM store_memberships sm
         JOIN roles r ON r.id = sm.role_id AND r.store_id = sm.store_id
         WHERE sm.store_id = ? AND sm.status = 'ACTIVE' AND sm.deleted_at IS NULL AND r.code <> 'OWNER'`,
      )
      .bind(storeId)
      .first<{ count: number }>();

    const totalStoreStaff = activeStaffCountResult?.count ?? 0;

    // 2. Query broadcasts
    const { results } = await this.db
      .prepare(
        `SELECT
          b.id, b.title, b.message, b.priority, b.target_type AS targetType,
          b.target_user_ids AS targetUserIdsJson, b.buttons AS buttonsJson,
          b.status, b.expires_at AS expiresAt, b.created_at AS createdAt,
          b.updated_at AS updatedAt,
          u.display_name AS createdByName,
          (
            SELECT COUNT(*) FROM staff_broadcast_deliveries d
            WHERE d.broadcast_id = b.id
          ) AS deliveredCount,
          (
            SELECT COUNT(*) FROM staff_broadcast_deliveries d
            WHERE d.broadcast_id = b.id AND d.status = 'RESPONDED'
          ) AS respondedCount
        FROM staff_broadcast_notifications b
        JOIN users u ON u.id = b.created_by_user_id
        WHERE b.store_id = ?
        ORDER BY b.created_at DESC`,
      )
      .bind(storeId)
      .all<RawBroadcastRow>();

    return (results ?? []).map((row) => {
      let targetUserIds: string[] = [];
      try {
        targetUserIds = JSON.parse(row.targetUserIdsJson);
      } catch {
        targetUserIds = [];
      }

      let buttons: BroadcastButtonDto[] = [];
      try {
        buttons = JSON.parse(row.buttonsJson);
      } catch {
        buttons = [];
      }

      const totalTargets = row.targetType === 'SPECIFIC' ? targetUserIds.length : totalStoreStaff;

      return {
        id: row.id,
        title: row.title,
        message: row.message,
        priority: row.priority,
        targetType: row.targetType,
        targetUserIds,
        buttons,
        status: row.status,
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        createdByName: row.createdByName,
        totalTargets,
        deliveredCount: Number(row.deliveredCount ?? 0),
        respondedCount: Number(row.respondedCount ?? 0),
      };
    });
  }

  async getDetail(storeId: string, broadcastId: string): Promise<StaffBroadcastDetailDto | null> {
    const broadcast = await this.db
      .prepare(
        `SELECT
          b.id, b.title, b.message, b.priority, b.target_type AS targetType,
          b.target_user_ids AS targetUserIdsJson, b.buttons AS buttonsJson,
          b.status, b.expires_at AS expiresAt, b.created_at AS createdAt,
          b.updated_at AS updatedAt,
          u.display_name AS createdByName,
          (
            SELECT COUNT(*) FROM staff_broadcast_deliveries d
            WHERE d.broadcast_id = b.id
          ) AS deliveredCount,
          (
            SELECT COUNT(*) FROM staff_broadcast_deliveries d
            WHERE d.broadcast_id = b.id AND d.status = 'RESPONDED'
          ) AS respondedCount
        FROM staff_broadcast_notifications b
        JOIN users u ON u.id = b.created_by_user_id
        WHERE b.store_id = ? AND b.id = ?
        LIMIT 1`,
      )
      .bind(storeId, broadcastId)
      .first<RawBroadcastRow>();

    if (!broadcast) return null;

    let targetUserIds: string[] = [];
    try {
      targetUserIds = JSON.parse(broadcast.targetUserIdsJson);
    } catch {
      targetUserIds = [];
    }

    let buttons: BroadcastButtonDto[] = [];
    try {
      buttons = JSON.parse(broadcast.buttonsJson);
    } catch {
      buttons = [];
    }

    // Fetch recipient status
    let recipientRows: RawRecipientRow[] = [];

    if (broadcast.targetType === 'ALL') {
      const { results } = await this.db
        .prepare(
          `SELECT
            u.id AS userId, u.display_name AS displayName, u.username, r.name AS roleName,
            d.status, d.delivered_at AS deliveredAt, d.responded_at AS respondedAt,
            d.clicked_button_id AS clickedButtonId, d.clicked_button_label AS clickedButtonLabel
          FROM store_memberships sm
          JOIN users u ON u.id = sm.user_id
          JOIN roles r ON r.id = sm.role_id AND r.store_id = sm.store_id
          LEFT JOIN staff_broadcast_deliveries d
            ON d.broadcast_id = ? AND d.employee_user_id = u.id
          WHERE sm.store_id = ? AND sm.status = 'ACTIVE' AND sm.deleted_at IS NULL AND r.code <> 'OWNER'
          ORDER BY u.display_name COLLATE NOCASE`,
        )
        .bind(broadcastId, storeId)
        .all<RawRecipientRow>();
      recipientRows = results ?? [];
    } else {
      if (targetUserIds.length === 0) {
        recipientRows = [];
      } else {
        const placeholders = targetUserIds.map(() => '?').join(', ');
        const { results } = await this.db
          .prepare(
            `SELECT
              u.id AS userId, u.display_name AS displayName, u.username, r.name AS roleName,
              d.status, d.delivered_at AS deliveredAt, d.responded_at AS respondedAt,
              d.clicked_button_id AS clickedButtonId, d.clicked_button_label AS clickedButtonLabel
            FROM store_memberships sm
            JOIN users u ON u.id = sm.user_id
            JOIN roles r ON r.id = sm.role_id AND r.store_id = sm.store_id
            LEFT JOIN staff_broadcast_deliveries d
              ON d.broadcast_id = ? AND d.employee_user_id = u.id
            WHERE sm.store_id = ? AND sm.user_id IN (${placeholders})
            ORDER BY u.display_name COLLATE NOCASE`,
          )
          .bind(broadcastId, storeId, ...targetUserIds)
          .all<RawRecipientRow>();
        recipientRows = results ?? [];
      }
    }

    const recipients: StaffBroadcastRecipientDto[] = recipientRows.map((row) => {
      let deliveryStatus: 'PENDING' | 'DELIVERED' | 'RESPONDED' = 'PENDING';
      if (row.status === 'RESPONDED' || row.respondedAt !== null) {
        deliveryStatus = 'RESPONDED';
      } else if (row.deliveredAt !== null || row.status === 'DELIVERED') {
        deliveryStatus = 'DELIVERED';
      }

      return {
        userId: row.userId,
        displayName: row.displayName,
        username: row.username,
        roleName: row.roleName,
        deliveryStatus,
        deliveredAt: row.deliveredAt,
        respondedAt: row.respondedAt,
        clickedButtonId: row.clickedButtonId,
        clickedButtonLabel: row.clickedButtonLabel,
      };
    });

    const respondedCount = recipients.filter((r) => r.deliveryStatus === 'RESPONDED').length;
    const deliveredCount = recipients.filter(
      (r) => r.deliveryStatus === 'DELIVERED' || r.deliveryStatus === 'RESPONDED',
    ).length;
    const totalTargets = recipients.length;

    // Calculate button stats
    const buttonStats: ButtonStatDto[] = buttons.map((btn) => {
      const count = recipients.filter((r) => r.clickedButtonId === btn.id).length;
      const percentage = respondedCount > 0 ? Math.round((count / respondedCount) * 100) : 0;
      return {
        buttonId: btn.id,
        label: btn.label,
        count,
        percentage,
      };
    });

    return {
      id: broadcast.id,
      title: broadcast.title,
      message: broadcast.message,
      priority: broadcast.priority,
      targetType: broadcast.targetType,
      targetUserIds,
      buttons,
      status: broadcast.status,
      expiresAt: broadcast.expiresAt,
      createdAt: broadcast.createdAt,
      updatedAt: broadcast.updatedAt,
      createdByName: broadcast.createdByName,
      totalTargets,
      deliveredCount,
      respondedCount,
      recipients,
      buttonStats,
    };
  }

  async cancel(storeId: string, broadcastId: string, now: number): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE staff_broadcast_notifications
         SET status = 'CANCELLED', updated_at = ?
         WHERE store_id = ? AND id = ? AND status = 'ACTIVE'`,
      )
      .bind(now, storeId, broadcastId)
      .run();

    return (result.meta?.changes ?? 0) > 0;
  }

  async getActiveBroadcastForStaff(
    storeId: string,
    employeeUserId: string,
    now: number,
  ): Promise<PosActiveBroadcastDto | null> {
    const { results } = await this.db
      .prepare(
        `SELECT
          b.id, b.title, b.message, b.priority, b.buttons AS buttonsJson,
          b.target_type AS targetType, b.target_user_ids AS targetUserIdsJson,
          b.created_at AS createdAt
        FROM staff_broadcast_notifications b
        WHERE b.store_id = ?
          AND b.status = 'ACTIVE'
          AND (b.expires_at IS NULL OR b.expires_at > ?)
          AND NOT EXISTS (
            SELECT 1 FROM staff_broadcast_deliveries d
            WHERE d.broadcast_id = b.id
              AND d.employee_user_id = ?
              AND d.status = 'RESPONDED'
          )
        ORDER BY
          CASE b.priority WHEN 'URGENT' THEN 1 WHEN 'IMPORTANT' THEN 2 ELSE 3 END ASC,
          b.created_at DESC`,
      )
      .bind(storeId, now, employeeUserId)
      .all<{
        id: string;
        title: string;
        message: string;
        priority: 'NORMAL' | 'IMPORTANT' | 'URGENT';
        buttonsJson: string;
        targetType: 'ALL' | 'SPECIFIC';
        targetUserIdsJson: string;
        createdAt: number;
      }>();

    for (const row of results ?? []) {
      if (row.targetType === 'ALL') {
        let buttons: BroadcastButtonDto[] = [];
        try {
          buttons = JSON.parse(row.buttonsJson);
        } catch {
          buttons = [];
        }
        return {
          id: row.id,
          title: row.title,
          message: row.message,
          priority: row.priority,
          buttons,
          createdAt: row.createdAt,
        };
      }

      let targetUserIds: string[] = [];
      try {
        targetUserIds = JSON.parse(row.targetUserIdsJson);
      } catch {
        targetUserIds = [];
      }

      if (targetUserIds.includes(employeeUserId)) {
        let buttons: BroadcastButtonDto[] = [];
        try {
          buttons = JSON.parse(row.buttonsJson);
        } catch {
          buttons = [];
        }
        return {
          id: row.id,
          title: row.title,
          message: row.message,
          priority: row.priority,
          buttons,
          createdAt: row.createdAt,
        };
      }
    }

    return null;
  }

  async markDelivered(
    storeId: string,
    broadcastId: string,
    employeeUserId: string,
    now: number,
  ): Promise<void> {
    const id = `sbd_${crypto.randomUUID()}`;
    await this.db
      .prepare(
        `INSERT INTO staff_broadcast_deliveries (
          id, store_id, broadcast_id, employee_user_id, status, delivered_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'DELIVERED', ?, ?, ?)
        ON CONFLICT(broadcast_id, employee_user_id) DO NOTHING`,
      )
      .bind(id, storeId, broadcastId, employeeUserId, now, now, now)
      .run();
  }

  async markResponded(
    storeId: string,
    broadcastId: string,
    employeeUserId: string,
    buttonId: string,
    buttonLabel: string,
    now: number,
  ): Promise<void> {
    const id = `sbd_${crypto.randomUUID()}`;
    await this.db
      .prepare(
        `INSERT INTO staff_broadcast_deliveries (
          id, store_id, broadcast_id, employee_user_id, status, delivered_at, responded_at,
          clicked_button_id, clicked_button_label, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'RESPONDED', ?, ?, ?, ?, ?, ?)
        ON CONFLICT(broadcast_id, employee_user_id) DO UPDATE SET
          status = 'RESPONDED',
          responded_at = excluded.responded_at,
          clicked_button_id = excluded.clicked_button_id,
          clicked_button_label = excluded.clicked_button_label,
          updated_at = excluded.updated_at`,
      )
      .bind(
        id,
        storeId,
        broadcastId,
        employeeUserId,
        now,
        now,
        buttonId,
        buttonLabel,
        now,
        now,
      )
      .run();
  }
}
