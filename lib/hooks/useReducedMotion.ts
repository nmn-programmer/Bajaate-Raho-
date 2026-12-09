'use client';

/*
 * Provide use reduced motion logic for hooks.
 * Keep this hooks behavior reusable across the app.
 * Uses `lib/motion/MotionEnvironment.tsx`.
 */

import { useMotionEnvironment } from '@/lib/motion/MotionEnvironment';

/**
 * Hook to determine if Reduced Motion is active.
 * Thin reader of the centralized MotionEnvironment context (P14c).
 * Avoids duplicate effect subscriptions, rAF probes, or HTML classList writes.
 */
export function useReducedMotion(): boolean {
  const env = useMotionEnvironment();
  return env.reducedMotion;
}
