import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { LongPressController } from '@client/features/pos/useLongPress';

describe('LongPressController', () => {
  it('calls onClick and not onLongPress on a fast tap', () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn();
    const onClick = vi.fn();
    const onPressChange = vi.fn();

    const controller = new LongPressController({
      onLongPress,
      onClick,
      onPressChange,
      thresholdMs: 450,
      vibrateMs: 0,
    });

    // Pointer down
    controller.handlePointerDown({
      clientX: 100,
      clientY: 100,
      pointerType: 'touch',
      button: 0,
    } as unknown as React.PointerEvent);

    expect(onPressChange).toHaveBeenCalledWith(true);

    // Release after 100ms (fast tap, less than 450ms)
    vi.advanceTimersByTime(100);
    controller.handlePointerUp();

    expect(onPressChange).toHaveBeenCalledWith(false);

    // Browser fires click
    const clickEvent = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as React.MouseEvent;

    controller.handleClick(clickEvent);

    expect(onLongPress).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('triggers onLongPress and suppresses onClick when held past threshold', () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn();
    const onClick = vi.fn();
    const onPressChange = vi.fn();

    const controller = new LongPressController({
      onLongPress,
      onClick,
      onPressChange,
      thresholdMs: 450,
      vibrateMs: 0,
    });

    // Pointer down
    controller.handlePointerDown({
      clientX: 50,
      clientY: 50,
      pointerType: 'touch',
      button: 0,
    } as unknown as React.PointerEvent);

    expect(onPressChange).toHaveBeenCalledWith(true);

    // Hold for 450ms
    vi.advanceTimersByTime(450);

    expect(onLongPress).toHaveBeenCalledTimes(1);
    expect(onPressChange).toHaveBeenCalledWith(false);

    // Pointer up
    controller.handlePointerUp();

    // Browser fires click after touch release
    const clickEvent = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as React.MouseEvent;

    controller.handleClick(clickEvent);

    // Normal onClick must be suppressed
    expect(onClick).not.toHaveBeenCalled();
    expect(clickEvent.preventDefault).toHaveBeenCalled();
    expect(clickEvent.stopPropagation).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('cancels long press when user drags finger (scroll gesture)', () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn();
    const onClick = vi.fn();
    const onPressChange = vi.fn();

    const controller = new LongPressController({
      onLongPress,
      onClick,
      onPressChange,
      thresholdMs: 450,
      moveTolerancePx: 10,
      vibrateMs: 0,
    });

    // Pointer down at (100, 100)
    controller.handlePointerDown({
      clientX: 100,
      clientY: 100,
      pointerType: 'touch',
      button: 0,
    } as unknown as React.PointerEvent);

    expect(onPressChange).toHaveBeenCalledWith(true);
    vi.advanceTimersByTime(100);

    // User moves finger 20px down to scroll
    controller.handlePointerMove({
      clientX: 100,
      clientY: 120,
    } as unknown as React.PointerEvent);

    expect(onPressChange).toHaveBeenCalledWith(false);

    // Even if time passes, long press should NOT fire because it was cancelled
    vi.advanceTimersByTime(400);
    expect(onLongPress).not.toHaveBeenCalled();

    controller.handlePointerUp();
    vi.useRealTimers();
  });

  it('ignores non-primary mouse buttons', () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn();
    const onClick = vi.fn();
    const onPressChange = vi.fn();

    const controller = new LongPressController({
      onLongPress,
      onClick,
      onPressChange,
      thresholdMs: 450,
      vibrateMs: 0,
    });

    // Right-click pointerdown (button = 2)
    controller.handlePointerDown({
      clientX: 100,
      clientY: 100,
      pointerType: 'mouse',
      button: 2,
    } as unknown as React.PointerEvent);

    expect(onPressChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(onLongPress).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('prevents default context menu when long pressed or active', () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn();
    const onClick = vi.fn();

    const controller = new LongPressController({
      onLongPress,
      onClick,
      thresholdMs: 450,
      vibrateMs: 0,
    });

    controller.handlePointerDown({
      clientX: 100,
      clientY: 100,
      pointerType: 'touch',
      button: 0,
    } as unknown as React.PointerEvent);

    vi.advanceTimersByTime(450);

    const contextMenuEvent = {
      preventDefault: vi.fn(),
    } as unknown as React.MouseEvent;

    controller.handleContextMenu(contextMenuEvent);
    expect(contextMenuEvent.preventDefault).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('delays press indicator when pressDelayMs is configured, suppressing hint on simple taps', () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn();
    const onClick = vi.fn();
    const onPressChange = vi.fn();

    const controller = new LongPressController({
      onLongPress,
      onClick,
      onPressChange,
      thresholdMs: 450,
      pressDelayMs: 200,
      vibrateMs: 0,
    });

    // Pointer down
    controller.handlePointerDown({
      clientX: 100,
      clientY: 100,
      pointerType: 'touch',
      button: 0,
    } as unknown as React.PointerEvent);

    // Immediately at 0ms: onPressChange should NOT be called yet
    expect(onPressChange).not.toHaveBeenCalled();

    // At 100ms (fast tap release)
    vi.advanceTimersByTime(100);
    expect(onPressChange).not.toHaveBeenCalled();

    controller.handlePointerUp();

    // onPressChange(true) was NEVER called for this fast tap!
    expect(onPressChange).toHaveBeenCalledWith(false);
    expect(onPressChange).not.toHaveBeenCalledWith(true);

    // Now test holding past pressDelayMs:
    onPressChange.mockClear();

    controller.handlePointerDown({
      clientX: 100,
      clientY: 100,
      pointerType: 'touch',
      button: 0,
    } as unknown as React.PointerEvent);

    expect(onPressChange).not.toHaveBeenCalled();

    // Advance 210ms (passed 200ms delay) -> now it activates
    vi.advanceTimersByTime(210);
    expect(onPressChange).toHaveBeenCalledWith(true);

    // Advance remainder to 450ms -> triggers long press
    vi.advanceTimersByTime(240);
    expect(onLongPress).toHaveBeenCalledTimes(1);
    expect(onPressChange).toHaveBeenCalledWith(false);

    vi.useRealTimers();
  });
});
