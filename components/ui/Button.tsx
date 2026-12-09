'use client';

/*
 * Render the Button interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/modals/KeyboardShortcutsModal.tsx`, `components/ui/BatchSelectionDock.tsx`; imports `lib/utils.ts`, `components/ui/Spinner.tsx`.
 */

import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { Spinner } from './Spinner';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 font-medium text-xs sm:text-sm transition-[background-color,border-color,color,transform,box-shadow,opacity] duration-150 select-none disabled:opacity-50 disabled:pointer-events-none hit-44 focus-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 active:scale-95 cursor-pointer whitespace-nowrap',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] font-bold shadow-md border border-[var(--accent-border)]',
        soft:
          'bg-[var(--accent-surface)] hover:bg-[var(--accent)]/25 text-[var(--accent-strong)] border border-[var(--accent-border)] shadow-sm',
        secondary:
          'bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-slate-700/60 shadow-sm hover:text-white',
        outline:
          'border border-slate-700/80 hover:border-slate-500 hover:bg-slate-800/60 text-slate-300 hover:text-white',
        ghost:
          'text-slate-400 hover:text-white hover:bg-slate-800/60 active:bg-slate-800/80',
        danger:
          'bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 border border-rose-500/40 shadow-sm hover:text-rose-300',
        dangerSolid:
          'bg-rose-600 hover:bg-rose-500 text-white keep-white-text font-bold shadow-md shadow-rose-600/20',
        success:
          'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/40 shadow-sm hover:text-emerald-300',
        solid:
          'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] font-bold shadow-md border border-[var(--accent-border)]',
        accent:
          'bg-gradient-to-r from-[var(--accent)] to-[var(--accent-secondary)] hover:brightness-110 text-[var(--accent-contrast)] font-extrabold shadow-lg',
        purple:
          'bg-purple-500/20 hover:bg-purple-500/30 text-purple-400 border border-purple-500/40 shadow-sm hover:text-purple-300',
        subtle:
          'bg-slate-800/50 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800',
      },
      size: {
        xs: 'h-7 px-2.5 text-[11px] rounded-lg gap-1.5',
        sm: 'h-8 px-3 text-xs rounded-xl gap-1.5',
        md: 'h-9 px-3.5 sm:px-4 text-xs sm:text-sm rounded-xl gap-2',
        lg: 'h-11 px-5 text-sm sm:text-base rounded-2xl gap-2.5 font-bold',
        xl: 'h-12 px-6 text-base rounded-2xl gap-3 font-extrabold shadow-lg',
        icon: 'h-9 w-9 p-0 rounded-xl',
        'icon-xs': 'h-6 w-6 p-0 rounded-md',
        'icon-sm': 'h-7 w-7 p-0 rounded-lg',
        'icon-lg': 'h-11 w-11 p-0 rounded-2xl',
      },
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'md',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  isLoading?: boolean;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
  fullWidthOnMobile?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', isLoading, loading, leftIcon, rightIcon, fullWidth, fullWidthOnMobile, disabled, children, ...props }, ref) => {
    const isActuallyLoading = Boolean(isLoading || loading);
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isActuallyLoading}
        aria-busy={isActuallyLoading || undefined}
        className={cn(
          buttonVariants({ variant, size }),
          fullWidth && 'w-full',
          fullWidthOnMobile && 'w-full sm:w-auto',
          className
        )}
        {...props}
      >
        {isActuallyLoading ? (
          <Spinner size="sm" />
        ) : (
          leftIcon && <span className="inline-flex shrink-0" aria-hidden="true">{leftIcon}</span>
        )}
        {children}
        {!isActuallyLoading && rightIcon && (
          <span className="inline-flex shrink-0" aria-hidden="true">{rightIcon}</span>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';
