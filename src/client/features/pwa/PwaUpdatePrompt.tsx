import { Alert, Button } from 'antd';
import { type CSSProperties, useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

import { REALTIME_UPDATE_REQUIRED_EVENT } from '@client/lib/app-update-events';
import { useMutationInFlight } from '@client/lib/request-activity';

const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;

// Inline so the banner is positioned on every surface, including the POS table board,
// which does not load base.css.
const BANNER_STYLE: CSSProperties = {
  position: 'fixed',
  zIndex: 1100,
  top: 16,
  right: 16,
  width: 'min(420px, calc(100vw - 32px))',
  boxShadow: '0 8px 28px rgb(15 23 42 / 18%)',
};

export function PwaUpdatePrompt() {
  const mutationInFlight = useMutationInFlight();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    // POS tablets stay on one page all shift, so the browser rarely checks for a new
    // version by itself. Ask periodically; a found update shows this banner.
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      window.setInterval(() => {
        if (navigator.onLine) void registration.update().catch(() => undefined);
      }, UPDATE_CHECK_INTERVAL_MS);
    },
  });

  // The server already runs a newer version than this page: live updates are off until reload.
  const [reloadRequired, setReloadRequired] = useState(false);
  useEffect(() => {
    const onUpdateRequired = () => setReloadRequired(true);
    window.addEventListener(REALTIME_UPDATE_REQUIRED_EVENT, onUpdateRequired);
    return () => window.removeEventListener(REALTIME_UPDATE_REQUIRED_EVENT, onUpdateRequired);
  }, []);

  if (reloadRequired && !needRefresh) {
    return (
      <Alert
        className="pwa-update-banner"
        style={BANNER_STYLE}
        type="warning"
        showIcon
        title="Cần tải lại Pro POS"
        description={
          mutationInFlight
            ? 'Đang hoàn tất thao tác hiện tại, sau đó bạn có thể tải lại.'
            : 'Máy chủ đã có phiên bản mới. Tải lại để nhận cập nhật trực tiếp.'
        }
        action={
          <Button
            type="primary"
            size="small"
            disabled={mutationInFlight}
            onClick={() => window.location.reload()}
          >
            Tải lại
          </Button>
        }
      />
    );
  }

  if (!needRefresh) return null;

  return (
    <Alert
      className="pwa-update-banner"
      style={BANNER_STYLE}
      type="info"
      showIcon
      title="Có phiên bản Pro POS mới"
      description={
        mutationInFlight
          ? 'Đang hoàn tất thao tác hiện tại. Bạn có thể cập nhật ngay khi thao tác kết thúc.'
          : 'Bấm cập nhật khi bạn đã lưu xong nội dung đang thao tác.'
      }
      action={
        <Button
          type="primary"
          size="small"
          disabled={mutationInFlight}
          onClick={() => void updateServiceWorker(true)}
        >
          Cập nhật
        </Button>
      }
      closable
      onClose={() => setNeedRefresh(false)}
    />
  );
}
