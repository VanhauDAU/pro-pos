import { Hono } from 'hono';

import {
  createStaffBroadcastSchema,
  updateStoreBroadcastSettingsSchema,
} from '@contracts/staff-broadcast';
import { AppError } from '@server/lib/app-error';
import { success } from '@server/lib/response';
import { parseJson } from '@server/lib/validation';
import { requireActor, requirePermission } from '@server/middleware/authorization';
import { PushNotificationService } from '@server/services/push-notification-service';
import { StaffBroadcastRepository } from '@server/repositories/staff-broadcast-repository';
import { StaffRepository } from '@server/repositories/staff-repository';
import type { AppEnv } from '@server/types';

const ownerBroadcastRoutes = new Hono<AppEnv>();

ownerBroadcastRoutes.use('*', requireActor('OWNER'));
ownerBroadcastRoutes.use('*', requirePermission('staff.manage'));

ownerBroadcastRoutes.get('/', async (c) => {
  const storeId = c.get('actor').storeId!;
  const repo = new StaffBroadcastRepository(c.env.DB);
  const items = await repo.list(storeId);
  return success(c, items);
});

ownerBroadcastRoutes.get('/recipients', async (c) => {
  const storeId = c.get('actor').storeId!;
  const staffRepo = new StaffRepository(c.env.DB);
  const { results } = await staffRepo.listEmployees(storeId);
  const activeStaff = (results ?? [])
    .filter((emp) => emp.status === 'ACTIVE')
    .map((emp) => ({
      id: emp.id,
      displayName: emp.displayName,
      username: emp.username,
      roleName: emp.roleName,
      roleId: emp.roleId,
    }));
  return success(c, activeStaff);
});

ownerBroadcastRoutes.get('/roles', async (c) => {
  const storeId = c.get('actor').storeId!;
  const staffRepo = new StaffRepository(c.env.DB);
  const { results } = await staffRepo.listEmployees(storeId);
  const activeStaff = (results ?? []).filter((emp) => emp.status === 'ACTIVE');
  const roleMap = new Map<string, number>();
  for (const emp of activeStaff) {
    if (emp.roleName) {
      roleMap.set(emp.roleName, (roleMap.get(emp.roleName) ?? 0) + 1);
    }
  }
  const roles = Array.from(roleMap.entries()).map(([roleName, count]) => ({
    roleName,
    count,
  }));
  return success(c, roles);
});

ownerBroadcastRoutes.get('/settings', async (c) => {
  const storeId = c.get('actor').storeId!;
  const repo = new StaffBroadcastRepository(c.env.DB);
  const settings = await repo.getStoreSettings(storeId);
  return success(c, settings);
});

ownerBroadcastRoutes.put('/settings', async (c) => {
  const storeId = c.get('actor').storeId!;
  const body = await parseJson(c.req.raw, updateStoreBroadcastSettingsSchema);

  const repo = new StaffBroadcastRepository(c.env.DB);
  const current = await repo.getStoreSettings(storeId);
  const updated = await repo.updateStoreSettings(
    storeId,
    {
      defaultPriority: body.defaultPriority ?? body.priority ?? current.defaultPriority,
      defaultDisplayMode: body.defaultDisplayMode ?? body.displayMode ?? current.defaultDisplayMode,
      defaultSoundMode: body.defaultSoundMode ?? body.soundMode ?? current.defaultSoundMode,
      defaultEnableVibration:
        body.defaultEnableVibration ?? body.enableVibration ?? current.defaultEnableVibration,
      defaultSendPush: body.defaultSendPush ?? body.sendPush ?? current.defaultSendPush,
      defaultAutoDismissSeconds:
        body.defaultAutoDismissSeconds !== undefined
          ? body.defaultAutoDismissSeconds
          : body.autoDismissSeconds !== undefined
            ? body.autoDismissSeconds
            : current.defaultAutoDismissSeconds,
    },
    Date.now(),
  );
  return success(c, updated);
});

