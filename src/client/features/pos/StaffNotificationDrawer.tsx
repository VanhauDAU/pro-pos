import {
  BellOutlined,
  ClockCircleOutlined,
  CreditCardOutlined,
  FileTextOutlined,
  HistoryOutlined,
  QrcodeOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Drawer, Empty, Skeleton, Tag } from 'antd';
import { useNavigate } from 'react-router';

import { apiRequest } from '@client/lib/api';
import { usePosPollingInterval } from '@client/realtime/RealtimeProvider';
import type {
  StaffNotificationAuditResponse,
  StaffNotificationEventType,
  StaffNotificationStatus,
} from '@contracts/qr-order';

function notificationTypeLabel(type: StaffNotificationEventType) {
  const labels: Record<StaffNotificationEventType, string> = {
    QR_ORDER: 'QR Order gọi món',
    CALL_STAFF: 'Gọi nhân viên',
    CHECKOUT_REQUEST: 'Yêu cầu thanh toán',
    ORDER_CREATED: 'Đơn hàng mới được tạo',
    ITEM_ADDED: 'Thêm mặt hàng vào đơn',
    ITEM_UPDATED: 'Thay đổi mặt hàng trong đơn',
    ITEM_REMOVED: 'Xóa mặt hàng khỏi đơn',
    ORDER_SAVED: 'Lưu thay đổi đơn hàng',
    TABLE_TRANSFERRED: 'Thay đổi bàn của đơn',
    TIME_PAUSED: 'Tạm dừng tính giờ',
    TIME_RESUMED: 'Tiếp tục tính giờ',
    TIME_UPDATED: 'Điều chỉnh thời gian',
    CHECKOUT_PENDING: 'Chốt giờ chờ thanh toán',
    CHECKOUT: 'Hoàn tất thanh toán',
    ORDER_CANCELLED: 'Hủy đơn hàng',
  };
  return labels[type] || 'Hoạt động POS';
}

function notificationStatusMeta(status: StaffNotificationStatus) {
  const values: Record<StaffNotificationStatus, { label: string; color: string }> = {
    PENDING: { label: 'Chờ xác nhận', color: 'processing' },
    OPEN: { label: 'Chưa tiếp nhận', color: 'warning' },
    ACKNOWLEDGED: { label: 'Đã tiếp nhận', color: 'blue' },
    ACCEPTED: { label: 'Đã xác nhận', color: 'success' },
    REJECTED: { label: 'Đã từ chối', color: 'error' },
    COMPLETED: { label: 'Hoàn tất', color: 'success' },
    CANCELLED: { label: 'Đã hủy', color: 'default' },
    EXPIRED: { label: 'Hết hiệu lực', color: 'default' },
    INFO: { label: 'Hoạt động POS', color: 'magenta' },
  };
  return values[status];
}

function formatPreciseTime(timestamp: number) {
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(timestamp);
}

function formatDateTime(timestamp: number) {
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${hours}:${minutes} ${day}/${month}/${year}`;
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('vi-VN').format(Math.round(value));
}

export function StaffNotificationDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const pollingInterval = usePosPollingInterval(30_000);
  const notificationAudit = useQuery({
    queryKey: ['staff-notification-audit'],
    queryFn: () =>
      apiRequest<StaffNotificationAuditResponse>('/api/v1/pos/qr-orders/audit?limit=50'),
    enabled: open,
    refetchInterval: open ? pollingInterval : false,
  });
  const retentionDays = notificationAudit.data?.retentionDays ?? 3;

  return (
    <Drawer
      title={
        <div className="staff-notification-audit-title">
          <HistoryOutlined />
          <div>
            <strong>Thông báo</strong>
            <span>
              Lưu tối đa {retentionDays} ngày · {notificationAudit.data?.items.length ?? 0}/50 sự
              kiện gần nhất
            </span>
          </div>
        </div>
      }
      placement="right"
      size={520}
      open={open}
      onClose={onClose}
      className="staff-notification-audit-drawer"
    >
      {notificationAudit.isLoading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : notificationAudit.isError ? (
        <Alert
          type="error"
          showIcon
          title="Chưa tải được nhật ký"
          action={<Button onClick={() => void notificationAudit.refetch()}>Thử lại</Button>}
        />
      ) : (notificationAudit.data?.items.length ?? 0) === 0 ? (
        <Empty description={`Chưa có thông báo nào trong ${retentionDays} ngày gần đây`} />
      ) : (
        <div className="staff-notification-audit-list">
          {(notificationAudit.data?.items ?? []).map((event) => {
            const status = notificationStatusMeta(event.status);
            return (
              <article
                key={event.id}
                className="staff-notification-audit-item"
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  onClose();
                  navigate('/pos/qr-order');
                }}
              >
                <div
                  className={`staff-notification-audit-icon is-${event.eventType.toLowerCase()}`}
                >
                  {event.eventType === 'QR_ORDER' ? (
                    <QrcodeOutlined />
                  ) : event.eventType === 'CALL_STAFF' ? (
                    <BellOutlined />
                  ) : event.eventType === 'CHECKOUT_PENDING' ? (
                    <ClockCircleOutlined />
                  ) : event.eventType === 'CHECKOUT_REQUEST' || event.eventType === 'CHECKOUT' ? (
                    <CreditCardOutlined />
                  ) : (
                    <FileTextOutlined />
                  )}
                </div>
                <div className="staff-notification-audit-body">
                  <div className="staff-notification-audit-row">
                    <strong>{notificationTypeLabel(event.eventType)}</strong>
                    <Tag color={status.color}>{status.label}</Tag>
                  </div>
                  <b>
                    {event.tableName} · {event.areaName}
                  </b>
                  <p>{event.summary}</p>
                  {event.note ? <small className="is-note">Ghi chú: {event.note}</small> : null}
                  <div className="staff-notification-audit-meta">
                    <span>{formatDateTime(event.createdAt)}</span>
                    {event.itemCount > 0 ? <span>{event.itemCount} món</span> : null}
                    {event.totalVnd > 0 ? <span>{formatMoney(event.totalVnd)}</span> : null}
                  </div>
                  {event.actorName ? (
                    <small>
                      {status.label} bởi <b>{event.actorName}</b>
                      {event.deviceName ? ` · ${event.deviceName}` : ''}
                      {event.handledAt ? ` lúc ${formatPreciseTime(event.handledAt)}` : ''}
                    </small>
                  ) : null}
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0, marginTop: 4 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onClose();
                      navigate('/pos/qr-order');
                    }}
                  >
                    Mở tab QR Order →
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </Drawer>
  );
}
