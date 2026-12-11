'use client';

/*
 * Provide use responsive columns logic for hooks.
 * Keep this hooks behavior reusable across the app.
 * Used by `components/workspace/ArtistsView.tsx`, `components/workspace/LibraryView.tsx`.
 */

import { useCallback, useSyncExternalStore } from 'react';

export interface BreakpointConfig {
  default: number;
  sm?: number;
  md?: number;
  lg?: number;
  xl?: number;
  '2xl'?: number;
}

const BREAKPOINT_QUERIES = [
  '(min-width: 1536px)',
  '(min-width: 1280px)',
  '(min-width: 1024px)',
  '(min-width: 768px)',
  '(min-width: 640px)',
] as const;

function subscribeBreakpoints(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const mqls = BREAKPOINT_QUERIES.map((q) => window.matchMedia(q));
  for (const mql of mqls) {
    mql.addEventListener('change', callback);
  }
  return () => {
    for (const mql of mqls) {
      mql.removeEventListener('change', callback);
    }
  };
}

/**
 * Hydration-safe, zero-effect hook to get dynamic grid column counts
 * for virtualized multi-column grids.
 */
export function useResponsiveColumns(breakpoints: BreakpointConfig): number {
  const { default: defaultCol, sm, md, lg, xl, '2xl': col2xl } = breakpoints;

  const getSnapshot = useCallback(() => {
    if (typeof window === 'undefined') return defaultCol;
    const w = window.innerWidth;
    if (col2xl && w >= 1536) return col2xl;
    if (xl && w >= 1280) return xl;
    if (lg && w >= 1024) return lg;
    if (md && w >= 768) return md;
    if (sm && w >= 640) return sm;
    return defaultCol;
  }, [defaultCol, sm, md, lg, xl, col2xl]);

  const getServerSnapshot = useCallback(() => defaultCol, [defaultCol]);

  return useSyncExternalStore(subscribeBreakpoints, getSnapshot, getServerSnapshot);
}
