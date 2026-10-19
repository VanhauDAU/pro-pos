import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';

import { PlatformRepository } from '@server/repositories/platform-repository';
import { PlatformService } from '@server/services/platform-service';
import { StaffService } from '@server/services/staff-service';
import { StaffBroadcastRepository } from '@server/repositories/staff-broadcast-repository';

describe('Staff Broadcast Repository & Workflow', () => {
  let storeId: string;
  let ownerUserId: string;
  let employee1Id: string;
  let employee2Id: string;
  let repository: StaffBroadcastRepository;

  beforeAll(async () => {
    repository = new StaffBroadcastRepository(env.DB);
    const platform = new PlatformService(env);

    if (!(await new PlatformRepository(env.DB).hasSuperAdmin())) {
      await platform.bootstrap({
        bootstrapSecret: env.SYSTEM_BOOTSTRAP_SECRET!,
        email: 'system.broadcast@example.com',
        displayName: 'System Broadcast Admin',
        password: 'AdminPassword123!',
      });
    }

    const createdStore = await platform.createStore({
      name: 'Broadcast Test Store',
      ownerDisplayName: 'Broadcast Owner',
      ownerEmail: 'broadcast.owner@example.com',
      ownerUsername: 'broadcast.owner',
      ownerPassword: 'OwnerPassword123!',
    });
    storeId = createdStore.storeId;
    ownerUserId = createdStore.ownerUserId;

    const staffService = new StaffService(env);
    const emp1 = await staffService.createEmployee({
      storeId,
      displayName: 'Nguyễn Văn An',
      username: 'nv.an',
      pin: '1234',
      permissionKeys: ['order.create'],
    });
    employee1Id = emp1.userId;

    const emp2 = await staffService.createEmployee({
      storeId,
      displayName: 'Trần Thị Bình',
      username: 'nv.binh',
      pin: '5678',
      permissionKeys: ['order.create'],
    });
    employee2Id = emp2.userId;
  });

  it('creates broadcast, tracks delivery and interactive button responses', async () => {
    const now = Date.now();

    // 1. Owner creates a broadcast targeted to ALL
    const broadcastId = await repository.create(
      storeId,
      ownerUserId,
      {
        title: 'Thông báo họp ca sáng',
        message: 'Toàn bộ nhân viên có mặt lúc 8h sáng.',
        priority: 'IMPORTANT',
        targetType: 'ALL',
        targetUserIds: [],
        buttons: [
          { id: 'btn_agree', label: 'Tôi đồng ý', style: 'primary', action: 'DISMISS' },
          { id: 'btn_busy', label: 'Bận việc riêng', style: 'danger', action: 'DISMISS' },
        ],
      },
      now,
    );

    expect(broadcastId).toBeTruthy();

    // 2. Both employees should see this active broadcast
    const activeForEmp1 = await repository.getActiveBroadcastForStaff(storeId, employee1Id, now);
    expect(activeForEmp1).not.toBeNull();
    expect(activeForEmp1?.title).toBe('Thông báo họp ca sáng');
    expect(activeForEmp1?.buttons).toHaveLength(2);

    const activeForEmp2 = await repository.getActiveBroadcastForStaff(storeId, employee2Id, now);
    expect(activeForEmp2).not.toBeNull();

    // 3. Emp 1 opens POS -> mark delivered
    await repository.markDelivered(storeId, broadcastId, employee1Id, now + 1000);

    // Verify detail reflects emp1 is DELIVERED, emp2 is PENDING
    let detail = await repository.getDetail(storeId, broadcastId);
    expect(detail).not.toBeNull();
    expect(detail?.deliveredCount).toBe(1);
    expect(detail?.respondedCount).toBe(0);

    const emp1Row = detail?.recipients.find((r) => r.userId === employee1Id);
    const emp2Row = detail?.recipients.find((r) => r.userId === employee2Id);
    expect(emp1Row?.deliveryStatus).toBe('DELIVERED');
    expect(emp1Row?.deliveredAt).toBe(now + 1000);
    expect(emp2Row?.deliveryStatus).toBe('PENDING');

    // 4. Emp 1 clicks button 'Tôi đồng ý'
    await repository.markResponded(
      storeId,
      broadcastId,
      employee1Id,
      'btn_agree',
      'Tôi đồng ý',
      now + 2000,
    );

    // 5. Emp 1 should no longer see the popup when opening POS
    const activeForEmp1AfterResponse = await repository.getActiveBroadcastForStaff(
      storeId,
      employee1Id,
      now + 3000,
    );
    expect(activeForEmp1AfterResponse).toBeNull();

    // Emp 2 should still see it
    const activeForEmp2Still = await repository.getActiveBroadcastForStaff(
      storeId,
      employee2Id,
      now + 3000,
    );
    expect(activeForEmp2Still).not.toBeNull();

    // 6. Check detail stats: emp1 has clicked 'Tôi đồng ý'
    detail = await repository.getDetail(storeId, broadcastId);
    expect(detail?.respondedCount).toBe(1);

    const emp1After = detail?.recipients.find((r) => r.userId === employee1Id);
    expect(emp1After?.deliveryStatus).toBe('RESPONDED');
    expect(emp1After?.clickedButtonId).toBe('btn_agree');
    expect(emp1After?.clickedButtonLabel).toBe('Tôi đồng ý');
    expect(emp1After?.respondedAt).toBe(now + 2000);

    const agreeStat = detail?.buttonStats.find((b) => b.buttonId === 'btn_agree');
    expect(agreeStat?.count).toBe(1);
    expect(agreeStat?.percentage).toBe(100);

    // 7. Emp 2 responds 'Bận việc riêng'
    await repository.markResponded(
      storeId,
      broadcastId,
      employee2Id,
      'btn_busy',
      'Bận việc riêng',
      now + 4000,
    );

    detail = await repository.getDetail(storeId, broadcastId);
    expect(detail?.respondedCount).toBe(2);
    const emp2After = detail?.recipients.find((r) => r.userId === employee2Id);
    expect(emp2After?.deliveryStatus).toBe('RESPONDED');
    expect(emp2After?.clickedButtonId).toBe('btn_busy');
    expect(emp2After?.clickedButtonLabel).toBe('Bận việc riêng');
  });

  it('supports targeting specific employees only', async () => {
    const now = Date.now();

    // Create broadcast for employee1 only
    const broadcastId = await repository.create(
      storeId,
      ownerUserId,
      {
        title: 'Thông báo riêng cho An',
        message: 'Kiểm tra hàng tồn kho cuối tuần.',
        priority: 'NORMAL',
        targetType: 'SPECIFIC',
        targetUserIds: [employee1Id],
        buttons: [{ id: 'ack', label: 'Đã nhận việc', style: 'primary', action: 'DISMISS' }],
      },
      now,
    );

    // Emp 1 gets it
    const active1 = await repository.getActiveBroadcastForStaff(storeId, employee1Id, now);
    expect(active1).not.toBeNull();
    expect(active1?.id).toBe(broadcastId);

    // Emp 2 does NOT get it
    const active2 = await repository.getActiveBroadcastForStaff(storeId, employee2Id, now);
    expect(active2).toBeNull();

    // Check recipients in detail
    const detail = await repository.getDetail(storeId, broadcastId);
    expect(detail?.recipients).toHaveLength(1);
    expect(detail?.recipients[0]?.userId).toBe(employee1Id);
  });

  it('cancelling a broadcast deactivates it immediately', async () => {
    const now = Date.now();

    const broadcastId = await repository.create(
      storeId,
      ownerUserId,
      {
        title: 'Thông báo sắp hủy',
        message: 'Thử nghiệm tính năng hủy.',
        priority: 'NORMAL',
        targetType: 'ALL',
        targetUserIds: [],
        buttons: [{ id: 'ack', label: 'OK', style: 'primary', action: 'DISMISS' }],
      },
      now,
    );

    expect(await repository.getActiveBroadcastForStaff(storeId, employee1Id, now)).not.toBeNull();

    const cancelled = await repository.cancel(storeId, broadcastId, now + 100);
    expect(cancelled).toBe(true);

    // No longer active for staff (the cancelled one is not returned)
    const activeAfter = await repository.getActiveBroadcastForStaff(storeId, employee1Id, now + 200);
    expect(activeAfter?.id).not.toBe(broadcastId);
  });
});
