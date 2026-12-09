'use client';

/*
 * Render the Slider interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/player/SeekBar.tsx`, `components/player/VolumeSlider.tsx`; imports `lib/utils.ts`.
 */

import React, { useRef, useCallback } from 'react';
import { cn } from '@/lib/utils';

export interface SliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  onValueCommit?: (value: number) => void;
  disabled?: boolean;
  tone?: 'accent' | 'emerald' | 'amber' | 'pink';
  size?: 'sm' | 'md';
  orientation?: 'horizontal' | 'vertical';
  id?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-valuetext'?: string;
  className?: string;
  trackClassName?: string;
  rangeClassName?: string;
  thumbClassName?: string;
}

const rangeToneClasses: Record<NonNullable<SliderProps['tone']>, string> = {
  accent: 'bg-gradient-to-r from-[var(--accent)] to-[var(--accent-secondary)]',
  emerald: 'bg-gradient-to-r from-emerald-500 to-teal-400',
  amber: 'bg-gradient-to-r from-amber-500 to-[var(--accent)]',
  pink: 'bg-gradient-to-r from-pink-500 to-rose-400',
};

const verticalRangeToneClasses: Record<NonNullable<SliderProps['tone']>, string> = {
  accent: 'bg-gradient-to-t from-[var(--accent)] to-[var(--accent-secondary)]',
  emerald: 'bg-gradient-to-t from-emerald-500 to-teal-400',
  amber: 'bg-gradient-to-t from-amber-500 to-[var(--accent)]',
  pink: 'bg-gradient-to-t from-pink-500 to-rose-400',
};

const thumbToneClasses: Record<NonNullable<SliderProps['tone']>, string> = {
  accent: 'border-[var(--accent)]',
  emerald: 'border-emerald-500',
  amber: 'border-amber-500',
  pink: 'border-pink-500',
};

export function Slider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  onValueCommit,
  disabled = false,
  tone = 'accent',
  size = 'md',
  orientation = 'horizontal',
  id,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledby,
  'aria-valuetext': ariaValueText,
  className,
  trackClassName,
  rangeClassName,
  thumbClassName,
}: SliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const clampedValue = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  const percentage = max > min ? ((clampedValue - min) / (max - min)) * 100 : 0;
  const isVertical = orientation === 'vertical';

  const snapToStep = useCallback(
    (rawVal: number) => {
      const decimals = (step.toString().split('.')[1] || '').length;
      const stepped = Math.round((rawVal - min) / step) * step + min;
      const rounded = Number(stepped.toFixed(decimals));
      return Math.max(min, Math.min(max, rounded));
    },
    [min, max, step]
  );

  const updateFromPosition = useCallback(
    (clientX: number, clientY: number): number | null => {
      if (disabled || !containerRef.current) return null;
      const rect = containerRef.current.getBoundingClientRect();
      let rawPct = 0;
      if (isVertical) {
        if (rect.height <= 0) return null;
        rawPct = (rect.bottom - clientY) / rect.height;
      } else {
        if (rect.width <= 0) return null;
        rawPct = (clientX - rect.left) / rect.width;
      }
      const clampedPct = Math.max(0, Math.min(1, rawPct));
      const rawValue = min + clampedPct * (max - min);
      const nextVal = snapToStep(rawValue);
      onChange(nextVal);
      return nextVal;
    },
    [disabled, isVertical, min, max, snapToStep, onChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    let lastVal = updateFromPosition(e.clientX, e.clientY);

    const onPointerMove = (moveEvent: PointerEvent) => {
      const v = updateFromPosition(moveEvent.clientX, moveEvent.clientY);
      if (v !== null) lastVal = v;
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      if (onValueCommit && lastVal !== null) {
        onValueCommit(lastVal);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let nextValue = clampedValue;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      nextValue = snapToStep(clampedValue + step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      nextValue = snapToStep(clampedValue - step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      nextValue = min;
    } else if (e.key === 'End') {
      e.preventDefault();
      nextValue = max;
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      nextValue = snapToStep(clampedValue + step * 10);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      nextValue = snapToStep(clampedValue - step * 10);
    } else {
      return;
    }
    onChange(nextValue);
    if (onValueCommit) onValueCommit(nextValue);
  };

  if (isVertical) {
    return (
      <div
        id={id}
        ref={containerRef}
        role="slider"
        aria-orientation="vertical"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clampedValue}
        aria-valuetext={ariaValueText}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledby}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        className={cn(
          'relative flex justify-center select-none touch-none cursor-pointer group h-full w-6 hit-44 focus-ring rounded-lg',
          disabled && 'opacity-40 cursor-not-allowed',
          'focus-visible:outline-none',
          className
        )}
      >
        <div
          className={cn(
            'relative h-full rounded-full bg-slate-800 overflow-hidden transition-[width,background-color]',
            size === 'sm' ? 'w-1.5 group-hover:w-2' : 'w-2 group-hover:w-2.5',
            trackClassName
          )}
        >
          <div
            className={cn(
              'absolute bottom-0 left-0 w-full rounded-full transition-colors',
              verticalRangeToneClasses[tone],
              rangeClassName
            )}
            style={{ height: `${percentage}%` }}
          />
        </div>

        <div
          className={cn(
            'absolute left-1/2 -translate-x-1/2 translate-y-1/2 rounded-full bg-white shadow-md border-2',
            size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5',
            thumbToneClasses[tone],
            'group-hover:scale-125 group-focus-visible:scale-125 transition-transform duration-100 ease-out',
            'group-focus-visible:ring-2 group-focus-visible:ring-[var(--accent)] group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-slate-950',
            thumbClassName
          )}
          style={{ bottom: `${percentage}%` }}
        />
      </div>
    );
  }

  return (
    <div
      id={id}
      ref={containerRef}
      role="slider"
      aria-orientation="horizontal"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clampedValue}
      aria-valuetext={ariaValueText}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      className={cn(
        'relative flex items-center select-none touch-none cursor-pointer group w-full hit-44 focus-ring rounded-lg',
        size === 'sm' ? 'h-5' : 'h-6',
        disabled && 'opacity-40 cursor-not-allowed',
        'focus-visible:outline-none',
        className
      )}
    >
      {/* Background Track */}
      <div
        className={cn(
          'relative w-full rounded-full bg-slate-800 overflow-hidden transition-[height,background-color]',
          size === 'sm' ? 'h-1 group-hover:h-1.5' : 'h-1.5 group-hover:h-2',
          trackClassName
        )}
      >
        {/* Active Range */}
        <div
          className={cn(
            'absolute top-0 left-0 h-full rounded-full transition-colors',
            rangeToneClasses[tone],
            rangeClassName
          )}
          style={{ width: `${percentage}%` }}
        />
      </div>

      {/* Thumb */}
      <div
        className={cn(
          'absolute rounded-full bg-white shadow-md border-2 transform -translate-x-1/2',
          size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5',
          thumbToneClasses[tone],
          'group-hover:scale-125 group-focus-visible:scale-125 transition-transform duration-100 ease-out',
          'group-focus-visible:ring-2 group-focus-visible:ring-[var(--accent)] group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-slate-950',
          thumbClassName
        )}
        style={{ left: `${percentage}%` }}
      />
    </div>
  );
}
