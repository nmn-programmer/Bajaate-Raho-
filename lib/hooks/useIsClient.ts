'use client';

/*
 * Provide a hydration-safe client mount check without setState-in-effect.
 * Keeps SSR output deterministic while returning true on client hydration.
 * Used by portal/overlay and browser-only UI components.
 */

import { useSyncExternalStore } from 'react';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

/** Returns `true` on the client after hydration and `false` during SSR. */
export function useIsClient(): boolean {
  return useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);
}
