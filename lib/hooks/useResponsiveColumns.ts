'use client';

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
  const [cols, setCols] = useState(breakpoints.default);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const calcCols = () => {
      const w = window.innerWidth;
      if (breakpoints['2xl'] && w >= 1536) return breakpoints['2xl'];
      if (breakpoints.xl && w >= 1280) return breakpoints.xl;
      if (breakpoints.lg && w >= 1024) return breakpoints.lg;
      if (breakpoints.md && w >= 768) return breakpoints.md;
      if (breakpoints.sm && w >= 640) return breakpoints.sm;
      return breakpoints.default;
    };

    setCols(calcCols());

    let resizeTimer: any = null;
    const handleResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        setCols(calcCols());
      }, 50);
    };

    window.addEventListener('resize', handleResize, { passive: true });
    return () => {
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', handleResize);
    };
  }, [breakpoints.default, breakpoints.sm, breakpoints.md, breakpoints.lg, breakpoints.xl, breakpoints['2xl']]);

  return cols;
}
