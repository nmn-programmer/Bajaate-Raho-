'use client';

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
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';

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
            <img
              src={targetTrack.coverArt || 'https://picsum.photos/seed/music/100/100'}
              alt={targetTrack.title}
              className="h-10 w-10 rounded-xl object-cover border border-slate-800 shrink-0 shadow-sm"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">{targetTrack.title}</p>
              <p className="text-[11px] text-slate-400 truncate">{targetTrack.artist}</p>
            </div>
            {quickPlaylist && (
              <button
                type="button"
                onClick={() => handleTogglePlaylist(quickPlaylist.id)}
                className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-orange-500/15 hover:bg-orange-500/25 text-orange-400 border border-orange-500/30 transition-colors cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                <span>Quick: {quickPlaylist.name}</span>
              </button>
            )}
          </div>
        )}

        {/* SEARCH & INLINE CREATION TOOLBAR */}
        <div className="space-y-2 shrink-0">
          {/* Search Input */}
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              id="search-playlists-filter-input"
              type="text"
              placeholder="Find playlist..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-2xl bg-slate-950/80 border border-slate-800 pl-10 pr-8 py-2 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs cursor-pointer p-1"
                aria-label="Clear playlist search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Inline New Playlist Form */}
          <form onSubmit={handleCreateAndAdd} className="flex items-center gap-2">
            <div className="relative flex-1">
              <FolderPlus className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                id="create-new-playlist-input"
                type="text"
                placeholder="New playlist name..."
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                className="w-full rounded-2xl bg-slate-950/80 border border-slate-800 pl-10 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none transition-colors"
              />
            </div>
            <button
              id="create-and-add-playlist-btn"
              type="submit"
              disabled={!newPlaylistName.trim() || isCreating}
              className="flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-2xl bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-slate-950 text-xs font-bold transition-all shrink-0 active:scale-95 shadow-md shadow-orange-500/20 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>Create</span>
            </button>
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
                  className={`group cursor-pointer flex items-center justify-between p-2.5 rounded-2xl border transition-all ${
                    hasAllTracks
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-slate-800/80 bg-slate-950/40 hover:border-slate-700 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1 pr-3">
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
                        <img
                          src={pl.coverArt}
                          alt={pl.name}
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
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTogglePlaylist(pl.id);
                    }}
                    aria-label={hasAllTracks ? `Remove from ${pl.name}` : `Add to ${pl.name}`}
                    className={`flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-full text-xs font-bold transition-all shrink-0 active:scale-95 cursor-pointer ${
                      hasAllTracks
                        ? 'border border-emerald-500/50 bg-emerald-500 text-slate-950 shadow-sm'
                        : 'border border-slate-700 bg-slate-800/90 text-slate-200 group-hover:border-orange-500/50 group-hover:text-white'
                    }`}
                  >
                    {hasAllTracks ? (
                      <>
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                        <span>Added</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </>
                    )}
                  </button>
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
