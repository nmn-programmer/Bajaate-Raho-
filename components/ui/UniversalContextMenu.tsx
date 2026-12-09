'use client';

/*
 * Render the Universal Context Menu interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`, `components/RightContextPanel.tsx`; imports `lib/store/playerStore.ts`, `types/audio.ts`.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track, Playlist } from '@/types/audio';
import { notify } from '@/lib/toast';
import { isTauri, desktopBridge } from '@/lib/native/desktopBridge';
import { ArtworkImage } from '@/components/ui/ArtworkImage';
import {
  Play,
  CornerDownRight,
  ListPlus,
  ListRestart,
  Radio,
  Sparkles,
  Download,
  Folder,
  Copy,
  Heart,
  ChevronRight,
  Plus,
  Info,
  Check,
  Disc,
  User,
  Trash2,
  Pencil,
} from 'lucide-react';

export interface ContextMenuTargetTrack {
  type: 'track';
  track: Track;
  selectedTracks?: Track[];
  onRemoveFromQueue?: () => void;
}

export interface ContextMenuTargetPlaylist {
  type: 'playlist';
  playlist: Playlist;
}

export interface ContextMenuTargetAlbum {
  type: 'album';
  albumName: string;
  artistName?: string;
  tracks: Track[];
}

export type ContextMenuData = ContextMenuTargetTrack | ContextMenuTargetPlaylist | ContextMenuTargetAlbum;

interface ContextMenuState {
  isOpen: boolean;
  x: number;
  y: number;
  data: ContextMenuData | null;
}

// Global Event Dispatcher for Context Menu
export const openContextMenuGlobal = (e: React.MouseEvent | MouseEvent, data: ContextMenuData) => {
  e.preventDefault();
  e.stopPropagation();
  const event = new CustomEvent('bajaate-open-context-menu', {
    detail: {
      x: e.clientX,
      y: e.clientY,
      data,
    },
  });
  window.dispatchEvent(event);
};

export function UniversalContextMenu() {
  const [
    { tracks, playlists, currentTrack, cachedOfflineTrackIds, selection },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    playlists: s.playlists,
    currentTrack: s.currentTrack,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    selection: s.selection,
  }));

  const [menuState, setMenuState] = useState<ContextMenuState>({
    isOpen: false,
    x: 0,
    y: 0,
    data: null,
  });

  const [activeSubmenu, setActiveSubmenu] = useState<'playlist' | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);

  const menuRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);

  // Close context menu handler
  const closeMenu = useCallback(() => {
    setMenuState((prev) => (prev.isOpen ? { ...prev, isOpen: false, data: null } : prev));
    setActiveSubmenu(null);
    setFocusedIndex(-1);
  }, []);

  // Listen for global custom event
  useEffect(() => {
    const handleOpen = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail) return;

      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const menuWidth = 240;
      const menuHeight = 360;

      let x = detail.x;
      let y = detail.y;

      if (x + menuWidth > viewportWidth - 12) {
        x = Math.max(12, viewportWidth - menuWidth - 12);
      }
      if (y + menuHeight > viewportHeight - 12) {
        y = Math.max(12, viewportHeight - menuHeight - 12);
      }

      setMenuState({
        isOpen: true,
        x,
        y,
        data: detail.data,
      });
      setActiveSubmenu(null);
      setFocusedIndex(-1);
    };

    window.addEventListener('bajaate-open-context-menu', handleOpen);
    return () => window.removeEventListener('bajaate-open-context-menu', handleOpen);
  }, []);

  // Listen for native contextmenu events on elements with data-context-type
  useEffect(() => {
    const handleNativeContextMenu = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest('[data-context-type]') as HTMLElement | null;
      if (!target) return;

      const type = target.getAttribute('data-context-type');
      if (type === 'track') {
        const trackId = target.getAttribute('data-track-id');
        if (!trackId) return;
        const track = tracks.find((t) => t.id === trackId);
        if (!track) return;

        let selectedTracks: Track[] | undefined = undefined;
        if (selection.ids.includes(track.id) && selection.ids.length > 1) {
          selectedTracks = tracks.filter((t) => selection.ids.includes(t.id));
        }

        openContextMenuGlobal(e, {
          type: 'track',
          track,
          selectedTracks,
        });
      } else if (type === 'playlist') {
        const playlistId = target.getAttribute('data-playlist-id');
        if (!playlistId) return;
        const playlist = playlists.find((p) => p.id === playlistId);
        if (!playlist) return;
        openContextMenuGlobal(e, {
          type: 'playlist',
          playlist,
        });
      } else if (type === 'album') {
        const albumName = target.getAttribute('data-album-name');
        if (!albumName) return;
        const albumTracks = tracks.filter((t) => t.album === albumName);
        openContextMenuGlobal(e, {
          type: 'album',
          albumName,
          tracks: albumTracks,
        });
      }
    };

    window.addEventListener('contextmenu', handleNativeContextMenu);
    return () => window.removeEventListener('contextmenu', handleNativeContextMenu);
  }, [tracks, playlists, selection]);

  // Click outside and escape key handling
  useEffect(() => {
    if (!menuState.isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        (!submenuRef.current || !submenuRef.current.contains(e.target as Node))
      ) {
        closeMenu();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIndex((prev) => prev + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight' && activeSubmenu === null) {
        setActiveSubmenu('playlist');
      } else if (e.key === 'ArrowLeft' && activeSubmenu !== null) {
        setActiveSubmenu(null);
      }
    };

    // Scrolling inside the playlist flyout must not dismiss the whole menu.
    const handleScroll = (e: Event) => {
      const target = e.target;
      if (target instanceof Node && menuRef.current?.contains(target)) return;
      closeMenu();
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('blur', closeMenu);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('blur', closeMenu);
    };
  }, [menuState.isOpen, closeMenu, activeSubmenu]);

  if (!menuState.isOpen || !menuState.data) return null;

  const data = menuState.data;

  // Render Track Menu
  if (data.type === 'track') {
    const track = data.track;
    const batch = data.selectedTracks && data.selectedTracks.length > 1 ? data.selectedTracks : null;
    const count = batch ? batch.length : 1;
    const isFav = Boolean(track.isFavorite);

    const handlePlayNow = () => {
      if (batch) {
        actions.playTrack(batch[0], batch);
        notify.success(`Playing ${batch.length} selected tracks`);
      } else {
        actions.playTrack(track);
      }
      closeMenu();
    };

    const handlePlayNext = () => {
      if (batch) {
        // Add in reverse so first in batch plays next
        for (let i = batch.length - 1; i >= 0; i--) {
          actions.playNext(batch[i]);
        }
        notify.success(`Set ${batch.length} tracks as Play Next`);
      } else {
        actions.playNext(track);
        notify.success('Play Next', track.title);
      }
      closeMenu();
    };

    const handleAddToQueue = () => {
      if (batch) {
        batch.forEach((t) => actions.addToQueue(t));
        notify.success(`Added ${batch.length} tracks to queue`);
      } else {
        actions.addToQueue(track);
        notify.success('Added to Queue', track.title);
      }
      closeMenu();
    };

    const handleReplaceQueue = () => {
      const tracksToQueue = batch || [track];
      actions.replaceQueue(tracksToQueue);
      notify.success('Queue Replaced', `Playing ${tracksToQueue.length} track${tracksToQueue.length > 1 ? 's' : ''}`);
      closeMenu();
    };

    const handleStartRadio = () => {
      actions.generateSimilarVibePlaylist(track);
      closeMenu();
    };

    const handleToggleFavorite = () => {
      actions.toggleFavorite(track.id);
      closeMenu();
    };

    const handleSongAssistant = () => {
      actions.openSongAssistant(track);
      closeMenu();
    };

    const handleCopyPathOrInfo = async () => {
      const textToCopy = track.filePath || `${track.artist} - ${track.title}`;
      try {
        await navigator.clipboard.writeText(textToCopy);
        notify.success('Copied to Clipboard', textToCopy);
      } catch {
        notify.info('Copied Info', textToCopy);
      }

      // If on Tauri desktop and filePath exists, attempt native showInFolder
      if (isTauri() && track.filePath) {
        try {
          const { invoke } = await import('@tauri-apps/api/core');
          await invoke('show_in_folder', { path: track.filePath });
        } catch {
          // fallback gracefully
        }
      }
      closeMenu();
    };

    const handleAddToTargetPlaylist = (pl: Playlist) => {
      const ids = batch ? batch.map((t) => t.id) : [track.id];
      actions.addTrackToPlaylist(pl.id, ids);
      notify.success(`Added to ${pl.name}`, `${ids.length} track${ids.length > 1 ? 's' : ''}`);
      closeMenu();
    };

    return (
      <div
        ref={menuRef}
        role="menu"
        style={{ top: `${menuState.y}px`, left: `${menuState.x}px` }}
        className="fixed z-70 w-60 rounded-2xl border border-slate-700/80 bg-slate-900/98 p-1.5 text-xs text-slate-200 shadow-2xl animate-in fade-in zoom-in-95 duration-100 select-none"
      >
        {/* Track header summary */}
        <div className="flex items-center gap-2.5 px-2.5 py-2 border-b border-slate-800/80 mb-1">
          <ArtworkImage
            src={track.coverArt}
            coverKey={track.coverKey}
            alt={track.title}
            width={32}
            height={32}
            className="h-8 w-8 rounded-lg object-cover border border-slate-700/80 shrink-0"
          />
          <div className="min-w-0">
            <p className="font-bold text-white truncate text-xs">
              {batch ? `${batch.length} Tracks Selected` : track.title}
            </p>
            <p className="text-2xs text-slate-400 truncate">
              {batch ? 'Batch Context Actions' : track.artist}
            </p>
          </div>
        </div>

        {/* Menu Items */}
        <div className="space-y-0.5">
          <button
            type="button"
            role="menuitem"
            onClick={handlePlayNow}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-[var(--accent-surface)] hover:text-[var(--accent-strong)] transition-colors text-left"
          >
            <Play className="h-3.5 w-3.5 text-[var(--accent-strong)] fill-current" />
            <span className="font-medium">Play {count > 1 ? `(${count})` : 'Now'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handlePlayNext}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-amber-500/20 hover:text-amber-300 transition-colors text-left"
          >
            <CornerDownRight className="h-3.5 w-3.5 text-amber-400" />
            <span className="font-medium">Play Next</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleAddToQueue}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-slate-800 hover:text-white transition-colors text-left"
          >
            <ListPlus className="h-3.5 w-3.5 text-cyan-400" />
            <span className="font-medium">Add to Queue</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleReplaceQueue}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-indigo-500/20 hover:text-indigo-300 transition-colors text-left"
          >
            <ListRestart className="h-3.5 w-3.5 text-indigo-400" />
            <span className="font-medium">Replace Queue</span>
          </button>

          {/* Add to Playlist with Flyout Submenu */}
          <div
            className="relative"
            onMouseEnter={() => setActiveSubmenu('playlist')}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => actions.openAddToPlaylistModal(batch ? batch.map((t) => t.id) : track)}
              className="focus-ring flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 hover:bg-slate-800 hover:text-white transition-colors text-left"
            >
              <div className="flex items-center gap-2.5">
                <Plus className="h-3.5 w-3.5 text-rose-400" />
                <span className="font-medium">Add to Playlist</span>
              </div>
              <ChevronRight className="h-3 w-3 text-slate-400" />
            </button>

            {/* Flyout Submenu */}
            {activeSubmenu === 'playlist' && (
              <div
                ref={submenuRef}
                role="menu"
                className={`absolute top-0 w-52 rounded-2xl border border-slate-700/80 bg-slate-900/98 p-1.5 text-xs text-slate-200 shadow-2xl animate-in fade-in duration-100 z-10 ${
                  typeof window !== 'undefined' && menuState.x + 240 + 215 > window.innerWidth
                    ? 'right-full mr-1.5'
                    : 'left-full ml-1.5'
                }`}
              >
                <div className="px-2 py-1 text-2xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 mb-1">
                  Choose Playlist
                </div>
                <div className="max-h-48 overflow-y-auto space-y-0.5 scrollbar-thin">
                  {playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      role="menuitem"
                      onClick={() => handleAddToTargetPlaylist(pl)}
                      className="focus-ring flex w-full items-center justify-between rounded-xl px-2 py-1.5 hover:bg-slate-800 hover:text-white transition-colors text-left"
                    >
                      <span className="truncate">{pl.name}</span>
                      {pl.trackIds.includes(track.id) && (
                        <Check className="h-3 w-3 text-emerald-400 shrink-0 ml-1" />
                      )}
                    </button>
                  ))}
                </div>
                <div className="pt-1 mt-1 border-t border-slate-800">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      actions.openAddToPlaylistModal(batch ? batch.map((t) => t.id) : track);
                      closeMenu();
                    }}
                    className="focus-ring flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-[var(--accent-strong)] hover:bg-[var(--accent-surface)] font-semibold text-left"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New Playlist...</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="my-1 border-t border-slate-800/80" />

          {/* Go to Artist */}
          {!batch && track.artist && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                actions.openArtist(track.artist);
                closeMenu();
              }}
              className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-[var(--accent-surface)] hover:text-[var(--accent-strong)] transition-colors text-left"
            >
              <User className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
              <span className="font-medium truncate">Go to Artist ({track.artist})</span>
            </button>
          )}

          {/* Instant Radio */}
          {!batch && (
            <button
              type="button"
              role="menuitem"
              onClick={handleStartRadio}
              className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-purple-500/20 hover:text-purple-300 transition-colors text-left"
            >
              <Radio className="h-3.5 w-3.5 text-purple-400" />
              <span className="font-medium">Start Instant Radio</span>
            </button>
          )}

          {/* Manual Metadata Editor */}
          {!batch && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                actions.openMetadataEditor(track);
                closeMenu();
              }}
              className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-amber-500/20 hover:text-amber-300 transition-colors text-left"
            >
              <Pencil className="h-3.5 w-3.5 text-amber-400" />
              <span className="font-medium">Edit Metadata...</span>
            </button>
          )}

          {/* Smart AI Tagging & Lyrics Fetch */}
          <button
            type="button"
            role="menuitem"
            onClick={handleSongAssistant}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-emerald-500/20 hover:text-emerald-300 transition-colors text-left"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            <span className="font-medium">AI Smart Tag & Lyrics</span>
          </button>

          {/* Toggle Favorite */}
          {!batch && (
            <button
              type="button"
              role="menuitem"
              onClick={handleToggleFavorite}
              className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-rose-500/20 hover:text-rose-300 transition-colors text-left"
            >
              <Heart className={`h-3.5 w-3.5 ${isFav ? 'text-rose-400 fill-current' : 'text-slate-400'}`} />
              <span className="font-medium">{isFav ? 'Remove Favorite' : 'Add to Favorites'}</span>
            </button>
          )}

          <div className="my-1 border-t border-slate-800/80" />

          {/* Show in File Manager / Copy Track Path */}
          <button
            type="button"
            role="menuitem"
            onClick={handleCopyPathOrInfo}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-slate-800 hover:text-white transition-colors text-left text-slate-300"
          >
            <Folder className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-medium">
              {track.filePath ? 'Show in Files / Copy Path' : 'Copy Track Info'}
            </span>
          </button>

          {data.onRemoveFromQueue && (
            <>
              <div className="my-1 border-t border-slate-800/80" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  data.onRemoveFromQueue?.();
                  closeMenu();
                }}
                className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-rose-500/20 hover:text-rose-300 transition-colors text-left text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="font-medium">Remove from Queue</span>
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // Render Playlist Menu
  if (data.type === 'playlist') {
    const playlist = data.playlist;
    const plTracks = tracks.filter((t) => playlist.trackIds.includes(t.id));

    return (
      <div
        ref={menuRef}
        role="menu"
        style={{ top: `${menuState.y}px`, left: `${menuState.x}px` }}
        className="fixed z-70 w-56 rounded-2xl border border-slate-700/80 bg-slate-900/98 p-1.5 text-xs text-slate-200 shadow-2xl animate-in fade-in zoom-in-95 duration-100 select-none"
      >
        <div className="px-2.5 py-2 border-b border-slate-800/80 mb-1">
          <p className="font-bold text-white truncate text-[11px]">{playlist.name}</p>
          <p className="text-2xs text-slate-400">{plTracks.length} tracks</p>
        </div>

        <div className="space-y-0.5">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (plTracks.length > 0) actions.playTrack(plTracks[0], plTracks);
              closeMenu();
            }}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-[var(--accent-surface)] hover:text-[var(--accent-strong)] transition-colors text-left"
          >
            <Play className="h-3.5 w-3.5 text-[var(--accent-strong)] fill-current" />
            <span className="font-medium">Play Playlist</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (plTracks.length > 0) actions.replaceQueue(plTracks);
              closeMenu();
            }}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-indigo-500/20 hover:text-indigo-300 transition-colors text-left"
          >
            <ListRestart className="h-3.5 w-3.5 text-indigo-400" />
            <span className="font-medium">Replace Queue with Playlist</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              plTracks.forEach((t) => actions.addToQueue(t));
              notify.success(`Added ${plTracks.length} tracks to queue`);
              closeMenu();
            }}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-slate-800 hover:text-white transition-colors text-left"
          >
            <ListPlus className="h-3.5 w-3.5 text-cyan-400" />
            <span className="font-medium">Add All to Queue</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              actions.togglePinPlaylist(playlist.id);
              closeMenu();
            }}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-slate-800 hover:text-white transition-colors text-left"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            <span className="font-medium">{playlist.isPinned ? 'Unpin from Home' : 'Pin to Home'}</span>
          </button>

        </div>
      </div>
    );
  }

  // Render Album Menu
  if (data.type === 'album') {
    const albumTracks = data.tracks;

    return (
      <div
        ref={menuRef}
        role="menu"
        style={{ top: `${menuState.y}px`, left: `${menuState.x}px` }}
        className="fixed z-70 w-56 rounded-2xl border border-slate-700/80 bg-slate-900/98 p-1.5 text-xs text-slate-200 shadow-2xl animate-in fade-in zoom-in-95 duration-100 select-none"
      >
        <div className="px-2.5 py-2 border-b border-slate-800/80 mb-1">
          <p className="font-bold text-white truncate text-[11px]">{data.albumName}</p>
          <p className="text-2xs text-slate-400">{albumTracks.length} tracks</p>
        </div>

        <div className="space-y-0.5">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (albumTracks.length > 0) actions.playTrack(albumTracks[0], albumTracks);
              closeMenu();
            }}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-[var(--accent-surface)] hover:text-[var(--accent-strong)] transition-colors text-left"
          >
            <Play className="h-3.5 w-3.5 text-[var(--accent-strong)] fill-current" />
            <span className="font-medium">Play Album</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (albumTracks.length > 0) actions.replaceQueue(albumTracks);
              closeMenu();
            }}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-indigo-500/20 hover:text-indigo-300 transition-colors text-left"
          >
            <ListRestart className="h-3.5 w-3.5 text-indigo-400" />
            <span className="font-medium">Replace Queue with Album</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              albumTracks.forEach((t) => actions.addToQueue(t));
              notify.success(`Added ${albumTracks.length} album tracks to queue`);
              closeMenu();
            }}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-slate-800 hover:text-white transition-colors text-left"
          >
            <ListPlus className="h-3.5 w-3.5 text-cyan-400" />
            <span className="font-medium">Add Album to Queue</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              actions.openAddToPlaylistModal(albumTracks.map((t) => t.id));
              closeMenu();
            }}
            className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-slate-800 hover:text-white transition-colors text-left"
          >
            <Plus className="h-3.5 w-3.5 text-rose-400" />
            <span className="font-medium">Add Album to Playlist</span>
          </button>
        </div>
      </div>
    );
  }

  return null;
}
