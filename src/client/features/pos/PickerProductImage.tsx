import { useEffect, useRef, useState } from 'react';

import { posThumbnailUrl } from '@contracts/media';

const observers = new WeakMap<Element, IntersectionObserver>();
const revealImages = new WeakMap<Element, () => void>();

function observePickerImage(root: Element, target: Element, reveal: () => void) {
  let observer = observers.get(root);
  if (!observer) {
    observer = new IntersectionObserver(
      (entries, currentObserver) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          revealImages.get(entry.target)?.();
          revealImages.delete(entry.target);
          currentObserver.unobserve(entry.target);
        }
      },
      { root, rootMargin: '180px 0px' },
    );
    observers.set(root, observer);
  }
  revealImages.set(target, reveal);
  observer.observe(target);
  return () => {
    revealImages.delete(target);
    observer.unobserve(target);
  };
}

export function PickerProductImage({
  mediaId,
  priority,
  onError,
}: {
  mediaId: string;
  priority: boolean;
  onError: () => void;
}) {
  const imageRef = useRef<HTMLImageElement>(null);
  const [revealed, setRevealed] = useState(priority);
  const [attempt, setAttempt] = useState<'initial' | 'waiting' | 'retry'>('initial');

  useEffect(() => {
    if (attempt !== 'waiting') return;
    const retry = () => setAttempt('retry');
    const timeout = navigator.onLine ? window.setTimeout(retry, 1200) : undefined;
    window.addEventListener('online', retry);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('online', retry);
    };
  }, [attempt]);

  useEffect(() => {
    const visual = imageRef.current?.parentElement;
    if (!visual || revealed) return;
    const root = visual.closest('[data-pos-image-scroll]');
    if (priority || !root || typeof IntersectionObserver === 'undefined') {
      setRevealed(true);
      return;
    }
    return observePickerImage(root, visual, () => setRevealed(true));
  }, [priority, revealed]);

  return (
    <img
      key={attempt === 'retry' ? 'retry' : 'initial'}
      ref={imageRef}
      hidden={!priority && !revealed}
      src={priority || revealed ? posThumbnailUrl(mediaId) : undefined}
      alt=""
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      onError={() => (attempt === 'retry' ? onError() : setAttempt('waiting'))}
    />
  );
}
