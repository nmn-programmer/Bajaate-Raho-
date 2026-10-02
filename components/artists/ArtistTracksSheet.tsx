'use client';

import React, { useState, useMemo, useRef, useCallback } from 'react';
import { Track } from '@/types/audio';
import { ArtistAggregate } from '@/lib/store/libraryIndex';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Sheet } from '@/components/ui/Sheet';
import { ArtworkImage } from '@/components/ui/ArtworkImage';
import { TrackRow } from '@/components/ui/track/TrackRow';
import { BatchSelectionDock } from '@/components/ui/BatchSelectionDock';
import { useVirtualizer } from '@tanstack/react-virtual';
import { usePressToSelect } from '@/lib/hooks/usePressToSelect';
import { notify } from '@/lib/toast';
import {
  Play,
  Shuffle,
  Search,
  ArrowUpDown,
  X,
  Music,
  Disc,
  Clock,
  Flame,
  Calendar,
  Sparkles,
} from 'lucide-react';

export interface ArtistTracksSheetProps {
  isOpen: boolean;
  onClose: () => void;
  artist: ArtistAggregate | null;
}

type SortOption = 'title' | 'album' | 'plays' | 'recent' | 'duration';

function formatDurationSafe(totalSec: number): string {
  if (totalSec >= 3600) {
    return `${(totalSec / 3600).toFixed(1)} hrs`;
  }
  return `${Math.floor(totalSec / 60)} min`;
}

function VirtualArtistTrackRow({
  track,
  idx,
  virtualRow,
  measureElement,
  isCurrent,
  isPlaying,
  orderedIds,
  filteredTracks,
  selectionScope,
  actions,
}: {
  track: Track;
  idx: number;
  virtualRow: { index: number; start: number };
  measureElement: (node: HTMLElement | null) => void;
  isCurrent: boolean;
  isPlaying: boolean;
  orderedIds: string[];
  filteredTracks: Track[];
  selectionScope: string;
  actions: any;
}) {
  const {
    isSelected,
    isSelectionActive,
    bindProps,
  } = usePressToSelect({
    scope: selectionScope,
    id: track.id,
    index: idx,
    orderedIds,
    onClickDefault: () => {
      if (isCurrent) {
        actions.togglePlayPause?.();
      } else {
        actions.playTrack?.(track, filteredTracks, 0);
      }
    },
  });

  return (
    <div
      ref={measureElement}
      data-index={virtualRow.index}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        transform: `translateY(${virtualRow.start}px)`,
      }}
    >
      <TrackRow
        track={track}
        index={idx}
        isCurrent={isCurrent}
        isPlaying={isPlaying}
        selection={{
          isSelecting: isSelectionActive,
          isSelected,
          onToggle: () => actions.selectionToggle?.(selectionScope, track.id, idx),
          press: bindProps,
        }}
        showAlbum={true}
        showIndex={true}
        showCoverArt={true}
      />
    </div>
  );
}

