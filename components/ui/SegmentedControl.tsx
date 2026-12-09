'use client';

/*
 * Render the Segmented Control interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`, `components/workspace/LibraryView.tsx`; imports `lib/utils.ts`.
 */

import React from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  'aria-label'?: string;
  className?: string;
}

export function SegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  size = 'md',
  fullWidth = false,
  'aria-label': ariaLabel = 'View options',
  className,
}: SegmentedControlProps<T>) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const enabledOptions = options.filter((o) => !o.disabled);
    if (enabledOptions.length === 0) return;
    const currentIndex = enabledOptions.findIndex((o) => o.value === value);
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = enabledOptions[(currentIndex + 1) % enabledOptions.length];
      if (next) onChange(next.value);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = enabledOptions[(currentIndex - 1 + enabledOptions.length) % enabledOptions.length];
      if (prev) onChange(prev.value);
    }
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={cn(
        'inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/80 p-1 select-none',
        fullWidth && 'flex w-full',
        className
      )}
    >
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            disabled={opt.disabled}
            aria-pressed={isActive}
            onClick={() => !opt.disabled && onChange(opt.value)}
            className={cn(
              'hit-44 focus-ring inline-flex items-center justify-center gap-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70',
              size === 'xs'
                ? 'px-2 py-0.5 text-2xs'
                : size === 'sm'
                ? 'px-2.5 py-1 text-[11px]'
                : size === 'lg'
                ? 'px-4 py-2 text-sm'
                : 'px-3.5 py-1.5 text-xs',
              fullWidth && 'flex-1',
              opt.disabled && 'opacity-40 cursor-not-allowed',
              isActive
                ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-900/60'
            )}
          >
            {opt.icon && <span className="inline-flex shrink-0" aria-hidden="true">{opt.icon}</span>}
            <span>{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={cn(
                  'ml-0.5 rounded-lg px-1.5 py-0.2 text-2xs font-mono tabular-nums',
                  isActive ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-slate-300'
                )}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
