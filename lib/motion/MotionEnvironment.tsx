'use client';

/*
 * Provide motion environment logic for motion.
 * Keep this motion behavior reusable across the app.
 * Uses `lib/store/playerStore.ts`, `lib/power/backgroundGovernor.ts`.
 */

import React, { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { isUiSuspended, subscribeBackgroundGovernor } from '@/lib/power/backgroundGovernor';

export interface MotionEnvironmentState {
  reducedMotion: boolean;
  noBlur: boolean;
  noAmbientGlow: boolean;
  noParallax: boolean;
  batterySaver: boolean;
  wayland120Hz: boolean;
  highRefresh: boolean;
  isHidden: boolean;
  speed: number;
}

const defaultMotionEnvironment: MotionEnvironmentState = {
  reducedMotion: false,
  noBlur: false,
  noAmbientGlow: false,
  noParallax: false,
  batterySaver: false,
  wayland120Hz: false,
  highRefresh: false,
  isHidden: false,
  speed: 1.0,
};

const MotionEnvironmentContext = createContext<MotionEnvironmentState>(defaultMotionEnvironment);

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
 * Unified Motion Environment Provider (P14c / T14c.3)
 * 
 * Centralized owner for:
 * 1. Single OS prefers-reduced-motion subscriber
 * 2. Single <html> classList synchronizer
 * 3. Single rAF display refresh-rate probe (aborts if tab is hidden)
 * 4. Single visibility change listener
 */
export function MotionEnvironmentProvider({ children }: { children: React.ReactNode }) {
  const [customization] = usePlayerStore((s) => s.customization);
  const osPrefersReducedMotion = useSyncExternalStore(
    subscribeMediaQuery,
    getMediaQuerySnapshot,
    getServerSnapshot
  );

  const [highRefresh, setHighRefresh] = useState(false);
  const [isHidden, setIsHidden] = useState(() =>
    typeof document !== 'undefined'
      ? document.visibilityState === 'hidden' || isUiSuspended()
      : false
  );

  const isBatterySaver = Boolean(
    customization?.powerSaverMode ||
    customization?.batterySaverPreset ||
    customization?.lowPowerMode
  );

  const isReducedMotion = Boolean(
    customization?.reduceMotion ||
    customization?.enableTransitionAnimations === false ||
    isBatterySaver ||
    isHidden ||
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

  const isWayland120Hz = Boolean(customization?.waylandHighRefreshMode);
  const speed = Math.max(0.25, Math.min(3.0, customization?.animationSpeed ?? 1.0));

  // Single HTML classList synchronizer
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('reduce-motion', isReducedMotion);
    root.classList.toggle('no-blur', isNoBlur);
    root.classList.toggle('no-ambient-glow', isNoAmbientGlow);
    root.classList.toggle('no-parallax', isNoParallax);
    root.classList.toggle('battery-saver-active', isBatterySaver || isHidden);
    root.classList.toggle('wayland-120hz', isWayland120Hz);
    root.classList.toggle('high-refresh-display', highRefresh);
    root.classList.toggle('window-hidden', isHidden);
  }, [isReducedMotion, isNoBlur, isNoAmbientGlow, isNoParallax, isBatterySaver, isWayland120Hz, highRefresh, isHidden]);

  // Single visibility + background governor listener
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const updateVisibility = () => {
      const hidden = document.visibilityState === 'hidden' || isUiSuspended();
      setIsHidden(hidden);
    };
    const unsubscribeGovernor = subscribeBackgroundGovernor(updateVisibility);
    document.addEventListener('visibilitychange', updateVisibility);
    updateVisibility();
    return () => {
      unsubscribeGovernor();
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, []);

  // Single 20-frame rAF refresh-rate probe (aborts on hidden, runs once per lifecycle)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden') return;

    let frames = 0;
    let lastTime = performance.now();
    let animId: number;

    const measure = (now: number) => {
      if (document.visibilityState === 'hidden') return;
      frames++;
      if (frames >= 20) {
        const avgDelta = (now - lastTime) / frames;
        // <= 9.5ms means display is at least 110Hz-120Hz+
        if (avgDelta > 0 && avgDelta <= 9.5) {
          setHighRefresh(true);
        }
        return;
      }
      animId = requestAnimationFrame(measure);
    };

    animId = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(animId);
  }, []);

  const value: MotionEnvironmentState = {
    reducedMotion: isReducedMotion,
    noBlur: isNoBlur,
    noAmbientGlow: isNoAmbientGlow,
    noParallax: isNoParallax,
    batterySaver: isBatterySaver,
    wayland120Hz: isWayland120Hz,
    highRefresh,
    isHidden,
    speed,
  };

  return (
    <MotionEnvironmentContext.Provider value={value}>
      {children}
    </MotionEnvironmentContext.Provider>
  );
}

export function useMotionEnvironment(): MotionEnvironmentState {
  return useContext(MotionEnvironmentContext);
}
