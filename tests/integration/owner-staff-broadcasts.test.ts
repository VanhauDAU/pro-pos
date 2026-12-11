import { env } from 'cloudflare:workers';
import { SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';

import { hashExchangeCode, randomOpaqueToken } from '@server/lib/crypto';
import { AccessAuthRepository } from '@server/repositories/access-auth-repository';
import { AccessAuthService } from '@server/services/access-auth-service';
import { AuthService } from '@server/services/auth-service';
import { PlatformRepository } from '@server/repositories/platform-repository';
import { PlatformService } from '@server/services/platform-service';
import { StaffService } from '@server/services/staff-service';
import { StaffBroadcastRepository } from '@server/repositories/staff-broadcast-repository';
import { StaffRepository } from '@server/repositories/staff-repository';
import type { StoreBroadcastSettingsDto } from '@contracts/staff-broadcast';

const ORIGIN = 'https://pro-pos.test';
const OWNER_EMAIL = 'broadcast.owner@example.com';

function cookieValue(response: Response, name: string) {
  const header = response.headers.get('Set-Cookie') ?? '';
  const match = header.match(new RegExp(`(?:^|,\\s*)${name}=([^;]+)`));
  return match ? `${name}=${match[1]}` : null;
}

async function jsonData<T>(response: Response) {
  const payload = (await response.json()) as { data: T };
  return payload.data;
}

async function authorizeBridge(requestId: string, email: string) {
  const code = randomOpaqueToken();
  const result = await new AccessAuthRepository(env.DB).authorizeRequest({
    id: requestId,
    email,
    subject: `access-${email}`,
    codeHash: await hashExchangeCode(code),
    now: Date.now(),
  });
  expect(result.meta.changes).toBe(1);
  return code;
}

async function completeAccess(
  purpose: 'OWNER_LOGIN' | 'PLATFORM_LOGIN' | 'DEVICE_ACTIVATION',
  email = OWNER_EMAIL,
) {
  const start = await SELF.fetch(`${ORIGIN}/api/v1/auth/access/start`, {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ purpose }),
  });
  expect(start.status).toBe(200);
  const accessCookie = cookieValue(start, '__Host-propos-access')!;
  const rawState = accessCookie.slice(accessCookie.indexOf('=') + 1);
  const startData = await jsonData<{ loginUrl: string }>(start);
  const requestId = new URL(startData.loginUrl).searchParams.get('request');
  expect(requestId).toBeTruthy();
  const service = new AccessAuthService(env);
  const rawCode = await authorizeBridge(requestId!, email);
  return service.exchange({ rawState, rawCode });
}

