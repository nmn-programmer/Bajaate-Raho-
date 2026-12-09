'use client';

/*
 * Render the Page Shell interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`, `components/workspace/LibraryView.tsx`; imports `lib/utils.ts`, `components/workspace/WorkspaceViewTransition.tsx`.
 */

import React, { useLayoutEffect } from 'react';
import { cn } from '@/lib/utils';
import { useStageChoreography } from '@/components/workspace/WorkspaceViewTransition';

export interface PageShellProps extends React.HTMLAttributes<HTMLElement> {
  /**
   * Whether to reserve bottom clearance for the mini-player & batch selection dock
   * @default true
   */
  bottomClearance?: boolean;
  /**
   * Full height flex column layout (e.g. for virtualized library tables)
   * @default false
   */
  fullHeight?: boolean;
  /**
   * Optional standard container padding
   * @default false
   */
  padded?: boolean;
  /**
   * Element tag to render
   * @default 'div'
   */
  as?: 'div' | 'main' | 'section';
}

/**
 * PageShell (T15.5)
 * Standardized root container for all workspace views.
 * Performs the stage choreography handshake (T13d.3c), respects --bottom-stack, and enforces consistent vertical rhythm.
 */
export const PageShell = React.forwardRef<HTMLDivElement, PageShellProps>(
  ({ className, bottomClearance = true, fullHeight = false, padded = false, as: Component = 'div', children, style, ...props }, ref) => {
    const { beginChoreography } = useStageChoreography();

    useLayoutEffect(() => {
      beginChoreography();
    }, [beginChoreography]);

    return (
      <Component
        ref={ref as any}
        style={{
          ...(bottomClearance && !fullHeight
            ? { paddingBottom: 'calc(var(--bottom-stack, 5rem) + env(safe-area-inset-bottom, 0px))' }
            : undefined),
          ...style,
        }}
        className={cn(
          'w-full max-w-[1600px] mx-auto relative select-none',
          fullHeight ? 'flex flex-col h-full space-y-4' : 'space-y-6',
          padded && 'px-3 sm:px-6 md:px-8',
          bottomClearance && !fullHeight && 'pb-20',
          className
        )}
        {...props}
      >
        {children}
      </Component>
    );
  }
);

PageShell.displayName = 'PageShell';
