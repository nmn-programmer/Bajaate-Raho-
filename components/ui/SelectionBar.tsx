'use client';

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Check, MoreHorizontal } from 'lucide-react';

export interface SelectionBarProps {
  selectedCount: number;
  totalCount: number;
  isAllSelected?: boolean;
  onToggleSelectAll: () => void;
  onClearSelection: () => void;
  onOpenActionsMenu?: () => void;
  className?: string;
}

export function SelectionBar({
  selectedCount,
  totalCount,
  isAllSelected = false,
  onToggleSelectAll,
  onClearSelection,
  onOpenActionsMenu,
  className = '',
}: SelectionBarProps): React.JSX.Element | null {
  if (selectedCount === 0) return null;

  return (
    <AnimatePresence>
      <motion.div
        role="toolbar"
        aria-label="Track selection bar"
        initial={{ y: -16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: -16, opacity: 0 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className={`sticky top-0 z-30 flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-orange-500/40 shadow-xl shadow-orange-500/5 select-none ${className}`}
      >
        {/* Left: ✕ Exit button + Count */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClearSelection}
            aria-label="Exit selection mode"
            title="Exit selection mode (Escape)"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-950/80 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          <div
            aria-live="polite"
            className="flex items-center gap-1.5 min-w-0 text-xs sm:text-sm font-bold text-white truncate"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-orange-500/20 text-orange-400">
              <Check className="h-3 w-3" aria-hidden="true" />
            </span>
            <span className="font-mono text-orange-400 tabular-nums">{selectedCount}</span>
            <span className="text-slate-400 font-normal">of {totalCount}</span>
            <span className="hidden sm:inline">selected</span>
          </div>
        </div>

        {/* Right: Select All toggle + More options (⋯) */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleSelectAll}
            aria-label={isAllSelected ? 'Deselect all visible items' : 'Select all visible items'}
            className="flex h-11 items-center px-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-orange-400 hover:border-orange-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 transition-colors cursor-pointer"
          >
            {isAllSelected ? 'Deselect All' : 'Select All'}
          </button>

          {onOpenActionsMenu && (
            <button
              type="button"
              onClick={onOpenActionsMenu}
              aria-label="Selection actions menu"
              title="More batch actions"
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-950/80 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 transition-colors cursor-pointer"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
