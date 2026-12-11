import type {
  BroadcastButtonDto,
  BroadcastDisplayMode,
  BroadcastPriority,
  BroadcastSoundMode,
  BroadcastTargetType,
  ButtonStatDto,
  CreateStaffBroadcastInput,
  PosActiveBroadcastDto,
  StaffBroadcastDetailDto,
  StaffBroadcastRecipientDto,
  StaffBroadcastSummaryDto,
  StoreBroadcastSettingsDto,
  UpdateStoreBroadcastSettingsInput,
} from '@contracts/staff-broadcast';

interface RawBroadcastRow {
  id: string;
  title: string;
  message: string;
  priority: BroadcastPriority;
  displayMode: BroadcastDisplayMode;
  soundMode: BroadcastSoundMode;
  enableVibration: number;
  sendPush: number;
  targetType: BroadcastTargetType;
  targetRolesJson: string;
  targetUserIdsJson: string;
  buttonsJson: string;
  status: 'ACTIVE' | 'CANCELLED' | 'EXPIRED';
  expiresAt: number | null;
  autoDismissSeconds: number | null;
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
    const targetRolesJson = JSON.stringify(input.targetRoles ?? []);
    const targetUserIdsJson = JSON.stringify(input.targetUserIds ?? []);
    const buttonsJson = JSON.stringify(input.buttons ?? []);

    await this.db
      .prepare(
        `INSERT INTO staff_broadcast_notifications (
          id, store_id, created_by_user_id, title, message, priority,
          display_mode, sound_mode, enable_vibration, send_push,
          target_type, target_roles, target_user_ids, buttons, status,
          expires_at, auto_dismiss_seconds, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?)`,
      )
      .bind(
        id,
        storeId,
        createdByUserId,
        input.title,
        input.message,
        input.priority ?? 'NORMAL',
        input.displayMode ?? 'MODAL_AND_TOAST',
        input.soundMode ?? 'DEFAULT',
        input.enableVibration === false ? 0 : 1,
        input.sendPush === false ? 0 : 1,
        input.targetType ?? 'ALL',
        targetRolesJson,
        targetUserIdsJson,
        buttonsJson,
        input.expiresAt ?? null,
        input.autoDismissSeconds ?? null,
        now,
        now,
      )
      .run();

