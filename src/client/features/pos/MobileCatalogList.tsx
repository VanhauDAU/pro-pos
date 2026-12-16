import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import type { CatalogProduct } from './pos-catalog-query';

const PAGE_SIZE = 16;
const ESTIMATED_ROW_HEIGHT = 85;

// Reserve space for the whole menu, but mount rows only as the user approaches them.
// Keep visited pages mounted so wrapped names, keyboard focus and scroll position survive.
export function MobileCatalogList({
  products,
  children,
}: {
  products: CatalogProduct[];
  children: (product: CatalogProduct, index: number) => ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => new Set([0]));
  const count = Math.ceil(products.length / PAGE_SIZE);
  const observe = typeof IntersectionObserver !== 'undefined';
  useLayoutEffect(() => {
    const container = list.current;
    const root = container?.parentElement;
    if (!container || !root) return;
    root.scrollTop = 0;
    if (!observe || count <= 1) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const pages: number[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.unobserve(entry.target);
          pages.push(Number(entry.target.getAttribute('data-page')));
        }
        if (pages.length) setVisible((current) => new Set([...current, ...pages]));
      },
      { root, rootMargin: '600px 0px' },
    );
    for (const placeholder of container.querySelectorAll('[data-page]'))
      observer.observe(placeholder);
    return () => observer.disconnect();
  }, [count, observe]);

  return (
    <div className="staff-product-compact-list" ref={list}>
      {Array.from({ length: count }, (_, page) => {
        const start = page * PAGE_SIZE;
        const end = Math.min(start + PAGE_SIZE, products.length);
        if (observe && !visible.has(page)) {
          return (
            <div
              key={page}
              data-page={page}
              aria-hidden="true"
              style={{ height: (end - start) * ESTIMATED_ROW_HEIGHT }}
            />
          );
        }
        return (
          <div key={page}>
            {products.slice(start, end).map((product, i) => children(product, start + i))}
          </div>
        );
      })}
    </div>
  );
}
