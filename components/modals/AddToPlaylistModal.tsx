'use client';

import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore } from '@/lib/store/playerStore';
import {
  ListPlus,
  X,
  Search,
  Plus,
  Check,
  Music,
  Heart,
  FolderPlus,
  Sparkles,
} from 'lucide-react';
import { notify } from '@/lib/toast';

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

  if (!isOpen || targetTrackIds.length === 0) return null;

  const handleTogglePlaylist = async (playlistId: string) => {
    const pl = playlists.find((p) => p.id === playlistId);
    if (!pl) return;

    const allInPlaylist = targetTrackIds.every((id) => pl.trackIds.includes(id));

    if (allInPlaylist) {
      await actions.removeTrackFromPlaylist(playlistId, targetTrackIds);
      notify.info(
        'Removed from Playlist',
        `Removed from "${pl.name}"`
      );
    } else {
      await actions.addTrackToPlaylist(playlistId, targetTrackIds);
      notify.success(
        'Added to Playlist',
        `Added to "${pl.name}"`
      );
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newPlaylistName.trim();
    if (!name) return;

    setIsCreating(true);
    try {
      // Direct atomic creation with track IDs ensures 100% reliable save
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

  return (
    <AnimatePresence>
      <div
        id="add-to-playlist-backdrop"
        onClick={() => actions.closeAddToPlaylistModal()}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-md p-0 sm:p-4 animate-in fade-in duration-200"
      >
        <motion.div
          id="add-to-playlist-container"
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, y: 30, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 30, scale: 0.98 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="relative flex flex-col w-full sm:max-w-lg max-h-[85vh] sm:rounded-3xl rounded-t-3xl border border-slate-800/90 bg-slate-900/95 shadow-2xl overflow-hidden text-slate-100"
        >
          {/* HEADER */}
          <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4 bg-slate-950/60 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-rose-500 text-white shadow-md shadow-orange-500/20">
                <ListPlus className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold tracking-tight text-white truncate">
                  Add to Playlist
                </h3>
                <p className="text-xs text-slate-400 truncate">
                  {isMultiple
                    ? `${targetTrackIds.length} tracks selected`
                    : targetTrack
                    ? `${targetTrack.title} • ${targetTrack.artist}`
                    : 'Select destination playlist'}
                </p>
              </div>
            </div>

            <button
              id="close-add-to-playlist-modal-btn"
              onClick={() => actions.closeAddToPlaylistModal()}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-800 bg-slate-900 text-slate-400 hover:text-white hover:border-slate-700 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* QUICK TARGET TRACK PREVIEW */}
          {targetTrack && !isMultiple && (
            <div className="flex items-center gap-3 px-5 py-3 bg-slate-950/30 border-b border-slate-800/50">
              <img
                src={targetTrack.coverArt || 'https://picsum.photos/seed/music/100/100'}
                alt={targetTrack.title}
                className="h-11 w-11 rounded-xl object-cover border border-slate-800 shrink-0 shadow-sm"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate">{targetTrack.title}</p>
                <p className="text-[11px] text-slate-400 truncate">{targetTrack.artist}</p>
              </div>
              {quickPlaylist && (
                <button
                  type="button"
                  onClick={() => handleTogglePlaylist(quickPlaylist.id)}
                  className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/30 transition-colors"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Quick Add: {quickPlaylist.name}</span>
                </button>
              )}
            </div>
          )}

          {/* SEARCH & INLINE CREATION TOOLBAR */}
          <div className="p-4 border-b border-slate-800/60 bg-slate-900/40 space-y-3 shrink-0">
            {/* Search Input */}
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                id="search-playlists-filter-input"
                type="text"
                placeholder="Find a playlist..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-2xl bg-slate-950/80 border border-slate-800 pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs"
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
                className="flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-slate-950 text-xs font-bold transition-all shrink-0 active:scale-95 shadow-md shadow-orange-500/20"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                <span>Create & Add</span>
              </button>
            </form>
          </div>

          {/* PLAYLIST LIST */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-1.5 scrollbar-spotify min-h-[160px] max-h-[380px]">
            {filteredPlaylists.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center text-slate-500 space-y-2">
                <Music className="h-8 w-8 text-slate-600" />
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
                    className={`group cursor-pointer flex items-center justify-between p-2.5 sm:p-3 rounded-2xl border transition-all ${
                      hasAllTracks
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-slate-800/80 bg-slate-950/40 hover:border-slate-700 hover:bg-slate-900/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1 pr-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                          isFavorite
                            ? 'border-rose-500/40 bg-rose-500/20 text-rose-400'
                            : 'border-slate-800 bg-slate-900 text-slate-300'
                        }`}
                      >
                        {isFavorite ? (
                          <Heart className="h-5 w-5 fill-rose-500 text-rose-500" />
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
                        <p className="text-[11px] text-slate-400">
                          {count} track{count !== 1 ? 's' : ''}
                        </p>
                      </div>
                    </div>

                    {/* Checkbox / Toggle Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTogglePlaylist(pl.id);
                      }}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shrink-0 active:scale-95 ${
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
          <div className="border-t border-slate-800/80 px-5 py-3 bg-slate-950/80 flex items-center justify-between shrink-0">
            <span className="text-[11px] text-slate-500">
              Tap any playlist to toggle add / remove
            </span>
            <button
              onClick={() => actions.closeAddToPlaylistModal()}
              className="px-4 py-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition-colors"
            >
              Done
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
