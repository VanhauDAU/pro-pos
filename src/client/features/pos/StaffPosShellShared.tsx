import {
  BellFilled,
  BellOutlined,
  DownOutlined,
  LogoutOutlined,
  MessageOutlined,
  PhoneOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Avatar, Button, Dropdown, Modal, Spin, Tooltip } from 'antd';
import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import type { AuthContextResponse } from '@contracts/auth';
import type { PosStaffContext } from '@contracts/pos';
import type {
  GuestOrderRequestDto,
  ServiceRequestDto,
  TableOpenRequestDto,
} from '@contracts/qr-order';

import areaIcon from '@client/assets/navigation/nav-khu-vuc.webp';
import qrIcon from '@client/assets/navigation/nav-qr-order.webp';
import moreIcon from '@client/assets/navigation/nav-them.webp';
import { apiRequest } from '@client/lib/api';
import { WeatherChip } from '@client/features/weather/WeatherChip';
import { playPosSound, warmPosSounds } from '@client/lib/sound';
import { usePosPollingInterval, useRealtime } from '@client/realtime/RealtimeProvider';

import { PosNotificationTracker } from './pos-notification-tracker';
import { StaffBroadcastModal } from './StaffBroadcastModal';
import type { PosActiveBroadcastDto } from '@contracts/staff-broadcast';

const QrOrderConfirmModal = lazy(async () => {
  const module = await import('./QrOrderConfirmModal');
  return { default: module.QrOrderConfirmModal };
});

const BRAND = '#0975f7';
const logoBlack = '/pro-pos-logo-black.svg';
type StaffContext = PosStaffContext;

interface PosNotificationSummary {
  guestOrders: GuestOrderRequestDto[];
  serviceRequests: ServiceRequestDto[];
  tableOpenRequests: TableOpenRequestDto[];
  counts: {
    guestOrders: number;
    serviceRequests: number;
    tableOpenRequests: number;
  };
  serverNowMs: number;
}

interface PosNotificationsContextValue {
  data: PosNotificationSummary | undefined;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  refetch: () => Promise<unknown>;
  qrConfirmModalOpen: boolean;
  setQrConfirmModalOpen: (open: boolean) => void;
}

const PosNotificationsContext = createContext<PosNotificationsContextValue | null>(null);

function PosNotificationWatcher() {
  const navigate = useNavigate();
  const notifications = usePosNotifications();
  const trackerRef = useRef(new PosNotificationTracker());

  useEffect(() => {
    const data = notifications.data;
    if (!data) return;

    for (const event of trackerRef.current.observe(data)) {
      playPosSound(event.sound, { dedupeKey: event.dedupeKey });

      if (event.kind === 'GUEST_ORDER') {
        const req = event.request;
        // Automatically pop up the QR order confirmation modal
        notifications.setQrConfirmModalOpen(true);
        const itemCount =
          req.items?.reduce((sum, item) => sum + (item.quantity || 1), 0) || req.items?.length || 0;
        toast.info(
          `🔔 Yêu cầu gọi món - ${req.tableName}${req.customerName ? ` (${req.customerName})` : ''}`,
          {
            description: `${req.customerName ? `Khách: ${req.customerName} • ` : ''}${req.tableName} (${req.areaName}) vừa gửi yêu cầu gọi món (${itemCount} món)`,
            duration: 8000,
            action: {
              label: 'Xem ngay',
              onClick: () => {
                notifications.setQrConfirmModalOpen(true);
              },
            },
          },
        );
      } else if (event.kind === 'SERVICE_REQUEST') {
        const sr = event.request;
        if (sr.type === 'CALL_STAFF') {
          toast.warning(
            `🔔 Gọi nhân viên - ${sr.tableName}${sr.customerName ? ` (${sr.customerName})` : ''}`,
            {
              description: `${sr.customerName ? `Khách: ${sr.customerName} • ` : ''}${sr.tableName} (${sr.areaName}) đang gọi nhân viên hỗ trợ`,
              duration: 8000,
              action: {
                label: 'Xem ngay',
                onClick: () => navigate('/pos/qr-order'),
              },
            },
          );
        } else if (sr.type === 'CHECKOUT_REQUEST') {
          toast.info(
            `💳 Yêu cầu thanh toán - ${sr.tableName}${sr.customerName ? ` (${sr.customerName})` : ''}`,
            {
              description: `${sr.customerName ? `Khách: ${sr.customerName} • ` : ''}${sr.tableName} (${sr.areaName}) vừa yêu cầu thanh toán`,
              duration: 8000,
              action: {
                label: 'Xem ngay',
                onClick: () => navigate('/pos/qr-order'),
              },
            },
          );
        }
      } else {
        const tor = event.request;
        toast.info(
          `🪑 Yêu cầu mở bàn - ${tor.tableName}${tor.customerName ? ` (${tor.customerName})` : ''}`,
          {
            description: `${tor.customerName ? `Khách: ${tor.customerName} • ` : ''}Yêu cầu mở ${tor.tableName} (${tor.areaName})`,
            duration: 8000,
            action: {
              label: 'Xem ngay',
              onClick: () => navigate('/pos/qr-order'),
            },
          },
        );
      }
    }
  }, [notifications.data, navigate, notifications]);

  return null;
}

