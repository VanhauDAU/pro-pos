import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

// No skipWaiting on install: a new version waits until the user taps "Cập nhật" in
// PwaUpdatePrompt (SKIP_WAITING below), so a deploy never swaps code under an open order.
clientsClaim();
cleanupOutdatedCaches();
// eslint-disable-next-line no-underscore-dangle
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api(?:\/|$)/] }),
);

const RUNTIME_ASSET_CACHE = 'propos-runtime-assets-v2';
const LEGACY_RUNTIME_ASSET_CACHES = new Set(['propos-runtime-assets-v1']);

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((cacheName) => LEGACY_RUNTIME_ASSET_CACHES.has(cacheName))
            .map((cacheName) => caches.delete(cacheName)),
        ),
      ),
  );
});

registerRoute(
  ({ request, url }) =>
    request.method === 'GET' &&
    url.origin === self.location.origin &&
    !url.pathname.startsWith('/api/') &&
    (['script', 'style', 'image', 'audio'].includes(request.destination) ||
      url.pathname.endsWith('.mp3') ||
      url.pathname.startsWith('/sounds/')),
  async ({ request, event }) => {
    const cache = await caches.open(RUNTIME_ASSET_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (isCacheableAsset(response)) {
      await cache.put(request, response.clone());
      event?.waitUntil?.(trimRuntimeAssetCache());
    }
    return response;
  },
);

/**
 * A missing hashed file is answered with the SPA's index.html (status 200); caching that under
 * a script or image URL would serve HTML for it forever.
 */
function isCacheableAsset(response) {
  if (!response.ok) return false;
  const contentType = response.headers.get('content-type') ?? '';
  return !contentType.includes('text/html');
}

/** Old hashed chunks pile up after every deploy; keep the newest entries only. */
const RUNTIME_ASSET_CACHE_MAX_ENTRIES = 300;
let trimming = null;

function trimRuntimeAssetCache() {
  trimming ??= (async () => {
    try {
      const cache = await caches.open(RUNTIME_ASSET_CACHE);
      const keys = await cache.keys();
      const excess = keys.length - RUNTIME_ASSET_CACHE_MAX_ENTRIES;
      // cache.keys() lists entries in insertion order, oldest first.
      if (excess > 0) await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
    } finally {
      trimming = null;
    }
  })();
  return trimming;
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

function pushPayload(event) {
  try {
    return event.data?.json() ?? {};
  } catch {
    return { body: event.data?.text() ?? 'Bạn có thông báo mới.' };
  }
}

self.addEventListener('push', (event) => {
  const payload = pushPayload(event);
  event.waitUntil(
    (async () => {
      const tag = payload.tag || payload.requestId || crypto.randomUUID();

      // 1. Broadcast to BroadcastChannel (accessible to all tabs/windows of origin)
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel('propos-notifications');
          // eslint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel has no targetOrigin parameter.
          bc.postMessage({ type: 'PUSH_NOTIFICATION_RECEIVED', payload });
          bc.close();
        }
      } catch {
        // Fallback below
      }

      // 2. Direct client postMessage for any open window clients
      try {
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of windowClients) {
          // eslint-disable-next-line unicorn/require-post-message-target-origin -- Client.postMessage has no targetOrigin parameter.
          client.postMessage({ type: 'PUSH_NOTIFICATION_RECEIVED', payload });
        }
      } catch {
        // Non-blocking
      }

      const defaultActionTitle =
        payload.kind === 'ORDER_PAID'
          ? 'Xem hóa đơn'
          : payload.kind === 'STAFF_BROADCAST'
            ? 'Xem thông báo'
            : 'Mở POS';
      const defaultUrl = payload.kind === 'ORDER_PAID' ? '/pos' : '/pos/qr-order';

      const soundMap = {
        ORDER_PAID: '/sounds/sound_thanhtoanthanhcong.mp3',
        PAYMENT_SUCCESS: '/sounds/sound_thanhtoanthanhcong.mp3',
        QR_ORDER: '/sounds/sound_goimonmoi.mp3',
        NEW_QR_ORDER: '/sounds/sound_goimonmoi.mp3',
        CALL_STAFF: '/sounds/sound_yeuccaumoban.mp3',
        CHECKOUT_REQUEST: '/sounds/sound_yeucauthanhtoan.mp3',
        TABLE_OPEN_REQUEST: '/sounds/sound_yeuccaumoban.mp3',
        STAFF_BROADCAST: '/sounds/sound_ting.mp3',
        NOTIFICATION_CHIME: '/sounds/sound_ting.mp3',
      };
      const soundFile =
        (payload.soundType && soundMap[payload.soundType]) ||
        (payload.kind && soundMap[payload.kind]) ||
        undefined;

      const options = {
        body: payload.body ?? 'Bạn có thông báo mới.',
        icon: payload.icon ?? '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag,
        renotify: true,
        requireInteraction: payload.requireInteraction !== false,
        silent: false,
        ...(soundFile ? { sound: soundFile } : {}),
        timestamp: payload.timestamp ?? Date.now(),
        actions: [{ action: 'open', title: payload.actionTitle ?? defaultActionTitle }],
        data: {
          url: payload.url ?? defaultUrl,
          tag,
          kind: payload.kind ?? 'NOTIFICATION',
          requestId: payload.requestId ?? null,
          orderId: payload.orderId ?? null,
          soundType: payload.soundType ?? null,
        },
        vibrate: [200, 100, 200, 100, 400],
      };

      await Promise.all([
        self.registration.showNotification(payload.title ?? 'Pro POS', options).catch(() =>
          self.registration.showNotification(payload.title ?? 'Pro POS', {
            body: options.body,
            tag,
            data: options.data,
          }),
        ),
        typeof self.navigator?.setAppBadge === 'function'
          ? self.navigator.setAppBadge(payload.badgeCount).catch(() => undefined)
          : Promise.resolve(),
      ]);
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    Promise.all([
      typeof self.navigator?.clearAppBadge === 'function'
        ? self.navigator.clearAppBadge()
        : Promise.resolve(),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        const target = new URL(event.notification.data?.url ?? '/pos', self.location.origin).href;
        const existing =
          clients.find((client) => client.focused) ??
          clients.find((client) => client.url.startsWith(self.location.origin));
        if (existing) return existing.focus().then(() => existing.navigate(target));
        return self.clients.openWindow(target);
      }),
    ]),
  );
});
