'use client';

import { useEffect, useRef, useCallback } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { ScrollFrictionProfile } from '@/types/audio';

interface ScrollDampingOptions {
  elementId?: string;
  enabled?: boolean;
  frictionProfile?: ScrollFrictionProfile;
  intensity?: number;
}

export function useScrollDamping(options: ScrollDampingOptions = {}) {
  const [{ customization }] = usePlayerStore((s) => ({
    customization: s.customization,
  }));

  const elementId = options.elementId || 'center-workspace-scroll';
  const isReducedMotion = customization.reduceMotion;
  const isEnabled = (options.enabled ?? customization.enableScrollDamping ?? true) && !isReducedMotion;
  const profile: ScrollFrictionProfile = options.frictionProfile ?? customization.scrollFrictionProfile ?? 'tactile_inertial';
  const intensity = options.intensity ?? customization.scrollDampingIntensity ?? 0.85;

  // Kinetic state refs
  const targetScrollY = useRef(0);
  const currentScrollY = useRef(0);
  const velocityY = useRef(0);
  const lastWheelTimestamp = useRef(0);
  const isLoopRunning = useRef(false);
  const rafId = useRef<number | null>(null);
  const isInternalScroll = useRef(false);

  // Sync scroll position with actual DOM scrollTop when external scrolls happen
  const syncWithDOM = useCallback((el: HTMLElement) => {
    targetScrollY.current = el.scrollTop;
    currentScrollY.current = el.scrollTop;
    velocityY.current = 0;
  }, []);

  useEffect(() => {
    if (!isEnabled) {
      if (rafId.current) {
        cancelAnimationFrame(rafId.current);
        rafId.current = null;
      }
      isLoopRunning.current = false;
      return;
    }

    const el = document.getElementById(elementId);
    if (!el) return;

    // Initialize positions
    syncWithDOM(el);

    // Profile constants
    const getProfileParameters = () => {
      switch (profile) {
        case 'viscous_fluid':
          return {
            baseLerp: 0.12 * (1 / Math.max(0.3, intensity)),
            velocityFriction: 0.00085 * intensity,
            wheelScale: 0.92,
            rubberBandLimit: 38,
            settleThreshold: 0.2,
          };
        case 'feather_light':
          return {
            baseLerp: 0.18 * (1 / Math.max(0.4, intensity)),
            velocityFriction: 0.00035 * intensity,
            wheelScale: 1.05,
            rubberBandLimit: 25,
            settleThreshold: 0.3,
          };
        case 'tactile_inertial':
        default:
          return {
            baseLerp: 0.15 * (1 / Math.max(0.35, intensity)),
            velocityFriction: 0.0006 * intensity,
            wheelScale: 0.98,
            rubberBandLimit: 32,
            settleThreshold: 0.25,
          };
      }
    };

    const runPhysicsLoop = () => {
      if (!isLoopRunning.current) return;

      const params = getProfileParameters();
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);

      // Overscroll elasticity: recoil target towards bounds
      if (targetScrollY.current < 0) {
        targetScrollY.current += (0 - targetScrollY.current) * 0.18;
      } else if (targetScrollY.current > maxScroll) {
        targetScrollY.current += (maxScroll - targetScrollY.current) * 0.18;
      }

      // Dynamic velocity-dependent lerp coefficient:
      // High velocity adds subtle viscous drag, low velocity is snappy and tactile
      const absVel = Math.abs(velocityY.current);
      const dynamicDrag = Math.min(0.065, absVel * params.velocityFriction);
      const effectiveLerp = Math.min(0.25, Math.max(0.06, params.baseLerp - dynamicDrag));

      // Displace current position towards target
      const delta = targetScrollY.current - currentScrollY.current;
      currentScrollY.current += delta * effectiveLerp;

      // Update instant velocity decay
      velocityY.current *= 0.88;

      // Apply to DOM safely
      isInternalScroll.current = true;
      el.scrollTop = currentScrollY.current;
      isInternalScroll.current = false;

      // Check if settled
      const isSettled = Math.abs(delta) < params.settleThreshold && absVel < 0.15;
      const isWithinBounds = targetScrollY.current >= -0.5 && targetScrollY.current <= maxScroll + 0.5;

      if (isSettled && isWithinBounds) {
        currentScrollY.current = Math.round(targetScrollY.current);
        isInternalScroll.current = true;
        el.scrollTop = currentScrollY.current;
        isInternalScroll.current = false;
        isLoopRunning.current = false;
        rafId.current = null;
        return;
      }

      rafId.current = requestAnimationFrame(runPhysicsLoop);
    };

    const handleWheel = (e: WheelEvent) => {
      // Allow browser zoom (ctrl+wheel or pinch gesture)
      if (e.ctrlKey) return;

      // Check if content is actually scrollable
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (maxScroll <= 0) return;

      // Normalize wheel delta across browsers and modes (pixels vs lines vs pages)
      let deltaY = e.deltaY;
      if (e.deltaMode === 1) {
        deltaY *= 32; // Line mode
      } else if (e.deltaMode === 2) {
        deltaY *= el.clientHeight; // Page mode
      }

      // If predominantly horizontal trackpad swipe, don't hijack
      if (Math.abs(e.deltaX) > Math.abs(deltaY) * 1.5) {
        return;
      }

      const now = performance.now();
      const dt = Math.max(4, now - lastWheelTimestamp.current);
      lastWheelTimestamp.current = now;

      const params = getProfileParameters();
      const scaledDelta = deltaY * params.wheelScale;

      // Calculate instantaneous gesture velocity
      const instantVel = scaledDelta / dt;
      velocityY.current = velocityY.current * 0.4 + instantVel * 0.6;

      // Elastic resistance when overscrolling past limits
      let effectiveDelta = scaledDelta;
      if (targetScrollY.current < 0 && scaledDelta < 0) {
        const over = Math.abs(targetScrollY.current);
        const factor = Math.max(0.05, 1 - over / params.rubberBandLimit);
        effectiveDelta = scaledDelta * factor;
      } else if (targetScrollY.current > maxScroll && scaledDelta > 0) {
        const over = targetScrollY.current - maxScroll;
        const factor = Math.max(0.05, 1 - over / params.rubberBandLimit);
        effectiveDelta = scaledDelta * factor;
      }

      // Prevent native abrupt jumps while dampening
      e.preventDefault();

      // Accumulate target
      targetScrollY.current += effectiveDelta;

      // Clamp target within rubber-band range
      targetScrollY.current = Math.max(
        -params.rubberBandLimit,
        Math.min(maxScroll + params.rubberBandLimit, targetScrollY.current)
      );

      // Start physics loop if idle
      if (!isLoopRunning.current) {
        isLoopRunning.current = true;
        rafId.current = requestAnimationFrame(runPhysicsLoop);
      }
    };

    // Synchronize if user drags scrollbar thumb or uses keyboard navigation
    const handleNativeScroll = () => {
      if (isInternalScroll.current) return;
      // External scroll triggered: sync target and current immediately
      syncWithDOM(el);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    el.addEventListener('scroll', handleNativeScroll, { passive: true });

    return () => {
      el.removeEventListener('wheel', handleWheel);
      el.removeEventListener('scroll', handleNativeScroll);
      if (rafId.current) {
        cancelAnimationFrame(rafId.current);
        rafId.current = null;
      }
      isLoopRunning.current = false;
    };
  }, [elementId, isEnabled, profile, intensity, syncWithDOM]);

  return {
    isEnabled,
    profile,
    intensity,
  };
}
export default useScrollDamping;
