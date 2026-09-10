'use client';

import React, { useRef, useCallback } from 'react';
import { cn } from '@/lib/utils';

export interface SliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  'aria-label'?: string;
  'aria-valuetext'?: string;
  className?: string;
  trackClassName?: string;
  rangeClassName?: string;
  thumbClassName?: string;
}

export function Slider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  disabled = false,
  'aria-label': ariaLabel,
  'aria-valuetext': ariaValueText,
  className,
  trackClassName,
  rangeClassName,
  thumbClassName,
}: SliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const clampedValue = Math.min(max, Math.max(min, value));
  const percentage = max > min ? ((clampedValue - min) / (max - min)) * 100 : 0;

  const updateFromPosition = useCallback(
    (clientX: number) => {
      if (disabled || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const rawPct = (clientX - rect.left) / rect.width;
      const clampedPct = Math.max(0, Math.min(1, rawPct));
      const rawValue = min + clampedPct * (max - min);
      const steppedValue = Math.round(rawValue / step) * step;
      onChange(Math.max(min, Math.min(max, steppedValue)));
    },
    [disabled, min, max, step, onChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    updateFromPosition(e.clientX);

    const onPointerMove = (moveEvent: PointerEvent) => {
      updateFromPosition(moveEvent.clientX);
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let nextValue = clampedValue;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      nextValue = Math.min(max, clampedValue + step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      nextValue = Math.max(min, clampedValue - step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      nextValue = min;
    } else if (e.key === 'End') {
      e.preventDefault();
      nextValue = max;
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      nextValue = Math.min(max, clampedValue + step * 10);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      nextValue = Math.max(min, clampedValue - step * 10);
    } else {
      return;
    }
    onChange(nextValue);
  };

  return (
    <div
      ref={containerRef}
      role="slider"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clampedValue}
      aria-valuetext={ariaValueText}
      aria-label={ariaLabel}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      className={cn(
        'relative flex items-center select-none touch-none h-6 cursor-pointer group',
        disabled && 'opacity-40 cursor-not-allowed',
        'focus-visible:outline-none',
        className
      )}
    >
      {/* Background Track */}
      <div
        className={cn(
          'relative w-full h-1.5 rounded-full bg-slate-800 overflow-hidden group-hover:h-2 transition-all',
          trackClassName
        )}
      >
        {/* Active Range */}
        <div
          className={cn(
            'absolute top-0 left-0 h-full rounded-full bg-gradient-to-r from-orange-500 to-rose-500 transition-all',
            rangeClassName
          )}
          style={{ width: `${percentage}%` }}
        />
      </div>

      {/* Thumb */}
      <div
        className={cn(
          'absolute h-3.5 w-3.5 rounded-full bg-white shadow-md border-2 border-orange-500 transform -translate-x-1/2',
          'group-hover:scale-125 group-focus-visible:scale-125 transition-transform duration-100 ease-out',
          'group-focus-visible:ring-2 group-focus-visible:ring-orange-400 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-slate-950',
          thumbClassName
        )}
        style={{ left: `${percentage}%` }}
      />
    </div>
  );
}
