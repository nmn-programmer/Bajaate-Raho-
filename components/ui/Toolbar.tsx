'use client';

/*
 * Render the Toolbar interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/PageHeader.tsx`, `components/ui/index.ts`; imports `lib/utils.ts`.
 */

import React, { useState, useRef, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { MoreHorizontal } from 'lucide-react';

export interface ToolbarOverflowItem {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}

export interface ToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * Primary action always visible on 360px screens alongside the title
   */
  primaryAction?: React.ReactNode;
  /**
   * Secondary actions collapsed into a 44px overflow menu on narrow screens (<640px) when provided
   */
  overflowActions?: ToolbarOverflowItem[];
  overflowLabel?: string;
}

/**
 * Toolbar (T15.5)
 * Action group container for PageHeader and SectionHeader.
 * At 360px, keeps primaryAction visible and collapses overflowActions into an accessible menu.
 */
export function Toolbar({
  primaryAction,
  overflowActions,
  overflowLabel = 'More actions',
  children,
  className,
  ...props
}: ToolbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <div
      role="toolbar"
      className={cn('flex flex-wrap items-center gap-2 shrink-0', className)}
      {...props}
    >
      {primaryAction}
      {children}

      {overflowActions && overflowActions.length > 0 && (
        <div ref={menuRef} className="relative sm:hidden">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={overflowLabel}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/90 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer hit-44 focus-ring"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1.5 z-70 min-w-[180px] rounded-2xl border border-slate-800 bg-slate-900/98 p-1.5 shadow-2xl"
            >
              {overflowActions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    setMenuOpen(false);
                    item.onClick();
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer focus-ring',
                    item.danger
                      ? 'text-rose-400 hover:bg-rose-500/15'
                      : 'text-slate-200 hover:bg-slate-800 hover:text-white',
                    item.disabled && 'opacity-40 cursor-not-allowed'
                  )}
                >
                  {item.icon && <span className="shrink-0" aria-hidden="true">{item.icon}</span>}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
