import { PlusOutlined } from '@ant-design/icons';
import { useEffect, useRef, useState, type RefObject } from 'react';
import './mobile-add-dish-tab.css';

export function MobileAddDishTab({
  viewRef,
  empty,
  disabled,
  onClick,
}: {
  viewRef: RefObject<HTMLDivElement | null>;
  empty: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const [compact, setCompact] = useState(false);
  const [bottom, setBottom] = useState<number>();
  const focused = useRef(false);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const footer = view.querySelector<HTMLElement>('.staff-order-mobile-footer');
    const summary = view.querySelector<HTMLElement>('.staff-order-mobile-summary-card');
    let lastScroll = window.scrollY + view.scrollTop;
    let travel = 0;
    let frame = 0;

    const readingSummary = () => {
      if (!summary) return false;
      const rect = summary.getBoundingClientRect();
      return rect.top < window.innerHeight * 0.55 && rect.bottom > 0;
    };
    const updateFooter = () => {
      if (footer) setBottom(Math.ceil(footer.getBoundingClientRect().height) + 12);
    };
    const update = () => {
      frame = 0;
      const scroll = Math.max(0, window.scrollY + view.scrollTop);
      const delta = scroll - lastScroll;
      lastScroll = scroll;
      if (empty || focused.current) {
        setCompact(false);
        travel = 0;
        return;
      }
      if (readingSummary()) {
        setCompact(true);
        travel = 0;
        return;
      }
      // Accumulate intentional movement; ignore tiny scroll changes and iOS bounce.
      if (delta === 0) return;
      travel = Math.sign(delta) === Math.sign(travel) ? travel + delta : delta;
      if (travel > 14) {
        setCompact(true);
        travel = 0;
      } else if (travel < -20 || scroll <= 4) {
        setCompact(false);
        travel = 0;
      }
    };
    const onScroll = (event: Event) => {
      // Ignore horizontal chips and scrollable drawers inside the order.
      if (event.target !== document && event.target !== view) return;
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    const onInspect = (event: PointerEvent) => {
      if (empty || focused.current) return;
      if ((event.target as Element).closest('.staff-order-mobile-fab')) return;
      setCompact(true);
    };
    const onResize = () => {
      updateFooter();
      update();
    };
    updateFooter();
    setCompact(!empty && readingSummary());
    const observer = new ResizeObserver(updateFooter);
    if (footer) observer.observe(footer);
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.addEventListener('resize', onResize);
    view.addEventListener('pointerdown', onInspect, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      view.removeEventListener('pointerdown', onInspect);
    };
  }, [empty, viewRef]);

  return (
    <button
      type="button"
      className={`staff-order-mobile-fab${compact ? ' is-compact' : ''}`}
      style={bottom === undefined ? undefined : { bottom }}
      onClick={onClick}
      onFocus={() => {
        focused.current = true;
        setCompact(false);
      }}
      onBlur={() => {
        focused.current = false;
      }}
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
