import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { CatalogService } from '@server/services/catalog-service';
import { PlatformService } from '@server/services/platform-service';
import { attachOverviewDelta } from '@server/realtime/realtime-dispatcher';
import { RealtimeRepository } from '@server/repositories/realtime-repository';
import { PosService } from '@server/services/pos-service';

it('keeps counter reads bounded as more tables open and preserves frozen checkout totals', async () => {
  const platform = new PlatformService(env);
  await platform.bootstrap({
    bootstrapSecret: env.SYSTEM_BOOTSTRAP_SECRET!,
    email: 'counter-admin@example.com',
    displayName: 'Counter admin',
  });
  const { storeId, ownerUserId: actorId } = await platform.createStore({
    name: 'Counter',
    ownerDisplayName: 'Counter',
    ownerEmail: 'counter-owner@example.com',
  });
  const catalog = new CatalogService(env);
  const area = await catalog.createNamed(storeId, 'areas', 'Hall');
  const product = await catalog.createProduct(storeId, {
    name: 'Time',
    productType: 'TIME',
    variants: [],
  });
  await catalog.upsertPricing(storeId, {
    productId: product.id,
    basePriceVnd: 50000,
    baseDurationSeconds: 3600,
    calculationMode: 'ACTUAL_TIME',
    roundingUnitVnd: 1000,
    firstPeriod: { enabled: false },
    specialWindows: [],
  });
  const sql: string[] = [];
  const db = new Proxy(env.DB, {
    get(target, key) {
      if (key === 'prepare')
        return (query: string) => {
          sql.push(query);
          return target.prepare(query);
        };
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const pos = new PosService({ ...env, DB: db });
  const commands = (key: string) => ({
    storeId,
    actorId,
    idempotencyKey: 'counter-' + key,
    requestId: 'request-' + key,
  });
  const open = async (i: number) => {
    const table = await catalog.createTable({
      storeId,
      areaId: area.id,
      timeProductId: product.id,
      name: 'Bàn ' + i,
      sortOrder: i,
    });
    return pos.openOrderCommand({
      ...commands('open-' + i),
      values: { orderType: 'DINE_IN', tableId: table.id, expectedTableVersion: 1, items: [] },
    });
  };
  const first = await open(1);
  const rt = new RealtimeRepository(env.DB);
  expect(await rt.deltasEnabled(storeId)).toBe(true);
  const delta = PosService.overviewDelta(first.quote, first.tableSummaries, first.serverNowMs)!;
  const [event] = await rt.listPendingForStore(storeId);
  expect(attachOverviewDelta(event!, delta).data.overviewDelta?.order?.id).toBe(first.order.id);
  expect(
    attachOverviewDelta({ ...event!, aggregate: { ...event!.aggregate, version: 999 } }, delta).data
      .overviewDelta,
  ).toBeUndefined();
  expect(delta.order).not.toHaveProperty('customerPhone');
  expect(delta.order).not.toHaveProperty('note');

  sql.length = 0;
  await pos.listTables(storeId);
  const single = sql.length;
  for (let i = 2; i <= 12; i++) await open(i);
  const now = Date.now() + 600000;
  const overview = await pos.overview(storeId, now);
  sql.length = 0;
  const tables = await pos.listTables(storeId, now);
  const tableReads = sql.length;
  expect(tables).toHaveLength(12);
  expect(tables).toEqual(overview.tables);
  sql.length = 0;
  const orders = await pos.listOrders(storeId, now);
  const orderReads = sql.length;
  expect(orders.map((order) => ({ ...order, displayCode: order.displayCode ?? '' }))).toEqual(
    overview.orders,
  );
  const orderId = first.order.id;
  sql.length = 0;
  const stopped = await pos.stopTimeForCheckout({
    ...commands('stop'),
    orderId,
    expectedOrderVersion: first.order.version,
    now,
  });
  const fullTableLists = sql.filter(
    (q) => q.includes('FROM service_tables st') && q.includes('ORDER BY a.sort_order'),
  ).length;
  expect(stopped.tableSummary?.activeOrderId).toBe(orderId);
  expect(stopped.tableSummary?.totalVnd).toBe(stopped.quote.totalVnd);
  sql.length = 0;
  const values = {
    ...commands('checkout'),
    orderId,
    expectedOrderVersion: stopped.orderVersion,
    paymentSnapshotId: stopped.paymentSnapshotId,
    method: 'CASH' as const,
    cashReceivedVnd: stopped.quote.totalVnd,
    now,
  };
  const paid = await pos.checkout(values);
  const checkoutReads = sql.filter((q) =>
    /FROM (?:takeaway_)?checkout_commands WHERE/.test(q),
  ).length;
  expect((await pos.checkout(values)).invoiceId).toBe(paid.invoiceId);
  expect(paid.total).toBe(stopped.quote.totalVnd);
  expect(tableReads).toBeLessThanOrEqual(single + 1);
  expect(tableReads).toBeLessThanOrEqual(12);
  expect(orderReads).toBeLessThanOrEqual(12);
  expect(fullTableLists).toBe(0);
  expect(checkoutReads).toBe(2);
  // Exercise both halves of the UNION with more than 49 active orders.
  for (let i = 13; i <= 52; i++) await open(i);
  const busy = await pos.overview(storeId, now);
  expect(busy.tables).toHaveLength(52);
  expect(busy.orders).toHaveLength(51);
  expect(busy.orders.some((row) => row.id === orderId)).toBe(false);
});
