import type { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import {
  REALTIME_SCHEMA_VERSION,
  REALTIME_SUBPROTOCOL,
  type RealtimeEventV1,
  type RealtimeServerFrame,
  type RealtimeSyncResponse,
} from '@contracts/realtime';
import { apiRequest } from '@client/lib/api';
import { REALTIME_UPDATE_REQUIRED_EVENT } from '@client/lib/app-update-events';
import { playPosSound } from '@client/lib/sound';
import { recordPwaPrintTcpStart } from '@client/lib/print-performance';
import type { PosOverviewOrder, PosOverviewSnapshot, PosOverviewTable } from '@contracts/pos';
import { mergePosOverviewDelta } from '@client/features/pos/pos-overview-delta';
import type { RefreshableOrderQuote } from '@client/features/pos/pos-order-query';

export type RealtimeConnectionStatus = 'DISABLED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING';

export function pollingIntervalForRealtime(
  status: RealtimeConnectionStatus,
  fallbackMs: number,
): number | false {
  return status === 'CONNECTED' ? false : fallbackMs;
}

function formatPrintDocumentName(documentType?: string, printerRole?: string | null): string {
  switch (documentType?.toLowerCase()) {
    case 'provisional':
      return 'phiếu tạm tính';
    case 'invoice':
      return 'hóa đơn';
    case 'debt_payment':
      return 'phiếu thu nợ';
    case 'revenue_report':
      return 'báo cáo doanh thu';
    case 'product_report':
      return 'báo cáo mặt hàng';
    case 'kitchen':
      return 'phiếu in bếp';
    case 'bar':
      return 'phiếu in pha chế';
    default:
      if (printerRole === 'kitchen') return 'phiếu in bếp';
      if (printerRole === 'bar') return 'phiếu in pha chế';
      return 'tài liệu';
  }
}

const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];
const STABLE_CONNECTION_MS = 10_000;
const PING_INTERVAL_MS = 25_000;
/** No frame (pong included) for this long means the socket is half-open: drop it. */
const SILENT_CONNECTION_MS = 2 * PING_INTERVAL_MS + 5_000;
/** After the app comes back to the foreground or online, a ping must be answered this fast. */
const RESUME_PROBE_MS = 5_000;
/** Close code the client uses when it gives up on a connection it considers dead. */
const DEAD_CONNECTION_CLOSE_CODE = 4000;

function logRealtime(
  level: 'info' | 'warn',
  event: string,
  details: Record<string, string | number | boolean | null>,
) {
  if (!import.meta.env.DEV) return;
  console[level]('[POS realtime]', { event, ...details });
}

export class PosRealtimeClient {
  private socket: WebSocket | null = null;
  private intentionalClose = true;
  private connectionGeneration = 0;
  private expectedCloseGeneration: number | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private reauthTimer: number | null = null;
  private pingTimer: number | null = null;
  private stableConnectionTimer: number | null = null;
  private invalidationTimer: number | null = null;
  private readonly pendingTopics = new Set<string>();
  private readonly pendingOrderIds = new Set<string>();
  private syncing = false;
  private eventQueue: Promise<void> = Promise.resolve();
  private bufferedEvents: RealtimeEventV1[] = [];
  private readonly seenEventIds = new Set<string>();
  private cursor: number | null;
  private lastFrameAt = 0;
  private probeTimer: number | null = null;
  private hiddenAt: number | null = null;
  private schemaMismatch = false;

  private serverTimeOffset = 0;

