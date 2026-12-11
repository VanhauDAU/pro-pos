import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

interface OrderExitState {
  id: string;
  status: string;
  orderType: 'DINE_IN' | 'TAKEAWAY';
}

export function closedOrderExit(orderId: string | undefined, order: OrderExitState | undefined) {
  if (!orderId || order?.id !== orderId) return null;
  if (order.status !== 'PAID' && order.status !== 'CANCELLED') return null;
  return {
    destination: order.orderType === 'TAKEAWAY' ? '/pos/areas?tab=takeaway' : '/pos/areas',
    state: order.orderType === 'TAKEAWAY' ? { selectedArea: '__TAKEAWAY__' } : undefined,
    message:
      order.status === 'PAID'
        ? 'Đơn hàng đã được thanh toán. Đã quay về khu vực.'
        : 'Đơn hàng đã được hủy. Đã quay về khu vực.',
  };
}

export function useClosedOrderExit({
  orderId,
  order,
  onExit,
}: {
  orderId: string | undefined;
  order: OrderExitState | undefined;
  onExit: () => void;
}) {
  const navigate = useNavigate();
  const cleanup = useRef(onExit);
  cleanup.current = onExit;
  const exitedOrder = useRef<string | null>(null);
  useEffect(() => {
    const exit = closedOrderExit(orderId, order);
    if (!exit || exitedOrder.current === orderId) return;
    exitedOrder.current = orderId!;
    cleanup.current();
    toast.info(exit.message);
    navigate(exit.destination, { replace: true, state: exit.state });
  }, [navigate, order, orderId]);
}
