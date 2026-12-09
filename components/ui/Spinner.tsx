'use client';

/*
 * Render the Spinner interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/Button.tsx`, `components/ui/index.ts`; imports `lib/utils.ts`.
 */

import React from 'react';
import { cn } from '@/lib/utils';

export interface SpinnerProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
}

const sizeClasses: Record<NonNullable<SpinnerProps['size']>, string> = {
  xs: 'h-3 w-3 border-[1.5px]',
  sm: 'h-3.5 w-3.5 border-2',
  md: 'h-4 w-4 border-2',
  lg: 'h-6 w-6 border-2',
};

/**
 * Spinner (T15.6)
 * Unified accessible loading indicator.
 * Respects reduced-motion and battery-saver CSS classes via .animate-spin rules in globals.css.
 */
export function Spinner({ size = 'md', label = 'Loading', className }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-label={label}
      className={cn(
        'inline-block shrink-0 rounded-full border-current border-t-transparent animate-spin',
        sizeClasses[size],
        className
      )}
    />
  );
}