describe('Staff Broadcast Repository & Workflow', () => {
  let storeId: string;
  let ownerUserId: string;
  let employee1Id: string;
  let employee2Id: string;
  let repository: StaffBroadcastRepository;
  let ownerCookie: string;
  let ownerCsrfToken: string;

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
      ownerEmail: OWNER_EMAIL,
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

    // Login as Owner
    const ownerAuth = await completeAccess('OWNER_LOGIN', OWNER_EMAIL);
    if (ownerAuth.purpose !== 'OWNER_LOGIN') throw new Error('Expected owner session');
    ownerCookie = `__Host-propos-session=${ownerAuth.rawSession}`;
    const ownerContext = await new AuthService(env).context(ownerAuth.rawSession);
    ownerCsrfToken = ownerContext.csrfToken!;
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
    const activeAfter = await repository.getActiveBroadcastForStaff(
      storeId,
      employee1Id,
      now + 200,
    );
    expect(activeAfter?.id).not.toBe(broadcastId);
  });

  it('deleting a broadcast removes it and its deliveries completely', async () => {
    const now = Date.now();

    const broadcastId = await repository.create(
      storeId,
      ownerUserId,
      {
        title: 'Thông báo cần xóa',
        message: 'Thử nghiệm tính năng xóa hẳn.',
        priority: 'URGENT',
        targetType: 'ALL',
        targetUserIds: [],
        buttons: [{ id: 'ack', label: 'OK', style: 'primary', action: 'DISMISS' }],
      },
      now,
    );

    // Track delivery and response
    await repository.markDelivered(storeId, broadcastId, employee1Id, now + 10);
    await repository.markResponded(storeId, broadcastId, employee1Id, 'ack', 'OK', now + 20);

    // Verify detail exists
    const beforeDelete = await repository.getDetail(storeId, broadcastId);
    expect(beforeDelete).not.toBeNull();
    expect(beforeDelete?.id).toBe(broadcastId);

    // Delete broadcast
    const deleted = await repository.delete(storeId, broadcastId);
    expect(deleted).toBe(true);

    // Verify detail is null
    const afterDelete = await repository.getDetail(storeId, broadcastId);
    expect(afterDelete).toBeNull();

    // Verify it is not in list
    const list = await repository.list(storeId);
    expect(list.some((item) => item.id === broadcastId)).toBe(false);

    // Verify staff does not receive this deleted broadcast
    const activeStaff = await repository.getActiveBroadcastForStaff(storeId, employee1Id, now + 30);
    expect(activeStaff?.id).not.toBe(broadcastId);

    // Deleting again returns false
    const deletedAgain = await repository.delete(storeId, broadcastId);
    expect(deletedAgain).toBe(false);

    // Responding or delivering to deleted broadcast does not throw
    await expect(
      repository.markDelivered(storeId, broadcastId, employee1Id, now + 40),
    ).resolves.toBeUndefined();
    await expect(
      repository.markResponded(storeId, broadcastId, employee1Id, 'ack', 'OK', now + 50),
    ).resolves.toBeUndefined();
  });

  it('creates broadcast with TOAST_ONLY display mode, custom sound, vibration, auto-dismiss, and delivers modes to active staff', async () => {
    const now = Date.now();

    const broadcastId = await repository.create(
      storeId,
      ownerUserId,
      {
        title: 'Thông báo không chặn màn hình (Chỉ Toast)',
        message: 'Bếp hết món cá hồi. Vui lòng tư vấn món khác cho khách.',
        priority: 'NORMAL',
        displayMode: 'TOAST_ONLY',
        soundMode: 'CHIME',
        enableVibration: false,
        sendPush: false,
        autoDismissSeconds: 30,
        targetType: 'ALL',
        targetUserIds: [],
        buttons: [{ id: 'ack', label: 'Đã rõ', style: 'primary', action: 'DISMISS' }],
      },
      now,
    );

    expect(broadcastId).toBeTruthy();

    // Verify detail
    const detail = await repository.getDetail(storeId, broadcastId);
    expect(detail).not.toBeNull();
    expect(detail?.displayMode).toBe('TOAST_ONLY');
    expect(detail?.soundMode).toBe('CHIME');
    expect(detail?.enableVibration).toBe(false);
    expect(detail?.sendPush).toBe(false);
    expect(detail?.autoDismissSeconds).toBe(30);

    // Verify active broadcast for staff
    const activeStaff = await repository.getActiveBroadcastForStaff(storeId, employee1Id, now + 50);
    expect(activeStaff).not.toBeNull();
    expect(activeStaff?.id).toBe(broadcastId);
    expect(activeStaff?.displayMode).toBe('TOAST_ONLY');
    expect(activeStaff?.soundMode).toBe('CHIME');
    expect(activeStaff?.enableVibration).toBe(false);
    expect(activeStaff?.autoDismissSeconds).toBe(30);

    // Staff responds
    await repository.markDelivered(storeId, broadcastId, employee1Id, now + 100);
    await repository.markResponded(storeId, broadcastId, employee1Id, 'ack', 'Đã rõ', now + 200);

    // After responding, staff should no longer see it as active
    const activeStaffAfter = await repository.getActiveBroadcastForStaff(
      storeId,
      employee1Id,
      now + 300,
    );
    expect(activeStaffAfter?.id).not.toBe(broadcastId);
  });

  it('creates broadcast targeted by ROLE and delivers only to employees with matching role', async () => {
    const now = Date.now();

    // Get employees to check their role names
    const staffRepo = new StaffRepository(env.DB);
    const { results: employees } = await staffRepo.listEmployees(storeId);
    const emp1Data = (employees ?? []).find((e) => e.id === employee1Id);
    const emp2Data = (employees ?? []).find((e) => e.id === employee2Id);
    expect(emp1Data).toBeDefined();
    expect(emp2Data).toBeDefined();

    const emp1Role = emp1Data!.roleName;

    // Create broadcast targeted ONLY to emp1's role
    const broadcastId = await repository.create(
      storeId,
      ownerUserId,
      {
        title: 'Thông báo riêng cho vai trò',
        message: 'Chỉ nhân viên có vai trò được chỉ định mới nhận thông báo này.',
        priority: 'IMPORTANT',
        displayMode: 'MODAL_AND_TOAST',
        soundMode: 'DEFAULT',
        targetType: 'ROLE',
        targetRoles: [emp1Role],
        targetUserIds: [],
        buttons: [{ id: 'ack', label: 'Xác nhận', style: 'primary', action: 'DISMISS' }],
      },
      now,
    );

    expect(broadcastId).toBeTruthy();

    // Detail targets check
    const detail = await repository.getDetail(storeId, broadcastId);
    expect(detail).not.toBeNull();
    expect(detail?.targetType).toBe('ROLE');
    expect(detail?.targetRoles).toContain(emp1Role);
    // Recipients in detail should only contain employees matching the role
    expect(detail?.recipients.some((r) => r.userId === employee1Id)).toBe(true);
    expect(detail?.recipients.some((r) => r.userId === employee2Id)).toBe(false);

    // Emp 1 (matching role) receives active broadcast
    const activeForEmp1 = await repository.getActiveBroadcastForStaff(
      storeId,
      employee1Id,
      now + 50,
    );
    expect(activeForEmp1?.id).toBe(broadcastId);

    // Emp 2 (non-matching role) does not receive active broadcast
    const activeForEmp2 = await repository.getActiveBroadcastForStaff(
      storeId,
      employee2Id,
      now + 50,
    );
    expect(activeForEmp2?.id).not.toBe(broadcastId);
  });

  it('manages store broadcast default settings (get, update, verify)', async () => {
    const now = Date.now();

    // 1. Initial default settings
    const initialSettings = await repository.getStoreSettings(storeId);
    expect(initialSettings).toEqual({
      defaultPriority: 'NORMAL',
      defaultDisplayMode: 'MODAL_AND_TOAST',
      defaultSoundMode: 'DEFAULT',
      defaultEnableVibration: true,
      defaultSendPush: true,
      defaultAutoDismissSeconds: null,
    });

    // 2. Update settings
    await repository.updateStoreSettings(
      storeId,
      {
        defaultPriority: 'URGENT',
        defaultDisplayMode: 'TOAST_ONLY',
        defaultSoundMode: 'ALARM',
        defaultEnableVibration: false,
        defaultSendPush: false,
        defaultAutoDismissSeconds: 60,
      },
      now,
    );

    // 3. Verify updated settings
    const updatedSettings = await repository.getStoreSettings(storeId);
    expect(updatedSettings).toEqual({
      defaultPriority: 'URGENT',
      defaultDisplayMode: 'TOAST_ONLY',
      defaultSoundMode: 'ALARM',
      defaultEnableVibration: false,
      defaultSendPush: false,
      defaultAutoDismissSeconds: 60,
    });
  });

  it('updates store broadcast settings via PUT /api/v1/owner/broadcasts/settings and retrieves via GET', async () => {
    // 1. GET settings via API
    const getRes = await SELF.fetch(`${ORIGIN}/api/v1/owner/broadcasts/settings`, {
      headers: {
        Origin: ORIGIN,
        Cookie: ownerCookie,
      },
    });
    expect(getRes.status).toBe(200);
    const initialSettings = await jsonData<StoreBroadcastSettingsDto>(getRes);
    expect(initialSettings).toBeDefined();

    // 2. PUT settings via API
    const putRes = await SELF.fetch(`${ORIGIN}/api/v1/owner/broadcasts/settings`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: ownerCookie,
        'X-CSRF-Token': ownerCsrfToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        defaultPriority: 'IMPORTANT',
        defaultDisplayMode: 'MODAL_BLOCKING',
        defaultSoundMode: 'CHIME',
        defaultEnableVibration: true,
        defaultSendPush: false,
        defaultAutoDismissSeconds: 45,
      }),
    });
    expect(putRes.status).toBe(200);
    const putData = await jsonData<StoreBroadcastSettingsDto>(putRes);
    expect(putData).toEqual({
      defaultPriority: 'IMPORTANT',
      defaultDisplayMode: 'MODAL_BLOCKING',
      defaultSoundMode: 'CHIME',
      defaultEnableVibration: true,
      defaultSendPush: false,
      defaultAutoDismissSeconds: 45,
    });

    // 3. GET settings again to ensure persistence
    const getResAfter = await SELF.fetch(`${ORIGIN}/api/v1/owner/broadcasts/settings`, {
      headers: {
        Origin: ORIGIN,
        Cookie: ownerCookie,
      },
    });
    expect(getResAfter.status).toBe(200);
    const persistedSettings = await jsonData<StoreBroadcastSettingsDto>(getResAfter);
    expect(persistedSettings).toEqual(putData);
  });
});
