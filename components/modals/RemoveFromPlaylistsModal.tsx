'use client';

/*
 * Render the Remove From Playlists Modal interface in the dialogs area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/store/playerStore.ts`, `lib/toast.ts`.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { FolderMinus, Heart, Music, Trash2 } from 'lucide-react';
import { notify } from '@/lib/toast';
import { Sheet, Button, Checkbox, SearchInput, ArtworkImage } from '@/components/ui';

export function RemoveFromPlaylistsModal() {
  const [isOpen, actions] = usePlayerStore((s) => s.isRemoveFromPlaylistsModalOpen);
  const [target] = usePlayerStore((s) => s.removeFromPlaylistsTarget);
  const [playlists] = usePlayerStore((s) => s.playlists);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlaylistIds, setSelectedPlaylistIds] = useState<string[]>([]);
  const [isRemoving, setIsRemoving] = useState(false);

  const targetTrackIds = useMemo(() => {
    if (!target) return [];
    if (target.trackIds && target.trackIds.length > 0) return target.trackIds;
    if (target.track) return [target.track.id];
    return [];
  }, [target]);

  const targetTrackSet = useMemo(() => new Set(targetTrackIds), [targetTrackIds]);

  const matchingPlaylists = useMemo(() => {
    if (targetTrackIds.length === 0) return [];
    return playlists
      .map((pl) => {
        const matchCount = pl.trackIds.reduce(
          (acc, id) => (targetTrackSet.has(id) ? acc + 1 : acc),
          0
        );
        return { playlist: pl, matchCount };
      })
      .filter((entry) => entry.matchCount > 0);
  }, [playlists, targetTrackIds.length, targetTrackSet]);

  const filteredMatching = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return matchingPlaylists;
    return matchingPlaylists.filter(({ playlist }) =>
      playlist.name.toLowerCase().includes(q)
    );
  }, [matchingPlaylists, searchQuery]);

  // Reset local selection state when modal opens/closes or target changes
  useEffect(() => {
    if (!isOpen) return;
    const rafId = requestAnimationFrame(() => {
      setSearchQuery('');
      setSelectedPlaylistIds([]);
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, targetTrackIds]);

  const togglePlaylistSelection = (playlistId: string) => {
    setSelectedPlaylistIds((prev) =>
      prev.includes(playlistId)
        ? prev.filter((id) => id !== playlistId)
        : [...prev, playlistId]
    );
  };

  const handleRemoveSingle = async (playlistId: string, playlistName: string) => {
    if (targetTrackIds.length === 0) return;
    setIsRemoving(true);
    try {
      await actions.removeTracksFromPlaylists([playlistId], targetTrackIds);
      setSelectedPlaylistIds((prev) => prev.filter((id) => id !== playlistId));
      notify.info(
        'Removed from Playlist',
        `Removed from "${playlistName}"`
      );
    } finally {
      setIsRemoving(false);
    }
  };

  const handleRemoveSelected = async () => {
    if (selectedPlaylistIds.length === 0 || targetTrackIds.length === 0) return;
    setIsRemoving(true);
    try {
      const count = selectedPlaylistIds.length;
      await actions.removeTracksFromPlaylists(selectedPlaylistIds, targetTrackIds);
      setSelectedPlaylistIds([]);
      notify.info(
        'Removed from Playlists',
        `Removed selected songs from ${count} playlist${count > 1 ? 's' : ''}`
      );
      actions.closeRemoveFromPlaylistsModal();
    } finally {
      setIsRemoving(false);
    }
  };

  const isMultiple = targetTrackIds.length > 1;
  const targetTrack = target?.track || null;
  const modalTitle = isMultiple
    ? `Remove ${targetTrackIds.length} Tracks from Playlists`
    : targetTrack
    ? `Remove "${targetTrack.title}"`
    : 'Remove from Playlists';

  const modalDesc =
    matchingPlaylists.length > 0
      ? `Found in ${matchingPlaylists.length} playlist${matchingPlaylists.length > 1 ? 's' : ''}`
      : 'None of the selected tracks belong to any playlist';

  return (
    <Sheet
      isOpen={Boolean(isOpen && targetTrackIds.length > 0)}
      onClose={() => actions.closeRemoveFromPlaylistsModal()}
      title={modalTitle}
      description={modalDesc}
      ariaLabel="Remove from Playlists"
      showCloseButton={true}
      showHandle={true}
      className="p-4 sm:p-6"
    >
      <div className="flex flex-col gap-3 text-slate-100">
        {matchingPlaylists.length > 3 && (
          <SearchInput
            placeholder="Filter matching playlists..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(typeof e === 'string' ? e : e.target.value)}
            onClear={() => setSearchQuery('')}
            aria-label="Filter matching playlists"
          />
        )}

        <div className="overflow-y-auto space-y-1.5 scrollbar-spotify max-h-[45dvh] sm:max-h-[340px] pr-0.5">
          {filteredMatching.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center text-slate-500 space-y-2">
              <FolderMinus className="h-8 w-8 text-slate-600" />
              <p className="text-xs font-medium text-slate-400">
                {matchingPlaylists.length === 0
                  ? 'Selected tracks are not in any playlists.'
                  : `No playlists match "${searchQuery}".`}
              </p>
            </div>
          ) : (
            filteredMatching.map(({ playlist: pl, matchCount }) => {
              const isFavorite = pl.isFavorites || pl.name.toLowerCase() === 'favorites';
              const isChecked = selectedPlaylistIds.includes(pl.id);

              return (
                <div
                  key={pl.id}
                  onClick={() => togglePlaylistSelection(pl.id)}
                  className={`group cursor-pointer flex items-center justify-between gap-3 p-2.5 rounded-2xl border transition-colors ${
                    isChecked
                      ? 'border-rose-500/40 bg-rose-500/10'
                      : 'border-slate-800/80 bg-slate-950/40 hover:border-slate-700 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={() => togglePlaylistSelection(pl.id)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Select ${pl.name}`}
                    />

                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                        isFavorite
                          ? 'border-rose-500/40 bg-rose-500/20 text-rose-400'
                          : 'border-slate-800 bg-slate-900 text-slate-300'
                      }`}
                    >
                      {isFavorite ? (
                        <Heart className="h-4 w-4 fill-rose-500 text-rose-500" />
                      ) : pl.coverArt ? (
                        <ArtworkImage
                          src={pl.coverArt}
                          alt={pl.name}
                          width={36}
                          height={36}
                          className="h-full w-full object-cover rounded-xl"
                        />
                      ) : (
                        <Music className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">
                        {pl.name}
                      </p>
                      <div className="flex items-center gap-1.5 text-2xs text-slate-400 tabular-nums">
                        <span>
                          {matchCount} of {targetTrackIds.length} selected
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {pl.trackIds.length} track{pl.trackIds.length !== 1 ? 's' : ''} total
                        </span>
                      </div>
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="xs"
                    variant="danger"
                    disabled={isRemoving}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveSingle(pl.id, pl.name);
                    }}
                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                    className="shrink-0 whitespace-nowrap"
                  >
                    Remove
                  </Button>
                </div>
              );
            })
          )}
        </div>

        <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 shrink-0">
          {selectedPlaylistIds.length > 0 ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={isRemoving}
              isLoading={isRemoving}
              onClick={handleRemoveSelected}
              leftIcon={<FolderMinus className="h-4 w-4" />}
              className="whitespace-nowrap"
            >
              Remove from Selected ({selectedPlaylistIds.length})
            </Button>
          ) : (
            <span className="text-2xs text-slate-400">
              Select playlists or tap Remove
            </span>
          )}

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => actions.closeRemoveFromPlaylistsModal()}
            className="px-4 text-xs font-bold shrink-0"
          >
            Done
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

export default RemoveFromPlaylistsModal;
