import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

import { apiRequest } from '@client/lib/api';
import {
  pollingIntervalForRealtime,
  PosRealtimeClient,
  type RealtimeConnectionStatus,
} from './client';
import type { RealtimeEventV1, RealtimeServerFrame } from '@contracts/realtime';

import type { AuthContextResponse } from '@contracts/auth';

interface RealtimeStaffContext {
  storeId: string;
  capabilities?: { posRealtime?: boolean };
}

interface RealtimeContextValue {
  status: RealtimeConnectionStatus;
  serverTimeOffsetMs: number;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  status: 'DISABLED',
  serverTimeOffsetMs: 0,
});

type RealtimeCoordinatorMessage =
  | { type: 'STATUS'; status: RealtimeConnectionStatus }
  | { type: 'SERVER_TIME'; offsetMs: number }
  | { type: 'EVENTS'; events: RealtimeEventV1[] }
  | { type: 'SYNCED'; cursor: number }
  | { type: 'PUSH_PROMPT_REQUESTED' }
  | { type: 'STAFF_PRESENCE'; userId: string; isOnline: boolean; lastSeenAt: number }
  | { type: 'STAFF_PRESENCE_BATCH'; onlineUserIds: string[] }
  | {
      type: 'STAFF_BROADCAST';
      frame: Extract<RealtimeServerFrame, { type: 'staff_broadcast' }>;
    };

/** True below a RealtimeProvider, so a nested one does not open a second connection. */
const RealtimeHostedContext = createContext(false);

/**
 * Owns the store's realtime connection. The POS route mounts one above its screen transition
 * so opening or leaving a table keeps the socket; the providers the screens still render
 * themselves then pass through.
 */
export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const hosted = useContext(RealtimeHostedContext);
  if (hosted) return children;
  return <RealtimeConnectionProvider>{children}</RealtimeConnectionProvider>;
}

function RealtimeConnectionProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<RealtimeConnectionStatus>('DISABLED');
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState(0);
  const context = useQuery({
    queryKey: ['pos-context'],
    queryFn: () => apiRequest<RealtimeStaffContext>('/api/v1/pos/context'),
    staleTime: Infinity,
    refetchOnMount: false,
    retry: false,
  });
  const authContext = useQuery({
    queryKey: ['auth-context'],
    queryFn: () => apiRequest<AuthContextResponse>('/api/v1/auth/context'),
    staleTime: Infinity,
    refetchOnMount: false,
  });
  const storeId = context.data?.storeId ?? authContext.data?.actor?.storeId;
  const enabled = context.data?.capabilities?.posRealtime !== false && Boolean(storeId);

  useEffect(() => {
    if (!enabled || !storeId) {
      setStatus('DISABLED');
      return undefined;
    }
    const tabId = crypto.randomUUID();
    const channelName = `propos:realtime:${storeId}`;
    const leaseKey = `${channelName}:lease`;
    const messageKey = `${channelName}:message`;
    const channel =
      typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(channelName);
    let leader = false;
    let stopped = false;

    const post = (message: RealtimeCoordinatorMessage) => {
      // eslint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel has no targetOrigin parameter.
      channel?.postMessage(message);
      try {
        localStorage.setItem(
          messageKey,
          JSON.stringify({ source: tabId, nonce: crypto.randomUUID(), message }),
        );
      } catch {
        // BroadcastChannel remains the primary transport.
      }
    };

    const client = new PosRealtimeClient(
      storeId,
      queryClient,
      (nextStatus) => {
        if (!leader) return;
        setStatus(nextStatus);
        post({ type: 'STATUS', status: nextStatus });
      },
      (offsetMs) => {
        if (!leader) return;
        setServerTimeOffsetMs(offsetMs);
        post({ type: 'SERVER_TIME', offsetMs });
      },
      (events) => {
        if (leader) post({ type: 'EVENTS', events });
      },
      () => {
        if (leader) post({ type: 'PUSH_PROMPT_REQUESTED' });
      },
      (userId, isOnline, lastSeenAt) => {
        if (leader) post({ type: 'STAFF_PRESENCE', userId, isOnline, lastSeenAt });
      },
      (onlineUserIds) => {
        if (leader) post({ type: 'STAFF_PRESENCE_BATCH', onlineUserIds });
      },
      (staffBroadcastFrame) => {
        if (leader) post({ type: 'STAFF_BROADCAST', frame: staffBroadcastFrame });
      },
      (cursor) => {
        if (leader) post({ type: 'SYNCED', cursor });
      },
    );

    const receive = (message: RealtimeCoordinatorMessage) => {
      if (leader) return;
      if (message.type === 'STATUS') setStatus(message.status);
      if (message.type === 'SERVER_TIME') setServerTimeOffsetMs(message.offsetMs);
      if (message.type === 'EVENTS') client.receiveBroadcastEvents(message.events);
      if (message.type === 'SYNCED') client.catchUpWithLeader(message.cursor);
      if (message.type === 'STAFF_PRESENCE') {
        client.applyStaffPresence(message.userId, message.isOnline, message.lastSeenAt);
      }
      if (message.type === 'STAFF_PRESENCE_BATCH') {
        client.applyOnlineUsers(message.onlineUserIds);
      }
      if (message.type === 'PUSH_PROMPT_REQUESTED') {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('propos:request-push-prompt'));
        }
      }
      if (message.type === 'STAFF_BROADCAST') {
        if (
          typeof window !== 'undefined' &&
          typeof window.dispatchEvent === 'function' &&
          typeof CustomEvent !== 'undefined'
        ) {
          window.dispatchEvent(
            new CustomEvent('propos:staff-broadcast', { detail: message.frame }),
          );
        }
        if (message.frame.action === 'RESPONDED') {
          void queryClient.invalidateQueries({
            queryKey: ['owner-broadcasts'],
            refetchType: 'active',
          });
          void queryClient.invalidateQueries({
            queryKey: ['owner-broadcast-detail', message.frame.broadcastId],
            refetchType: 'active',
          });
        } else {
          void queryClient.invalidateQueries({
            queryKey: ['pos-active-broadcast'],
            refetchType: 'active',
          });
          void queryClient.invalidateQueries({
            queryKey: ['owner-broadcasts'],
            refetchType: 'active',
          });
          void queryClient.invalidateQueries({
            queryKey: ['owner-broadcast-detail', message.frame.broadcastId],
            refetchType: 'active',
          });
        }
      }
    };

    const onChannelMessage = (event: MessageEvent<RealtimeCoordinatorMessage>) => {
      receive(event.data);
    };
    channel?.addEventListener('message', onChannelMessage);

    const readLease = () => {
      try {
        return JSON.parse(localStorage.getItem(leaseKey) ?? 'null') as {
          owner: string;
          expiresAt: number;
        } | null;
      } catch {
        return null;
      }
    };

    const coordinate = () => {
      if (stopped) return;
      const now = Date.now();
      const current = readLease();
      if (!current || current.owner === tabId || current.expiresAt <= now) {
        try {
          localStorage.setItem(leaseKey, JSON.stringify({ owner: tabId, expiresAt: now + 12_000 }));
        } catch {
          if (!leader) {
            leader = true;
            client.start();
          }
          return;
        }
      }
      const confirmed = readLease();
      const shouldLead = confirmed?.owner === tabId;
      if (shouldLead && !leader) {
        leader = true;
        client.start();
      } else if (!shouldLead && leader) {
        leader = false;
        client.stop('RECONNECTING');
      } else if (!shouldLead) {
        setStatus((currentStatus) => (currentStatus === 'DISABLED' ? 'CONNECTING' : currentStatus));
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key === leaseKey) coordinate();
      if (event.key !== messageKey || !event.newValue) return;
      try {
        const envelope = JSON.parse(event.newValue) as {
          source: string;
          message: RealtimeCoordinatorMessage;
        };
        if (envelope.source !== tabId) receive(envelope.message);
      } catch {
        // Ignore malformed cross-tab messages.
      }
    };
    window.addEventListener('storage', onStorage);
    coordinate();
    const heartbeat = window.setInterval(coordinate, 4_000);

    return () => {
      stopped = true;
      window.clearInterval(heartbeat);
      window.removeEventListener('storage', onStorage);
      channel?.removeEventListener('message', onChannelMessage);
      channel?.close();
      const current = readLease();
      if (current?.owner === tabId) localStorage.removeItem(leaseKey);
      leader = false;
      client.stop();
    };
  }, [enabled, queryClient, storeId]);

  const value = useMemo(() => ({ status, serverTimeOffsetMs }), [serverTimeOffsetMs, status]);
  return (
    <RealtimeHostedContext.Provider value>
      <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>
    </RealtimeHostedContext.Provider>
  );
}

export function useRealtime() {
  return useContext(RealtimeContext);
}

export function usePosPollingInterval(fallbackMs: number): number | false {
  const { status } = useRealtime();
  return pollingIntervalForRealtime(status, fallbackMs);
}
