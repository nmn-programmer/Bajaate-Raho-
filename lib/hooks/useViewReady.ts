'use client';

/*
 * Provide use view ready logic for hooks.
 * Keep this hooks behavior reusable across the app.
 * Uses `lib/store/playerStore.ts`.
 */

import { usePlayerStore } from '@/lib/store/playerStore';

/**
 * useViewReady (T13d.1):
 * Returns true as soon as persistent store hydration is complete and any optional
 * view-specific condition is fulfilled.
 * Views show a skeleton ONLY when !ready.
 */
export function useViewReady(extra?: boolean): boolean {
  const [isStorageLoaded] = usePlayerStore((s) => s.isStorageLoaded);
  return Boolean(isStorageLoaded && (extra ?? true));
}
