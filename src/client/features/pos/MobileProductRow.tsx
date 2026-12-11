import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

export function MobileProductRow({
  quantity,
  quantityLabel,
  productName,
  children,
}: {
  quantity: number;
  quantityLabel: string;
  productName: string;
  children: ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const previousQuantity = useRef(quantity);
  const interaction = useRef<{ x: number; y: number; time: number } | null>(null);
  const [feedback, setFeedback] = useState<{
    x: number;
    y: number;
    quantity: string;
    increased: boolean;
    sequence: number;
  } | null>(null);
  const sequence = useRef(0);
  // Only rows that are showing (or finishing) the quantity bubble mount a portal,
  // instead of every row in the menu keeping one in document.body.
  const [overlayMounted, setOverlayMounted] = useState(false);

  const captureInteraction = (event: MouseEvent<HTMLDivElement>) => {
    const button = (event.target as HTMLElement).closest('button');
    if (!button) return;
    const rect = button.getBoundingClientRect();
    interaction.current = {
      x: event.detail === 0 ? rect.left + rect.width / 2 : event.clientX,
      y: event.detail === 0 ? rect.top + rect.height / 2 : event.clientY,
      time: Date.now(),
    };
  };

  useEffect(() => {
    const before = previousQuantity.current;
    previousQuantity.current = quantity;
    const anchor = interaction.current;
    // Only report confirmed changes from a recent tap, never a dialog opening or a refresh.
    if (quantity === before || !anchor || Date.now() - anchor.time > 1500) return;
    interaction.current = null;
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? window.innerWidth;
    const height = viewport?.height ?? window.innerHeight;
    setOverlayMounted(true);
    setFeedback({
      x: Math.min(left + width - 44, Math.max(left + 44, anchor.x)),
      y: Math.min(top + height - 76, Math.max(top + 12, anchor.y - 112)),
      quantity: quantityLabel,
      increased: quantity > before,
      sequence: ++sequence.current,
    });
  }, [quantity, quantityLabel]);

  useEffect(() => {
    if (!feedback) return;
    const dismiss = () => setFeedback(null);
    const timeout = window.setTimeout(dismiss, 1050);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    window.visualViewport?.addEventListener('resize', dismiss);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
      window.visualViewport?.removeEventListener('resize', dismiss);
    };
  }, [feedback]);

  return (
    <div
      className={`staff-product-compact-row${quantity > 0 ? ' is-selected' : ''}${feedback ? ' is-responding' : ''}`}
      onClickCapture={captureInteraction}
    >
      {children}
      <span className="staff-product-picker-mobile__sr-status" role="status" aria-live="polite">
        {feedback ? `${productName}: ${feedback.quantity}` : ''}
      </span>
      {(overlayMounted || feedback) &&
        createPortal(
          <AnimatePresence onExitComplete={() => setOverlayMounted(false)}>
            {feedback && (
              <motion.div
                key="quantity-feedback"
                className="staff-product-quantity-glass"
                style={{ left: feedback.x, top: feedback.y }}
                initial={reducedMotion ? false : { opacity: 0, y: 22, scale: 0.7 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{
                  opacity: 0,
                  y: reducedMotion ? 0 : -12,
                  scale: reducedMotion ? 1 : 0.94,
                  transition: { type: 'tween', duration: reducedMotion ? 0 : 0.16 },
                }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 420, damping: 27, mass: 0.7 }
                }
                aria-hidden="true"
              >
                <motion.strong
                  key={feedback.sequence}
                  initial={reducedMotion ? false : { y: feedback.increased ? 8 : -8, scale: 0.8 }}
                  animate={{ y: 0, scale: 1 }}
                  transition={{ duration: reducedMotion ? 0 : 0.18 }}
                >
                  {feedback.quantity}
                </motion.strong>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
