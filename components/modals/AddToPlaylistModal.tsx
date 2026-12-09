'use client';

/*
 * Render the Add To Playlist Modal interface in the dialogs area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/store/playerStore.ts`, `lib/toast.ts`.
 */

import React, { useState, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import {
  ListPlus,
  Search,
  Plus,
  Check,
  Music,
  Heart,
  FolderPlus,
  Sparkles,
  X,
} from 'lucide-react';
import { notify } from '@/lib/toast';
import { Sheet, Button, Input, SearchInput, ArtworkImage } from '@/components/ui';

export function AddToPlaylistModal() {
  const [isOpen, actions] = usePlayerStore((s) => s.isAddToPlaylistModalOpen);
  const [target] = usePlayerStore((s) => s.addToPlaylistTarget);
  const [playlists] = usePlayerStore((s) => s.playlists);

  const [searchQuery, setSearchQuery] = useState('');
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const targetTrackIds = useMemo(() => {
    if (!target) return [];
    if (target.trackIds && target.trackIds.length > 0) return target.trackIds;
    if (target.track) return [target.track.id];
    return [];
  }, [target]);

  const targetTrack = target?.track || null;
  const isMultiple = targetTrackIds.length > 1;

  // Filter playlists
  const filteredPlaylists = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return playlists;
    return playlists.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description && p.description.toLowerCase().includes(q))
    );
  }, [playlists, searchQuery]);

  // Frequently used playlist (most recently updated or favorites)
  const quickPlaylist = useMemo(() => {
    if (playlists.length === 0) return null;
    return (
      playlists.find((p) => p.isFavorites) ||
      [...playlists].sort(
        (a, b) =>
          new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
      )[0]
    );
  }, [playlists]);

  const handleTogglePlaylist = async (playlistId: string) => {
    const pl = playlists.find((p) => p.id === playlistId);
    if (!pl) return;

    const allInPlaylist = targetTrackIds.every((id) => pl.trackIds.includes(id));

    if (allInPlaylist) {
      await actions.removeTrackFromPlaylist(playlistId, targetTrackIds);
      notify.info('Removed from Playlist', `Removed from "${pl.name}"`);
    } else {
      await actions.addTrackToPlaylist(playlistId, targetTrackIds);
      notify.success('Added to Playlist', `Added to "${pl.name}"`);
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newPlaylistName.trim();
    if (!name) return;

    setIsCreating(true);
    try {
      await actions.createPlaylist(name, 'Created from Player', targetTrackIds);
      notify.success(
        'Playlist Created',
        `Created "${name}" with ${targetTrackIds.length} track${targetTrackIds.length > 1 ? 's' : ''}`
      );
      setNewPlaylistName('');
    } catch (err: any) {
      console.error('Failed to create playlist:', err);
      notify.error('Creation Failed', err?.message || 'Could not create playlist');
    } finally {
      setIsCreating(false);
    }
  };

  const modalTitle = isMultiple
    ? `Add ${targetTrackIds.length} Tracks to Playlist`
    : targetTrack
    ? `Add "${targetTrack.title}"`
    : 'Add to Playlist';

  const modalDesc = isMultiple
    ? 'Select playlists to add or remove selected tracks'
    : targetTrack
    ? targetTrack.artist
    : 'Choose destination playlist';

  return (
    <Sheet
      isOpen={Boolean(isOpen && targetTrackIds.length > 0)}
      onClose={() => actions.closeAddToPlaylistModal()}
      title={modalTitle}
      description={modalDesc}
      ariaLabel="Add to Playlist"
      showCloseButton={true}
      showHandle={true}
      className="p-4 sm:p-6"
    >
      <div className="flex flex-col gap-3 text-slate-100">
        {/* QUICK TARGET TRACK PREVIEW (Single Track) */}
        {targetTrack && !isMultiple && (
          <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-slate-950/40 border border-slate-800/60 shrink-0">
            <ArtworkImage
              src={targetTrack.coverArt}
              coverKey={targetTrack.coverKey}
              alt={targetTrack.title}
              width={40}
              height={40}
              className="h-10 w-10 rounded-xl object-cover border border-slate-800 shrink-0 shadow-sm"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">{targetTrack.title}</p>
              <p className="text-xs text-slate-400 truncate">{targetTrack.artist}</p>
            </div>
            {quickPlaylist && (
              <Button
                type="button"
                size="xs"
                variant="soft"
                onClick={() => handleTogglePlaylist(quickPlaylist.id)}
                leftIcon={<Sparkles className="h-3 w-3" />}
                className="shrink-0"
              >
                Quick: {quickPlaylist.name}
              </Button>
            )}
          </div>
        )}

        {/* SEARCH & INLINE CREATION TOOLBAR */}
        <div className="space-y-2 shrink-0">
          {/* Search Input */}
          <SearchInput
            id="search-playlists-filter-input"
            placeholder="Find playlist..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(typeof e === 'string' ? e : e.target.value)}
            onClear={() => setSearchQuery('')}
            aria-label="Find playlist"
          />

          {/* Inline New Playlist Form */}
          <form onSubmit={handleCreateAndAdd} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Input
                id="create-new-playlist-input"
                type="text"
                placeholder="New playlist name..."
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                leftAddon={<FolderPlus className="h-4 w-4" />}
                aria-label="New playlist name"
              />
            </div>
            <Button
              id="create-and-add-playlist-btn"
              type="submit"
              variant="primary"
              size="sm"
              disabled={!newPlaylistName.trim() || isCreating}
              isLoading={isCreating}
              leftIcon={<Plus className="h-3.5 w-3.5 stroke-[2.5]" />}
              className="shrink-0"
            >
              Create
            </Button>
          </form>
        </div>

        {/* PLAYLIST LIST */}
        <div className="overflow-y-auto space-y-1.5 scrollbar-spotify max-h-[42dvh] sm:max-h-[320px] pr-0.5">
          {filteredPlaylists.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center text-slate-500 space-y-2">
              <Music className="h-7 w-7 text-slate-600" />
              <p className="text-xs">No playlists found matching &quot;{searchQuery}&quot;</p>
            </div>
          ) : (
            filteredPlaylists.map((pl) => {
              const isFavorite = pl.isFavorites || pl.name.toLowerCase() === 'favorites';
              const hasAllTracks = targetTrackIds.every((id) => pl.trackIds.includes(id));
              const count = pl.trackIds.length;

              return (
                <div
                  key={pl.id}
                  onClick={() => handleTogglePlaylist(pl.id)}
                  className={`group cursor-pointer flex items-center justify-between p-2.5 rounded-2xl border transition-colors ${
                    hasAllTracks
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-slate-800/80 bg-slate-950/40 hover:border-slate-700 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1 pr-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border ${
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
                      <p className="text-2xs text-slate-400">
                        {count} track{count !== 1 ? 's' : ''}
                      </p>
                    </div>
                  </div>

                  {/* Toggle button */}
                  <Button
                    type="button"
                    size="xs"
                    variant={hasAllTracks ? 'primary' : 'secondary'}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTogglePlaylist(pl.id);
                    }}
                    aria-label={hasAllTracks ? `Remove from ${pl.name}` : `Add to ${pl.name}`}
                    leftIcon={
                      hasAllTracks ? (
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )
                    }
                    className="shrink-0"
                  >
                    {hasAllTracks ? 'Added' : 'Add'}
                  </Button>
                </div>
              );
            })
          )}
        </div>

        {/* FOOTER */}
        <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between shrink-0">
          <span className="text-2xs text-slate-400">
            Tap to toggle add or remove
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => actions.closeAddToPlaylistModal()}
            className="px-4 text-xs font-bold"
          >
            Done
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

export default AddToPlaylistModal;
