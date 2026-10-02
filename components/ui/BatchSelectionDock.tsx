'use client';

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  FolderPlus,
  ListPlus,
  Download,
  Trash2,
  X,
  Check,
  Tag,
  Copy,
  Plus,
  Sparkles,
  Music,
} from 'lucide-react';
import { Button } from './Button';
import { uiTokens } from '@/lib/ui/tokens';

export interface BatchSelectionDockProps {
  selectedCount: number;
  totalCount: number;
  isAllSelected?: boolean;
  onToggleSelectAll: () => void;
  onAddToPlaylist?: () => void;
  onEnqueue?: () => void;
  onSaveOffline?: () => void;
  onDelete?: () => void;
  onTag?: () => void;
  onCreatePlaylist?: () => void;
  onClearSelection: () => void;
  customActions?: Array<{
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    variant?: 'primary' | 'secondary' | 'danger' | 'purple' | 'success';
  }>;
}

export function BatchSelectionDock({
  selectedCount,
  totalCount,
  isAllSelected,
  onToggleSelectAll,
  onAddToPlaylist,
  onEnqueue,
  onSaveOffline,
  onDelete,
  onTag,
  onCreatePlaylist,
  onClearSelection,
  customActions,
}: BatchSelectionDockProps) {
  if (selectedCount === 0) return null;

  const allSelected = isAllSelected ?? (selectedCount === totalCount && totalCount > 0);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ y: 28, opacity: 0, scale: 0.96 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 28, opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="sticky bottom-4 z-40 mx-auto w-full max-w-4xl px-2 pointer-events-auto"
      >
        <div className={`flex flex-wrap items-center justify-between ${uiTokens.spacing.itemGap} ${uiTokens.surfaces.glassDock}`}>
          {/* Left: Selected Counter & Select All Toggle */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="flex items-center gap-1.5 rounded-xl bg-orange-500/15 border border-orange-500/30 px-2.5 py-1 text-xs font-bold text-orange-400">
              <Check className="h-3.5 w-3.5" />
              <span className="font-mono tabular-nums">{selectedCount}</span>
              <span className="hidden xs:inline text-slate-400 font-normal">/ {totalCount}</span>
              <span className="text-[11px] font-semibold text-orange-300">Selected</span>
            </div>

            <button
              type="button"
              onClick={onToggleSelectAll}
              className="text-[11px] font-bold text-slate-400 hover:text-white underline decoration-slate-600 transition-colors cursor-pointer px-1 py-0.5"
            >
              {allSelected ? 'Deselect All' : 'Select All'}
            </button>
          </div>

          {/* Center & Actions */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {onCreatePlaylist && (
              <Button
                variant="purple"
                size="sm"
                onClick={onCreatePlaylist}
                title="Create a new playlist from selected songs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">New Playlist</span>
                <span className="sm:hidden">Playlist</span>
              </Button>
            )}

            {onAddToPlaylist && (
              <Button
                variant="primary"
                size="sm"
                onClick={onAddToPlaylist}
                title="Add selected tracks to playlist"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>Add to Playlist</span>
              </Button>
            )}

            {onEnqueue && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onEnqueue}
                title="Add selected tracks to queue"
              >
                <ListPlus className="h-3.5 w-3.5 text-slate-400" />
                <span className="hidden md:inline">Add to Queue</span>
                <span className="md:hidden">Queue</span>
              </Button>
            )}

            {onSaveOffline && (
              <Button
                variant="success"
                size="sm"
                onClick={onSaveOffline}
                title="Cache selected tracks to offline vault"
              >
                <Download className="h-3.5 w-3.5 text-emerald-400" />
                <span className="hidden md:inline">Save Offline</span>
                <span className="md:hidden">Offline</span>
              </Button>
            )}

            {onTag && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onTag}
                title="Batch edit tags & metadata"
              >
                <Tag className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden lg:inline">Edit Tags</span>
              </Button>
            )}

            {customActions?.map((act) => (
              <Button
                key={act.label}
                variant={act.variant || 'secondary'}
                size="sm"
                onClick={act.onClick}
              >
                {act.icon}
                <span>{act.label}</span>
              </Button>
            ))}

            {onDelete && (
              <Button
                variant="danger"
                size="sm"
                onClick={onDelete}
                title="Delete selected tracks"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                <span className="hidden sm:inline">Delete</span>
              </Button>
            )}
          </div>

          {/* Right: Dismiss / Clear Selection Button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={onClearSelection}
              className="flex h-7 w-7 items-center justify-center rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="Clear selection"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
