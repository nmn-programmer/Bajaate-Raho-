'use client';

/*
 * Render the Section Header interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`; imports `lib/utils.ts`, `lib/ui/tokens.ts`.
 */

import React from 'react';
import { cn } from '@/lib/utils';
import { uiTokens } from '@/lib/ui/tokens';

export interface SectionHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  id?: string;
}

/**
 * SectionHeader (T15.5)
 * Standardized semantic <h2> section heading with optional icon, badge, description, and action slot.
 */
export function SectionHeader({
  title,
  description,
  subtitle,
  icon,
  badge,
  action,
  className,
  id,
}: SectionHeaderProps) {
  const desc = description ?? subtitle;
  return (
    <div
      id={id}
      className={cn('flex flex-wrap items-center justify-between gap-2.5', className)}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {icon && (
            <span className="inline-flex shrink-0 items-center text-orange-400" aria-hidden="true">
              {icon}
            </span>
          )}
          <h2 className={cn(uiTokens.typography.sectionHeader, 'truncate')}>
            {title}
          </h2>
          {badge}
        </div>
        {desc && (
          <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
            {desc}
          </p>
        )}
      </div>

      {action && (
        <div className="flex items-center gap-2 shrink-0">
          {action}
        </div>
      )}
    </div>
  );
}
