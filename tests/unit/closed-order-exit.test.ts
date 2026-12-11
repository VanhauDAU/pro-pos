import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { closedOrderExit } from '@client/features/pos/useClosedOrderExit';
import { orderQuoteQueryOptions } from '@client/features/pos/pos-order-query';
import { PosRealtimeClient } from '@client/realtime/client';
import type { RealtimeEventV1 } from '@contracts/realtime';

vi.mock('@client/lib/sound', () => ({ playPosSound: vi.fn() }));

const order = { id: 'order-1', status: 'OPEN', orderType: 'DINE_IN' as const, version: 1 };

function paidEvent(clientMutationId: string | null = null): RealtimeEventV1 {
  return {
    schemaVersion: 1,
    eventId: 'paid-event',
    sequence: 1,
    type: 'pos.order.closed',
    storeId: 'store-1',
    aggregate: { type: 'ORDER', id: order.id, version: 2 },
    occurredAtMs: Date.now(),
    actor: null,
    deviceId: 'other-device',
    clientMutationId,
    topics: ['pos.orders', 'pos.tables', `pos.order:${order.id}`],
    data: { reason: 'CHECKOUT_COMPLETED' },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('closed POS order exit', () => {
  it.each(['own checkout', 'older event', 'missing quote'])(
    'does not overwrite an %s',
    async (scenario) => {
      vi.stubGlobal('window', { setTimeout, clearTimeout });
      const setItem = vi.fn();
      vi.stubGlobal('sessionStorage', {
        getItem: (key: string) =>
          key === 'propos:recent-mutations'
            ? JSON.stringify([{ id: 'own-mutation', at: Date.now() }])
            : null,
        setItem,
      });
      const client = new QueryClient();
      const current = { order: { ...order, version: scenario === 'older event' ? 3 : 1 } };
      if (scenario !== 'missing quote') client.setQueryData(['pos-order-quote', order.id], current);
      const realtime = new PosRealtimeClient('store-1', client, vi.fn(), vi.fn());
      realtime.receiveBroadcastEvents([
        paidEvent(scenario === 'own checkout' ? 'own-mutation' : null),
      ]);
      try {
        await vi.waitFor(() =>
          expect(setItem).toHaveBeenCalledWith('propos:realtime:store-1:cursor', '1'),
        );
        expect(client.getQueryData(['pos-order-quote', order.id])).toEqual(
          scenario === 'missing quote' ? undefined : current,
        );
      } finally {
        realtime.stop();
        client.clear();
      }
    },
  );

  it('cancels an in-flight old quote so it cannot replace a confirmed closure', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: vi.fn() });
    const client = new QueryClient();
    let resolveOldQuote!: (value: { order: typeof order }) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<{ order: typeof order }>((resolve) => {
          resolveOldQuote = resolve;
        }),
    );
    const options = orderQuoteQueryOptions({
      orderId: order.id,
      enabled: true,
      realtimeStatus: 'CONNECTED',
      requireFreshMount: true,
      fetcher,
    });
    client.setQueryData(options.queryKey, { order });
    const observer = new QueryObserver(client, options);
    const unsubscribe = observer.subscribe(() => undefined);
    const realtime = new PosRealtimeClient('store-1', client, vi.fn(), vi.fn());
    try {
      expect(fetcher).toHaveBeenCalledOnce();
      realtime.receiveBroadcastEvents([paidEvent()]);
      await vi.waitFor(() =>
        expect(client.getQueryData<{ order: typeof order }>(options.queryKey)?.order.status).toBe(
          'PAID',
        ),
      );
      resolveOldQuote({ order });
      await Promise.resolve();
      expect(client.getQueryData<{ order: typeof order }>(options.queryKey)?.order.status).toBe(
        'PAID',
      );
    } finally {
      unsubscribe();
      realtime.stop();
      client.clear();
    }
  });

  it.each(['PAID', 'CANCELLED'])('returns to Areas for a %s dine-in order', (status) => {
    const exit = closedOrderExit(order.id, { ...order, status });
    expect(exit?.destination).toBe('/pos/areas');
    expect(exit?.state).toBeUndefined();
    expect(exit?.message).toContain(status === 'PAID' ? 'thanh toán' : 'hủy');
  });

  it.each(['PAID', 'CANCELLED'])('preserves the takeaway tab for a %s order', (status) => {
    const exit = closedOrderExit(order.id, { ...order, status, orderType: 'TAKEAWAY' });
    expect(exit?.destination).toBe('/pos/areas?tab=takeaway');
    expect(exit?.state).toEqual({ selectedArea: '__TAKEAWAY__' });
  });

  it.each(['OPEN', 'PAYMENT_PENDING'])('keeps a %s order open for interaction', (status) => {
    expect(closedOrderExit(order.id, { ...order, status })).toBeNull();
  });

  it('ignores missing data, new orders, and quotes belonging to another order', () => {
    expect(closedOrderExit(order.id, undefined)).toBeNull();
    expect(closedOrderExit(undefined, { ...order, status: 'PAID' })).toBeNull();
    expect(closedOrderExit('order-2', { ...order, status: 'CANCELLED' })).toBeNull();
  });

  it.each([
    { status: 'PAID', reason: 'CHECKOUT_COMPLETED' as const },
    { status: 'CANCELLED', reason: 'CANCELLED' as const },
  ])(
    'a remote $status event triggers exit before the quote refresh',
    async ({ status, reason }) => {
      vi.stubGlobal('window', { setTimeout, clearTimeout });
      vi.stubGlobal('sessionStorage', {
        getItem: () => null,
        setItem: vi.fn(),
      });
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      let authoritative = { order };
      const fetcher = vi.fn(async () => authoritative);
      const options = orderQuoteQueryOptions({
        orderId: order.id,
        enabled: true,
        realtimeStatus: 'CONNECTED',
        fetcher,
      });
      client.setQueryData(options.queryKey, authoritative);
      const observer = new QueryObserver(client, options);
      const exit = vi.fn();
      const unsubscribe = observer.subscribe((result) => {
        const decision = closedOrderExit(order.id, result.data?.order);
        if (decision) exit(decision.destination);
      });
      const realtime = new PosRealtimeClient('store-1', client, vi.fn(), vi.fn());
      authoritative = { order: { ...order, version: 2, status } };
      realtime.receiveBroadcastEvents([
        {
          schemaVersion: 1,
          eventId: `closed-${status}`,
          sequence: 1,
          type: 'pos.order.closed',
          storeId: 'store-1',
          aggregate: { type: 'ORDER', id: order.id, version: 2 },
          occurredAtMs: Date.now(),
          actor: null,
          deviceId: 'other-device',
          clientMutationId: null,
          topics: ['pos.orders', 'pos.tables', `pos.order:${order.id}`],
          data: { reason },
        },
      ]);
      try {
        await vi.waitFor(() => expect(exit).toHaveBeenCalledWith('/pos/areas'));
        expect(fetcher).not.toHaveBeenCalled();
        expect(client.getQueryData(options.queryKey)).toEqual(authoritative);
      } finally {
        unsubscribe();
        realtime.stop();
        client.clear();
      }
    },
  );
});
