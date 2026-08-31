'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';

function subscribeMediaQuery(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  mediaQuery.addEventListener('change', callback);
  return () => mediaQuery.removeEventListener('change', callback);
}

function getMediaQuerySnapshot() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getServerSnapshot() {
  return false;
}

/**
 * Hook to determine if Reduced Motion is active.
 * Combines in-app CustomizationSettings (defaults to true) and OS-level prefers-reduced-motion media query.
 * The OS signal always forces reduced motion regardless of in-app setting.
 * Synchronizes the 'reduce-motion' class on <html> for CSS keyframes, transitions, and backdrop-blur suppression.
 */
export function useReducedMotion(): boolean {
  const [reduceMotionSetting] = usePlayerStore((s) => s.customization.reduceMotion);
  const osPrefersReducedMotion = useSyncExternalStore(
    subscribeMediaQuery,
    getMediaQuerySnapshot,
    getServerSnapshot
  );

  const isReducedMotion = Boolean(reduceMotionSetting ?? false) || osPrefersReducedMotion;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('reduce-motion', isReducedMotion);
    }
  }, [isReducedMotion]);

  return isReducedMotion;
}
