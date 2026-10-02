'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play,
  ListPlus,
  FolderPlus,
  MoreHorizontal,
  Download,
  Tag,
  Trash2,
  Plus,
  X,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { Sheet } from './Sheet';
import { Button } from './Button';
import { uiTokens } from '@/lib/ui/tokens';

export interface BatchSelectionDockProps {
  selectedCount: number;
  totalCount: number;
  isAllSelected?: boolean;
  onToggleSelectAll?: () => void;
  onPlay?: () => void;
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
  onPlay,
  onAddToPlaylist,
  onEnqueue,
  onSaveOffline,
  onDelete,
  onTag,
  onCreatePlaylist,
  onClearSelection,
  customActions,
}: BatchSelectionDockProps) {
  const [isMoreSheetOpen, setIsMoreSheetOpen] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  if (selectedCount === 0) return null;

  const allSelected = isAllSelected ?? (selectedCount === totalCount && totalCount > 0);

  const handleDeleteClick = () => {
    setIsConfirmingDelete(true);
  };

  const handleConfirmDelete = () => {
    setIsConfirmingDelete(false);
    setIsMoreSheetOpen(false);
    if (onDelete) onDelete();
  };

  return (
    <>
      <AnimatePresence>
        <div
          role="region"
          aria-label="Batch track actions dock"
          className="fixed left-0 right-0 z-40 pointer-events-none px-2 sm:px-4"
          style={{
            bottom: 'calc(var(--bottom-stack, 0px) + 0.75rem)',
          }}
        >
          <motion.div
            initial={{ y: 32, opacity: 0, scale: 0.95 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 32, opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto w-full max-w-3xl pointer-events-auto"
          >
            <div className={`flex items-center justify-between gap-1.5 sm:gap-2 p-1.5 sm:p-2.5 rounded-2xl bg-slate-900/95 border border-slate-800 backdrop-blur-xl shadow-2xl shadow-black/80 ring-1 ring-orange-500/20 select-none ${uiTokens.surfaces.glassDock}`}>
              {/* Left Info & Count */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
                <div className="flex items-center gap-1.5 rounded-xl bg-orange-500/15 border border-orange-500/30 px-2 sm:px-2.5 py-1 text-xs font-bold text-orange-400">
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{selectedCount}</span>
                  <span className="hidden md:inline text-slate-400 font-normal">/ {totalCount}</span>
                  <span className="text-[11px] font-semibold text-orange-300 hidden min-[380px]:inline">Selected</span>
                </div>

                {onToggleSelectAll && (
                  <button
                    type="button"
                    onClick={onToggleSelectAll}
                    aria-label={allSelected ? 'Deselect all tracks' : 'Select all tracks'}
                    className="text-[11px] font-bold text-slate-400 hover:text-white underline decoration-slate-600 transition-colors cursor-pointer px-1 py-1 shrink-0"
                  >
                    {allSelected ? 'Deselect' : 'All'}
                  </button>
                )}
              </div>

              {/* Mobile (< 640px): Compact primary buttons (≥ 44×44 hit target) */}
              <div className="flex sm:hidden items-center gap-1 shrink-0">
                {onPlay && (
                  <button
                    type="button"
                    onClick={onPlay}
                    aria-label={`Play ${selectedCount} selected tracks`}
                    className="flex flex-col items-center justify-center min-h-[44px] min-w-[44px] px-1.5 py-1 rounded-xl bg-orange-500 text-slate-950 font-bold active:scale-95 transition-all cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    <span className="text-2xs font-extrabold mt-0.5 leading-none">Play</span>
                  </button>
                )}

                {onEnqueue && (
                  <button
                    type="button"
                    onClick={onEnqueue}
                    aria-label="Queue selected tracks"
                    className="flex flex-col items-center justify-center min-h-[44px] min-w-[44px] px-1.5 py-1 rounded-xl bg-slate-800 text-slate-200 hover:text-white active:scale-95 transition-all cursor-pointer"
                  >
                    <ListPlus className="h-4 w-4 text-orange-400" aria-hidden="true" />
                    <span className="text-2xs font-semibold mt-0.5 leading-none">Queue</span>
                  </button>
                )}

                {onAddToPlaylist && (
                  <button
                    type="button"
                    onClick={onAddToPlaylist}
                    aria-label="Add selected tracks to playlist"
                    className="hidden min-[420px]:flex flex-col items-center justify-center min-h-[44px] min-w-[44px] px-1.5 py-1 rounded-xl bg-slate-800 text-slate-200 hover:text-white active:scale-95 transition-all cursor-pointer"
                  >
                    <FolderPlus className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    <span className="text-2xs font-semibold mt-0.5 leading-none">Playlist</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsMoreSheetOpen(true)}
                  aria-label="More batch actions"
                  className="flex flex-col items-center justify-center min-h-[44px] min-w-[44px] px-1.5 py-1 rounded-xl bg-slate-800/80 text-slate-300 hover:text-white active:scale-95 transition-all cursor-pointer"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span className="text-2xs font-semibold mt-0.5 leading-none">More</span>
                </button>

                <button
                  type="button"
                  onClick={onClearSelection}
                  aria-label="Clear selection (Escape)"
                  title="Clear selection (Escape)"
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-800/60 text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Desktop (≥ 640px): Inline buttons */}
              <div className="hidden sm:flex flex-wrap items-center gap-1.5">
                {onPlay && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={onPlay}
                    title="Play selected tracks immediately"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>Play ({selectedCount})</span>
                  </Button>
                )}

                {onCreatePlaylist && (
                  <Button
                    variant="purple"
                    size="sm"
                    onClick={onCreatePlaylist}
                    title="Create a new playlist from selected songs"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>New Playlist</span>
                  </Button>
                )}

                {onAddToPlaylist && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={onAddToPlaylist}
                    title="Add selected tracks to playlist"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                    <span>Playlist</span>
                  </Button>
                )}

                {onEnqueue && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={onEnqueue}
                    title="Add selected tracks to playback queue"
                  >
                    <ListPlus className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
                    <span>Queue</span>
                  </Button>
                )}

                {onSaveOffline && (
                  <Button
                    variant="success"
                    size="sm"
                    onClick={onSaveOffline}
                    title="Cache selected tracks to offline vault"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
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
                    <Tag className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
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
                    onClick={handleDeleteClick}
                    title="Delete selected tracks"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                    <span>Delete</span>
                  </Button>
                )}

                {/* Clear selection 44×44px button */}
                <button
                  type="button"
                  onClick={onClearSelection}
                  aria-label="Clear selection (Escape)"
                  title="Clear selection (Escape)"
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer ml-1"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      </AnimatePresence>

      {/* Mobile "More" Sheet */}
      <Sheet
        isOpen={isMoreSheetOpen}
        onClose={() => {
          setIsMoreSheetOpen(false);
          setIsConfirmingDelete(false);
        }}
        title={`Selected Tracks (${selectedCount})`}
        description="Choose a batch action for selected songs"
      >
        <div className="space-y-2 py-2">
          {onAddToPlaylist && (
            <button
              type="button"
              onClick={() => {
                onAddToPlaylist();
                setIsMoreSheetOpen(false);
              }}
              className="flex w-full items-center gap-3 px-4 py-3 rounded-2xl bg-slate-950/60 hover:bg-slate-800/80 text-amber-400 font-semibold text-sm transition-colors cursor-pointer"
            >
              <FolderPlus className="h-5 w-5" aria-hidden="true" />
              <span>Add to Playlist</span>
            </button>
          )}

          {onSaveOffline && (
            <button
              type="button"
              onClick={() => {
                onSaveOffline();
                setIsMoreSheetOpen(false);
              }}
              className="flex w-full items-center gap-3 px-4 py-3 rounded-2xl bg-slate-950/60 hover:bg-slate-800/80 text-emerald-400 font-semibold text-sm transition-colors cursor-pointer"
            >
              <Download className="h-5 w-5" aria-hidden="true" />
              <span>Save to Offline Vault</span>
            </button>
          )}

          {onCreatePlaylist && (
            <button
              type="button"
              onClick={() => {
                onCreatePlaylist();
                setIsMoreSheetOpen(false);
              }}
              className="flex w-full items-center gap-3 px-4 py-3 rounded-2xl bg-slate-950/60 hover:bg-slate-800/80 text-purple-300 font-semibold text-sm transition-colors cursor-pointer"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              <span>Create New Playlist</span>
            </button>
          )}

          {onTag && (
            <button
              type="button"
              onClick={() => {
                onTag();
                setIsMoreSheetOpen(false);
              }}
              className="flex w-full items-center gap-3 px-4 py-3 rounded-2xl bg-slate-950/60 hover:bg-slate-800/80 text-amber-300 font-semibold text-sm transition-colors cursor-pointer"
            >
              <Tag className="h-5 w-5" aria-hidden="true" />
              <span>Batch Edit Tags & Metadata</span>
            </button>
          )}

          {customActions?.map((act) => (
            <button
              key={act.label}
              type="button"
              onClick={() => {
                act.onClick();
                setIsMoreSheetOpen(false);
              }}
              className="flex w-full items-center gap-3 px-4 py-3 rounded-2xl bg-slate-950/60 hover:bg-slate-800/80 text-slate-200 font-semibold text-sm transition-colors cursor-pointer"
            >
              {act.icon}
              <span>{act.label}</span>
            </button>
          ))}

          {/* Delete Action with Inline Confirmation inside the Sheet */}
          {onDelete && (
            <div className="pt-2 border-t border-slate-800/80">
              {!isConfirmingDelete ? (
                <button
                  type="button"
                  onClick={() => setIsConfirmingDelete(true)}
                  className="flex w-full items-center gap-3 px-4 py-3 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 font-semibold text-sm transition-colors cursor-pointer"
                >
                  <Trash2 className="h-5 w-5" aria-hidden="true" />
                  <span>Delete {selectedCount} Tracks...</span>
                </button>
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
                Permanently deletes the {selectedCount} selected tracks from your library, all playlists, and offline vault.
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
