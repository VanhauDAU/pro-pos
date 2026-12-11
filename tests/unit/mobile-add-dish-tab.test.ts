import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MobileAddDishTab } from '@client/features/pos/MobileAddDishTab';

describe('MobileAddDishTab', () => {
  it('renders the Thêm món button with expected label and class', () => {
    const mockViewRef = { current: null };
    const html = renderToStaticMarkup(
      React.createElement(MobileAddDishTab, {
        viewRef: mockViewRef,
        empty: false,
        disabled: false,
        onClick: vi.fn(),
      }),
    );

    expect(html).toContain('staff-order-mobile-fab');
    expect(html).toContain('Thêm món');
    expect(html).toContain('aria-label="Thêm món"');
    expect(html).not.toContain('is-compact');
  });

  it('remains always displayed without compacting when empty is true', () => {
    const mockViewRef = { current: null };
    const html = renderToStaticMarkup(
      React.createElement(MobileAddDishTab, {
        viewRef: mockViewRef,
        empty: true,
        disabled: false,
        onClick: vi.fn(),
      }),
    );

    expect(html).toContain('staff-order-mobile-fab');
    expect(html).not.toContain('is-compact');
  });

  it('renders as disabled when disabled prop is true', () => {
    const mockViewRef = { current: null };
    const html = renderToStaticMarkup(
      React.createElement(MobileAddDishTab, {
        viewRef: mockViewRef,
        empty: false,
        disabled: true,
        onClick: vi.fn(),
      }),
    );

    expect(html).toContain('disabled=""');
  });
});
