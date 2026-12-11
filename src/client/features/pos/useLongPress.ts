import { useEffect, useMemo, useRef, useState } from 'react';

export interface UseLongPressOptions {
  onLongPress: () => void;
  onClick: (event: React.MouseEvent) => void;
  onPointerDownStart?: (event: React.PointerEvent) => void;
  thresholdMs?: number;
  pressDelayMs?: number;
  moveTolerancePx?: number;
  vibrateMs?: number;
  disabled?: boolean;
}

export interface LongPressControllerOptions extends UseLongPressOptions {
  onPressChange?: (isPressing: boolean) => void;
}

export class LongPressController {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pressFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
  private startCoords: { x: number; y: number } | null = null;
  private isPointerActive = false;
  private longPressTriggered = false;

  constructor(private options: LongPressControllerOptions) {}

  public updateOptions(options: LongPressControllerOptions) {
    this.options = options;
  }

  public getIsTriggered() {
    return this.longPressTriggered;
  }

  public clear() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pressFeedbackTimer !== null) {
      clearTimeout(this.pressFeedbackTimer);
      this.pressFeedbackTimer = null;
    }
    this.startCoords = null;
    const wasActive = this.isPointerActive;
    this.isPointerActive = false;
    if (wasActive) {
      this.options.onPressChange?.(false);
    }
  }

  public handlePointerDown(event: React.PointerEvent) {
    if (this.options.disabled) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    this.options.onPointerDownStart?.(event);
    this.clear();
    this.longPressTriggered = false;
    this.isPointerActive = true;
    this.startCoords = { x: event.clientX, y: event.clientY };

    const threshold = this.options.thresholdMs ?? 450;
    const pressDelay = this.options.pressDelayMs ?? 0;
    const vibrateMs = this.options.vibrateMs ?? 35;

    if (pressDelay > 0) {
      this.pressFeedbackTimer = setTimeout(() => {
        if (this.isPointerActive && !this.longPressTriggered) {
          this.options.onPressChange?.(true);
        }
      }, pressDelay);
    } else {
      this.options.onPressChange?.(true);
    }

    this.timer = setTimeout(() => {
      this.longPressTriggered = true;
      this.isPointerActive = false;
      if (this.pressFeedbackTimer !== null) {
        clearTimeout(this.pressFeedbackTimer);
        this.pressFeedbackTimer = null;
      }
      this.options.onPressChange?.(false);

      if (vibrateMs > 0 && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(vibrateMs);
        } catch {
          // ignore
        }
      }

      this.options.onLongPress();
    }, threshold);
  }

  public handlePointerMove(event: React.PointerEvent) {
    if (!this.isPointerActive || !this.startCoords) return;
    const deltaX = event.clientX - this.startCoords.x;
    const deltaY = event.clientY - this.startCoords.y;
    const distance = Math.hypot(deltaX, deltaY);
    const tolerance = this.options.moveTolerancePx ?? 10;

    if (distance > tolerance) {
      this.clear();
    }
  }

  public handlePointerUp() {
    this.clear();
  }

  public handlePointerCancel() {
    this.clear();
  }

  public handlePointerLeave(event: React.PointerEvent) {
    if (event.pointerType === 'mouse') {
      this.clear();
    }
  }

  public handleContextMenu(event: React.MouseEvent) {
    if (this.longPressTriggered || this.isPointerActive) {
      event.preventDefault();
    }
  }

  public handleClick(event: React.MouseEvent) {
    if (this.longPressTriggered) {
      event.preventDefault();
      event.stopPropagation();
      setTimeout(() => {
        this.longPressTriggered = false;
      }, 150);
      return;
    }
    this.options.onClick(event);
  }
}

export function useLongPress(options: UseLongPressOptions) {
  const [isPressing, setIsPressing] = useState(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const controllerRef = useRef<LongPressController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new LongPressController({
      ...options,
      onPressChange: setIsPressing,
      onLongPress: () => optionsRef.current.onLongPress(),
      onClick: (e) => optionsRef.current.onClick(e),
      onPointerDownStart: (e) => optionsRef.current.onPointerDownStart?.(e),
    });
  } else {
    controllerRef.current.updateOptions({
      ...options,
      onPressChange: setIsPressing,
      onLongPress: () => optionsRef.current.onLongPress(),
      onClick: (e) => optionsRef.current.onClick(e),
      onPointerDownStart: (e) => optionsRef.current.onPointerDownStart?.(e),
    });
  }

  useEffect(() => {
    return () => {
      controllerRef.current?.clear();
    };
  }, []);

  const handlers = useMemo(() => {
    const ctrl = controllerRef.current!;
    return {
      onPointerDown: (e: React.PointerEvent) => ctrl.handlePointerDown(e),
      onPointerMove: (e: React.PointerEvent) => ctrl.handlePointerMove(e),
      onPointerUp: () => ctrl.handlePointerUp(),
      onPointerCancel: () => ctrl.handlePointerCancel(),
      onPointerLeave: (e: React.PointerEvent) => ctrl.handlePointerLeave(e),
      onContextMenu: (e: React.MouseEvent) => ctrl.handleContextMenu(e),
      onClick: (e: React.MouseEvent) => ctrl.handleClick(e),
    };
  }, []);

  return {
    isPressing,
    longPressTriggered: controllerRef.current.getIsTriggered(),
    handlers,
  };
}
