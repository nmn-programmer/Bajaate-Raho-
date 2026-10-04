'use client';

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
