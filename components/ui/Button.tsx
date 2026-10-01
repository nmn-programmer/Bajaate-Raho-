'use client';

import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 font-medium text-xs sm:text-sm transition-all select-none disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 active:scale-95 cursor-pointer whitespace-nowrap',
  {
    variants: {
      variant: {
        primary:
          'bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold shadow-md shadow-orange-500/20 border border-orange-400/40',
        secondary:
          'bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-slate-700/60 shadow-sm hover:text-white',
        outline:
          'border border-slate-700/80 hover:border-slate-500 hover:bg-slate-800/60 text-slate-300 hover:text-white',
        ghost:
          'text-slate-400 hover:text-white hover:bg-slate-800/60 active:bg-slate-800/80',
        danger:
          'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 shadow-sm hover:text-rose-200',
        dangerSolid:
          'bg-rose-600 hover:bg-rose-500 text-white font-bold shadow-md shadow-rose-600/20',
        success:
          'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 shadow-sm hover:text-emerald-200',
        accent:
          'bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-400 hover:to-rose-400 text-slate-950 font-extrabold shadow-lg shadow-orange-500/25',
        purple:
          'bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/40 shadow-sm hover:text-purple-200',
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
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', isLoading, disabled, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      >
        {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-current shrink-0" aria-hidden="true" />}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