  constructor(
    private readonly storeId: string,
    private readonly queryClient: QueryClient,
    private readonly onStatus: (status: RealtimeConnectionStatus) => void,
    private readonly onServerTime: (offsetMs: number) => void,
    private readonly onEvents?: (events: RealtimeEventV1[]) => void,
    private readonly onPushPromptRequested?: () => void,
    private readonly onStaffPresence?: (
      userId: string,
      isOnline: boolean,
      lastSeenAt: number,
    ) => void,
    private readonly onStaffPresenceBatch?: (onlineUserIds: string[]) => void,
    private readonly onStaffBroadcast?: (
      frame: Extract<RealtimeServerFrame, { type: 'staff_broadcast' }>,
    ) => void,
    /** Leader only: a replay or full sync finished at `cursor`; followers should catch up. */
    private readonly onSynced?: (cursor: number) => void,
  ) {
    const stored = sessionStorage.getItem(this.cursorKey);
    const parsed = stored === null ? null : Number(stored);
    this.cursor = parsed !== null && Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  private get cursorKey() {
    return `propos:realtime:${this.storeId}:cursor`;
  }

  start() {
    if (!this.intentionalClose) return;
    this.intentionalClose = false;
    this.schemaMismatch = false;
    this.listenForResume(true);
    this.connect(false);
  }

  stop(status: RealtimeConnectionStatus = 'DISABLED') {
    this.intentionalClose = true;
    this.expectedCloseGeneration = null;
    this.connectionGeneration += 1;
    this.listenForResume(false);
    this.clearTimers();
    const socket = this.socket;
    this.socket = null;
    if (socket?.readyState === WebSocket.OPEN || socket?.readyState === WebSocket.CONNECTING) {
      socket.close(1000, 'Realtime client stopped');
    }
    this.onStatus(status);
  }

  private listeningForResume = false;

  private listenForResume(listen: boolean) {
    if (listen === this.listeningForResume) return;
    this.listeningForResume = listen;
    if (listen) {
      window.addEventListener('online', this.handleResume);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    } else {
      window.removeEventListener('online', this.handleResume);
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private readonly handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      this.hiddenAt = Date.now();
      return;
    }
    const wasHidden = this.hiddenAt !== null;
    this.hiddenAt = null;
    if (wasHidden) this.handleResume();
  };

  /**
   * Back online or back in the foreground: a suspended phone or a Wi-Fi switch can leave the
   * socket half-open with no close event for minutes. Reconnect at once if there is no socket,
   * otherwise ping it and drop it if it does not answer quickly.
   */
  private readonly handleResume = () => {
    if (this.intentionalClose || this.schemaMismatch) return;
    const socket = this.socket;
    if (
      !socket ||
      socket.readyState === WebSocket.CLOSED ||
      socket.readyState === WebSocket.CLOSING
    ) {
      this.reconnectAttempt = 0;
      this.clearReconnectTimer();
      this.connect(true);
      return;
    }
    if (socket.readyState !== WebSocket.OPEN || this.probeTimer !== null) return;
    const generation = this.connectionGeneration;
    const probeStartedAt = Date.now();
    socket.send('{"type":"ping"}');
    this.probeTimer = window.setTimeout(() => {
      this.probeTimer = null;
      if (this.lastFrameAt <= probeStartedAt) {
        this.dropConnection(socket, generation, 'Realtime resume probe timed out');
      }
    }, RESUME_PROBE_MS);
  };

  /** Abandons a connection that looks dead without waiting for the browser's close event. */
  private dropConnection(socket: WebSocket, generation: number, reason: string) {
    if (!this.isCurrentConnection(socket, generation) || this.intentionalClose) return;
    logRealtime('warn', 'connection_dead', { reason });
    this.socket = null;
    this.clearConnectionTimers();
    try {
      socket.close(DEAD_CONNECTION_CLOSE_CODE, reason);
    } catch {
      // Already closing.
    }
    this.reconnectAttempt = 0;
    this.scheduleReconnect();
  }

  private clearTimers() {
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    if (this.reauthTimer !== null) window.clearTimeout(this.reauthTimer);
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    if (this.stableConnectionTimer !== null) window.clearTimeout(this.stableConnectionTimer);
    if (this.invalidationTimer !== null) window.clearTimeout(this.invalidationTimer);
    this.reconnectTimer = null;
    this.reauthTimer = null;
    this.pingTimer = null;
    this.stableConnectionTimer = null;
    this.invalidationTimer = null;
  }

  private clearConnectionTimers() {
    if (this.reauthTimer !== null) window.clearTimeout(this.reauthTimer);
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    if (this.stableConnectionTimer !== null) window.clearTimeout(this.stableConnectionTimer);
    if (this.probeTimer !== null) window.clearTimeout(this.probeTimer);
    this.reauthTimer = null;
    this.pingTimer = null;
    this.stableConnectionTimer = null;
    this.probeTimer = null;
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private isCurrentConnection(socket: WebSocket, generation: number) {
    return this.socket === socket && this.connectionGeneration === generation;
  }

  private connect(reconnecting: boolean) {
    if (this.intentionalClose) return;
    if (
      this.socket?.readyState === WebSocket.OPEN ||
      this.socket?.readyState === WebSocket.CONNECTING
    ) {
      return;
    }
    this.clearReconnectTimer();
    this.clearConnectionTimers();
    this.onStatus(reconnecting ? 'RECONNECTING' : 'CONNECTING');
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = new URL('/api/v1/pos/realtime/stream', window.location.origin);
    url.protocol = protocol;
    url.searchParams.set('clientVersion', 'web-v1');
    if (this.cursor !== null) url.searchParams.set('after', String(this.cursor));
    if (import.meta.env.DEV) console.log('[realtime] connect', url.toString());
    const socket = new WebSocket(url, REALTIME_SUBPROTOCOL);
    const generation = ++this.connectionGeneration;
    this.socket = socket;

    socket.addEventListener('open', () => {
      if (!this.isCurrentConnection(socket, generation) || this.intentionalClose) return;
      if (import.meta.env.DEV) console.log('[realtime] open');
    });

    socket.addEventListener('message', (message) => {
      if (!this.isCurrentConnection(socket, generation) || this.intentionalClose) return;
      if (typeof message.data !== 'string') return;
      this.lastFrameAt = Date.now();
      let frame: RealtimeServerFrame | { type: 'pong' };
      try {
        frame = JSON.parse(message.data) as RealtimeServerFrame | { type: 'pong' };
      } catch {
        return;
      }
      if (frame.type === 'ready') {
        if (frame.schemaVersion !== REALTIME_SCHEMA_VERSION) {
          // This build is older than the server. Reconnecting cannot help; only a reload can.
          this.schemaMismatch = true;
          socket.close(4406, 'Realtime schema mismatch');
          return;
        }
        this.serverTimeOffset = frame.serverNowMs - Date.now();
        this.onServerTime(this.serverTimeOffset);
        if (frame.onlineUserIds) {
          this.applyOnlineUsers(frame.onlineUserIds);
          this.onStaffPresenceBatch?.(frame.onlineUserIds);
        }
        const reconnectIn = Math.max(1_000, frame.reauthAtMs - Date.now() - 5_000);
        this.reauthTimer = window.setTimeout(() => {
          if (!this.isCurrentConnection(socket, generation) || this.intentionalClose) return;
          this.expectedCloseGeneration = generation;
          socket.close(1000, 'Realtime reauthentication');
        }, reconnectIn);
        this.pingTimer = window.setInterval(() => {
          if (
            !this.isCurrentConnection(socket, generation) ||
            socket.readyState !== WebSocket.OPEN
          ) {
            return;
          }
          if (Date.now() - this.lastFrameAt > SILENT_CONNECTION_MS) {
            this.dropConnection(socket, generation, 'Realtime connection went silent');
            return;
          }
          socket.send('{"type":"ping"}');
        }, PING_INTERVAL_MS);
        void this.synchronize(frame.sync);
        return;
      }
      if (frame.type === 'events') this.enqueueEvents(frame.events, socket);
      if (frame.type === 'staff_presence') {
        this.applyStaffPresence(frame.userId, frame.isOnline, frame.lastSeenAt);
        this.onStaffPresence?.(frame.userId, frame.isOnline, frame.lastSeenAt);
      }
      if (frame.type === 'device_push_prompt') {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('propos:request-push-prompt', { detail: frame }));
        }
        this.onPushPromptRequested?.();
      }
      if (frame.type === 'staff_broadcast') {
        if (
          typeof window !== 'undefined' &&
          typeof window.dispatchEvent === 'function' &&
          typeof CustomEvent !== 'undefined'
        ) {
          window.dispatchEvent(new CustomEvent('propos:staff-broadcast', { detail: frame }));
        }
        if (frame.action === 'RESPONDED') {
          void this.queryClient.invalidateQueries({
            queryKey: ['owner-broadcasts'],
            refetchType: 'active',
          });
          void this.queryClient.invalidateQueries({
            queryKey: ['owner-broadcast-detail', frame.broadcastId],
            refetchType: 'active',
          });
        } else {
          void this.queryClient.invalidateQueries({
            queryKey: ['pos-active-broadcast'],
            refetchType: 'active',
          });
          void this.queryClient.invalidateQueries({
            queryKey: ['owner-broadcasts'],
            refetchType: 'active',
          });
          void this.queryClient.invalidateQueries({
            queryKey: ['owner-broadcast-detail', frame.broadcastId],
            refetchType: 'active',
          });
        }
        this.onStaffBroadcast?.(frame);
      }
    });

    socket.addEventListener('close', (event) => {
      if (import.meta.env.DEV) {
        console.log('[realtime] close', {
          code: event.code,
          reason: event.reason,
          wasClean: event.wasClean,
        });
      }
      if (!this.isCurrentConnection(socket, generation)) return;
      this.socket = null;
      this.clearConnectionTimers();
      if (this.intentionalClose) return;
      if (this.schemaMismatch) {
        // Stay on polling (status is not CONNECTED) and ask the user to reload.
        this.onStatus('RECONNECTING');
        if (typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
          window.dispatchEvent(new CustomEvent(REALTIME_UPDATE_REQUIRED_EVENT));
        }
        return;
      }
      if (this.expectedCloseGeneration === generation) {
        this.expectedCloseGeneration = null;
        this.connect(true);
        return;
      }
      logRealtime('warn', 'connection_closed', {
        code: event.code,
        clean: event.wasClean,
        reconnectAttempt: this.reconnectAttempt + 1,
      });
      this.scheduleReconnect();
    });
    socket.addEventListener('error', (event) => {
      if (import.meta.env.DEV) console.error('[realtime] error', event);
      if (!this.isCurrentConnection(socket, generation) || this.intentionalClose) return;
      socket.close();
    });
  }

