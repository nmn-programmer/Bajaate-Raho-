'use client';

/*
 * Render the Select interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`, `components/workspace/LibraryView.tsx`; imports `lib/utils.ts`.
 */

import React from 'react';
import { cn } from '@/lib/utils';
import { ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  size?: 'sm' | 'md' | 'lg';
  options?: ReadonlyArray<SelectOption>;
  wrapperClassName?: string;
}

const sizeClasses: Record<NonNullable<SelectProps['size']>, string> = {
  sm: 'h-8 pl-2.5 pr-7 text-xs rounded-xl',
  md: 'h-9 sm:h-10 pl-3 pr-8 text-xs sm:text-sm rounded-xl',
  lg: 'h-11 pl-3.5 pr-9 text-sm rounded-2xl',
};

/**
 * Select (T15.8)
 * Accessible styled <select> primitive with 44px coarse hit area and unified focus ring.
 */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, wrapperClassName, size = 'md', options, children, ...props }, ref) => {
    return (
      <div className={cn('relative inline-flex items-center', wrapperClassName)}>
        <select
          ref={ref}
          className={cn(
            'appearance-none w-full border border-slate-800 bg-slate-900/90 text-slate-200 font-semibold transition-all cursor-pointer hit-44 focus-ring',
            'hover:border-slate-700 hover:text-white focus:border-orange-500/60',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            sizeClasses[size],
            className
          )}
          {...props}
        >
          {options
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value} disabled={opt.disabled} className="bg-slate-900 text-slate-100">
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400"
        />
      </div>
    );
  }
);

Select.displayName = 'Select';
