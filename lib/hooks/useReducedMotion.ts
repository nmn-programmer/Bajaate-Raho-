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
  const [customization] = usePlayerStore((s) => s.customization);
  const osPrefersReducedMotion = useSyncExternalStore(
    subscribeMediaQuery,
    getMediaQuerySnapshot,
    getServerSnapshot
  );

  const isBatterySaver = Boolean(customization?.powerSaverMode || customization?.batterySaverPreset);
  const isReducedMotion = Boolean(
    customization?.reduceMotion ||
    customization?.enableTransitionAnimations === false ||
    isBatterySaver ||
    osPrefersReducedMotion
  );
  const isNoBlur = Boolean(
    customization?.enableBackdropBlur === false ||
    customization?.disableBlur ||
    isBatterySaver
  );
  const isNoAmbientGlow = Boolean(
    customization?.enableAmbientGlow === false ||
    customization?.disableAmbientGlow ||
    isBatterySaver
  );
  const isNoParallax = Boolean(
    customization?.enableParallax === false ||
    customization?.disableParallax ||
    isBatterySaver
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('reduce-motion', isReducedMotion);
      document.documentElement.classList.toggle('no-blur', isNoBlur);
      document.documentElement.classList.toggle('no-ambient-glow', isNoAmbientGlow);
      document.documentElement.classList.toggle('no-parallax', isNoParallax);
      document.documentElement.classList.toggle('battery-saver-active', isBatterySaver);
    }
  }, [isReducedMotion, isNoBlur, isNoAmbientGlow, isNoParallax, isBatterySaver]);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleVisibility = () => {
      const isHidden = document.visibilityState === 'hidden';
      document.documentElement.classList.toggle('window-hidden', isHidden);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    handleVisibility();
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  return isReducedMotion;
}
