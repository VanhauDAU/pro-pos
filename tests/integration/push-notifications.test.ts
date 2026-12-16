import webpush from 'web-push';
import { env } from 'cloudflare:workers';
import { SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { hashExchangeCode, randomOpaqueToken } from '@server/lib/crypto';
import { AccessAuthRepository } from '@server/repositories/access-auth-repository';
import { PlatformRepository } from '@server/repositories/platform-repository';
import { PlatformService } from '@server/services/platform-service';
import { StaffService } from '@server/services/staff-service';
import { AccessAuthService } from '@server/services/access-auth-service';
import { AuthService } from '@server/services/auth-service';
import {
  PushNotificationService,
  type StorePushNotification,
} from '@server/services/push-notification-service';
import { PushSubscriptionRepository } from '@server/repositories/push-subscription-repository';

const ORIGIN = 'https://pro-pos.test';
const OWNER_EMAIL = 'push.owner@example.com';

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

async function completeDeviceActivation(email: string) {
  const authorize = await completeAccess('DEVICE_ACTIVATION', email);
  if (authorize.purpose !== 'DEVICE_ACTIVATION') throw new Error('Expected activation grant.');
  const grantCookie = `__Host-propos-activation=${authorize.rawGrant}`;

  const contextRes = await SELF.fetch(`${ORIGIN}/api/v1/device-activations/context`, {
    headers: { Cookie: grantCookie },
  });
  const context = await jsonData<{ csrfToken: string }>(contextRes);

  const confirmRes = await SELF.fetch(`${ORIGIN}/api/v1/device-activations/confirm`, {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      'Content-Type': 'application/json',
      Cookie: grantCookie,
      'X-CSRF-Token': context.csrfToken,
      'Idempotency-Key': 'activate-device-for-push-tests',
    },
    body: JSON.stringify({ deviceName: 'Thiết bị POS Push' }),
  });
  expect(confirmRes.status).toBe(201);
  return cookieValue(confirmRes, '__Host-propos-device')!;
}

