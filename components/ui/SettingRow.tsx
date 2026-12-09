'use client';

/*
 * Render the Setting Row interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`; imports `lib/utils.ts`.
 */

import React from 'react';
import { cn } from '@/lib/utils';

export interface SettingRowProps {
  id?: string;
  icon?: React.ReactNode;
  title?: React.ReactNode;
  label?: React.ReactNode;
  description?: React.ReactNode;
  badge?: React.ReactNode;
  control?: React.ReactNode;
  children?: React.ReactNode;
  variant?: 'card' | 'compact' | 'teal';
  className?: string;
}

/**
 * SettingRow (T15.8)
 * Standardized row/card layout for boolean and continuous settings across Settings sections.
 */
export function SettingRow({
  id,
  icon,
  title,
  label,
  description,
  badge,
  control,
  children,
  variant = 'card',
  className,
}: SettingRowProps) {
  const displayTitle = title !== undefined ? title : label;
  const variantClasses = {
    card: 'rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3',
    compact: 'p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70',
    teal: 'p-3.5 rounded-xl border border-teal-500/30 bg-teal-950/20',
  };

  if (variant === 'compact' || variant === 'teal') {
    return (
      <div id={id} className={cn(variantClasses[variant], 'flex items-center justify-between gap-3', className)}>
        <div className="pr-2 min-w-0">
          <div className="flex items-center gap-1.5">
            {icon && <span className="shrink-0 text-orange-400" aria-hidden="true">{icon}</span>}
            <p className={cn('text-xs font-bold truncate', variant === 'teal' ? 'text-teal-300' : 'text-white')}>
              {displayTitle}
            </p>
            {badge}
          </div>
          {description && <p className="text-2xs text-slate-400 mt-0.5 leading-snug">{description}</p>}
        </div>
        {control && <div className="shrink-0">{control}</div>}
      </div>
    );
  }

  return (
    <div id={id} className={cn(variantClasses.card, className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {icon && <span className="shrink-0" aria-hidden="true">{icon}</span>}
          <h3 className="text-sm font-bold text-white truncate">{displayTitle}</h3>
          {badge}
        </div>
        {control && <div className="shrink-0">{control}</div>}
      </div>
      {description && (
        <p className="text-xs text-slate-400 leading-relaxed">{description}</p>
      )}
      {children}
    </div>
  );
}
