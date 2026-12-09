'use client';

/*
 * Provide use responsive columns logic for hooks.
 * Keep this hooks behavior reusable across the app.
 * Used by `components/workspace/ArtistsView.tsx`, `components/workspace/LibraryView.tsx`.
 */

import { useState, useEffect } from 'react';

export interface BreakpointConfig {
  default: number;
  sm?: number;
  md?: number;
  lg?: number;
  xl?: number;
  '2xl'?: number;
}

/**
 * High-performance, resize-debounced hook to get dynamic grid column counts
 * for virtualized multi-column grids.
 */
export function useResponsiveColumns(breakpoints: BreakpointConfig): number {
  const { default: defaultCol, sm, md, lg, xl, '2xl': col2xl } = breakpoints;
  const [cols, setCols] = useState(defaultCol);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const calcCols = () => {
      const w = window.innerWidth;
      if (col2xl && w >= 1536) return col2xl;
      if (xl && w >= 1280) return xl;
      if (lg && w >= 1024) return lg;
      if (md && w >= 768) return md;
      if (sm && w >= 640) return sm;
      return defaultCol;
    };

    setCols(calcCols());

    let resizeTimer: NodeJS.Timeout | null = null;
    const handleResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        setCols(calcCols());
      }, 50);
    };

    window.addEventListener('resize', handleResize, { passive: true });
    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      window.removeEventListener('resize', handleResize);
    };
  }, [defaultCol, sm, md, lg, xl, col2xl]);

  return cols;
}
