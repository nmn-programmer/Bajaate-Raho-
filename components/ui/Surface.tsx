'use client';

/*
 * Render the Surface interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`; imports `lib/utils.ts`, `lib/ui/tokens.ts`.
 */

import React from 'react';
import { cn } from '@/lib/utils';
import { uiTokens } from '@/lib/ui/tokens';

export interface SurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: keyof typeof uiTokens.surfaces;
  radius?: keyof typeof uiTokens.radii;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const paddingMap = {
  none: 'p-0',
  sm: 'p-3 sm:p-4',
  md: 'p-4 sm:p-5',
  lg: 'p-5 sm:p-6',
};

/**
 * Surface (T15.3 / P15-2)
 * Token-driven container surface matching uiTokens.surfaces and uiTokens.radii.
 */
export const Surface = React.forwardRef<HTMLDivElement, SurfaceProps>(
  ({ variant = 'card', radius = 'panel', padding = 'md', className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        uiTokens.surfaces[variant],
        uiTokens.radii[radius],
        paddingMap[padding],
        className
      )}
      {...props}
    />
  )
);

Surface.displayName = 'Surface';