export function PosNotificationsProvider({ children }: { children: React.ReactNode }) {
  const pollingInterval = usePosPollingInterval(15_000);
  const { status: realtimeStatus } = useRealtime();
  const [qrConfirmModalOpen, setQrConfirmModalOpen] = useState(false);
  const [backgroundReady, setBackgroundReady] = useState(false);
  const authContext = useQuery({
    queryKey: ['auth-context'],
    queryFn: () => apiRequest<AuthContextResponse>('/api/v1/auth/context'),
    staleTime: Infinity,
    refetchOnMount: false,
  });
  const context = useQuery({
    queryKey: ['pos-context'],
    queryFn: () => apiRequest<StaffContext>('/api/v1/pos/context'),
    staleTime: Infinity,
    refetchOnMount: false,
  });
  const canHandleQr =
    context.data?.permissions?.includes('qr_order.handle') ||
    context.data?.permissions?.includes('order.manage');
  const summary = useQuery({
    queryKey: ['pos-notification-summary'],
    queryFn: ({ signal }) =>
      apiRequest<PosNotificationSummary>('/api/v1/pos/qr-orders/summary', { signal }),
    enabled: Boolean(canHandleQr && backgroundReady),
    staleTime: 30_000,
    refetchOnMount: false,
    // Reconcile pending requests even when a half-open socket still looks connected.
    refetchInterval: pollingInterval || 60_000,
  });
  const value = useMemo<PosNotificationsContextValue>(
    () => ({
      data: summary.data,
      isLoading: summary.isLoading,
      isError: summary.isError,
      isFetching: summary.isFetching,
      refetch: summary.refetch,
      qrConfirmModalOpen,
      setQrConfirmModalOpen,
    }),
    [
      summary.data,
      summary.isError,
      summary.isFetching,
      summary.isLoading,
      summary.refetch,
      qrConfirmModalOpen,
    ],
  );
  useEffect(() => {
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (idleWindow.requestIdleCallback) {
      const id = idleWindow.requestIdleCallback(() => setBackgroundReady(true), { timeout: 2_000 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(() => setBackgroundReady(true), 750);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => {
    if (realtimeStatus !== 'CONNECTED') return undefined;
    const warm = () =>
      warmPosSounds(['NEW_QR_ORDER', 'TABLE_OPEN_REQUEST', 'CHECKOUT_REQUEST', 'PAYMENT_SUCCESS']);
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (idleWindow.requestIdleCallback) {
      const id = idleWindow.requestIdleCallback(warm, { timeout: 5_000 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(warm, 1_000);
    return () => window.clearTimeout(id);
  }, [realtimeStatus]);
  const queryClient = useQueryClient();
  // A push or a foreground transition may be the only signal after a dropped socket.
  useEffect(() => {
    const refresh = (kind?: string) => {
      if (!kind || kind === 'STAFF_BROADCAST') {
        void queryClient.invalidateQueries({ queryKey: ['pos-active-broadcast'] });
      }
      if (
        canHandleQr &&
        (!kind ||
          ['QR_ORDER', 'CALL_STAFF', 'CHECKOUT_REQUEST', 'TABLE_OPEN_REQUEST'].includes(kind))
      ) {
        void queryClient.invalidateQueries({ queryKey: ['pos-notification-summary'] });
        void queryClient.invalidateQueries({ queryKey: ['staff-notification-audit'] });
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (
        event.data?.type === 'PUSH_NOTIFICATION_RECEIVED' &&
        event.data.payload?.storeId === context.data?.storeId
      )
        refresh(event.data.payload.kind);
    };
    const resume = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    return () => {
      navigator.serviceWorker?.removeEventListener('message', onMessage);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
    };
  }, [queryClient, canHandleQr, context.data?.storeId]);
  const broadcastPollingInterval = usePosPollingInterval(15_000);
  const activeBroadcast = useQuery({
    queryKey: ['pos-active-broadcast'],
    queryFn: () => apiRequest<PosActiveBroadcastDto | null>('/api/v1/pos/broadcasts/active'),
    staleTime: 5_000,
    refetchOnMount: true,
    refetchInterval: broadcastPollingInterval || 60_000,
  });

  const lastToastedBroadcastIdRef = useRef<string | null>(null);

  useEffect(() => {
    const broadcast = activeBroadcast.data;
    if (!broadcast) {
      if (lastToastedBroadcastIdRef.current) {
        toast.dismiss(`broadcast-${lastToastedBroadcastIdRef.current}`);
        lastToastedBroadcastIdRef.current = null;
      }
      return;
    }

    if (broadcast.id !== lastToastedBroadcastIdRef.current) {
      lastToastedBroadcastIdRef.current = broadcast.id;

      // Haptic feedback / vibrate on mobile phones if enabled
      if (
        broadcast.enableVibration !== false &&
        typeof navigator !== 'undefined' &&
        'vibrate' in navigator
      ) {
        try {
          if (broadcast.priority === 'URGENT' || broadcast.soundMode === 'ALARM') {
            navigator.vibrate([200, 100, 200, 100, 300]);
          } else {
            navigator.vibrate([150, 80, 150]);
          }
        } catch {
          // Non-blocking
        }
      }

      // If TOAST_ONLY, play sound here since modal won't be mounted
      if (broadcast.displayMode === 'TOAST_ONLY' && broadcast.soundMode !== 'SILENT') {
        if (broadcast.soundMode === 'ALARM' || broadcast.priority === 'URGENT') {
          playPosSound('CALL_STAFF');
        } else {
          playPosSound('NOTIFICATION_CHIME');
        }
      }

      const priorityPrefix =
        broadcast.priority === 'URGENT'
          ? '🚨 [Khẩn cấp] '
          : broadcast.priority === 'IMPORTANT'
            ? '⚠️ [Quan trọng] '
            : '📢 ';

      const title = `${priorityPrefix}${broadcast.title}`;
      const description = broadcast.message;
      const toastId = `broadcast-${broadcast.id}`;
      const duration = broadcast.autoDismissSeconds
        ? broadcast.autoDismissSeconds * 1000
        : broadcast.priority === 'URGENT'
          ? 12_000
          : broadcast.priority === 'IMPORTANT'
            ? 10_000
            : 8_000;

      const primaryButton = broadcast.buttons?.[0];
      const toastAction = primaryButton
        ? {
            label: primaryButton.label,
            onClick: () => {
              if (primaryButton.action === 'LINK' && primaryButton.url) {
                window.open(primaryButton.url, '_blank', 'noopener,noreferrer');
              }
              void apiRequest(`/api/v1/pos/broadcasts/${broadcast.id}/respond`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(authContext.data?.csrfToken
                    ? { 'X-CSRF-Token': authContext.data.csrfToken }
                    : {}),
                },
                body: JSON.stringify({
                  buttonId: primaryButton.id,
                  buttonLabel: primaryButton.label,
                }),
              }).finally(() => {
                void activeBroadcast.refetch();
              });
            },
          }
        : undefined;

      if (broadcast.priority === 'URGENT') {
        toast.error(title, {
          id: toastId,
          description,
          duration,
          action: toastAction,
        });
      } else if (broadcast.priority === 'IMPORTANT') {
        toast.warning(title, {
          id: toastId,
          description,
          duration,
          action: toastAction,
        });
      } else {
        toast.info(title, {
          id: toastId,
          description,
          duration,
          action: toastAction,
        });
      }
    }
  }, [activeBroadcast.data, authContext.data?.csrfToken, activeBroadcast]);

  useEffect(() => {
    const handleBroadcastEvent = () => {
      void queryClient.invalidateQueries({
        queryKey: ['pos-active-broadcast'],
        refetchType: 'active',
      });
    };
    window.addEventListener('propos:staff-broadcast', handleBroadcastEvent);
    return () => {
      window.removeEventListener('propos:staff-broadcast', handleBroadcastEvent);
    };
  }, [queryClient]);

  return (
    <PosNotificationsContext.Provider value={value}>
      <PosNotificationWatcher />
      {activeBroadcast.data && activeBroadcast.data.displayMode !== 'TOAST_ONLY' ? (
        <StaffBroadcastModal
          broadcast={activeBroadcast.data}
          csrfToken={authContext.data?.csrfToken}
          onClose={() => {
            activeBroadcast.refetch();
          }}
        />
      ) : null}
      {qrConfirmModalOpen ? (
        <Suspense
          fallback={
            <Modal
              open
              title="Xác nhận gọi món"
              footer={null}
              centered
              onCancel={() => setQrConfirmModalOpen(false)}
            >
              <div style={{ minHeight: 180, display: 'grid', placeItems: 'center' }}>
                <Spin tip="Đang tải danh sách gọi món..." />
              </div>
            </Modal>
          }
        >
          <QrOrderConfirmModal open onClose={() => setQrConfirmModalOpen(false)} />
        </Suspense>
      ) : null}
      {children}
    </PosNotificationsContext.Provider>
  );
}

export function usePosNotifications() {
  const value = useContext(PosNotificationsContext);
  if (!value) throw new Error('Missing PosNotificationsProvider');
  return value;
}

function StaffUserMenuPopup({
  displayName,
  roleName,
  storeName,
  loggingOut,
  onClose,
  onLogout,
}: {
  displayName: string;
  roleName: string;
  storeName?: string | undefined;
  loggingOut: boolean;
  onClose: () => void;
  onLogout: () => void;
}) {
  const initial = displayName ? displayName.slice(0, 1).toUpperCase() : 'U';

  return (
    <div className="staff-user-menu-pop">
      {/* Header Profile Card */}
      <div className="staff-user-menu-pop__profile">
        <Avatar
          size={40}
          className="staff-user-menu-pop__avatar"
          style={{
            background:
              'linear-gradient(135deg, var(--pos-primary, #0975f7) 0%, var(--skin-700, #0052cc) 100%)',
            color: '#fff',
            fontWeight: 700,
            fontSize: 16,
            boxShadow: '0 2px 8px rgba(9, 117, 247, 0.25)',
          }}
        >
          {initial}
        </Avatar>
        <div className="staff-user-menu-pop__info">
          <div className="staff-user-menu-pop__name" title={displayName}>
            {displayName}
          </div>
          <div className="staff-user-menu-pop__meta">
            <span className="staff-user-menu-pop__role">
              <span className="staff-user-menu-pop__role-dot" />
              <span>{roleName}</span>
            </span>
            {storeName ? (
              <span className="staff-user-menu-pop__store" title={storeName}>
                · {storeName}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="staff-user-menu-pop__divider" />

      {/* Support / Contact Section */}
      <div className="staff-user-menu-pop__section-title">Hỗ trợ kỹ thuật 24/7</div>

      <div className="staff-user-menu-pop__links">
        <a
          href="tel:0777464347"
          className="staff-user-menu-pop__link staff-user-menu-pop__link--phone"
          onClick={onClose}
        >
          <div className="staff-user-menu-pop__link-icon staff-user-menu-pop__link-icon--phone">
            <PhoneOutlined />
          </div>
          <div className="staff-user-menu-pop__link-content">
            <span className="staff-user-menu-pop__link-label">Gọi hỗ trợ trực tiếp</span>
            <strong className="staff-user-menu-pop__link-val">0777 464 347</strong>
          </div>
        </a>

        <a
          href="https://zalo.me/0816548150"
          target="_blank"
          rel="noopener noreferrer"
          className="staff-user-menu-pop__link staff-user-menu-pop__link--zalo"
          onClick={onClose}
        >
          <div className="staff-user-menu-pop__link-icon staff-user-menu-pop__link-icon--zalo">
            <MessageOutlined />
          </div>
          <div className="staff-user-menu-pop__link-content">
            <span className="staff-user-menu-pop__link-label">Nhắn tin qua Zalo</span>
            <strong className="staff-user-menu-pop__link-val">0816 548 150</strong>
          </div>
        </a>
      </div>

      <div className="staff-user-menu-pop__divider" />

      {/* Logout Action */}
      <button
        type="button"
        className="staff-user-menu-pop__logout"
        onClick={() => {
          onClose();
          onLogout();
        }}
        disabled={loggingOut}
      >
        <span className="staff-user-menu-pop__logout-icon">
          <LogoutOutlined />
        </span>
        <span className="staff-user-menu-pop__logout-text">
          {loggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}
        </span>
      </button>
    </div>
  );
}

export function StaffHeader({
  context,
  searchSlot,
  onOpenNotifications,
}: {
  context: AuthContextResponse | undefined;
  searchSlot?: React.ReactNode;
  onOpenNotifications: () => void;
}) {
  const { status } = useRealtime();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [modal, holder] = Modal.useModal();
  const [loggingOut, setLoggingOut] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const { data: notificationsData, setQrConfirmModalOpen } = usePosNotifications();
  const pendingQrCount =
    (notificationsData?.counts.guestOrders ?? 0) +
    (notificationsData?.counts.tableOpenRequests ?? 0);
  const showQrBell = pendingQrCount > 0;

  const pendingNotificationCount =
    (notificationsData?.counts.guestOrders ?? 0) +
    (notificationsData?.counts.serviceRequests ?? 0) +
    (notificationsData?.counts.tableOpenRequests ?? 0);

  const logout = () => {
    modal.confirm({
      title: 'Đăng xuất tài khoản',
      icon: <LogoutOutlined style={{ color: '#ff4d4f' }} />,
      content: 'Bạn có chắc chắn muốn đăng xuất khỏi hệ thống POS?',
      okText: 'Đăng xuất',
      okButtonProps: { danger: true, loading: loggingOut },
      cancelText: 'Hủy',
      onOk: async () => {
        try {
          setLoggingOut(true);
          const csrfToken = context?.csrfToken;
          if (csrfToken) {
            await apiRequest('/api/v1/auth/logout', {
              method: 'POST',
              headers: { 'X-CSRF-Token': csrfToken },
            });
          }
          await queryClient.invalidateQueries({ queryKey: ['auth-context'] });
          queryClient.clear();
          navigate('/?tab=employee', { replace: true });
        } catch {
          await queryClient.invalidateQueries({ queryKey: ['auth-context'] });
          queryClient.clear();
          navigate('/?tab=employee', { replace: true });
        } finally {
          setLoggingOut(false);
        }
      },
    });
  };

  return (
    <header className="staff-pos-header">
      {holder}
      <div className="staff-pos-header__left">
        <div className="staff-pos-brand" title="Pro POS">
          <img src={logoBlack} alt="Pro POS" className="staff-pos-brand__logo" />
        </div>
        {searchSlot ? <div className="staff-pos-header__search">{searchSlot}</div> : null}
      </div>
      <Tooltip
        title={
          status === 'CONNECTED'
            ? 'Đồng bộ trực tiếp (Realtime)'
            : status === 'DISABLED'
              ? 'Cập nhật định kỳ'
              : 'Đang kết nối lại...'
        }
      >
        <div
          className={`staff-pos-sync-badge staff-pos-sync-badge--${status.toLowerCase()}`}
          aria-label="Trạng thái kết nối"
          role="status"
          aria-live="polite"
        >
          <span className="staff-pos-sync-dot" />
          <span className="staff-pos-sync-label">
            {status === 'CONNECTED'
              ? 'Trực tiếp'
              : status === 'DISABLED'
                ? 'Định kỳ'
                : 'Kết nối lại'}
          </span>
        </div>
      </Tooltip>
      <WeatherChip />
      {showQrBell ? (
        <button
          type="button"
          className={`pos-qr-bell-btn pos-qr-bell-btn--header ${pendingQrCount > 0 ? 'pos-qr-bell-btn--shake' : ''}`}
          onClick={() => setQrConfirmModalOpen(true)}
          title="Xác nhận gọi món qua QR"
        >
          <span className="pos-qr-bell-btn__icon">
            <BellFilled />
          </span>
          <span className="pos-qr-bell-btn__text">Gọi món qua QR</span>
          {pendingQrCount > 0 ? (
            <span className="pos-qr-bell-btn__badge">{pendingQrCount}</span>
          ) : null}
        </button>
      ) : null}
      <Tooltip title="Trung tâm thông báo">
        <Button
          type="text"
          className="staff-header-notification-btn"
          icon={<BellOutlined />}
          aria-label={
            pendingNotificationCount > 0
              ? `Thông báo, ${pendingNotificationCount} yêu cầu chưa xử lý`
              : 'Thông báo'
          }
          onClick={onOpenNotifications}
        >
          {pendingNotificationCount > 0 ? (
            <b className="staff-header-notification-badge">
              {pendingNotificationCount > 99 ? '99+' : pendingNotificationCount}
            </b>
          ) : null}
        </Button>
      </Tooltip>
      <Dropdown
        trigger={['click']}
        placement="bottomRight"
        arrow={{ pointAtCenter: true }}
        open={userMenuOpen}
        onOpenChange={setUserMenuOpen}
        dropdownRender={() => (
          <StaffUserMenuPopup
            displayName={context?.actor?.displayName ?? 'Nhân viên'}
            roleName={context?.actor?.kind === 'EMPLOYEE' ? 'Nhân viên' : 'Quản trị viên'}
            storeName={context?.device?.storeName}
            loggingOut={loggingOut}
            onClose={() => setUserMenuOpen(false)}
            onLogout={logout}
          />
        )}
      >
        <Button
          type="text"
          className="staff-pos-account-button"
          loading={loggingOut}
          aria-label="Tài khoản nhân viên"
        >
          <Avatar
            style={{
              background: 'var(--skin-100, #d9ecff)',
              color: `var(--pos-primary, ${BRAND})`,
              fontWeight: 700,
            }}
          >
            {context?.actor?.displayName
              ? context.actor.displayName.slice(0, 1).toUpperCase()
              : 'U'}
          </Avatar>
          <div className="staff-pos-account__copy">
            <strong>{context?.actor?.displayName ?? 'Nhân viên'}</strong>
            <small>{context?.actor?.kind === 'EMPLOYEE' ? 'Nhân viên' : 'Quản trị viên'}</small>
          </div>
          <DownOutlined style={{ fontSize: 11, color: '#8c8c8c' }} />
        </Button>
      </Dropdown>
    </header>
  );
}

const navItems = [
  { key: 'areas', label: 'Khu vực', icon: areaIcon, path: '/pos/areas' },
  { key: 'qr', label: 'QR Order', icon: qrIcon, path: '/pos/qr-order' },
  { key: 'more', label: 'Thêm', icon: moreIcon, path: '/pos/more' },
] as const;

export function StaffBottomNav({ active }: { active: (typeof navItems)[number]['key'] }) {
  const navigate = useNavigate();
  const notifications = usePosNotifications();
  const context = useQuery({
    queryKey: ['pos-context'],
    queryFn: () => apiRequest<StaffContext>('/api/v1/pos/context'),
    staleTime: Infinity,
    refetchOnMount: false,
  });
  const canHandleQr =
    context.data?.permissions?.includes('qr_order.handle') ||
    context.data?.permissions?.includes('order.manage');
  const visibleNavItems = navItems.filter((item) => item.key !== 'qr' || canHandleQr);
  const pendingNotificationCount =
    (notifications.data?.counts.guestOrders ?? 0) +
    (notifications.data?.counts.serviceRequests ?? 0) +
    (notifications.data?.counts.tableOpenRequests ?? 0);
  return (
    <nav className="staff-pos-bottom-nav" aria-label="Điều hướng POS nhân viên">
      {visibleNavItems.map((item) => (
        <button
          key={item.key}
          type="button"
          data-nav-key={item.key}
          className={active === item.key ? 'is-active' : ''}
          aria-label={
            item.key === 'qr' && pendingNotificationCount > 0
              ? `${item.label}, ${pendingNotificationCount} yêu cầu chưa xử lý`
              : item.label
          }
          onClick={() => navigate(item.path)}
        >
          <span className="staff-pos-nav-icon">
            <img
              src={item.icon}
              alt=""
              width={26}
              height={26}
              className="staff-pos-nav-img"
              draggable={false}
              aria-hidden="true"
            />
            {item.key === 'qr' && pendingNotificationCount > 0 ? (
              <b className="staff-pos-nav-badge">
                {pendingNotificationCount > 99 ? '99+' : pendingNotificationCount}
              </b>
            ) : null}
          </span>
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}

export function StaffNotificationCenter({ open, onClose }: { open: boolean; onClose: () => void }) {
  const drawer = useQuery({
    queryKey: ['pos-notification-drawer'],
    queryFn: async () => (await import('./StaffNotificationDrawer')).StaffNotificationDrawer,
    enabled: open,
    staleTime: Infinity,
  });
  const Panel = drawer.data;
  if (Panel) return <Panel open={open} onClose={onClose} />;
  if (!open) return null;
  if (!drawer.isError) return <Spin fullscreen />;
  return (
    <Modal open title="Thông báo" footer={null} onCancel={onClose}>
      <Button onClick={() => void drawer.refetch()}>Thử tải lại thông báo</Button>
    </Modal>
  );
}
