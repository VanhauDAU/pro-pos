import { LinkOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import type { AuthContextResponse } from '@contracts/auth';
import type { BroadcastButtonDto, PosActiveBroadcastDto } from '@contracts/staff-broadcast';
import { apiRequest } from '@client/lib/api';
import { playPosSound } from '@client/lib/sound';

import './staff-broadcast-modal.css';

interface StaffBroadcastModalProps {
  broadcast: PosActiveBroadcastDto;
  onClose: () => void;
  csrfToken?: string | null | undefined;
}

function formatBroadcastDate(timestamp: number): string {
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${hours}:${minutes} • ${day}/${month}`;
}

export function StaffBroadcastModal({
  broadcast,
  onClose,
  csrfToken: propCsrfToken,
}: StaffBroadcastModalProps) {
  const [submittingButtonId, setSubmittingButtonId] = useState<string | null>(null);
  const deliveredRef = useRef(false);
  const queryClient = useQueryClient();

  const authContext = useQuery({
    queryKey: ['auth-context'],
    queryFn: () => apiRequest<AuthContextResponse>('/api/v1/auth/context'),
  });

  const getCsrfToken = async (): Promise<string> => {
    if (propCsrfToken) return propCsrfToken;
    const token =
      authContext.data?.csrfToken ||
      queryClient.getQueryData<AuthContextResponse>(['auth-context'])?.csrfToken;
    if (token) return token;
    try {
      const fresh = await apiRequest<AuthContextResponse>('/api/v1/auth/context');
      return fresh.csrfToken ?? '';
    } catch {
      return '';
    }
  };

  useEffect(() => {
    // 1. Play sound notification chime
    if (broadcast.soundMode === 'SILENT') {
      // Silent mode: do not play sound
    } else if (broadcast.soundMode === 'ALARM' || broadcast.priority === 'URGENT') {
      playPosSound('CALL_STAFF');
    } else {
      playPosSound('NOTIFICATION_CHIME');
    }

    // 2. Report delivery in background
    if (!deliveredRef.current) {
      deliveredRef.current = true;
      void (async () => {
        try {
          const token = await getCsrfToken();
          await apiRequest(`/api/v1/pos/broadcasts/${broadcast.id}/deliver`, {
            method: 'POST',
            headers: token ? { 'X-CSRF-Token': token } : {},
          });
        } catch (err) {
          console.error('Failed to report broadcast delivery', err);
        }
      })();
    }

    // 3. Auto-dismiss timer if specified and not MODAL_BLOCKING
    let autoDismissTimer: number | null = null;
    if (
      broadcast.autoDismissSeconds &&
      broadcast.autoDismissSeconds > 0 &&
      broadcast.displayMode !== 'MODAL_BLOCKING'
    ) {
      autoDismissTimer = window.setTimeout(() => {
        onClose();
      }, broadcast.autoDismissSeconds * 1000);
    }

    return () => {
      if (autoDismissTimer !== null) {
        window.clearTimeout(autoDismissTimer);
      }
    };
  }, [broadcast.id]);

  const handleButtonClick = async (button: BroadcastButtonDto) => {
    try {
      setSubmittingButtonId(button.id);
      const token = await getCsrfToken();
      await apiRequest(`/api/v1/pos/broadcasts/${broadcast.id}/respond`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'X-CSRF-Token': token } : {}),
        },
        body: JSON.stringify({
          buttonId: button.id,
          buttonLabel: button.label,
        }),
      });

      if (button.action === 'LINK' && button.url) {
        window.open(button.url, '_blank', 'noopener,noreferrer');
      }

      toast.success(`Đã phản hồi: "${button.label}"`);
      onClose();
    } catch (err: unknown) {
      console.error('Lỗi khi gửi phản hồi broadcast:', err);
      const msg =
        err instanceof Error ? err.message : 'Gặp lỗi khi gửi phản hồi, vui lòng thử lại.';
      toast.error(msg);
    } finally {
      setSubmittingButtonId(null);
    }
  };

  const priorityMeta = {
    URGENT: {
      badgeText: 'Khẩn cấp',
      badgeClass: 'broadcast-badge--urgent',
      cardClass: 'broadcast-modal-card--urgent',
    },
    IMPORTANT: {
      badgeText: 'Quan trọng',
      badgeClass: 'broadcast-badge--important',
      cardClass: 'broadcast-modal-card--important',
    },
    NORMAL: {
      badgeText: 'Thông báo',
      badgeClass: 'broadcast-badge--normal',
      cardClass: 'broadcast-modal-card--normal',
    },
  }[broadcast.priority];

  const buttons =
    broadcast.buttons.length > 0
      ? broadcast.buttons
      : [{ id: 'ack', label: 'Đã hiểu', style: 'primary' as const, action: 'DISMISS' as const }];

  const useRowLayout = buttons.length === 2;

  return (
    <div className="broadcast-modal-overlay" role="dialog" aria-modal="true">
      <div className={`broadcast-modal-card ${priorityMeta.cardClass}`}>
        {/* Header - Simple, clean, neutral */}
        <div className="broadcast-header">
          <div className="broadcast-header__badge-row">
            <span className={`broadcast-badge ${priorityMeta.badgeClass}`}>
              {priorityMeta.badgeText}
            </span>
            <span className="broadcast-time">{formatBroadcastDate(broadcast.createdAt)}</span>
          </div>
          <h2 className="broadcast-header__title">{broadcast.title}</h2>
        </div>

        {/* Content Body */}
        <div className="broadcast-body">
          <div className="broadcast-message-box">{broadcast.message}</div>

          {/* Action Buttons */}
          <div className={`broadcast-actions ${useRowLayout ? 'broadcast-actions--row' : ''}`}>
            {buttons.map((btn) => {
              const isSubmitting = submittingButtonId === btn.id;
              const isOtherSubmitting = submittingButtonId !== null && !isSubmitting;
              const btnClass = `broadcast-btn broadcast-btn--${btn.style || 'primary'}`;

              return (
                <Button
                  key={btn.id}
                  className={btnClass}
                  loading={isSubmitting}
                  disabled={isOtherSubmitting}
                  icon={btn.action === 'LINK' ? <LinkOutlined /> : undefined}
                  onClick={() => handleButtonClick(btn)}
                >
                  {btn.label}
                </Button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
