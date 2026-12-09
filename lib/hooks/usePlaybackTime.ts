'use client';

/*
 * Provide use playback time logic for hooks.
 * Keep this hooks behavior reusable across the app.
 * Uses `lib/store/playerStore.ts`.
 */

import { useCurrentTime } from '@/lib/store/playerStore';

/**
 * Isolated playback time hook (T15.8).
 * Subscribes only to the high-frequency playback time store without triggering app-wide re-renders.
 */
export function usePlaybackTime(): number {
  return useCurrentTime();
}