export function ArtistTracksSheet({
  isOpen,
  onClose,
  artist,
}: ArtistTracksSheetProps) {
  const [
    { currentTrack, isPlaying, selection },
    actions,
  ] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    selection: s.selection,
  }));

  const [query, setQuery] = useState('');
  const [selectedAlbum, setSelectedAlbum] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('plays');

  const selectionScope = artist ? `artist_sheet:${artist.artist}` : 'artist_sheet';
  const selectedTrackIds = useMemo(
    () => (selection.scope === selectionScope ? selection.ids : []),
    [selection, selectionScope]
  );

  const artistTracks = useMemo(() => artist?.tracks || [], [artist]);

  // Unique albums for filter chips
  const albumChips = useMemo(() => {
    if (!artist) return ['ALL'];
    const albums = new Set<string>();
    for (const t of artist.tracks) {
      if (t.album && t.album.trim()) {
        albums.add(t.album.trim());
      }
    }
    return ['ALL', ...Array.from(albums).sort()];
  }, [artist]);

  // Filter and sort tracks
  const filteredAndSortedTracks = useMemo(() => {
    let result = [...artistTracks];

    // 1. Search Query filter
    const q = query.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.album && t.album.toLowerCase().includes(q)) ||
          (t.genre && t.genre.toLowerCase().includes(q))
      );
    }

    // 2. Album Chip filter
    if (selectedAlbum !== 'ALL') {
      result = result.filter((t) => (t.album || '').trim() === selectedAlbum);
    }

    // 3. Sort Order
    switch (sortBy) {
      case 'title':
        result.sort((a, b) => a.title.localeCompare(b.title));
        break;
      case 'album':
        result.sort((a, b) => (a.album || '').localeCompare(b.album || ''));
        break;
      case 'plays':
        result.sort((a, b) => (b.playCount || 0) - (a.playCount || 0));
        break;
      case 'recent':
        result.sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0));
        break;
      case 'duration':
        result.sort((a, b) => (b.duration || 0) - (a.duration || 0));
        break;
    }

    return result;
  }, [artistTracks, query, selectedAlbum, sortBy]);

  // Virtualizer for smooth 60fps single-scroll performance
  const scrollParentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: filteredAndSortedTracks.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 56,
    overscan: 12,
  });

  const handlePlayAll = useCallback(() => {
    if (filteredAndSortedTracks.length === 0) return;
    actions.playTrack?.(filteredAndSortedTracks[0], filteredAndSortedTracks, 0);
  }, [filteredAndSortedTracks, actions]);

  const handleShuffleAll = useCallback(() => {
    if (filteredAndSortedTracks.length === 0) return;
    const shuffled = [...filteredAndSortedTracks];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    actions.playTrack?.(shuffled[0], shuffled, 0);
  }, [filteredAndSortedTracks, actions]);

  const handleToggleSelectAll = useCallback(() => {
    if (selectedTrackIds.length === filteredAndSortedTracks.length) {
      actions.selectionClear?.();
    } else {
      actions.selectionSelectAll?.(
        selectionScope,
        filteredAndSortedTracks.map((t) => t.id)
      );
    }
  }, [selectedTrackIds, filteredAndSortedTracks, selectionScope, actions]);

  const handleBatchAddToPlaylist = useCallback(() => {
    if (selectedTrackIds.length === 0) return;
    actions.openAddToPlaylistModal?.({ trackIds: selectedTrackIds });
  }, [selectedTrackIds, actions]);

  const handleBatchEnqueue = useCallback(() => {
    if (selectedTrackIds.length === 0) return;
    const selected = filteredAndSortedTracks.filter((t) => selectedTrackIds.includes(t.id));
    actions.addToQueue?.(selected);
    notify.success('Added to Queue', `${selected.length} tracks added to queue`);
    actions.selectionClear?.();
  }, [selectedTrackIds, filteredAndSortedTracks, actions]);

  const handleBatchCacheOffline = useCallback(async () => {
    if (selectedTrackIds.length === 0) return;
    let cachedCount = 0;
    for (const id of selectedTrackIds) {
      await actions.cacheTrackOffline?.(id);
      cachedCount++;
    }
    notify.success('Saved Offline', `${cachedCount} tracks cached to offline storage`);
    actions.selectionClear?.();
  }, [selectedTrackIds, actions]);

  if (!artist) return null;

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      showCloseButton={true}
      showHandle={true}
      className="sm:max-w-3xl max-h-[92dvh] h-[92dvh] p-0 bg-slate-900 border-slate-800 flex flex-col"
    >
      <div className="flex flex-col h-full overflow-hidden">
        {/* Header Hero */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-6 border-b border-slate-800 bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
            <div className="relative h-14 w-14 sm:h-16 sm:w-16 rounded-2xl overflow-hidden bg-slate-800 shrink-0 border border-orange-500/30 shadow-md">
              <ArtworkImage
                src={artist.coverArt}
                alt={artist.artist}
                fill
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-3xs sm:text-2xs font-bold uppercase tracking-wider text-orange-400">
                Artist Discography
              </span>
              <h2 className="text-lg sm:text-2xl font-black text-white truncate tracking-tight">
                {artist.artist}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                {artist.tracks.length} songs • {artist.albumCount} albums • {formatDurationSafe(artist.totalDurationSec)}
              </p>
            </div>
          </div>

          {/* Play & Shuffle Actions */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handlePlayAll}
              disabled={filteredAndSortedTracks.length === 0}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 px-4 py-2 text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer min-h-[44px]"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Play All</span>
            </button>

            <button
              type="button"
              onClick={handleShuffleAll}
              disabled={filteredAndSortedTracks.length === 0}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white px-3.5 py-2 text-xs sm:text-sm font-bold border border-slate-700 transition-all active:scale-95 disabled:opacity-50 cursor-pointer min-h-[44px]"
            >
              <Shuffle className="w-4 h-4" />
              <span>Shuffle</span>
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 px-4 py-3 border-b border-slate-800/80 bg-slate-950/40 shrink-0">
          {/* Search Box */}
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder={`Filter ${artist.tracks.length} songs...`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-900/90 pl-8 pr-7 py-2 text-xs text-white placeholder-slate-500 focus:border-orange-500/60 focus:outline-none min-h-[40px]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Sort Selector */}
          <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto">
            <span className="text-2xs text-slate-400 font-bold uppercase hidden sm:inline">Sort:</span>
            <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1">
              {(
                [
                  { id: 'plays', label: 'Popular', icon: Flame },
                  { id: 'title', label: 'Title', icon: ArrowUpDown },
                  { id: 'album', label: 'Album', icon: Disc },
                  { id: 'duration', label: 'Duration', icon: Clock },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortBy(opt.id)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-2xs font-semibold transition-colors cursor-pointer ${
                    sortBy === opt.id
                      ? 'bg-orange-500 text-slate-950 font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <opt.icon className="w-3 h-3" />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Album Filter Chips (Horizontal Scroll) */}
        {albumChips.length > 2 && (
          <div className="flex items-center gap-1.5 px-4 py-2 border-b border-slate-800/60 bg-slate-950/20 overflow-x-auto scrollbar-none shrink-0">
            <span className="text-2xs text-slate-500 font-bold uppercase shrink-0 mr-1">Album:</span>
            {albumChips.map((alb) => (
              <button
                key={alb}
                type="button"
                onClick={() => setSelectedAlbum(alb)}
                className={`px-3 py-1 rounded-lg text-2xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  selectedAlbum === alb
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 font-bold'
                    : 'bg-slate-800/70 text-slate-400 hover:text-white hover:bg-slate-800 border border-transparent'
                }`}
              >
                {alb === 'ALL' ? 'All Releases' : alb}
              </button>
            ))}
          </div>
        )}

        {/* Selection Dock (when tracks are multi-selected inside the sheet) */}
        <BatchSelectionDock
          selectedCount={selectedTrackIds.length}
          totalCount={filteredAndSortedTracks.length}
          isAllSelected={
            filteredAndSortedTracks.length > 0 &&
            selectedTrackIds.length === filteredAndSortedTracks.length
          }
          onToggleSelectAll={handleToggleSelectAll}
          onAddToPlaylist={handleBatchAddToPlaylist}
          onEnqueue={handleBatchEnqueue}
          onSaveOffline={handleBatchCacheOffline}
          onClearSelection={() => actions.selectionClear?.()}
        />

        {/* Single Scrollable Virtual Tracklist Body */}
        <div
          ref={scrollParentRef}
          className="flex-1 overflow-y-auto p-2 sm:p-3 relative overscroll-contain min-h-0"
        >
          {filteredAndSortedTracks.length === 0 ? (
            <div className="py-16 text-center text-slate-500 flex flex-col items-center justify-center">
              <Music className="h-10 w-10 text-slate-600 mb-2 opacity-60" />
              <p className="text-sm font-semibold text-slate-300">No tracks found</p>
              <p className="text-xs text-slate-500 mt-0.5">Try changing your search or album filter.</p>
            </div>
          ) : (
            <div
              style={{
                height: `${virtualizer.getTotalSize()}px`,
                width: '100%',
                position: 'relative',
              }}
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const track = filteredAndSortedTracks[virtualRow.index];
                if (!track) return null;
                const isCurrent = currentTrack?.id === track.id;
                const isTrackPlaying = isCurrent && isPlaying;

                return (
                  <VirtualArtistTrackRow
                    key={track.id}
                    track={track}
                    idx={virtualRow.index}
                    virtualRow={virtualRow}
                    measureElement={virtualizer.measureElement}
                    isCurrent={isCurrent}
                    isPlaying={isTrackPlaying}
                    orderedIds={filteredAndSortedTracks.map((t) => t.id)}
                    filteredTracks={filteredAndSortedTracks}
                    selectionScope={selectionScope}
                    actions={actions}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