  private enqueueEvents(events: RealtimeEventV1[], socket: WebSocket) {
    this.onEvents?.(events);
    this.eventQueue = this.eventQueue
      .then(() => this.receiveEvents(events))
      .catch(() => {
        if (this.socket === socket) socket.close(1012, 'Realtime event processing failed');
      });
  }

  receiveBroadcastEvents(events: RealtimeEventV1[]) {
    this.eventQueue = this.eventQueue.then(() => this.receiveEvents(events)).catch(() => undefined);
  }

  applyStaffPresence(userId: string, isOnline: boolean, lastSeenAt: number) {
    const resolvedLastSeenAt = lastSeenAt || Date.now();
    this.queryClient.setQueriesData<
      Array<{ id: string; isOnline?: boolean; lastSeenAt?: number | null }>
    >({ queryKey: ['staff-employees-list'] }, (old) => {
      if (!old) return old;
      return old.map((emp) =>
        emp.id === userId ? { ...emp, isOnline, lastSeenAt: resolvedLastSeenAt } : emp,
      );
    });
    window.dispatchEvent(
      new CustomEvent('propos:staff-presence', {
        detail: { userId, isOnline, lastSeenAt: resolvedLastSeenAt },
      }),
    );
  }

  applyOnlineUsers(onlineUserIds: string[]) {
    const onlineSet = new Set(onlineUserIds);
    this.queryClient.setQueriesData<
      Array<{ id: string; isOnline?: boolean; lastSeenAt?: number | null }>
    >({ queryKey: ['staff-employees-list'] }, (old) => {
      if (!old) return old;
      return old.map((emp) => ({
        ...emp,
        isOnline: onlineSet.has(emp.id),
        lastSeenAt: onlineSet.has(emp.id) ? Date.now() : (emp.lastSeenAt ?? null),
      }));
    });
    window.dispatchEvent(
      new CustomEvent('propos:staff-presence-batch', {
        detail: { onlineUserIds },
      }),
    );
  }

