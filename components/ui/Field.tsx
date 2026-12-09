'use client';

/*
 * Render the Field interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`; imports `lib/utils.ts`.
 */

import React, { useId } from 'react';
import { cn } from '@/lib/utils';

export interface FieldProps {
  label?: React.ReactNode;
  hideLabel?: boolean;
  description?: React.ReactNode;
  error?: React.ReactNode;
  htmlFor?: string;
  required?: boolean;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * Field (T15.8)
 * Accessible form control wrapper linking label, helper description, and validation error.
 */
export function Field({
  label,
  hideLabel = false,
  description,
  error,
  htmlFor,
  required,
  rightSlot,
  children,
  className,
}: FieldProps) {
  const autoId = useId();
  const fieldId = htmlFor || autoId;

  return (
    <div className={cn('space-y-1.5', className)}>
      {(label || rightSlot) && (
        <div className={cn('flex items-center justify-between gap-2', hideLabel && !rightSlot && 'sr-only')}>
          {label && (
            <label
              htmlFor={fieldId}
              className={cn(
                'block text-xs font-bold text-slate-300 select-none',
                hideLabel && 'sr-only'
              )}
            >
              {label}
              {required && <span className="ml-1 text-rose-400">*</span>}
            </label>
          )}
          {rightSlot && <div className="text-2xs text-slate-400">{rightSlot}</div>}
        </div>
      )}

      {children}

      {error ? (
        <p role="alert" className="text-2xs font-medium text-rose-400">
          {error}
        </p>
      ) : description ? (
        <p className="text-2xs text-slate-400 leading-relaxed">{description}</p>
      ) : null}
    </div>
  );
}