describe('POS Push Notifications without unnecessary table.view permission', () => {
  let storeId: string;
  let employeeUserId: string;
  let deviceCookie: string;
  let sessionCookie: string;
  let csrfToken: string;

  beforeAll(async () => {
    const platform = new PlatformService(env);
    if (!(await new PlatformRepository(env.DB).hasSuperAdmin())) {
      await platform.bootstrap({
        bootstrapSecret: env.SYSTEM_BOOTSTRAP_SECRET!,
        email: 'system.push@example.com',
        displayName: 'System Push Admin',
        password: 'AdminPassword123!',
      });
    }

    const createdStore = await platform.createStore({
      name: 'Push Notification Test Store',
      ownerDisplayName: 'Push Owner',
      ownerEmail: OWNER_EMAIL,
      ownerUsername: 'push.owner',
      ownerPassword: 'OwnerPassword123!',
    });
    storeId = createdStore.storeId;

    const staffService = new StaffService(env);
    const employee = await staffService.createEmployee({
      storeId,
      displayName: 'Nhân viên không quyền bàn',
      username: 'employee.noperm',
      pin: '5678',
      permissionKeys: [],
    });
    employeeUserId = employee.userId;

    deviceCookie = await completeDeviceActivation(OWNER_EMAIL);

    const loginRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/employee/login`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        'Content-Type': 'application/json',
        Cookie: deviceCookie,
      },
      body: JSON.stringify({ username: 'employee.noperm', pin: '5678' }),
    });
    expect(loginRes.status).toBe(200);
    sessionCookie = cookieValue(loginRes, '__Host-propos-session')!;

    const authContextRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/context`, {
      headers: {
        Cookie: `${deviceCookie}; ${sessionCookie}`,
      },
    });
    const authContext = await jsonData<{ csrfToken: string }>(authContextRes);
    csrfToken = authContext.csrfToken;
  });

  it('allows employee to retrieve VAPID public key without table.view permission', async () => {
    const response = await SELF.fetch(`${ORIGIN}/api/v1/pos/push/public-key`, {
      headers: {
        Cookie: `${deviceCookie}; ${sessionCookie}`,
      },
    });

    expect(response.status).toBe(200);
    const body = await jsonData<{ publicKey: string }>(response);
    expect(body.publicKey).toBe('test-vapid-public-key');
  });

  it('allows employee to subscribe to push notifications without table.view permission', async () => {
    const response = await SELF.fetch(`${ORIGIN}/api/v1/pos/push/subscriptions`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        'Content-Type': 'application/json',
        Cookie: `${deviceCookie}; ${sessionCookie}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        endpoint: 'https://fcm.googleapis.com/fcm/send/test-sub-token-123',
        keys: {
          p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QT9t0A3qcVOkxE-TestKeyP256dh',
          auth: 'tH8TestAuthKey12345678',
        },
      }),
    });

    expect(response.status).toBe(201);
    const body = await jsonData<{ subscribed: boolean }>(response);
    expect(body.subscribed).toBe(true);

    const saved = await env.DB.prepare(
      'SELECT store_id, user_id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?',
    )
      .bind(employeeUserId)
      .first<{
        store_id: string;
        user_id: string;
        endpoint: string;
        p256dh: string;
        auth: string;
      }>();

    expect(saved).toMatchObject({
      store_id: storeId,
      user_id: employeeUserId,
      endpoint: 'https://fcm.googleapis.com/fcm/send/test-sub-token-123',
      p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QT9t0A3qcVOkxE-TestKeyP256dh',
      auth: 'tH8TestAuthKey12345678',
    });
  });

  it('lists active store device subscriptions only when staff has an active session', async () => {
    const pushRepo = new PushSubscriptionRepository(env.DB);
    const now = Date.now();

    // With active employee session
    const activeSubs = await pushRepo.listActiveStoreDeviceSubscriptions(storeId, now);
    expect(activeSubs.length).toBeGreaterThanOrEqual(1);
    expect(
      activeSubs.some(
        (sub) => sub.endpoint === 'https://fcm.googleapis.com/fcm/send/test-sub-token-123',
      ),
    ).toBe(true);

    // Filtered when excludeDeviceId is provided
    const deviceRow = await env.DB.prepare(
      'SELECT device_id FROM push_subscriptions WHERE endpoint = ?',
    )
      .bind('https://fcm.googleapis.com/fcm/send/test-sub-token-123')
      .first<{ device_id: string | null }>();

    if (deviceRow?.device_id) {
      const excludedSubs = await pushRepo.listActiveStoreDeviceSubscriptions(
        storeId,
        now,
        deviceRow.device_id,
      );
      expect(
        excludedSubs.some(
          (sub) => sub.endpoint === 'https://fcm.googleapis.com/fcm/send/test-sub-token-123',
        ),
      ).toBe(false);
    }

    // In the future when sessions are expired
    const farFuture = now + 365 * 24 * 60 * 60 * 1000;
    const futureSubs = await pushRepo.listActiveStoreDeviceSubscriptions(storeId, farFuture);
    expect(
      futureSubs.some(
        (sub) => sub.endpoint === 'https://fcm.googleapis.com/fcm/send/test-sub-token-123',
      ),
    ).toBe(false);
  });

  it('allows employee to unsubscribe from push notifications via DELETE /subscriptions', async () => {
    // Check that device has pushNotificationEnabled in store details before unsubscribe
    const platform = new PlatformService(env);
    const storeDetailsBefore = await platform.getStoreDetails(storeId);
    expect(storeDetailsBefore.devices.some((d) => d.pushNotificationEnabled)).toBe(true);

    const deleteResponse = await SELF.fetch(`${ORIGIN}/api/v1/pos/push/subscriptions`, {
      method: 'DELETE',
      headers: {
        Origin: ORIGIN,
        'Content-Type': 'application/json',
        Cookie: `${deviceCookie}; ${sessionCookie}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        endpoint: 'https://fcm.googleapis.com/fcm/send/test-sub-token-123',
      }),
    });

    expect(deleteResponse.status).toBe(200);
    const body = await jsonData<{ unsubscribed: boolean }>(deleteResponse);
    expect(body.unsubscribed).toBe(true);

    // Verify it is removed from DB
    const remaining = await env.DB.prepare('SELECT id FROM push_subscriptions WHERE endpoint = ?')
      .bind('https://fcm.googleapis.com/fcm/send/test-sub-token-123')
      .first<{ id: string }>();
    expect(remaining).toBeNull();

    // Verify store details now reflects pushNotificationEnabled: false
    const storeDetailsAfter = await platform.getStoreDetails(storeId);
    expect(storeDetailsAfter.devices.some((d) => d.pushNotificationEnabled)).toBe(false);
  });

  it('allows SUPER_ADMIN to request push notification prompt on a POS device', async () => {
    const admin = await completeAccess('PLATFORM_LOGIN', 'system.push@example.com');
    if (admin.purpose !== 'PLATFORM_LOGIN') throw new Error('Expected platform session.');
    const adminContext = await new AuthService(env).context(admin.rawSession);
    const adminSessionCookie = `__Host-propos-session=${admin.rawSession}`;

    const storeDetails = await new PlatformService(env).getStoreDetails(storeId);
    const targetDevice = storeDetails.devices[0];
    if (!targetDevice) throw new Error('Expected at least one device in store details.');
    expect(targetDevice).toBeDefined();

    const response = await SELF.fetch(
      `${ORIGIN}/api/v1/platform/stores/${storeId}/devices/${targetDevice.id}/request-push-prompt`,
      {
        method: 'POST',
        headers: {
          Origin: ORIGIN,
          Cookie: adminSessionCookie,
          'Content-Type': 'application/json',
          'X-CSRF-Token': adminContext.csrfToken!,
        },
      },
    );

    expect(response.status).toBe(200);
    const body = await jsonData<{ requested: boolean; deliveredConnections: number }>(response);
    expect(body.requested).toBe(true);
    expect(typeof body.deliveredConnections).toBe('number');
  });

  const notification = (tag: string): StorePushNotification => ({
    storeId,
    kind: 'ORDER_PAID',
    title: 'Đã thanh toán',
    body: 'Test',
    url: '/pos',
    timestamp: Date.now(),
    tag,
  });
  async function subscribe(id: string) {
    await new PushSubscriptionRepository(env.DB).upsert({
      storeId,
      userId: employeeUserId,
      deviceId: null,
      endpoint: 'https://push.example.com/' + id,
      p256dh: 'test',
      auth: 'test',
      userAgent: null,
      now: Date.now(),
    });
  }
  async function resetDeliveries() {
    await env.DB.prepare('DELETE FROM push_subscriptions WHERE store_id = ?').bind(storeId).run();
  }
  async function makeDue() {
    await env.DB.prepare(
      "UPDATE push_deliveries SET next_attempt_at=0 WHERE store_id=? AND status='PENDING'",
    )
      .bind(storeId)
      .run();
  }

  it('persists per device, respects Retry-After and only retries failures after a restart', async () => {
    await resetDeliveries();
    await subscribe('immediate');
    await subscribe('busy');
    await subscribe('offline');
    const start = Date.now();
    const first = new PushNotificationService(env, async (sub) => {
      if (sub.endpoint.endsWith('offline')) throw new Error('network');
      return sub.endpoint.endsWith('busy') ? { status: 429, retryAfter: '120' } : { status: 201 };
    });
    await first.enqueueStoreNotification(notification('checkout-1'));
    const rows = await env.DB.prepare(
      'SELECT status,last_http_status,payload,next_attempt_at FROM push_deliveries WHERE store_id=?',
    )
      .bind(storeId)
      .all<{
        status: string;
        last_http_status: number;
        payload: string | null;
        next_attempt_at: number;
      }>();
    expect(rows.results).toHaveLength(3);
    expect(rows.results.find((r) => r.status === 'ACCEPTED')?.payload).toBeNull();
    expect(
      rows.results.find((r) => r.last_http_status === 429)?.next_attempt_at,
    ).toBeGreaterThanOrEqual(start + 120000);
    const retry = vi.fn(async () => ({ status: 201 }));
    const restarted = new PushNotificationService(env, retry);
    await restarted.enqueueStoreNotification(notification('checkout-1'));
    await restarted.dispatchPending();
    expect(retry).not.toHaveBeenCalled();
    await makeDue();
    await Promise.all([restarted.dispatchPending(), restarted.dispatchPending()]);
    expect(retry).toHaveBeenCalledTimes(2);
    expect(
      await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM push_deliveries WHERE store_id=? AND status='ACCEPTED'",
      )
        .bind(storeId)
        .first('n'),
    ).toBe(3);
  });

  it('reclaims an interrupted attempt without letting an old worker overwrite it', async () => {
    await resetDeliveries();
    await subscribe('stalled');
    const repo = new PushSubscriptionRepository(env.DB);
    const now = Date.now();
    await repo.enqueue(notification('stalled'), 'stalled', now, now + 3600000);
    const [first] = await repo.claimDue(now, 'stalled');
    expect(first).toBeDefined();
    expect(await repo.claimDue(now + 100, 'stalled')).toHaveLength(0);
    const [second] = await repo.claimDue(now + 91000, 'stalled');
    expect(second?.attempts).toBe(2);
    await repo.finish(second!, 'ACCEPTED', 201);
    expect((await repo.finish(first!, 'PENDING', 503, now)).meta.changes).toBe(0);
  });

  it('removes dead endpoints, stops on permanent errors and skips reassigned devices', async () => {
    await resetDeliveries();
    await subscribe('gone');
    await subscribe('invalid');
    await subscribe('reassigned');
    const send = vi.fn(async (sub: { endpoint: string }) => ({
      status: sub.endpoint.endsWith('gone') ? 410 : sub.endpoint.endsWith('invalid') ? 400 : 503,
    }));
    const service = new PushNotificationService(env, send);
    await service.enqueueStoreNotification(notification('checkout-2'));
    expect(send).toHaveBeenCalledTimes(3);
    const repo = new PushSubscriptionRepository(env.DB);
    expect((await repo.listStore(storeId)).length).toBe(2);
    const device = (await new PlatformService(env).getStoreDetails(storeId)).devices[0]!;
    await env.DB.prepare('UPDATE push_subscriptions SET device_id=? WHERE endpoint=?')
      .bind(device.id, 'https://push.example.com/reassigned')
      .run();
    await makeDue();
    await service.dispatchPending();
    expect(send).toHaveBeenCalledTimes(3);
    expect(
      await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM push_deliveries WHERE store_id=? AND status='PENDING'",
      )
        .bind(storeId)
        .first('n'),
    ).toBe(0);
  });

  it('does not send a delayed request after it is no longer open', async () => {
    await resetDeliveries();
    await subscribe('service');
    const send = vi.fn(async () => ({ status: 503 }));
    const service = new PushNotificationService(env, send);
    await service.enqueueStoreNotification({
      ...notification('request'),
      kind: 'CALL_STAFF',
      requestId: 'closed',
    });
    await makeDue();
    await service.dispatchPending();
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('expires undeliverable messages and prunes queue records', async () => {
    await resetDeliveries();
    await subscribe('expired');
    const repo = new PushSubscriptionRepository(env.DB);
    const now = Date.now();
    await repo.enqueue(notification('expired'), 'expired', now - 3600000, now - 1);
    expect(await repo.claimDue(now, 'expired')).toHaveLength(0);
    expect((await repo.cleanupDeliveries(now)).meta.changes).toBe(1);
  });

  it('builds an encrypted VAPID request in the Worker and handles provider acceptance', async () => {
    await resetDeliveries();
    const keys = webpush.generateVAPIDKeys();
    const device = webpush.generateVAPIDKeys();
    const endpoint = 'https://push.example.com/local';
    await new PushSubscriptionRepository(env.DB).upsert({
      storeId,
      userId: employeeUserId,
      deviceId: null,
      endpoint,
      p256dh: device.publicKey,
      auth: 'AAECAwQFBgcICQoLDA0ODw',
      userAgent: null,
      now: Date.now(),
    });
    const provider = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 201 }));
    try {
      const service = new PushNotificationService({
        ...env,
        VAPID_PUBLIC_KEY: keys.publicKey,
        VAPID_PRIVATE_KEY: keys.privateKey,
      });
      await service.enqueueStoreNotification(notification('encrypted'));
      expect(provider).toHaveBeenCalledOnce();
      const [url, options] = provider.mock.calls[0]!;
      expect(url).toBe(endpoint);
      const headers = new Headers(options?.headers);
      expect(headers.get('content-encoding')).toBe('aes128gcm');
      expect(headers.get('authorization')).toContain('vapid');
      expect(headers.get('urgency')).toBe('high');
      expect(
        await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM push_deliveries WHERE store_id=? AND status='ACCEPTED'",
        )
          .bind(storeId)
          .first('n'),
      ).toBe(1);
    } finally {
      provider.mockRestore();
    }
  });

  it('recovers 20 temporary failures among 100 subscriptions without repeating the other 80', async () => {
    await resetDeliveries();
    for (let i = 0; i < 100; i++) await subscribe(String(i));
    const attempts = new Map<string, number>();
    const send = async (sub: { endpoint: string }) => {
      const attempt = (attempts.get(sub.endpoint) ?? 0) + 1;
      attempts.set(sub.endpoint, attempt);
      return { status: attempt === 1 && Number(sub.endpoint.split('/').at(-1)) < 20 ? 503 : 201 };
    };
    const service = new PushNotificationService(env, send);
    await service.enqueueStoreNotification(notification('batch'));
    const accepted = () =>
      env.DB.prepare(
        "SELECT COUNT(*) AS n FROM push_deliveries WHERE store_id = ? AND status = 'ACCEPTED'",
      )
        .bind(storeId)
        .first('n');
    expect(await accepted()).toBe(80);
    await makeDue();
    await new PushNotificationService(env, send).dispatchPending();
    expect(await accepted()).toBe(100);
    expect([...attempts.values()].filter((count) => count === 1)).toHaveLength(80);
    expect([...attempts.values()].filter((count) => count === 2)).toHaveLength(20);
  });

  it('limits transport size without splitting Unicode code points', async () => {
    await resetDeliveries();
    await subscribe('long');
    const body = '📢📢📢📢📢'.repeat(200);
    let payload = '';
    const service = new PushNotificationService(env, async (_sub, text) => {
      payload = text;
      return { status: 201 };
    });
    await service.enqueueStoreNotification({ ...notification('long'), body });
    expect(new TextEncoder().encode(payload).byteLength).toBeLessThanOrEqual(3800);
    expect(JSON.parse(payload).body).toMatch(/^📢+…$/u);
  });
});
