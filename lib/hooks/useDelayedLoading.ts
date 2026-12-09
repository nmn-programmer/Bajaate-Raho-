'use client';

/*
 * Provide use delayed loading logic for hooks.
 * Keep this hooks behavior reusable across the app.
 * Used by other hooks modules and feature screens.
 */

import { useState, useEffect, useRef } from 'react';

export interface DelayedLoadingOptions {
  delayMs?: number;
  minShowMs?: number;
}

/**
 * useDelayedLoading (T13d.3a)
 * 
 * Enforces the No-Flash Loading Policy:
 * 1. If loading resolves in < delayMs (default 120ms), the skeleton is NEVER rendered (0ms flash eliminated).
 * 2. Once the skeleton becomes visible, it stays visible for at least minShowMs (default 320ms) to prevent
 *    jarring micro-stutter layout shifts.
 */
export function useDelayedLoading(
  isLoading: boolean,
  options: DelayedLoadingOptions = {}
): boolean {
  const { delayMs = 120, minShowMs = 320 } = options;
  const [showSkeleton, setShowSkeleton] = useState(false);
  const shownAtRef = useRef<number | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (isLoading) {
      // If already showing skeleton, maintain state
      if (showSkeleton) return;

      // Start delay timer before showing skeleton
      timerRef.current = setTimeout(() => {
        shownAtRef.current = Date.now();
        setShowSkeleton(true);
      }, delayMs);

      return () => {
        if (timerRef.current) clearTimeout(timerRef.current);
      };
    } else {
      // If loading is done but skeleton was never shown, cancel pending show timer immediately
      if (!showSkeleton) {
        if (timerRef.current) clearTimeout(timerRef.current);
        return;
      }

      // If skeleton is currently showing, enforce minShowMs guarantee
      const elapsed = shownAtRef.current ? Date.now() - shownAtRef.current : minShowMs;
      const remaining = Math.max(0, minShowMs - elapsed);

      if (remaining === 0) {
        setShowSkeleton(false);
        shownAtRef.current = null;
      } else {
        const hideTimer = setTimeout(() => {
          setShowSkeleton(false);
          shownAtRef.current = null;
        }, remaining);
        return () => clearTimeout(hideTimer);
      }
    }
  }, [isLoading, delayMs, minShowMs, showSkeleton]);

  return showSkeleton;
}
