'use client';

/*
 * Render the Artist Tracks Sheet interface in the artist pages area.
 * Show this component’s content and handle its user actions.
 * Used by its parent screen; imports `types/audio.ts`, `lib/store/libraryIndex.ts`.
 */

import React, { useState, useMemo, useRef, useCallback } from 'react';
import { Track } from '@/types/audio';
import { ArtistAggregate } from '@/lib/store/libraryIndex';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Sheet, ArtworkImage, BatchSelectionDock, Button, SearchInput, SegmentedControl } from '@/components/ui';
import { TrackRow } from '@/components/ui/track/TrackRow';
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

  const selectedTracks = useMemo(
    () => filteredAndSortedTracks.filter((t) => selectedTrackIds.includes(t.id)),
    [filteredAndSortedTracks, selectedTrackIds]
  );

  const isAllSelectedFavorites = useMemo(
    () => selectedTracks.length > 0 && selectedTracks.every((t) => Boolean(t.isFavorite)),
    [selectedTracks]
  );

  const handleBatchPlay = useCallback(() => {
    if (selectedTracks.length === 0) return;
    actions.playTrack?.(selectedTracks[0], selectedTracks, 0);
    notify.success(`Playing ${selectedTracks.length} selected track${selectedTracks.length > 1 ? 's' : ''}`);
    actions.selectionClear?.();
  }, [selectedTracks, actions]);

  const handleBatchPlayNext = useCallback(() => {
    if (selectedTracks.length === 0) return;
    for (let i = selectedTracks.length - 1; i >= 0; i--) {
      actions.playNext?.(selectedTracks[i]);
    }
    notify.success('Playing Next', `${selectedTracks.length} track${selectedTracks.length > 1 ? 's' : ''} queued next`);
    actions.selectionClear?.();
  }, [selectedTracks, actions]);

  const handleBatchAddToPlaylist = useCallback(() => {
    if (selectedTrackIds.length === 0) return;
    actions.openAddToPlaylistModal?.(selectedTrackIds);
  }, [selectedTrackIds, actions]);

  const handleBatchRemoveFromPlaylist = useCallback(() => {
    if (selectedTrackIds.length === 0) return;
    actions.openRemoveFromPlaylistsModal?.(selectedTrackIds);
  }, [selectedTrackIds, actions]);

  const handleBatchToggleFavorite = useCallback(async () => {
    if (selectedTrackIds.length === 0) return;
    await actions.batchToggleFavorites?.(selectedTrackIds, !isAllSelectedFavorites);
    actions.selectionClear?.();
  }, [selectedTrackIds, isAllSelectedFavorites, actions]);

  const handleBatchTag = useCallback(() => {
    if (selectedTrackIds.length === 0) return;
    actions.setSelectedTaggingTracks?.(selectedTrackIds);
    actions.setActiveTab?.('tagging');
    actions.selectionClear?.();
    onClose();
  }, [selectedTrackIds, actions, onClose]);

  const handleBatchEnqueue = useCallback(() => {
    if (selectedTracks.length === 0) return;
    actions.addToQueue?.(selectedTracks);
    notify.success('Added to Queue', `${selectedTracks.length} tracks added to queue`);
    actions.selectionClear?.();
  }, [selectedTracks, actions]);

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
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={handlePlayAll}
              disabled={filteredAndSortedTracks.length === 0}
              leftIcon={<Play className="w-4 h-4 fill-current" />}
              className="flex-1 sm:flex-none"
            >
              Play All
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={handleShuffleAll}
              disabled={filteredAndSortedTracks.length === 0}
              leftIcon={<Shuffle className="w-4 h-4" />}
              className="flex-1 sm:flex-none"
            >
              Shuffle
            </Button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 px-4 py-3 border-b border-slate-800/80 bg-slate-950/40 shrink-0">
          {/* Search Box */}
          <div className="relative flex-1 min-w-0">
            <SearchInput
              placeholder={`Filter ${artist.tracks.length} songs...`}
              value={query}
              onChange={(valOrEvent) => setQuery(typeof valOrEvent === 'string' ? valOrEvent : valOrEvent.target.value)}
              onClear={() => setQuery('')}
              aria-label={`Filter ${artist.artist} tracks`}
            />
          </div>

          {/* Sort Selector */}
          <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto">
            <span className="text-2xs text-slate-400 font-bold uppercase hidden sm:inline">Sort:</span>
            <SegmentedControl
              size="sm"
              aria-label="Sort artist tracks"
              value={sortBy}
              onChange={(val) => setSortBy(val)}
              options={[
                { value: 'plays', label: 'Popular', icon: <Flame className="w-3 h-3" /> },
                { value: 'title', label: 'Title', icon: <ArrowUpDown className="w-3 h-3" /> },
                { value: 'album', label: 'Album', icon: <Disc className="w-3 h-3" /> },
                { value: 'duration', label: 'Duration', icon: <Clock className="w-3 h-3" /> },
              ]}
            />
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
                className={`focus-ring hit-44 px-3 py-1 rounded-lg text-2xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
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

        {/* Selection Dock (rendered inline inside Sheet above footer edge) */}
        <BatchSelectionDock
          portal={false}
          placement="inline"
          selectedCount={selectedTrackIds.length}
          totalCount={filteredAndSortedTracks.length}
          isAllSelected={
            filteredAndSortedTracks.length > 0 &&
            selectedTrackIds.length === filteredAndSortedTracks.length
          }
          onToggleSelectAll={handleToggleSelectAll}
          onPlay={handleBatchPlay}
          onPlayNext={handleBatchPlayNext}
          onAddToPlaylist={handleBatchAddToPlaylist}
          onRemoveFromPlaylist={handleBatchRemoveFromPlaylist}
          onToggleFavorite={handleBatchToggleFavorite}
          isAllFavorited={isAllSelectedFavorites}
          onTag={handleBatchTag}
          onEnqueue={handleBatchEnqueue}
          onClearSelection={() => actions.selectionClear?.()}
        />
      </div>
    </Sheet>
  );
}
