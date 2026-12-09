'use client';

/*
 * Render the Checkbox interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`, `components/workspace/LibraryView.tsx`; imports `lib/utils.ts`.
 */

import React, { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { Check, Minus } from 'lucide-react';

export interface CheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

/**
 * Checkbox (T15.8)
 * Accessible selection checkbox with 44px coarse hit area (.hit-44) and unified focus ring (.focus-ring).
 */
export const Checkbox = React.forwardRef<HTMLButtonElement, CheckboxProps>(
  (
    {
      checked,
      indeterminate = false,
      onCheckedChange,
      disabled = false,
      id,
      'aria-label': ariaLabel = 'Select item',
      className,
      onClick,
    },
    ref
  ) => {
    const internalRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => {
      if (internalRef.current) {
        internalRef.current.dataset.state = indeterminate
          ? 'indeterminate'
          : checked
          ? 'checked'
          : 'unchecked';
      }
    }, [checked, indeterminate]);

    return (
      <button
        ref={(node) => {
          internalRef.current = node;
          if (typeof ref === 'function') ref(node);
          else if (ref) (ref as React.MutableRefObject<HTMLButtonElement | null>).current = node;
        }}
        id={id}
        type="button"
        role="checkbox"
        aria-checked={indeterminate ? 'mixed' : checked}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={(e) => {
          if (onClick) onClick(e);
          if (!e.defaultPrevented && !disabled) {
            onCheckedChange(!checked);
          }
        }}
        className={cn(
          'inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-lg border transition-all cursor-pointer select-none hit-44 focus-ring',
          checked || indeterminate
            ? 'border-orange-500 bg-orange-500 text-slate-950 shadow-sm shadow-orange-500/20'
            : 'border-slate-700 bg-slate-950/80 hover:border-slate-500 text-transparent',
          disabled && 'opacity-40 cursor-not-allowed',
          className
        )}
      >
        {indeterminate ? (
          <Minus className="h-3 w-3 stroke-[3]" aria-hidden="true" />
        ) : checked ? (
          <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
        ) : null}
      </button>
    );
  }
);

Checkbox.displayName = 'Checkbox';
