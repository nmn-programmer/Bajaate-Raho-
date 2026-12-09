'use client';

/*
 * Render the Skeleton interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/GranularSkeleton.tsx`, `components/ui/index.ts`; imports `lib/utils.ts`, `components/ui/GranularSkeleton.tsx`.
 */

import React from 'react';
import { cn } from '@/lib/utils';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * Shape radius preset
   * @default 'md'
   */
  rounded?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
}

const roundedClasses: Record<NonNullable<SkeletonProps['rounded']>, string> = {
  sm: 'rounded',
  md: 'rounded-lg',
  lg: 'rounded-lg',
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
  full: 'rounded-full',
};

/**
 * Skeleton (T15.6)
 * Base shimmer block with transform-only GPU compositing, paused automatically in low-power and reduced-motion modes.
 */
export function Skeleton({ rounded = 'md', className, style, ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'bg-slate-800/60 animate-pulse transform-gpu',
        roundedClasses[rounded],
        className
      )}
      style={{
        transform: 'translateZ(0)',
        willChange: 'opacity',
        ...style,
      }}
      {...props}
    />
  );
}

export * from './GranularSkeleton';
