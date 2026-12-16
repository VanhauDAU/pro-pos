import { RealtimeRepository } from '@server/repositories/realtime-repository';
import type { PosOverviewDelta } from '@contracts/pos';
import type { RealtimeEventV1 } from '@contracts/realtime';

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export class RealtimeDispatcher {
  private readonly repository: RealtimeRepository;

  constructor(private readonly env: CloudflareBindings) {
    this.repository = new RealtimeRepository(env.DB);
  }

  async dispatchStore(storeId: string, delta?: PosOverviewDelta) {
    if (!(await this.repository.isEnabled(storeId))) return { published: 0, disabled: true };
    let events = await this.repository.listPendingForStore(storeId);
    if (events.length === 0) return { published: 0, disabled: false };
    if (delta && (await this.repository.deltasEnabled(storeId))) {
      events = events.map((event) => attachOverviewDelta(event, delta));
    }
    const eventIds = events.map((event) => event.eventId);
    const startedAt = Date.now();
    try {
      const room = this.env.STORE_REALTIME.getByName(storeId);
      const result = await room.broadcast(storeId, events);
      await this.repository.markPublished(storeId, eventIds, Date.now());
      console.log(
        JSON.stringify({
          level: 'info',
          message: 'realtime events published',
          storeId,
          eventIds,
          durationMs: Date.now() - startedAt,
          ...result,
        }),
      );
      return { published: events.length, disabled: false };
    } catch (error) {
      const message = errorText(error);
      await this.repository.markPublishFailed(storeId, eventIds, message);
      const room = this.env.STORE_REALTIME.getByName(storeId);
      await room.scheduleRetry(storeId);
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'realtime publish failed',
          storeId,
          eventIds,
          durationMs: Date.now() - startedAt,
          error: message,
        }),
      );
      throw error;
    }
  }

  async dispatchPendingStores() {
    const stores = await this.repository.listPendingStores();
    return Promise.allSettled(stores.map((store) => this.dispatchStore(store.storeId)));
  }
}

// A flush may contain unrelated events or several versions of the same order.
// Events without a matching snapshot keep their normal refetch behavior.
export function attachOverviewDelta(
  event: RealtimeEventV1,
  delta: PosOverviewDelta,
): RealtimeEventV1 {
  if (event.aggregate.type !== 'ORDER' || event.data.reason === 'TABLE_TRANSFERRED') return event;
  if (event.type === 'pos.order.closed') {
    if (delta.closedOrderId !== event.aggregate.id || delta.tables?.some((t) => t.activeOrderId))
      return event;
  } else if (
    !delta.order ||
    delta.order.id !== event.aggregate.id ||
    delta.order.version !== event.aggregate.version
  )
    return event;
  if (event.data.affectedTableIds?.some((id) => !delta.tables?.some((t) => t.id === id)))
    return event;
  return { ...event, data: { ...event.data, overviewDelta: delta } };
}
