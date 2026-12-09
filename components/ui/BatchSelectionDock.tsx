'use client';

/*
 * Render the Batch Selection Dock interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`, `components/workspace/ArtistsView.tsx`; imports `components/ui/Sheet.tsx`, `components/ui/Button.tsx`.
 */

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play,
  ListEnd,
  ListPlus,
  FolderPlus,
  FolderMinus,
  MoreHorizontal,
  Heart,
  WifiOff,
  Tag,
  Trash2,
  Plus,
  X,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { Sheet } from './Sheet';
import { Button } from './Button';
import { IconButton } from './IconButton';
import { uiTokens } from '@/lib/ui/tokens';

export interface BatchSelectionDockProps {
  selectedCount: number;
  placement?: 'top' | 'bottom' | 'inline';
  portal?: boolean;
  confirmDelete?: boolean;
  totalCount: number;
  isAllSelected?: boolean;
  onToggleSelectAll?: () => void;
  onPlay?: () => void;
  onPlayNext?: () => void;
  onAddToPlaylist?: () => void;
  onRemoveFromPlaylist?: () => void;
  removeFromPlaylistLabel?: string;
  onEnqueue?: () => void;
  onToggleFavorite?: () => void;
  favoriteActionLabel?: string;
  isAllFavorited?: boolean;
  onRemoveOffline?: () => void;
  offlineCachedCount?: number;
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
  placement = 'bottom',
  portal = true,
  confirmDelete = true,
  totalCount,
  isAllSelected,
  onToggleSelectAll,
  onPlay,
  onPlayNext,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  removeFromPlaylistLabel = 'From Playlist',
  onEnqueue,
  onToggleFavorite,
  favoriteActionLabel,
  isAllFavorited = false,
  onRemoveOffline,
  offlineCachedCount,
  onDelete,
  onTag,
  onCreatePlaylist,
  onClearSelection,
  customActions,
}: BatchSelectionDockProps) {
  const [mounted, setMounted] = useState(false);
  const [isMoreSheetOpen, setIsMoreSheetOpen] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (selectedCount === 0) return null;

  const allSelected = isAllSelected ?? (selectedCount === totalCount && totalCount > 0);
  const resolvedFavLabel = favoriteActionLabel ?? (isAllFavorited ? 'Unfavorite' : 'Favorite');
  const hasOfflineCached = offlineCachedCount === undefined ? true : offlineCachedCount > 0;

  const handleDeleteClick = () => {
    if (confirmDelete) setIsConfirmingDelete(true);
    else onDelete?.();
  };

  const handleConfirmDelete = () => {
    setIsConfirmingDelete(false);
    setIsMoreSheetOpen(false);
    if (onDelete) onDelete();
  };

  const positionClass =
    placement === 'inline'
      ? 'sticky bottom-2 z-20 pointer-events-none px-2 sm:px-3 pb-2'
      : placement === 'top'
      ? 'fixed left-0 right-0 z-40 pointer-events-none px-2 sm:px-4 top-[calc(4.5rem+env(safe-area-inset-top))]'
      : 'fixed left-0 right-0 z-40 pointer-events-none px-2 sm:px-4 bottom-[calc(var(--bottom-stack-mobile,0px)+0.75rem)] md:bottom-[calc(var(--bottom-stack-desktop,0px)+0.75rem)]';

  const dockMarkup = (
    <AnimatePresence>
      <div
        role="region"
        aria-label="Batch track actions dock"
        className={positionClass}
      >
        <motion.div
          initial={{ y: 24, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 24, opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto w-fit max-w-full pointer-events-auto"
        >
          <div
            className={`flex flex-nowrap items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-none p-1.5 sm:p-2 rounded-2xl bg-slate-900/98 border border-slate-800 shadow-2xl shadow-black/80 ring-1 ring-orange-500/20 select-none ${uiTokens.surfaces.glassDock}`}
          >
            {/* Left Info & Count */}
            <div className="flex items-center gap-1.5 shrink-0 min-w-0">
              <div className="flex items-center gap-1.5 rounded-xl bg-orange-500/15 border border-orange-500/30 px-2 sm:px-2.5 py-1 text-xs font-bold text-orange-400">
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="font-mono tabular-nums">{selectedCount}</span>
                <span className="hidden lg:inline text-slate-400 font-normal tabular-nums">/ {totalCount}</span>
                <span className="text-[11px] font-semibold text-orange-300 hidden min-[380px]:inline">Selected</span>
              </div>

              {onToggleSelectAll && (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={onToggleSelectAll}
                  aria-label={allSelected ? 'Deselect all tracks' : 'Select all tracks'}
                  className="underline decoration-slate-600 shrink-0 whitespace-nowrap"
                >
                  {allSelected ? 'Deselect' : 'All'}
                </Button>
              )}
            </div>

            {/* Mobile (< 768px): Compact primary buttons (>= 44x44 hit target) */}
            <div className="flex md:hidden items-center gap-1 shrink-0">
              {onPlay && (
                <button
                  type="button"
                  onClick={onPlay}
                  aria-label={`Play ${selectedCount} selected tracks`}
                  className="focus-ring hit-44 flex flex-col items-center justify-center min-h-[44px] min-w-[44px] px-2 py-1 rounded-xl bg-orange-500 text-slate-950 font-bold active:scale-95 transition-transform cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span className="text-2xs font-extrabold mt-0.5 leading-none">Play</span>
                </button>
              )}

              {onPlayNext && (
                <button
                  type="button"
                  onClick={onPlayNext}
                  aria-label="Play selected tracks next"
                  className="focus-ring hit-44 flex flex-col items-center justify-center min-h-[44px] min-w-[44px] px-2 py-1 rounded-xl bg-slate-800 text-slate-200 hover:text-white active:scale-95 transition-transform cursor-pointer"
                >
                  <ListEnd className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span className="text-2xs font-semibold mt-0.5 leading-none">Next</span>
                </button>
              )}

              {onEnqueue && (
                <button
                  type="button"
                  onClick={onEnqueue}
                  aria-label="Queue selected tracks"
                  className="focus-ring hit-44 hidden min-[400px]:flex flex-col items-center justify-center min-h-[44px] min-w-[44px] px-2 py-1 rounded-xl bg-slate-800 text-slate-200 hover:text-white active:scale-95 transition-transform cursor-pointer"
                >
                  <ListPlus className="h-4 w-4 text-orange-400" aria-hidden="true" />
                  <span className="text-2xs font-semibold mt-0.5 leading-none">Queue</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsMoreSheetOpen(true)}
                aria-label="More batch actions"
                className="focus-ring hit-44 flex flex-col items-center justify-center min-h-[44px] min-w-[44px] px-2 py-1 rounded-xl bg-slate-800/80 text-slate-200 hover:text-white active:scale-95 transition-transform cursor-pointer"
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                <span className="text-2xs font-semibold mt-0.5 leading-none">More</span>
              </button>

              <IconButton
                type="button"
                size="md"
                variant="secondary"
                onClick={onClearSelection}
                aria-label="Clear selection (Escape)"
                title="Clear selection (Escape)"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            </div>

            {/* Desktop (>= 768px): Primary Inline Buttons + Overflow More Sheet */}
            <div className="hidden md:flex flex-nowrap items-center gap-1.5 shrink-0">
              {onPlay && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={onPlay}
                  title="Play selected tracks immediately"
                  className="whitespace-nowrap shrink-0"
                >
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span className="tabular-nums">Play ({selectedCount})</span>
                </Button>
              )}

              {onPlayNext && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onPlayNext}
                  title="Insert selected tracks right after the current track"
                  className="whitespace-nowrap shrink-0"
                >
                  <ListEnd className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>Play Next</span>
                </Button>
              )}

              {onEnqueue && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onEnqueue}
                  title="Append selected tracks to playback queue"
                  className="whitespace-nowrap shrink-0"
                >
                  <ListPlus className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
                  <span>Queue</span>
                </Button>
              )}

              {onAddToPlaylist && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onAddToPlaylist}
                  title="Add selected tracks to a playlist"
                  className="whitespace-nowrap shrink-0"
                >
                  <FolderPlus className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>Playlist</span>
                </Button>
              )}

              {onRemoveFromPlaylist && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onRemoveFromPlaylist}
                  title={removeFromPlaylistLabel}
                  className="hidden lg:inline-flex whitespace-nowrap shrink-0"
                >
                  <FolderMinus className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                  <span>{removeFromPlaylistLabel}</span>
                </Button>
              )}

              {onToggleFavorite && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onToggleFavorite}
                  title={resolvedFavLabel}
                  className="hidden xl:inline-flex whitespace-nowrap shrink-0"
                >
                  <Heart
                    className={`h-3.5 w-3.5 ${isAllFavorited ? 'fill-rose-500 text-rose-500' : 'text-rose-400'}`}
                    aria-hidden="true"
                  />
                  <span>{resolvedFavLabel}</span>
                </Button>
              )}

              {onTag && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onTag}
                  title="Batch edit tags & metadata"
                  className="hidden xl:inline-flex whitespace-nowrap shrink-0"
                >
                  <Tag className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>Edit Tags</span>
                </Button>
              )}

              {customActions?.map((act) => (
                <Button
                  key={act.label}
                  type="button"
                  variant={act.variant || 'secondary'}
                  size="sm"
                  onClick={act.onClick}
                  className="whitespace-nowrap shrink-0"
                >
                  {act.icon}
                  <span>{act.label}</span>
                </Button>
              ))}

              {/* More Actions Trigger (for Create Playlist, Remove from Offline, Favorite, Edit Tags, Delete) */}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setIsMoreSheetOpen(true)}
                aria-label="More batch actions"
                title="More batch actions"
                className="whitespace-nowrap shrink-0"
              >
                <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">More</span>
              </Button>

              {onDelete && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={handleDeleteClick}
                  title="Delete selected tracks permanently"
                  className="hidden xl:inline-flex whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                  <span>Delete</span>
                </Button>
              )}

              <IconButton
                type="button"
                size="md"
                variant="secondary"
                onClick={onClearSelection}
                aria-label="Clear selection (Escape)"
                title="Clear selection (Escape)"
                className="ml-0.5 shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );

  const portalTarget =
    portal && mounted && typeof document !== 'undefined'
      ? document.getElementById('app-shell') || document.body
      : null;

  return (
    <>
      {portalTarget ? createPortal(dockMarkup, portalTarget) : dockMarkup}

      {/* Responsive "More Batch Actions" Sheet */}
      <Sheet
        isOpen={isMoreSheetOpen}
        onClose={() => {
          setIsMoreSheetOpen(false);
          setIsConfirmingDelete(false);
        }}
        title={`Selected Tracks (${selectedCount})`}
        description="Choose an action for all selected songs"
      >
        <div className="space-y-2 py-2">
          {onPlay && (
            <Button
              type="button"
              size="md"
              variant="primary"
              onClick={() => {
                onPlay();
                setIsMoreSheetOpen(false);
              }}
              className="w-full justify-start"
              leftIcon={<Play className="h-5 w-5 fill-current" aria-hidden="true" />}
            >
              <span>Play Selected ({selectedCount})</span>
            </Button>
          )}

          {onPlayNext && (
            <Button
              type="button"
              size="md"
              variant="secondary"
              onClick={() => {
                onPlayNext();
                setIsMoreSheetOpen(false);
              }}
              className="w-full justify-start text-amber-300"
              leftIcon={<ListEnd className="h-5 w-5" aria-hidden="true" />}
            >
              <span>Play Next (After Current)</span>
            </Button>
          )}

          {onEnqueue && (
            <Button
              type="button"
              size="md"
              variant="secondary"
              onClick={() => {
                onEnqueue();
                setIsMoreSheetOpen(false);
              }}
              className="w-full justify-start text-orange-300"
              leftIcon={<ListPlus className="h-5 w-5" aria-hidden="true" />}
            >
              <span>Add to Playback Queue</span>
            </Button>
          )}

          {onAddToPlaylist && (
            <Button
              type="button"
              size="md"
              variant="secondary"
              onClick={() => {
                onAddToPlaylist();
                setIsMoreSheetOpen(false);
              }}
              className="w-full justify-start text-amber-400"
              leftIcon={<FolderPlus className="h-5 w-5" aria-hidden="true" />}
            >
              <span>Add to Playlist</span>
            </Button>
          )}

          {onCreatePlaylist && (
            <Button
              type="button"
              size="md"
              variant="secondary"
              onClick={() => {
                onCreatePlaylist();
                setIsMoreSheetOpen(false);
              }}
              className="w-full justify-start text-purple-300"
              leftIcon={<Plus className="h-5 w-5" aria-hidden="true" />}
            >
              <span>Create New Playlist</span>
            </Button>
          )}

          {onRemoveFromPlaylist && (
            <Button
              type="button"
              size="md"
              variant="secondary"
              onClick={() => {
                onRemoveFromPlaylist();
                setIsMoreSheetOpen(false);
              }}
              className="w-full justify-start text-rose-300"
              leftIcon={<FolderMinus className="h-5 w-5" aria-hidden="true" />}
            >
              <span>
                {removeFromPlaylistLabel === 'From Playlist'
                  ? 'Remove from Playlists...'
                  : removeFromPlaylistLabel}
              </span>
            </Button>
          )}

          {onToggleFavorite && (
            <Button
              type="button"
              size="md"
              variant="secondary"
              onClick={() => {
                onToggleFavorite();
                setIsMoreSheetOpen(false);
              }}
              className="w-full justify-start text-rose-300"
              leftIcon={
                <Heart
                  className={`h-5 w-5 ${isAllFavorited ? 'fill-rose-500 text-rose-500' : ''}`}
                  aria-hidden="true"
                />
              }
            >
              <span>{resolvedFavLabel} Selected</span>
            </Button>
          )}

          {onTag && (
            <Button
              type="button"
              size="md"
              variant="secondary"
              onClick={() => {
                onTag();
                setIsMoreSheetOpen(false);
              }}
              className="w-full justify-start text-amber-300"
              leftIcon={<Tag className="h-5 w-5" aria-hidden="true" />}
            >
              <span>Edit Tags & Metadata in Batch</span>
            </Button>
          )}

          {onRemoveOffline && (
            <Button
              type="button"
              size="md"
              variant="secondary"
              disabled={!hasOfflineCached}
              onClick={() => {
                onRemoveOffline();
                setIsMoreSheetOpen(false);
              }}
              className="w-full justify-start text-cyan-300"
              leftIcon={<WifiOff className="h-5 w-5" aria-hidden="true" />}
            >
              <span>
                Remove from Offline Cache Only
                {offlineCachedCount !== undefined ? ` (${offlineCachedCount})` : ''}
              </span>
            </Button>
          )}

          {customActions?.map((act) => (
            <Button
              key={act.label}
              type="button"
              size="md"
              variant="secondary"
              onClick={() => {
                act.onClick();
                setIsMoreSheetOpen(false);
              }}
              className="w-full justify-start"
              leftIcon={act.icon}
            >
              <span>{act.label}</span>
            </Button>
          ))}

          {/* Delete Action with Inline Confirmation inside the Sheet */}
          {onDelete && (
            <div className="pt-2 border-t border-slate-800/80">
              {!isConfirmingDelete ? (
                <Button
                  type="button"
                  size="md"
                  variant="danger"
                  onClick={() => {
                    if (confirmDelete) {
                      setIsConfirmingDelete(true);
                    } else {
                      setIsMoreSheetOpen(false);
                      onDelete();
                    }
                  }}
                  className="w-full justify-start"
                  leftIcon={<Trash2 className="h-5 w-5" aria-hidden="true" />}
                >
                  <span>Delete {selectedCount} Tracks Permanently...</span>
                </Button>
              ) : (
                <div className="p-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 space-y-3">
                  <div className="flex items-center gap-2 text-rose-400">
                    <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <p className="text-xs font-bold text-white">
                      Permanently delete {selectedCount} tracks?
                    </p>
                  </div>
                  <p className="text-2xs text-slate-300">
                    This will remove the selected tracks from library, playlists, and offline storage.
                  </p>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setIsConfirmingDelete(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={handleConfirmDelete}
                    >
                      Confirm Delete
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </Sheet>

      {/* Desktop Confirmation Sheet for Delete */}
      {isConfirmingDelete && !isMoreSheetOpen && (
        <Sheet
          isOpen={true}
          onClose={() => setIsConfirmingDelete(false)}
          title={`Delete ${selectedCount} Track${selectedCount > 1 ? 's' : ''}?`}
          description="Are you sure you want to delete these tracks permanently?"
        >
          <div className="space-y-4 py-2">
            <div className="p-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 space-y-2">
              <div className="flex items-center gap-2 text-rose-400">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="text-sm font-bold text-white">Irreversible Action</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Permanently deletes the {selectedCount} selected tracks from your library, all playlists, and cached audio.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setIsConfirmingDelete(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={handleConfirmDelete}
              >
                Delete Permanently
              </Button>
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
}