ownerBroadcastRoutes.post('/', async (c) => {
  const storeId = c.get('actor').storeId!;
  const actorId = c.get('actor').id;
  const body = await parseJson(c.req.raw, createStaffBroadcastSchema);
  const repo = new StaffBroadcastRepository(c.env.DB);
  const now = Date.now();

  const id = await repo.create(storeId, actorId, body, now);

  if (c.env.STORE_REALTIME) {
    const promise = c.env.STORE_REALTIME.getByName(storeId)
      .broadcastStaffNotification(storeId, id, 'CREATED')
      .catch((err: unknown) => {
        console.warn('Failed to send realtime staff broadcast', err);
      });
    if (c.executionCtx?.waitUntil) {
      c.executionCtx.waitUntil(promise);
    } else {
      await promise;
    }
  }

  const pushService = new PushNotificationService(c.env);
  if (body.sendPush !== false && pushService.isConfigured()) {
    const priorityPrefix =
      body.priority === 'URGENT'
        ? '🚨 [Khẩn cấp] '
        : body.priority === 'IMPORTANT'
          ? '⚠️ [Quan trọng] '
          : '📢 ';

    const soundType =
      body.soundMode === 'SILENT'
        ? undefined
        : body.soundMode === 'ALARM'
          ? 'CALL_STAFF'
          : body.soundMode === 'CHIME'
            ? 'NOTIFICATION_CHIME'
            : body.priority === 'URGENT'
              ? 'CALL_STAFF'
              : 'NOTIFICATION_CHIME';

    const pushPromise = (async () => {
      try {
        if (body.targetType === 'SPECIFIC' && body.targetUserIds && body.targetUserIds.length > 0) {
          await Promise.all(
            body.targetUserIds.map((userId) =>
              pushService.sendStoreNotification({
                storeId,
                kind: 'STAFF_BROADCAST',
                ...(soundType ? { soundType } : {}),
                title: `${priorityPrefix}${body.title}`,
                body: body.message,
                url: '/pos',
                tag: `staff-broadcast-${id}`,
                timestamp: now,
                actionTitle: 'Xem thông báo',
                targetUserId: userId,
              }),
            ),
          );
        } else if (body.targetType === 'ROLE' && body.targetRoles && body.targetRoles.length > 0) {
          const staffRepo = new StaffRepository(c.env.DB);
          const { results: employees } = await staffRepo.listEmployees(storeId);
          const targetStaff = (employees ?? []).filter(
            (e) => e.status === 'ACTIVE' && body.targetRoles.includes(e.roleName),
          );
          await Promise.all(
            targetStaff.map((emp) =>
              pushService.sendStoreNotification({
                storeId,
                kind: 'STAFF_BROADCAST',
                ...(soundType ? { soundType } : {}),
                title: `${priorityPrefix}${body.title}`,
                body: body.message,
                url: '/pos',
                tag: `staff-broadcast-${id}`,
                timestamp: now,
                actionTitle: 'Xem thông báo',
                targetUserId: emp.id,
              }),
            ),
          );
        } else {
          await pushService.sendStoreNotification({
            storeId,
            kind: 'STAFF_BROADCAST',
            ...(soundType ? { soundType } : {}),
            title: `${priorityPrefix}${body.title}`,
            body: body.message,
            url: '/pos',
            tag: `staff-broadcast-${id}`,
            timestamp: now,
            actionTitle: 'Xem thông báo',
          });
        }
      } catch (err) {
        console.warn('Failed to send push notification for staff broadcast', err);
      }
    })();
    if (c.executionCtx?.waitUntil) {
      c.executionCtx.waitUntil(pushPromise);
    } else {
      await pushPromise;
    }
  }

  return success(c, { id, created: true });
});

ownerBroadcastRoutes.get('/:id', async (c) => {
  const storeId = c.get('actor').storeId!;
  const broadcastId = c.req.param('id');
  const repo = new StaffBroadcastRepository(c.env.DB);
  const detail = await repo.getDetail(storeId, broadcastId);

  if (!detail) {
    throw new AppError('BROADCAST_NOT_FOUND', 'Không tìm thấy thông báo', 404);
  }

  return success(c, detail);
});

ownerBroadcastRoutes.post('/:id/cancel', async (c) => {
  const storeId = c.get('actor').storeId!;
  const broadcastId = c.req.param('id');
  const repo = new StaffBroadcastRepository(c.env.DB);
  const cancelled = await repo.cancel(storeId, broadcastId, Date.now());

  if (!cancelled) {
    throw new AppError('BROADCAST_NOT_FOUND', 'Không tìm thấy thông báo đang hoạt động', 404);
  }

  if (c.env.STORE_REALTIME) {
    const promise = c.env.STORE_REALTIME.getByName(storeId)
      .broadcastStaffNotification(storeId, broadcastId, 'CANCELLED')
      .catch((err: unknown) => {
        console.warn('Failed to send realtime staff broadcast cancel', err);
      });
    if (c.executionCtx?.waitUntil) {
      c.executionCtx.waitUntil(promise);
    } else {
      await promise;
    }
  }

  return success(c, { cancelled: true });
});

ownerBroadcastRoutes.delete('/:id', async (c) => {
  const storeId = c.get('actor').storeId!;
  const broadcastId = c.req.param('id');
  const repo = new StaffBroadcastRepository(c.env.DB);
  const deleted = await repo.delete(storeId, broadcastId);

  if (!deleted) {
    throw new AppError('BROADCAST_NOT_FOUND', 'Không tìm thấy thông báo', 404);
  }

  if (c.env.STORE_REALTIME) {
    const promise = c.env.STORE_REALTIME.getByName(storeId)
      .broadcastStaffNotification(storeId, broadcastId, 'DELETED')
      .catch((err: unknown) => {
        console.warn('Failed to send realtime staff broadcast delete', err);
      });
    if (c.executionCtx?.waitUntil) {
      c.executionCtx.waitUntil(promise);
    } else {
      await promise;
    }
  }

  return success(c, { deleted: true });
});

export { ownerBroadcastRoutes };
