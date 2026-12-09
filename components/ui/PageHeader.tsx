'use client';

/*
 * Render the Page Header interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`, `components/workspace/LibraryView.tsx`; imports `lib/utils.ts`, `lib/ui/tokens.ts`.
 */

import React from 'react';
import { cn } from '@/lib/utils';
import { uiTokens } from '@/lib/ui/tokens';
import { Toolbar, ToolbarOverflowItem } from './Toolbar';

export interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  subtitle?: React.ReactNode;
  kicker?: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  overflowActions?: ToolbarOverflowItem[];
  tabs?: React.ReactNode;
  children?: React.ReactNode;
  variant?: 'default' | 'hero' | 'compact' | 'sticky';
  sticky?: boolean;
  className?: string;
  id?: string;
  'data-anim'?: string;
  style?: React.CSSProperties;
}

/**
 * PageHeader (T15.5)
 * Standardized top header across all workspace views.
 * Renders a single semantic <h1> using typography.display, optional icon/kicker, description,
 * meta row (counts), and actions slot wrapped in Toolbar.
 */
export function PageHeader({
  title,
  description,
  subtitle,
  kicker,
  icon,
  badge,
  meta,
  actions,
  overflowActions,
  tabs,
  children,
  variant = 'default',
  sticky = false,
  className,
  id,
  'data-anim': dataAnim = 'bar',
  style,
}: PageHeaderProps) {
  const desc = description ?? subtitle;
  const variantClasses = {
    default:
      'rounded-2xl border border-slate-800/80 bg-slate-900/95 p-4 sm:p-5 shadow-lg',
    hero:
      'relative overflow-hidden rounded-3xl border border-slate-800/90 bg-gradient-to-br from-slate-900/98 via-slate-900/92 to-slate-950 p-5 sm:p-7 shadow-2xl',
    compact:
      'rounded-2xl border border-slate-800/80 bg-slate-900/95 p-3 sm:px-4 sm:py-3 shadow-md',
    sticky:
      'sticky top-0 z-20 rounded-2xl border border-slate-800/90 bg-slate-950/96 p-3.5 sm:px-5 sm:py-4 shadow-xl',
  };

  return (
    <header
      id={id}
      data-anim={dataAnim}
      style={style}
      className={cn(
        variantClasses[variant],
        sticky && variant !== 'sticky' && 'sticky top-0 z-20 bg-slate-950/96',
        className
      )}
    >
      {variant === 'hero' && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(249,115,22,0.16)_0%,transparent_70%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(244,63,94,0.16)_0%,transparent_70%)]"
          />
        </>
      )}

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="space-y-1 min-w-0 flex-1">
          {kicker && (
            <div className="flex items-center gap-2 text-xs font-semibold text-orange-400 tracking-wide">
              {kicker}
            </div>
          )}

          <div className="flex items-center gap-2.5 min-w-0">
            {icon && (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 border border-orange-500/30 text-orange-400 shadow-sm">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  className={cn(
                    uiTokens.typography.display,
                    'text-balance',
                    variant === 'hero'
                      ? 'text-2xl sm:text-3xl'
                      : variant === 'compact'
                      ? 'text-base sm:text-lg'
                      : 'text-lg sm:text-2xl'
                  )}
                >
                  {title}
                </h1>
                {badge}
              </div>
              {desc && (
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5 leading-relaxed max-w-2xl">
                  {desc}
                </p>
              )}
              {meta && (
                <div className="flex flex-wrap items-center gap-2 mt-1.5 text-2xs text-slate-400">
                  {meta}
                </div>
              )}
            </div>
          </div>
        </div>

        {(actions || (overflowActions && overflowActions.length > 0)) && (
          <Toolbar overflowActions={overflowActions}>
            {actions}
          </Toolbar>
        )}
      </div>

      {tabs && <div className="relative z-10 mt-4 pt-3 border-t border-slate-800/70">{tabs}</div>}
      {children && <div className="relative z-10 mt-4">{children}</div>}
    </header>
  );
}