  private scheduleReconnect() {
    if (this.intentionalClose || this.reconnectTimer !== null) return;
    this.onStatus('RECONNECTING');
    const base = BACKOFF_MS[Math.min(this.reconnectAttempt, BACKOFF_MS.length - 1)]!;
    const delay = Math.round(base * (0.8 + Math.random() * 0.4));
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect(true);
    }, delay);
  }

  private async receiveEvents(events: RealtimeEventV1[]) {
    if (this.syncing) {
      this.bufferedEvents.push(...events);
      return;
    }
    const sorted = events.toSorted((a, b) => a.sequence - b.sequence);
    const processAt = async (index: number): Promise<void> => {
      const event = sorted[index];
      if (!event) return;
      if (
        this.seenEventIds.has(event.eventId) ||
        (this.cursor !== null && event.sequence <= this.cursor)
      ) {
        return processAt(index + 1);
      }
      if (this.cursor !== null && event.sequence > this.cursor + 1) {
        if (this.intentionalClose) {
          // Follower tab: it has no socket and cannot replay. Waiting for a sync that never
          // comes would buffer every later event forever, so refetch and continue from here.
          void this.fullSync(true);
          this.routeEvent(event, true);
          this.advanceCursor(event.sequence, event.eventId);
          return processAt(index + 1);
        }
        this.bufferedEvents.push(event);
        await this.synchronize();
        return;
      }
      this.routeEvent(event, true);
      this.advanceCursor(event.sequence, event.eventId);
      return processAt(index + 1);
    };
    await processAt(0);
  }

  private async synchronize(initialResponse?: RealtimeSyncResponse) {
    if (this.syncing || this.intentionalClose) return;
    this.syncing = true;
    try {
      const response =
        initialResponse ??
        (await apiRequest<RealtimeSyncResponse>(
          `/api/v1/pos/realtime/sync${this.cursor === null ? '' : `?after=${this.cursor}`}`,
        ));
      this.serverTimeOffset = response.serverNowMs - Date.now();
      this.onServerTime(this.serverTimeOffset);
      if (response.mode === 'FULL_SYNC') {
        logRealtime('info', 'full_sync', {
          reason: response.reason,
          cursor: response.cursor,
        });
        void this.fullSync();
        this.setCursor(response.cursor);
      } else {
        logRealtime('info', 'replay', {
          fromSequence: response.fromSequence,
          toSequence: response.toSequence,
          events: response.events.length,
        });
        await this.receiveReplay(response.events);
        this.setCursor(response.toSequence);
      }
      if (this.cursor !== null) this.onSynced?.(this.cursor);
      this.onStatus('CONNECTED');
      if (this.stableConnectionTimer !== null) {
        window.clearTimeout(this.stableConnectionTimer);
      }
      this.stableConnectionTimer = window.setTimeout(() => {
        this.stableConnectionTimer = null;
        this.reconnectAttempt = 0;
      }, STABLE_CONNECTION_MS);
    } catch {
      this.socket?.close(1012, 'Realtime sync failed');
      return;
    } finally {
      this.syncing = false;
    }

    const buffered = this.bufferedEvents;
    this.bufferedEvents = [];
    if (buffered.length > 0) await this.receiveEvents(buffered);
  }

  private async receiveReplay(events: RealtimeEventV1[]) {
    const processAt = async (index: number): Promise<void> => {
      const event = events[index];
      if (!event) return;
      if (this.seenEventIds.has(event.eventId)) return processAt(index + 1);
      const isRecent = Date.now() + this.serverTimeOffset - event.occurredAtMs < 20_000;
      this.routeEvent(event, isRecent);
      this.advanceCursor(event.sequence, event.eventId);
      return processAt(index + 1);
    };
    await processAt(0);
  }

  private isOwnMutation(event: RealtimeEventV1) {
    if (!event.clientMutationId) return false;
    try {
      const recent = JSON.parse(
        sessionStorage.getItem('propos:recent-mutations') ?? '[]',
      ) as Array<{
        id: string;
        at: number;
      }>;
      const now = Date.now();
      return recent.some(
        (item) =>
          now - item.at < 60_000 &&
          (event.clientMutationId === item.id || event.clientMutationId!.startsWith(`${item.id}:`)),
      );
    } catch {
      return false;
    }
  }

  private routeEvent(event: RealtimeEventV1, isLive: boolean) {
    if (
      isLive &&
      event.type === 'pos.print_job.updated' &&
      event.data.reason === 'PRINT_JOB_STARTED'
    ) {
      recordPwaPrintTcpStart(event.data.printJobId, event.eventId);
    }
    if (this.isOwnMutation(event)) return;
    if (event.type === 'pos.order.closed' && event.aggregate.type === 'ORDER') {
      const status =
        event.data.reason === 'CHECKOUT_COMPLETED'
          ? 'PAID'
          : event.data.reason === 'CANCELLED'
            ? 'CANCELLED'
            : null;
      if (status) {
        // A confirmed remote closure is terminal: let active editors leave immediately,
        // even if the subsequent quote refresh is slow or the network is unavailable.
        void this.queryClient.cancelQueries({
          queryKey: ['pos-order-quote', event.aggregate.id],
          exact: true,
        });
        this.queryClient.setQueryData<RefreshableOrderQuote>(
          ['pos-order-quote', event.aggregate.id],
          (current) => {
            if (
              !current ||
              current.order.id !== event.aggregate.id ||
              current.order.version > event.aggregate.version
            )
              return current;
            return {
              ...current,
              order: { ...current.order, status, version: event.aggregate.version },
            };
          },
        );
      }
    }
    const overviewDeltaApplied = this.applyOverviewDelta(event);
    for (const topic of event.topics) {
      if (overviewDeltaApplied && (topic === 'pos.orders' || topic === 'pos.tables')) continue;
      this.pendingTopics.add(topic);
    }
    if (event.topics.includes(`pos.order:${event.aggregate.id}`)) {
      this.pendingOrderIds.add(event.aggregate.id);
    }
    if (isLive && event.type === 'pos.order.closed' && event.data.reason === 'CHECKOUT_COMPLETED') {
      playPosSound('PAYMENT_SUCCESS', { dedupeKey: `payment:${event.aggregate.id}` });
    }
    if (isLive && event.type === 'pos.print_job.updated') {
      const docName = formatPrintDocumentName(event.data.documentType, event.data.printerRole);
      if (event.data.reason === 'PRINT_JOB_COMPLETED') {
        toast.success(`🖨️ In thành công ${docName}`);
        playPosSound('NOTIFICATION_CHIME', { dedupeKey: `print_job:${event.eventId}` });
      } else if (event.data.reason === 'PRINT_JOB_FAILED') {
        const errorMsg = event.data.failureMessage || 'Lỗi máy in hoặc không thể kết nối';
        toast.error(`❌ In ${docName} thất bại: ${errorMsg}`);
        playPosSound('NOTIFICATION_CHIME', { dedupeKey: `print_job:${event.eventId}` });
      } else if (event.data.reason === 'PRINT_JOB_UNCERTAIN') {
        const warnMsg = event.data.failureMessage || 'Mất kết nối máy in trong quá trình in';
        toast.warning(`⚠️ Không thể xác nhận in ${docName}: ${warnMsg}`);
        playPosSound('NOTIFICATION_CHIME', { dedupeKey: `print_job:${event.eventId}` });
      }
    }
    this.scheduleInvalidationFlush();
  }

  private applyOverviewDelta(event: RealtimeEventV1) {
    const delta = event.data.overviewDelta;
    if (!delta) return false;
    const state = this.queryClient.getQueryState(['pos-overview']);
    if (!state || state.isInvalidated || state.fetchStatus !== 'idle') return false;
    const current = this.queryClient.getQueryData<PosOverviewSnapshot>(['pos-overview']);
    const merged = mergePosOverviewDelta(current, delta);
    if (!merged.complete || !merged.snapshot) return false;
    this.queryClient.setQueryData(['pos-overview'], merged.snapshot);
    this.queryClient.setQueryData<PosOverviewTable[]>(['pos-tables'], merged.snapshot.tables);
    this.queryClient.setQueryData<PosOverviewOrder[]>(['pos-orders-list'], merged.snapshot.orders);
    return true;
  }

  private scheduleInvalidationFlush() {
    if (this.invalidationTimer !== null) return;
    this.invalidationTimer = window.setTimeout(() => {
      this.invalidationTimer = null;
      const topics = new Set(this.pendingTopics);
      const orderIds = [...this.pendingOrderIds];
      this.pendingTopics.clear();
      this.pendingOrderIds.clear();
      const invalidations: Array<Promise<unknown>> = [];
      if (topics.has('pos.print_jobs')) {
        invalidations.push(
          this.queryClient.invalidateQueries({
            queryKey: ['pos-print-jobs'],
            refetchType: 'active',
          }),
        );
      }
      if (topics.has('pos.print_config')) {
        invalidations.push(
          this.queryClient.invalidateQueries({
            queryKey: ['pos-print-settings'],
            refetchType: 'active',
          }),
          this.queryClient.invalidateQueries({
            queryKey: ['pos-print-bootstrap'],
            refetchType: 'active',
          }),
          // Store settings (POS theme included) ride on the same config event.
          this.queryClient.invalidateQueries({
            queryKey: ['pos-context'],
            refetchType: 'active',
          }),
        );
      }
      if (topics.has('pos.tables') || topics.has('pos.orders')) {
        invalidations.push(
          this.queryClient.invalidateQueries({ queryKey: ['pos-overview'], refetchType: 'active' }),
          this.queryClient.invalidateQueries({ queryKey: ['pos-tables'], refetchType: 'active' }),
        );
      }
      if (
        topics.has('guest.orders') ||
        topics.has('guest.services') ||
        topics.has('guest.table-open-requests')
      ) {
        invalidations.push(
          this.queryClient.invalidateQueries({
            queryKey: ['pos-notification-summary'],
            refetchType: 'active',
          }),
        );
      }
      if (topics.has('guest.orders')) {
        invalidations.push(
          this.queryClient.invalidateQueries({
            queryKey: ['pos-staff-all-qr-orders'],
            refetchType: 'active',
          }),
        );
      }
      if (
        topics.has('pos.orders') ||
        topics.has('guest.orders') ||
        topics.has('guest.services') ||
        topics.has('guest.table-open-requests')
      ) {
        invalidations.push(
          this.queryClient.invalidateQueries({
            queryKey: ['staff-notification-audit'],
            refetchType: 'active',
          }),
        );
      }
      for (const orderId of orderIds) {
        invalidations.push(
          this.queryClient.invalidateQueries({
            queryKey: ['pos-order-quote', orderId],
            refetchType: 'active',
          }),
          this.queryClient.invalidateQueries({
            queryKey: ['pos-order-detail', orderId],
            refetchType: 'active',
          }),
        );
      }
      void Promise.all(invalidations);
    }, 75);
  }

  /**
   * Follower tab: the leader finished a replay or full sync. Events in that gap were not
   * broadcast, so refetch POS data and continue from the leader's cursor.
   */
  catchUpWithLeader(cursor: number) {
    if (!this.intentionalClose) return;
    if (this.cursor !== null && this.cursor >= cursor) return;
    void this.fullSync(true);
    this.setCursor(cursor);
  }

  /**
   * Refetches every active POS query. Not awaited by callers: a slow refetch must not hold
   * `syncing` and block live events. `force` also refetches data loaded in the last 10 s.
   */
  private fullSync(force = false) {
    return this.queryClient.invalidateQueries({
      predicate: (query) => {
        // Do not immediately invalidate fresh queries that were loaded within the last 10s on initial mount
        if (!force && Date.now() - query.state.dataUpdatedAt < 10_000) {
          return false;
        }
        const root = query.queryKey[0];
        return (
          root === 'pos-tables' ||
          root === 'pos-overview' ||
          root === 'pos-notification-summary' ||
          root === 'pos-staff-all-qr-orders' ||
          root === 'pos-order-quote' ||
          root === 'pos-order-detail' ||
          root === 'pos-print-settings' ||
          root === 'pos-print-bootstrap' ||
          root === 'pos-context' ||
          root === 'guest-order-requests' ||
          root === 'service-requests' ||
          root === 'table-open-requests' ||
          root === 'staff-notification-audit' ||
          root === 'pos-active-broadcast' ||
          root === 'owner-broadcasts'
        );
      },
      refetchType: 'active',
    });
  }

  private setCursor(sequence: number) {
    this.cursor = sequence;
    sessionStorage.setItem(this.cursorKey, String(sequence));
  }

  private advanceCursor(sequence: number, eventId: string) {
    this.seenEventIds.add(eventId);
    if (this.seenEventIds.size > 1_000) {
      const oldest = this.seenEventIds.values().next().value as string | undefined;
      if (oldest) this.seenEventIds.delete(oldest);
    }
    this.setCursor(sequence);
  }
}
