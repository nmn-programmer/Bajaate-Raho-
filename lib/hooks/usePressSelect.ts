'use client';

/*
 * Provide use press select logic for hooks.
 * Keep this hooks behavior reusable across the app.
 * Uses `lib/store/core.ts`.
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { triggerHaptic } from '@/lib/store/core';

export interface UsePressSelectOptions {
  onLongPress: () => void;
  onTap?: (e: React.MouseEvent) => void;
  delay?: number;
  moveTolerance?: number;
  enabled?: boolean;
}

export function usePressSelect({
  onLongPress,
  onTap,
  delay = 450,
  moveTolerance = 8,
  enabled = true,
}: UsePressSelectOptions) {
  const [pressing, setPressing] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const pointerTypeRef = useRef<string>('');
  const suppressClickUntilRef = useRef<number>(0);
  const firedRef = useRef(false);
  const targetElementRef = useRef<HTMLElement | null>(null);

  const cleanupTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPressing(false);
    startPosRef.current = null;
    firedRef.current = false;
  }, []);

  // Listen to scroll events on nearest scroll parent in capture mode to cancel touch press immediately
  useEffect(() => {
    if (!pressing) return;

    const handleScrollCapture = () => {
      cleanupTimer();
    };

    window.addEventListener('scroll', handleScrollCapture, { capture: true, passive: true });
    return () => {
      window.removeEventListener('scroll', handleScrollCapture, { capture: true });
    };
  }, [pressing, cleanupTimer]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!enabled) return;
      pointerTypeRef.current = e.pointerType;

      // Long-press only for touch or pen; mouse uses direct click/checkbox/shift-click
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') {
        return;
      }

      // Ignore secondary/middle button
      if (e.button !== 0) return;

      targetElementRef.current = e.currentTarget as HTMLElement;
      startPosRef.current = { x: e.clientX, y: e.clientY };
      firedRef.current = false;
      setPressing(true);

      timerRef.current = setTimeout(() => {
        firedRef.current = true;
        setPressing(false);
        suppressClickUntilRef.current = Date.now() + 400;
        triggerHaptic(40);
        onLongPress();
      }, delay);
    },
    [enabled, delay, onLongPress]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!startPosRef.current || !timerRef.current) return;
      const dx = Math.abs(e.clientX - startPosRef.current.x);
      const dy = Math.abs(e.clientY - startPosRef.current.y);
      if (dx > moveTolerance || dy > moveTolerance) {
        cleanupTimer();
      }
    },
    [moveTolerance, cleanupTimer]
  );

  const onPointerUp = useCallback(
    (_e: React.PointerEvent) => {
      if (timerRef.current) {
        cleanupTimer();
      }
    },
    [cleanupTimer]
  );

  const onPointerCancel = useCallback(
    (_e: React.PointerEvent) => {
      cleanupTimer();
    },
    [cleanupTimer]
  );

  const onPointerLeave = useCallback(
    (_e: React.PointerEvent) => {
      if (timerRef.current) {
        cleanupTimer();
      }
    },
    [cleanupTimer]
  );

  const onContextMenu = useCallback((e: React.MouseEvent) => {
    // Only prevent context menu if touch triggered or long press just fired
    if (pointerTypeRef.current === 'touch' || pointerTypeRef.current === 'pen' || firedRef.current) {
      if (firedRef.current || Date.now() < suppressClickUntilRef.current) {
        e.preventDefault();
      }
    }
  }, []);

  const onClickCapture = useCallback(
    (e: React.MouseEvent) => {
      if (Date.now() < suppressClickUntilRef.current || firedRef.current) {
        e.preventDefault();
        e.stopPropagation();
        firedRef.current = false;
        return;
      }
      if (onTap) {
        onTap(e);
      }
    },
    [onTap]
  );

  return {
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onPointerLeave,
      onContextMenu,
      onClickCapture,
    },
    pressing,
  };
}
