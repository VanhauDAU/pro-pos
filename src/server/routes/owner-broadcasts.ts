import { Hono } from 'hono';

import { createStaffBroadcastSchema } from '@contracts/staff-broadcast';
import { AppError } from '@server/lib/app-error';
import { success } from '@server/lib/response';
import { parseJson } from '@server/lib/validation';
import { requireActor, requirePermission } from '@server/middleware/authorization';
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
    }));
  return success(c, activeStaff);
});

ownerBroadcastRoutes.post('/', async (c) => {
  const storeId = c.get('actor').storeId!;
  const actorId = c.get('actor').id;
  const body = await parseJson(c.req.raw, createStaffBroadcastSchema);
  const repo = new StaffBroadcastRepository(c.env.DB);
  const now = Date.now();

  const id = await repo.create(storeId, actorId, body, now);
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

  return success(c, { cancelled: true });
});

export { ownerBroadcastRoutes };
