import { PlusOutlined } from '@ant-design/icons';
import { useEffect, useState, type RefObject } from 'react';
import './mobile-add-dish-tab.css';

export function MobileAddDishTab({
  viewRef,
  empty: _empty,
  disabled,
  onClick,
}: {
  viewRef: RefObject<HTMLDivElement | null>;
  empty?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const [bottom, setBottom] = useState<number>();

  useEffect(() => {
    const view = viewRef.current;
    const footer =
      view?.querySelector<HTMLElement>('.staff-order-mobile-footer') ||
      document.querySelector<HTMLElement>('.staff-order-mobile-footer');

    const updateFooter = () => {
      if (footer) {
        setBottom(Math.ceil(footer.getBoundingClientRect().height) + 12);
      }
    };

    updateFooter();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateFooter) : null;
    if (footer && observer) observer.observe(footer);
    window.addEventListener('resize', updateFooter);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateFooter);
    };
  }, [viewRef]);

  return (
    <button
      type="button"
      className="staff-order-mobile-fab"
      style={bottom === undefined ? undefined : { bottom }}
      onClick={onClick}
      disabled={disabled}
      aria-label="Thêm món"
    >
      <span className="staff-order-mobile-fab__icon" aria-hidden="true">
        <PlusOutlined />
      </span>
      <span className="staff-order-mobile-fab__label" aria-hidden="true">
        Thêm món
      </span>
    </button>
  );
}
