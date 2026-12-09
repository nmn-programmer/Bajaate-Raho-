'use client';

/*
 * Render the Badge interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`; imports `lib/utils.ts`.
 */

import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 font-semibold whitespace-nowrap select-none tabular-nums transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-slate-800/80 text-slate-300 border border-slate-700/70',
        accent: 'bg-[var(--accent-surface)] text-[var(--accent-strong)] border border-[var(--accent-border)]',
        success: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
        warning: 'bg-amber-500/15 text-amber-400 border border-amber-500/30',
        danger: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
        purple: 'bg-purple-500/15 text-purple-300 border border-purple-500/30',
        outline: 'bg-transparent text-slate-300 border border-slate-700/80',
        quiet: 'bg-transparent text-slate-400 border-0 px-0 py-0',
      },
      size: {
        sm: 'text-2xs px-2 py-0.5 rounded-lg',
        md: 'text-xs px-2.5 py-1 rounded-xl',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'sm',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
}

const dotColorMap: Record<NonNullable<BadgeProps['variant']>, string> = {
  default: 'bg-slate-400',
  accent: 'bg-[var(--accent)]',
  success: 'bg-emerald-400',
  warning: 'bg-amber-400',
  danger: 'bg-rose-400',
  purple: 'bg-purple-400',
  outline: 'bg-slate-400',
  quiet: 'bg-slate-400',
};

export function Badge({
  className,
  variant = 'default',
  size = 'sm',
  dot = false,
  children,
  ...props
}: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant, size }), className)} {...props}>
      {dot && (
        <span
          aria-hidden="true"
          className={cn('h-1.5 w-1.5 rounded-full shrink-0', dotColorMap[variant || 'default'])}
        />
      )}
      {children}
    </span>
  );
}
