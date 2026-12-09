'use client';

/*
 * Render the Switch interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`; imports `lib/utils.ts`.
 */

import React, { useId } from 'react';
import { cn } from '@/lib/utils';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  size?: 'xs' | 'sm' | 'md';
  tone?: 'accent' | 'emerald' | 'amber' | 'pink' | 'teal';
  label?: React.ReactNode;
  description?: React.ReactNode;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  className?: string;
}

const toneClasses: Record<NonNullable<SwitchProps['tone']>, string> = {
  accent: 'bg-orange-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  pink: 'bg-pink-500',
  teal: 'bg-teal-500',
};

export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  (
    {
      checked,
      onCheckedChange,
      disabled = false,
      id,
      size = 'md',
      tone = 'accent',
      label,
      description,
      'aria-label': ariaLabel,
      'aria-labelledby': ariaLabelledby,
      className,
    },
    ref
  ) => {
    const autoId = useId();
    const switchId = id || autoId;
    const labelId = label ? `${switchId}-label` : undefined;

    const handleClick = () => {
      if (!disabled) {
        onCheckedChange(!checked);
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (disabled) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        onCheckedChange(!checked);
      }
    };

    const switchButton = (
      <button
        ref={ref}
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel || (typeof label === 'string' ? label : undefined)}
        aria-labelledby={ariaLabelledby || labelId}
        disabled={disabled}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        className={cn(
          'relative inline-flex shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ease-in-out select-none hit-44 focus-ring',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950',
          size === 'xs' ? 'h-4 w-7' : size === 'sm' ? 'h-5 w-9' : 'h-6 w-11',
          disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer',
          checked ? toneClasses[tone] : 'bg-slate-700',
          className
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none inline-block transform rounded-full bg-white shadow-md transition-transform duration-200 ease-in-out',
            size === 'xs'
              ? checked
                ? 'h-3 w-3 translate-x-3.5'
                : 'h-3 w-3 translate-x-0.5'
              : size === 'sm'
              ? checked
                ? 'h-3.5 w-3.5 translate-x-4.5'
                : 'h-3.5 w-3.5 translate-x-0.5'
              : checked
              ? 'h-4 w-4 translate-x-6'
              : 'h-4 w-4 translate-x-1'
          )}
        />
      </button>
    );

    if (!label && !description) {
      return switchButton;
    }

    return (
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          {label && (
            <label
              id={labelId}
              htmlFor={switchId}
              className="text-xs sm:text-sm font-bold text-white cursor-pointer select-none block"
            >
              {label}
            </label>
          )}
          {description && (
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{description}</p>
          )}
        </div>
        {switchButton}
      </div>
    );
  }
);

Switch.displayName = 'Switch';
