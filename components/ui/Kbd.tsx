'use client';

/*
 * Render the Kbd interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`; imports `lib/utils.ts`.
 */

import React from 'react';
import { cn } from '@/lib/utils';

export interface KbdProps extends React.HTMLAttributes<HTMLElement> {}

export function Kbd({ className, children, ...props }: KbdProps) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 px-1.5 py-0.5 text-2xs font-mono font-semibold text-slate-300 shadow-inner select-none',
        className
      )}
      {...props}
    >
      {children}
    </kbd>
  );
}
