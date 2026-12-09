'use client';

/*
 * Render the Input interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`, `components/workspace/LibraryView.tsx`; imports `lib/utils.ts`.
 */

import React from 'react';
import { cn } from '@/lib/utils';
import { Search, X } from 'lucide-react';

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  size?: 'sm' | 'md' | 'lg';
  leftIcon?: React.ReactNode;
  leftAddon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  rightAddon?: React.ReactNode;
  wrapperClassName?: string;
}

const inputSizeClasses: Record<NonNullable<InputProps['size']>, string> = {
  sm: 'h-8 text-xs rounded-xl px-3',
  md: 'h-9 sm:h-10 text-xs sm:text-sm rounded-xl px-3.5',
  lg: 'h-11 text-sm rounded-2xl px-4',
};

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, wrapperClassName, size = 'md', leftIcon, leftAddon, rightIcon, rightAddon, type = 'text', ...props }, ref) => {
    const effectiveLeft = leftIcon || leftAddon;
    const effectiveRight = rightIcon || rightAddon;

    if (!effectiveLeft && !effectiveRight) {
      return (
        <input
          ref={ref}
          type={type}
          className={cn(
            'w-full border border-slate-800 bg-slate-900/80 text-white placeholder-slate-500 transition-all',
            'focus:border-orange-500/60 focus:outline-none focus:ring-1 focus:ring-orange-500/30',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            inputSizeClasses[size],
            className
          )}
          {...props}
        />
      );
    }

    return (
      <div className={cn('relative flex items-center w-full', wrapperClassName)}>
        {effectiveLeft && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 inline-flex items-center text-slate-400"
          >
            {effectiveLeft}
          </span>
        )}
        <input
          ref={ref}
          type={type}
          className={cn(
            'w-full border border-slate-800 bg-slate-900/80 text-white placeholder-slate-500 transition-all',
            'focus:border-orange-500/60 focus:outline-none focus:ring-1 focus:ring-orange-500/30',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            inputSizeClasses[size],
            effectiveLeft && 'pl-9',
            effectiveRight && 'pr-9',
            className
          )}
          {...props}
        />
        {effectiveRight && (
          <span className="absolute right-2.5 inline-flex items-center text-slate-400">
            {effectiveRight}
          </span>
        )}
      </div>
    );
  }
);
Input.displayName = 'Input';

export interface SearchInputProps extends Omit<InputProps, 'leftIcon' | 'rightIcon' | 'onChange'> {
  value: string;
  onChange?: (e: any) => void;
  onClear?: () => void;
}

export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  ({ value, onChange, onClear, size = 'md', placeholder = 'Search...', ...props }, ref) => {
    const handleClear = () => {
      if (typeof onChange === 'function') {
        const syntheticEvent = {
          target: { value: '' },
          currentTarget: { value: '' },
        } as unknown as React.ChangeEvent<HTMLInputElement>;
        (onChange as any)(syntheticEvent);
      }
      if (onClear) onClear();
    };

    return (
      <Input
        ref={ref}
        type="search"
        size={size}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          if (!onChange) return;
          (onChange as any)(e);
        }}
        leftIcon={<Search className="w-3.5 h-3.5" />}
        rightIcon={
          value ? (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear search"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer hit-44 focus-ring"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : undefined
        }
        {...props}
      />
    );
  }
);
SearchInput.displayName = 'SearchInput';