    return id;
  }

  async list(storeId: string): Promise<StaffBroadcastSummaryDto[]> {
    // 1. Get active store staff
    const activeStaffResult = await this.db
      .prepare(
        `SELECT sm.user_id AS userId, r.name AS roleName
         FROM store_memberships sm
         JOIN roles r ON r.id = sm.role_id AND r.store_id = sm.store_id
         WHERE sm.store_id = ? AND sm.status = 'ACTIVE' AND sm.deleted_at IS NULL AND r.code <> 'OWNER'`,
      )
      .bind(storeId)
      .all<{ userId: string; roleName: string }>();

    const activeStaff = activeStaffResult.results ?? [];
    const totalStoreStaff = activeStaff.length;

    // 2. Query broadcasts
    const { results } = await this.db
      .prepare(
        `SELECT
          b.id, b.title, b.message, b.priority,
          COALESCE(b.display_mode, 'MODAL_AND_TOAST') AS displayMode,
          COALESCE(b.sound_mode, 'DEFAULT') AS soundMode,
          COALESCE(b.enable_vibration, 1) AS enableVibration,
          COALESCE(b.send_push, 1) AS sendPush,
          b.target_type AS targetType,
          COALESCE(b.target_roles, '[]') AS targetRolesJson,
          b.target_user_ids AS targetUserIdsJson,
          b.buttons AS buttonsJson,
          b.status, b.expires_at AS expiresAt,
          b.auto_dismiss_seconds AS autoDismissSeconds,
          b.created_at AS createdAt,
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
      let targetRoles: string[] = [];
      try {
        targetRoles = JSON.parse(row.targetRolesJson);
      } catch {
        targetRoles = [];
      }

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

      let totalTargets = totalStoreStaff;
      if (row.targetType === 'SPECIFIC') {
        totalTargets = targetUserIds.length;
      } else if (row.targetType === 'ROLE') {
        totalTargets = activeStaff.filter((s) => targetRoles.includes(s.roleName)).length;
      }

      return {
        id: row.id,
        title: row.title,
        message: row.message,
        priority: row.priority,
        displayMode: row.displayMode ?? 'MODAL_AND_TOAST',
        soundMode: row.soundMode ?? 'DEFAULT',
        enableVibration: row.enableVibration === undefined ? true : Boolean(row.enableVibration),
        sendPush: row.sendPush === undefined ? true : Boolean(row.sendPush),
        targetType: row.targetType,
        targetRoles,
        targetUserIds,
        buttons,
        status: row.status,
        expiresAt: row.expiresAt,
        autoDismissSeconds: row.autoDismissSeconds,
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
          b.id, b.title, b.message, b.priority,
          COALESCE(b.display_mode, 'MODAL_AND_TOAST') AS displayMode,
          COALESCE(b.sound_mode, 'DEFAULT') AS soundMode,
          COALESCE(b.enable_vibration, 1) AS enableVibration,
          COALESCE(b.send_push, 1) AS sendPush,
          b.target_type AS targetType,
          COALESCE(b.target_roles, '[]') AS targetRolesJson,
          b.target_user_ids AS targetUserIdsJson,
          b.buttons AS buttonsJson,
          b.status, b.expires_at AS expiresAt,
          b.auto_dismiss_seconds AS autoDismissSeconds,
          b.created_at AS createdAt,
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

    let targetRoles: string[] = [];
    try {
      targetRoles = JSON.parse(broadcast.targetRolesJson);
    } catch {
      targetRoles = [];
    }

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
    } else if (broadcast.targetType === 'ROLE') {
      if (targetRoles.length === 0) {
        recipientRows = [];
      } else {
        const placeholders = targetRoles.map(() => '?').join(', ');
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
              AND r.name IN (${placeholders})
            ORDER BY u.display_name COLLATE NOCASE`,
          )
          .bind(broadcastId, storeId, ...targetRoles)
          .all<RawRecipientRow>();
        recipientRows = results ?? [];
      }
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
      displayMode: broadcast.displayMode ?? 'MODAL_AND_TOAST',
      soundMode: broadcast.soundMode ?? 'DEFAULT',
      enableVibration:
        broadcast.enableVibration === undefined ? true : Boolean(broadcast.enableVibration),
      sendPush: broadcast.sendPush === undefined ? true : Boolean(broadcast.sendPush),
      targetType: broadcast.targetType,
      targetRoles,
      targetUserIds,
      buttons,
      status: broadcast.status,
      expiresAt: broadcast.expiresAt,
      autoDismissSeconds: broadcast.autoDismissSeconds,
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

  async delete(storeId: string, broadcastId: string): Promise<boolean> {
    const results = await this.db.batch([
      this.db
        .prepare(
          `DELETE FROM staff_broadcast_deliveries
           WHERE store_id = ? AND broadcast_id = ?`,
        )
        .bind(storeId, broadcastId),
      this.db
        .prepare(
          `DELETE FROM staff_broadcast_notifications
           WHERE store_id = ? AND id = ?`,
        )
        .bind(storeId, broadcastId),
    ]);

    const deleteBroadcastResult = results[1];
    return (deleteBroadcastResult?.meta?.changes ?? 0) > 0;
  }

  async getActiveBroadcastForStaff(
    storeId: string,
    employeeUserId: string,
    now: number,
  ): Promise<PosActiveBroadcastDto | null> {
    const { results } = await this.db
      .prepare(
        `SELECT
          b.id, b.title, b.message, b.priority,
          COALESCE(b.display_mode, 'MODAL_AND_TOAST') AS displayMode,
          COALESCE(b.sound_mode, 'DEFAULT') AS soundMode,
          COALESCE(b.enable_vibration, 1) AS enableVibration,
          b.auto_dismiss_seconds AS autoDismissSeconds,
          b.buttons AS buttonsJson,
          b.target_type AS targetType,
          COALESCE(b.target_roles, '[]') AS targetRolesJson,
          b.target_user_ids AS targetUserIdsJson,
          b.created_at AS createdAt,
          emp_r.name AS employeeRoleName
        FROM staff_broadcast_notifications b
        LEFT JOIN store_memberships emp_sm
          ON emp_sm.store_id = b.store_id AND emp_sm.user_id = ? AND emp_sm.status = 'ACTIVE'
        LEFT JOIN roles emp_r
          ON emp_r.id = emp_sm.role_id AND emp_r.store_id = b.store_id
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
      .bind(employeeUserId, storeId, now, employeeUserId)
      .all<{
        id: string;
        title: string;
        message: string;
        priority: BroadcastPriority;
        displayMode: BroadcastDisplayMode;
        soundMode: BroadcastSoundMode;
        enableVibration: number;
        autoDismissSeconds: number | null;
        buttonsJson: string;
        targetType: BroadcastTargetType;
        targetRolesJson: string;
        targetUserIdsJson: string;
        createdAt: number;
        employeeRoleName: string | null;
      }>();

    for (const row of results ?? []) {
      let buttons: BroadcastButtonDto[] = [];
      try {
        buttons = JSON.parse(row.buttonsJson);
      } catch {
        buttons = [];
      }

      const baseDto: PosActiveBroadcastDto = {
        id: row.id,
        title: row.title,
        message: row.message,
        priority: row.priority,
        displayMode: row.displayMode ?? 'MODAL_AND_TOAST',
        soundMode: row.soundMode ?? 'DEFAULT',
        enableVibration: row.enableVibration === undefined ? true : Boolean(row.enableVibration),
        autoDismissSeconds: row.autoDismissSeconds ?? null,
        buttons,
        createdAt: row.createdAt,
      };

      if (row.targetType === 'ALL') {
        return baseDto;
      }

      if (row.targetType === 'ROLE') {
        let targetRoles: string[] = [];
        try {
          targetRoles = JSON.parse(row.targetRolesJson);
        } catch {
          targetRoles = [];
        }
        if (row.employeeRoleName && targetRoles.includes(row.employeeRoleName)) {
          return baseDto;
        }
      }

      if (row.targetType === 'SPECIFIC') {
        let targetUserIds: string[] = [];
        try {
          targetUserIds = JSON.parse(row.targetUserIdsJson);
        } catch {
          targetUserIds = [];
        }
        if (targetUserIds.includes(employeeUserId)) {
          return baseDto;
        }
      }
    }

    return null;
  }

  async getStoreSettings(storeId: string): Promise<StoreBroadcastSettingsDto> {
    const row = await this.db
      .prepare(
        `SELECT
          default_priority AS defaultPriority,
          default_display_mode AS defaultDisplayMode,
          default_sound_mode AS defaultSoundMode,
          default_enable_vibration AS defaultEnableVibration,
          default_send_push AS defaultSendPush,
          default_auto_dismiss_seconds AS defaultAutoDismissSeconds
        FROM store_broadcast_settings
        WHERE store_id = ?
        LIMIT 1`,
      )
      .bind(storeId)
      .first<{
        defaultPriority: BroadcastPriority;
        defaultDisplayMode: BroadcastDisplayMode;
        defaultSoundMode: BroadcastSoundMode;
        defaultEnableVibration: number;
        defaultSendPush: number;
        defaultAutoDismissSeconds: number | null;
      }>();

    if (!row) {
      return {
        defaultPriority: 'NORMAL',
        defaultDisplayMode: 'MODAL_AND_TOAST',
        defaultSoundMode: 'DEFAULT',
        defaultEnableVibration: true,
        defaultSendPush: true,
        defaultAutoDismissSeconds: null,
      };
    }

    return {
      defaultPriority: row.defaultPriority,
      defaultDisplayMode: row.defaultDisplayMode,
      defaultSoundMode: row.defaultSoundMode,
      defaultEnableVibration: Boolean(row.defaultEnableVibration),
      defaultSendPush: Boolean(row.defaultSendPush),
      defaultAutoDismissSeconds: row.defaultAutoDismissSeconds,
    };
  }

  async updateStoreSettings(
    storeId: string,
    settings: UpdateStoreBroadcastSettingsInput,
    now: number,
  ): Promise<StoreBroadcastSettingsDto> {
    await this.db
      .prepare(
        `INSERT INTO store_broadcast_settings (
          store_id, default_priority, default_display_mode, default_sound_mode,
          default_enable_vibration, default_send_push, default_auto_dismiss_seconds, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(store_id) DO UPDATE SET
          default_priority = excluded.default_priority,
          default_display_mode = excluded.default_display_mode,
          default_sound_mode = excluded.default_sound_mode,
          default_enable_vibration = excluded.default_enable_vibration,
          default_send_push = excluded.default_send_push,
          default_auto_dismiss_seconds = excluded.default_auto_dismiss_seconds,
          updated_at = excluded.updated_at`,
      )
      .bind(
        storeId,
        settings.defaultPriority,
        settings.defaultDisplayMode,
        settings.defaultSoundMode,
        settings.defaultEnableVibration ? 1 : 0,
        settings.defaultSendPush ? 1 : 0,
        settings.defaultAutoDismissSeconds ?? null,
        now,
      )
      .run();

    return this.getStoreSettings(storeId);
  }

  async markDelivered(
    storeId: string,
    broadcastId: string,
    employeeUserId: string,
    now: number,
  ): Promise<void> {
    const exists = await this.db
      .prepare('SELECT 1 FROM staff_broadcast_notifications WHERE store_id = ? AND id = ?')
      .bind(storeId, broadcastId)
      .first();
    if (!exists) return;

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
    const exists = await this.db
      .prepare('SELECT 1 FROM staff_broadcast_notifications WHERE store_id = ? AND id = ?')
      .bind(storeId, broadcastId)
      .first();
    if (!exists) return;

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
      .bind(id, storeId, broadcastId, employeeUserId, now, now, buttonId, buttonLabel, now, now)
      .run();
  }
}
