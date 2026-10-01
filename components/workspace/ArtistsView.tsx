'use client';

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import { getArtistsAggregate, ArtistAggregate } from '@/lib/store/libraryIndex';
import { generateProceduralCoverArt } from '@/lib/audio/tagParser';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
import { desktopBridge } from '@/lib/native/desktopBridge';
import { notify } from '@/lib/toast';
import { BatchSelectionDock } from '@/components/ui/BatchSelectionDock';
import { ArtistGridSkeleton, ArtistListSkeleton, SongListSkeleton } from '@/components/ui/GranularSkeleton';
import { useResponsiveColumns } from '@/lib/hooks/useResponsiveColumns';
import { uiTokens } from '@/lib/ui/tokens';
import {
  User,
  Users,
  Play,
  Pause,
  Shuffle,
  ListPlus,
  Radio,
  Download,
  Heart,
  Search,
  LayoutGrid,
  List,
  Sparkles,
  Disc,
  Clock,
  TrendingUp,
  FolderPlus,
  MoreVertical,
  Check,
  ChevronLeft,
  GripVertical,
  ArrowUpDown,
  X,
  FolderOpen,
  UploadCloud,
} from 'lucide-react';

function formatDurationSafe(durationSec: number | undefined | null): string {
  if (typeof durationSec !== 'number' || isNaN(durationSec) || durationSec <= 0 || !isFinite(durationSec)) {
    return '0:00';
  }
  const mins = Math.floor(durationSec / 60);
  const secs = Math.floor(durationSec % 60)
    .toString()
    .padStart(2, '0');
  return `${mins}:${secs}`;
}

function fisherYatesShuffle<T>(array: T[]): T[] {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isLocalDiskTrack(t: Track): boolean {
  return Boolean(
    t.isOfflineCached ||
    t.source === 'local' ||
    t.source === 'local_dir' ||
    Boolean(t.filePath) ||
    t.audioUrl?.startsWith('device://') ||
    t.audioUrl?.startsWith('asset://') ||
    t.audioUrl?.startsWith('local://')
  );
}

export function ArtistsView() {
  const [
    {
      tracks,
      currentTrack,
      isPlaying,
      cachedOfflineTrackIds,
      customization,
      selectedArtistName,
      artistViewState,
      isAiProcessing,
      isStorageLoaded,
    },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    customization: s.customization,
    selectedArtistName: s.selectedArtistName,
    artistViewState: s.artistViewState,
    isAiProcessing: s.isAiProcessing,
    isStorageLoaded: s.isStorageLoaded,
  }));

  const reduceMotion = Boolean(customization?.reduceMotion);

  // Prevent frame-drops during tab sliding/mounting animation transitions
  const [isTransitionPending, setIsTransitionPending] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsTransitionPending(false);
    }, 280);
    return () => clearTimeout(timer);
  }, []);

  // Synchronized state with playerStore's artistViewState
  const [searchFilter, setSearchFilter] = useState(artistViewState.searchQuery || '');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(artistViewState.viewMode || 'grid');
  const [sortBy, setSortBy] = useState<'trackCount' | 'name' | 'playCount' | 'recent'>(
    artistViewState.sortBy || 'trackCount'
  );
  const [selectedGenre, setSelectedGenre] = useState<string>(artistViewState.filterGenre || 'ALL');

  // Tracklist state within Artist Discography View
  const [trackSearch, setTrackSearch] = useState('');
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const [, setDraggedTrackId] = useState<string | null>(null);

  // Sync state changes back to global artistViewState for persistence across tab switches
  const updateViewState = useCallback(
    (partial: Partial<typeof artistViewState>) => {
      actions.setArtistViewState(partial);
    },
    [actions]
  );

  const handleSearchChange = (val: string) => {
    setSearchFilter(val);
    updateViewState({ searchQuery: val });
  };

  const handleViewModeChange = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    updateViewState({ viewMode: mode });
  };

  const handleSortChange = (sort: 'trackCount' | 'name' | 'playCount' | 'recent') => {
    setSortBy(sort);
    updateViewState({ sortBy: sort });
  };

  const handleGenreChange = (genre: string) => {
    setSelectedGenre(genre);
    updateViewState({ filterGenre: genre });
  };

  // Compute all artists aggregate
  const allArtists = useMemo(() => getArtistsAggregate(tracks), [tracks]);

  // Available unique genres
  const availableGenres = useMemo(() => {
    const genreSet = new Set<string>();
    for (const a of allArtists) {
      for (const g of a.genres) {
        if (g && g !== 'Other' && g !== 'Various') {
          genreSet.add(g);
        }
      }
    }
    return ['ALL', ...Array.from(genreSet).sort()];
  }, [allArtists]);

  // Aggregate metrics for directory banner
  const metrics = useMemo(() => {
    let totalPlays = 0;
    let totalDurationSec = 0;
    let topArtist: ArtistAggregate | null = null;
    let maxPlays = -1;

    for (const a of allArtists) {
      totalPlays += a.totalPlays;
      totalDurationSec += a.totalDurationSec;
      if (a.totalPlays > maxPlays) {
        maxPlays = a.totalPlays;
        topArtist = a;
      }
    }

    const hours = (totalDurationSec / 3600).toFixed(1);
    return {
      totalArtists: allArtists.length,
      topArtist: topArtist || (allArtists[0] ?? null),
      totalHours: hours,
      totalTracks: tracks.length,
    };
  }, [allArtists, tracks.length]);

  // Filter & sort all artists for directory view
  const filteredArtists = useMemo(() => {
    let list = [...allArtists];

    // Search query filter
    const q = searchFilter.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (a) =>
          a.artist.toLowerCase().includes(q) ||
          a.genres.some((g) => g.toLowerCase().includes(q)) ||
          a.albums.some((al) => al.toLowerCase().includes(q))
      );
    }

    // Genre filter
    if (selectedGenre !== 'ALL') {
      list = list.filter((a) =>
        a.genres.some((g) => g.toLowerCase() === selectedGenre.toLowerCase())
      );
    }

    // Safe Sorting without call stack overflow
    switch (sortBy) {
      case 'name':
        list.sort((a, b) => a.artist.localeCompare(b.artist));
        break;
      case 'trackCount':
        list.sort((a, b) => b.tracks.length - a.tracks.length);
        break;
      case 'playCount':
        list.sort((a, b) => b.totalPlays - a.totalPlays);
        break;
      case 'recent':
        list.sort((a, b) => {
          let maxDateA = 0;
          for (let i = 0; i < a.tracks.length; i++) {
            const added = a.tracks[i].addedAt;
            if (added) {
              const t = new Date(added).getTime();
              if (isFinite(t) && t > maxDateA) maxDateA = t;
            }
          }
          let maxDateB = 0;
          for (let i = 0; i < b.tracks.length; i++) {
            const added = b.tracks[i].addedAt;
            if (added) {
              const t = new Date(added).getTime();
              if (isFinite(t) && t > maxDateB) maxDateB = t;
            }
          }
          return maxDateB - maxDateA;
        });
        break;
    }

    return list;
  }, [allArtists, searchFilter, selectedGenre, sortBy]);

  // Virtual Scrolling Refs
  const artistGridParentRef = useRef<HTMLDivElement>(null);
  const artistListParentRef = useRef<HTMLDivElement>(null);
  const discographyTrackParentRef = useRef<HTMLDivElement>(null);

  // Responsive Grid Virtualizer Hook for Directory (renders only visible rows of cards for 120 FPS performance)
  const artistGridCols = useResponsiveColumns({ default: 2, sm: 3, md: 4, lg: 5, xl: 6 });
  const artistGridRows = useMemo(() => {
    const rows: ArtistAggregate[][] = [];
    for (let i = 0; i < filteredArtists.length; i += artistGridCols) {
      rows.push(filteredArtists.slice(i, i + artistGridCols));
    }
    return rows;
  }, [filteredArtists, artistGridCols]);

  const artistGridVirtualizer = useVirtualizer({
    count: artistGridRows.length,
    getScrollElement: () => artistGridParentRef.current,
    estimateSize: () => 240,
    overscan: 3,
  });

  const artistListVirtualizer = useVirtualizer({
    count: filteredArtists.length,
    getScrollElement: () => artistListParentRef.current,
    estimateSize: () => 64,
    overscan: 8,
  });

  // Current selected artist (if viewing an artist profile)
  const currentArtist = useMemo(() => {
    if (!selectedArtistName) return null;
    const cleanTarget = selectedArtistName.trim().toLowerCase();
    return allArtists.find((a) => a.artist.trim().toLowerCase() === cleanTarget) || null;
  }, [allArtists, selectedArtistName]);

  // Group artist tracks by Album for Discography Shelf (chronologically sorted with full release year extraction)
  const artistAlbums = useMemo(() => {
    if (!currentArtist) return [];
    const map = new Map<string, { albumName: string; coverArt: string; year?: number; tracks: Track[] }>();

    for (const t of currentArtist.tracks) {
      const albumKey = t.album ? t.album.trim() : 'Single Releases';
      let entry = map.get(albumKey);
      if (!entry) {
        entry = {
          albumName: albumKey,
          coverArt: t.coverArt || generateProceduralCoverArt(albumKey, t.artist || 'Album'),
          year: t.year ? Number(t.year) : undefined,
          tracks: [],
        };
        map.set(albumKey, entry);
      }
      entry.tracks.push(t);
      if (!entry.year && t.year) {
        entry.year = Number(t.year);
      }
    }

    const list = Array.from(map.values());
    // Chronological order: newest release first, then alphabetical
    list.sort((a, b) => {
      if (a.year && b.year && a.year !== b.year) {
        return b.year - a.year;
      }
      return a.albumName.localeCompare(b.albumName);
    });

    return list;
  }, [currentArtist]);

  // Top popular tracks for this artist (up to 5)
  const topArtistTracks = useMemo(() => {
    if (!currentArtist) return [];
    return [...currentArtist.tracks]
      .sort((a, b) => (b.playCount || 0) - (a.playCount || 0))
      .slice(0, 5);
  }, [currentArtist]);

  // Filtered tracks in Discography tracklist
  const filteredArtistTracks = useMemo(() => {
    if (!currentArtist) return [];
    const q = trackSearch.trim().toLowerCase();
    if (!q) return currentArtist.tracks;
    return currentArtist.tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.album && t.album.toLowerCase().includes(q)) ||
        (t.genre && t.genre.toLowerCase().includes(q))
    );
  }, [currentArtist, trackSearch]);

  const discographyVirtualizer = useVirtualizer({
    count: filteredArtistTracks.length,
    getScrollElement: () => discographyTrackParentRef.current,
    estimateSize: () => 52,
    overscan: 8,
  });

  // Check if all artist tracks are favorites
  const areAllFavorites = useMemo(() => {
    if (!currentArtist || currentArtist.tracks.length === 0) return false;
    return currentArtist.tracks.every((t) => t.isFavorite);
  }, [currentArtist]);

  // Check if all artist tracks are cached offline or present locally
  const areAllOffline = useMemo(() => {
    if (!currentArtist || currentArtist.tracks.length === 0) return false;
    return currentArtist.tracks.every((t) => isLocalDiskTrack(t) || cachedOfflineTrackIds.includes(t.id));
  }, [currentArtist, cachedOfflineTrackIds]);

  // -------------------------------------------------------------
  // Actions: Playback Triggers
  // -------------------------------------------------------------
  const handlePlayArtist = useCallback(
    (artist: ArtistAggregate, shuffle = false) => {
      if (artist.tracks.length === 0) return;
      const isThisArtistPlaying =
        isPlaying && currentTrack?.artist.trim().toLowerCase() === artist.artist.trim().toLowerCase();

      if (isThisArtistPlaying && !shuffle) {
        actions.togglePlayPause();
        return;
      }

      if (shuffle) {
        const shuffled = fisherYatesShuffle(artist.tracks);
        actions.playTrack(shuffled[0], shuffled);
        actions.setShuffle(true);
      } else {
        actions.playTrack(artist.tracks[0], artist.tracks);
        actions.setShuffle(false);
      }
      notify.success(
        shuffle ? `Shuffling ${artist.artist}` : `Playing ${artist.artist}`,
        `${artist.tracks.length} tracks queued`
      );
    },
    [actions, isPlaying, currentTrack]
  );

  const handlePlayAlbum = useCallback(
    (albumTracks: Track[], albumName: string) => {
      if (albumTracks.length === 0) return;
      actions.playTrack(albumTracks[0], albumTracks);
      notify.success(`Playing album`, albumName);
    },
    [actions]
  );

  const handleEnqueueArtist = useCallback(
    (artist: ArtistAggregate) => {
      if (artist.tracks.length === 0) return;
      actions.addToQueue(artist.tracks);
      notify.success(`Added ${artist.tracks.length} tracks to queue`, artist.artist);
    },
    [actions]
  );

  const handleToggleFavoriteAll = useCallback(async () => {
    if (!currentArtist || currentArtist.tracks.length === 0) return;
    const shouldFav = !areAllFavorites;
    const trackIds = currentArtist.tracks.map((t) => t.id);
    await actions.batchToggleFavorites(trackIds, shouldFav);
  }, [currentArtist, areAllFavorites, actions]);

  const handleCacheAllOffline = useCallback(async () => {
    if (!currentArtist) return;
    const remoteTracksToCache = currentArtist.tracks.filter(
      (t) => !isLocalDiskTrack(t) && !cachedOfflineTrackIds.includes(t.id)
    );
    if (remoteTracksToCache.length === 0) {
      notify.success('Offline Ready', 'All tracks are stored locally on your device');
      return;
    }
    notify.info(`Downloading discography...`, `Caching ${remoteTracksToCache.length} tracks to offline vault`);
    for (const t of remoteTracksToCache) {
      await actions.cacheTrackOffline(t.id);
    }
    notify.success(`Offline ready`, `All tracks from ${currentArtist.artist} cached`);
  }, [currentArtist, cachedOfflineTrackIds, actions]);

  const handleStartArtistRadio = useCallback(async () => {
    if (!currentArtist) return;
    try {
      await actions.generateArtistRadio(currentArtist.artist);
    } catch {
      // Error toast is handled inside the slice
    }
  }, [currentArtist, actions]);

  // Batch actions on selected tracks with proper identity checks
  const handleToggleSelectAll = useCallback(() => {
    const allFilteredSelected =
      filteredArtistTracks.length > 0 &&
      filteredArtistTracks.every((t) => selectedTrackIds.includes(t.id));

    if (allFilteredSelected) {
      setSelectedTrackIds((prev) => prev.filter((id) => !filteredArtistTracks.some((t) => t.id === id)));
    } else {
      setSelectedTrackIds((prev) => Array.from(new Set([...prev, ...filteredArtistTracks.map((t) => t.id)])));
    }
  }, [selectedTrackIds, filteredArtistTracks]);

  const handleToggleSelectTrack = useCallback((trackId: string) => {
    setSelectedTrackIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  }, []);

  const handleBatchEnqueue = useCallback(() => {
    const selectedTracks = tracks.filter((t) => selectedTrackIds.includes(t.id));
    if (selectedTracks.length === 0) return;
    actions.addToQueue(selectedTracks);
    notify.success(`Enqueued ${selectedTracks.length} tracks`);
    setSelectedTrackIds([]);
  }, [selectedTrackIds, tracks, actions]);

  const handleBatchAddToPlaylist = useCallback(() => {
    if (selectedTrackIds.length === 0) return;
    actions.openAddToPlaylistModal(selectedTrackIds);
    setSelectedTrackIds([]);
  }, [selectedTrackIds, actions]);

  const handleBatchCacheOffline = useCallback(() => {
    const selectedTracks = tracks.filter((t) => selectedTrackIds.includes(t.id));
    if (selectedTracks.length === 0) return;
    selectedTracks.forEach((t) => actions.cacheTrackOffline(t.id));
    notify.info(`Caching ${selectedTracks.length} selected tracks...`);
    setSelectedTrackIds([]);
  }, [selectedTrackIds, tracks, actions]);

  // Dedicated drag handle support (avoiding whole-row draggable to maintain smooth touch/wheel scrolling)
  const handleDragStart = (e: React.DragEvent, track: Track) => {
    setDraggedTrackId(track.id);
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', track.id);
    e.dataTransfer.setData('application/json', JSON.stringify(track));
  };

  const handleDragEnd = () => {
    setDraggedTrackId(null);
  };

  const handleOpenFolderPicker = async () => {
    try {
      const selected = await desktopBridge.pickFolder();
      if (selected) {
        notify.info('Importing folder...', selected);
        await actions.scanAndAddLocalFolder(selected);
      }
    } catch {
      document.getElementById('hidden-file-input')?.click();
    }
  };

  // Scroll to top when opening an artist or returning
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const scrollEl = document.getElementById('center-workspace-scroll');
      if (scrollEl) {
        scrollEl.scrollTop = 0;
      }
    }
  }, [selectedArtistName]);

  // =========================================================================
  // VIEW MODE 1: ALL ARTISTS DIRECTORY VIEW
  // =========================================================================
  if (!currentArtist) {
    return (
      <div className={`${uiTokens.spacing.sectionGap} pb-20 animate-in fade-in duration-200`}>
        {/* 1. Header & Hero Metrics Banner */}
        <section className={`relative overflow-hidden ${uiTokens.surfaces.hero}`}>
          {/* Subtle Ambient Radial Lighting */}
          <div className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-orange-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-rose-500/10 blur-3xl" />

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <div className={`flex items-center gap-2 ${uiTokens.typography.kicker}`}>
                <Users className="h-4 w-4" />
                <span>DISCOGRAPHY CATALOG</span>
              </div>
              <h1 className={uiTokens.typography.display}>
                Music Artists & Creators
              </h1>
              <p className={uiTokens.typography.displaySub}>
                Explore your complete library organized by performer. Jump into full discographies,
                browse album collections, or launch instant smart radio mixes.
              </p>
            </div>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4 shrink-0">
              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3 sm:p-4 text-center">
                <span className="block text-xl sm:text-2xl font-black text-white font-mono tabular-nums">
                  {metrics.totalArtists}
                </span>
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                  Artists
                </span>
              </div>
              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3 sm:p-4 text-center">
                <span className="block text-xl sm:text-2xl font-black text-orange-400 font-mono tabular-nums">
                  {metrics.totalTracks}
                </span>
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                  Tracks
                </span>
              </div>
              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3 sm:p-4 text-center">
                <span className="block text-xl sm:text-2xl font-black text-rose-400 font-mono tabular-nums">
                  {metrics.totalHours}h
                </span>
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                  Runtime
                </span>
              </div>
              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3 sm:p-4 text-center">
                <span className="block text-xs sm:text-sm font-bold text-white truncate max-w-[90px] mx-auto">
                  {metrics.topArtist ? metrics.topArtist.artist : '—'}
                </span>
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                  Top Artist
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Interactive Control Bar (Search, Genre Chips, Sort & View Mode) */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search artists, genres, or albums..."
                value={searchFilter}
                onChange={(e) => handleSearchChange(e.target.value)}
                className="w-full rounded-2xl border border-slate-800 bg-slate-900/80 pl-10 pr-9 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-orange-500/60 focus:outline-none focus:ring-1 focus:ring-orange-500/30 transition-all"
              />
              {searchFilter && (
                <button
                  type="button"
                  onClick={() => handleSearchChange('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                  title="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Sort Selector & View Mode Switcher */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs text-slate-300">
                <ArrowUpDown className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                <select
                  value={sortBy}
                  onChange={(e) => handleSortChange(e.target.value as any)}
                  className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
                >
                  <option value="trackCount" className="bg-slate-900">Most Tracks</option>
                  <option value="playCount" className="bg-slate-900">Most Played</option>
                  <option value="name" className="bg-slate-900">Alphabetical (A-Z)</option>
                  <option value="recent" className="bg-slate-900">Recently Added</option>
                </select>
              </div>

              <div className="flex items-center rounded-2xl border border-slate-800 bg-slate-900/80 p-1">
                <button
                  type="button"
                  onClick={() => handleViewModeChange('grid')}
                  className={`rounded-xl p-1.5 transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-orange-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Grid view"
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleViewModeChange('list')}
                  className={`rounded-xl p-1.5 transition-colors ${
                    viewMode === 'list'
                      ? 'bg-orange-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="List view"
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Genre Filter Pills */}
          {availableGenres.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-spotify">
              {availableGenres.map((genre) => {
                const isSelected = selectedGenre === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => handleGenreChange(genre)}
                    className={`whitespace-nowrap rounded-xl px-3 py-1 text-xs font-semibold transition-all ${
                      isSelected
                        ? 'bg-orange-500 text-slate-950 font-bold shadow-md shadow-orange-500/20'
                        : 'bg-slate-900/60 border border-slate-800/80 text-slate-400 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {genre}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Artists Catalog Grid / List */}
        {isTransitionPending || (tracks.length === 0 && isAiProcessing) ? (
          viewMode === 'grid' ? (
            <ArtistGridSkeleton count={12} />
          ) : (
            <ArtistListSkeleton count={8} />
          )
        ) : tracks.length === 0 ? (
          /* Empty Library Onboarding State */
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-800 bg-slate-900/30 py-16 px-6 text-center space-y-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-orange-500/10 border border-orange-500/20 text-orange-400 shadow-xl">
              <Users className="h-8 w-8" />
            </div>
            <div className="space-y-1.5 max-w-md">
              <h3 className="text-lg font-extrabold text-white">No Music in Your Library Yet</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Scan your local music folder or import audio tracks to automatically index your artists, albums, and discographies.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleOpenFolderPicker}
                className="flex items-center gap-2 rounded-2xl bg-orange-500 hover:bg-orange-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition-all shadow-lg shadow-orange-500/20 active:scale-95"
              >
                <FolderOpen className="h-4 w-4" />
                <span>Scan Music Folder</span>
              </button>
              <button
                type="button"
                onClick={() => document.getElementById('hidden-file-input')?.click()}
                className="flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-white transition-all active:scale-95"
              >
                <UploadCloud className="h-4 w-4 text-orange-400" />
                <span>Import Audio Files</span>
              </button>
            </div>
          </div>
        ) : filteredArtists.length === 0 ? (
          /* Filter Mismatch Empty State */
          <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-800/80 bg-slate-900/40 py-16 text-center space-y-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-800 text-slate-500">
              <User className="h-7 w-7" />
            </div>
            <p className="text-base font-bold text-white">No artists match your criteria</p>
            <p className="text-xs text-slate-400 max-w-sm">
              Try clearing your search query, selecting another genre, or resetting the alphabetical jump filter.
            </p>
            <button
              type="button"
              onClick={() => {
                handleSearchChange('');
                handleGenreChange('ALL');
              }}
              className="mt-2 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-orange-400 transition-colors shadow-md shadow-orange-500/20"
            >
              Reset All Filters
            </button>
          </div>
        ) : !isTransitionPending && isStorageLoaded && viewMode === 'grid' ? (
          /* Virtualized Grid View Mode */
          <div
            ref={artistGridParentRef}
            className="max-h-[calc(100vh-290px)] overflow-y-auto relative overscroll-contain pb-24"
          >
            <div
              style={{
                height: `${artistGridVirtualizer.getTotalSize()}px`,
                width: '100%',
                position: 'relative',
              }}
            >
              {artistGridVirtualizer.getVirtualItems().map((virtualRow) => {
                const rowArtists = artistGridRows[virtualRow.index];
                if (!rowArtists) return null;

                return (
                  <div
                    key={virtualRow.index}
                    ref={artistGridVirtualizer.measureElement}
                    data-index={virtualRow.index}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4 pb-3.5 sm:pb-4"
                  >
                    {rowArtists.map((artist) => {
                      const isThisArtistPlaying =
                        isPlaying && currentTrack?.artist.trim().toLowerCase() === artist.artist.trim().toLowerCase();

                      const fallbackArt = artist.coverArt || generateProceduralCoverArt(artist.artist, 'Artist');

                      return (
                        <div
                          key={artist.artist}
                          onClick={() => actions.openArtist(artist.artist)}
                          className="group relative flex flex-col items-center text-center rounded-3xl border border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 p-3.5 sm:p-4 transition-all duration-200 cursor-pointer hover:border-orange-500/40 hover:shadow-xl shadow-slate-950/40 min-w-0"
                        >
                          {/* Circular Avatar with Vinyl Groove Ring */}
                          <div className="relative mb-3 h-24 w-24 sm:h-32 sm:w-32 shrink-0">
                            {/* Vinyl Outer Ring Styling */}
                            <div className="absolute inset-0 rounded-full border-2 border-slate-800/80 group-hover:border-orange-500/50 transition-colors" />
                            <div className="absolute inset-1 rounded-full border border-slate-800/40" />

                            <div className="relative h-full w-full overflow-hidden rounded-full bg-slate-950 shadow-md">
                              <img
                                src={fallbackArt}
                                alt={artist.artist}
                                onError={(e) => {
                                  const target = e.currentTarget;
                                  target.onerror = null;
                                  target.src = generateProceduralCoverArt(artist.artist, 'Artist');
                                }}
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-108"
                                loading="lazy"
                              />

                              {/* Play Button Overlay on Hover / Active */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isThisArtistPlaying) {
                                    actions.togglePlayPause();
                                  } else {
                                    handlePlayArtist(artist);
                                  }
                                }}
                                className={`absolute inset-0 flex items-center justify-center bg-black/40 transition-opacity ${
                                  isThisArtistPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                                }`}
                                title={isThisArtistPlaying ? `Pause ${artist.artist}` : `Play songs by ${artist.artist}`}
                                aria-label={isThisArtistPlaying ? `Pause ${artist.artist}` : `Play songs by ${artist.artist}`}
                              >
                                <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-orange-500 text-slate-950 shadow-lg hover:bg-orange-400 active:scale-95 transition-transform">
                                  {isThisArtistPlaying ? (
                                    <Pause className="h-5 w-5 fill-current" />
                                  ) : (
                                    <Play className="h-5 w-5 fill-current ml-0.5" />
                                  )}
                                </div>
                              </button>
                            </div>

                            {/* Playing pulse indicator */}
                            {isThisArtistPlaying && (
                              <span className="absolute bottom-1 right-1 flex h-3.5 w-3.5 items-center justify-center">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-75" />
                                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-orange-500" />
                              </span>
                            )}
                          </div>

                          {/* Artist Details */}
                          <h3 className="w-full truncate text-xs sm:text-sm font-bold text-white group-hover:text-orange-400 transition-colors">
                            {artist.artist}
                          </h3>

                          {/* Clean unboxed metadata with dot separators */}
                          <div className="mt-1 flex items-center justify-center gap-1.5 text-[11px] sm:text-xs text-slate-400">
                            <span className="tabular-nums">{artist.tracks.length} {artist.tracks.length === 1 ? 'song' : 'songs'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{artist.albumCount} {artist.albumCount === 1 ? 'album' : 'albums'}</span>
                          </div>

                          {artist.dominantGenre && artist.dominantGenre !== 'Other' && (
                            <span className="mt-1 text-[10px] sm:text-[11px] text-slate-500 truncate max-w-full">
                              {artist.dominantGenre}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        ) : !isTransitionPending && isStorageLoaded ? (
          /* Virtualized List View Mode */
          <div
            ref={artistListParentRef}
            className="max-h-[calc(100vh-290px)] overflow-y-auto space-y-1.5 rounded-3xl border border-slate-800/80 bg-slate-900/60 p-2 sm:p-3 relative overscroll-contain pb-24"
          >
            <div
              style={{
                height: `${artistListVirtualizer.getTotalSize()}px`,
                width: '100%',
                position: 'relative',
              }}
            >
              {artistListVirtualizer.getVirtualItems().map((virtualRow) => {
                const artist = filteredArtists[virtualRow.index];
                if (!artist) return null;
                const index = virtualRow.index;
                const isThisArtistPlaying =
                  isPlaying && currentTrack?.artist.trim().toLowerCase() === artist.artist.trim().toLowerCase();

                const fallbackArt = artist.coverArt || generateProceduralCoverArt(artist.artist, 'Artist');

                return (
                  <div
                    key={artist.artist}
                    ref={artistListVirtualizer.measureElement}
                    data-index={virtualRow.index}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    onClick={() => actions.openArtist(artist.artist)}
                    className="group flex items-center justify-between gap-3 rounded-2xl p-2.5 sm:px-4 hover:bg-slate-800/60 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-5 text-center text-xs font-mono tabular-nums text-slate-500">
                        {index + 1}
                      </span>

                      {/* Circular Avatar */}
                      <div className="relative h-11 w-11 sm:h-12 sm:w-12 shrink-0 overflow-hidden rounded-full bg-slate-950 border border-slate-800">
                        <img
                          src={fallbackArt}
                          alt={artist.artist}
                          onError={(e) => {
                            const target = e.currentTarget;
                            target.onerror = null;
                            target.src = generateProceduralCoverArt(artist.artist, 'Artist');
                          }}
                          className="h-full w-full object-cover"
                        />
                        {isThisArtistPlaying && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                            <span className="h-2.5 w-2.5 rounded-full bg-orange-400 animate-ping" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate group-hover:text-orange-400 transition-colors">
                          {artist.artist}
                        </p>
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                          <span className="tabular-nums">{artist.tracks.length} tracks</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{artist.albumCount} releases</span>
                          {artist.dominantGenre && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-500 truncate max-w-[120px]">{artist.dominantGenre}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      <span className="text-xs font-mono text-slate-400 hidden sm:inline tabular-nums">
                        {artist.totalPlays} plays
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isThisArtistPlaying) {
                            actions.togglePlayPause();
                          } else {
                            handlePlayArtist(artist);
                          }
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 group-hover:bg-orange-500 text-slate-300 group-hover:text-slate-950 transition-colors shadow-sm"
                        title={isThisArtistPlaying ? `Pause ${artist.artist}` : `Play ${artist.artist}`}
                      >
                        {isThisArtistPlaying ? (
                          <Pause className="h-3.5 w-3.5 fill-current" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  // =========================================================================
  // VIEW MODE 2: SINGLE ARTIST PROFILE & DISCOGRAPHY VIEW
  // =========================================================================
  const isSelectedArtistCurrentlyPlaying =
    isPlaying && currentTrack?.artist.trim().toLowerCase() === currentArtist.artist.trim().toLowerCase();

  const currentArtistArt = currentArtist.coverArt || generateProceduralCoverArt(currentArtist.artist, 'Artist');

  return (
    <div className="space-y-7 pb-24 animate-in fade-in duration-200">
      {/* 1. Atmospheric Hero Header */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-800/90 bg-slate-900/95 p-5 sm:p-8 md:p-10 shadow-2xl">
        {/* Dynamic Art Backdrop Glow */}
        <div
          className="pointer-events-none absolute inset-0 opacity-20 bg-cover bg-center blur-2xl scale-125"
          style={{ backgroundImage: `url(${currentArtistArt})` }}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/70 to-transparent" />

        <div className="relative z-10 space-y-6">
          {/* Breadcrumb Back Button */}
          <div>
            <button
              type="button"
              onClick={() => actions.clearSelectedArtist()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white transition-colors border border-slate-700/60 shadow-sm"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back to All Artists</span>
            </button>
          </div>

          {/* Artist Bio & Visual Lockup */}
          <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 sm:gap-8 text-center sm:text-left">
            {/* Glowing Circular Avatar */}
            <div className="relative h-28 w-28 sm:h-36 sm:w-36 md:h-40 md:w-40 shrink-0 overflow-hidden rounded-full bg-slate-950 border-4 border-slate-800/90 shadow-2xl ring-4 ring-orange-500/20">
              <img
                src={currentArtistArt}
                alt={currentArtist.artist}
                onError={(e) => {
                  const target = e.currentTarget;
                  target.onerror = null;
                  target.src = generateProceduralCoverArt(currentArtist.artist, 'Artist');
                }}
                className="h-full w-full object-cover"
              />
            </div>

            {/* Title & Metadata */}
            <div className="space-y-2 min-w-0 flex-1">
              <div className="flex items-center justify-center sm:justify-start gap-2 text-xs font-semibold text-orange-400">
                <Sparkles className="h-3.5 w-3.5" />
                <span>VERIFIED ARTIST PROFILE</span>
              </div>

              <h1 className="text-2xl sm:text-4xl md:text-5xl font-black text-white tracking-tight truncate max-w-full">
                {currentArtist.artist}
              </h1>

              {/* Clean unboxed metadata with separators */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs sm:text-sm text-slate-300">
                <span className="tabular-nums">{currentArtist.tracks.length} Songs</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{currentArtist.albumCount} Albums</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{currentArtist.formattedDuration}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{currentArtist.totalPlays} Plays</span>
                {currentArtist.dominantGenre && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-orange-400 font-semibold">{currentArtist.dominantGenre}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Comprehensive Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 pt-3 border-t border-slate-800/80">
            {/* Play / Pause All */}
            <button
              type="button"
              onClick={() => {
                if (isSelectedArtistCurrentlyPlaying) {
                  actions.togglePlayPause();
                } else {
                  handlePlayArtist(currentArtist, false);
                }
              }}
              className="flex items-center gap-2 rounded-2xl bg-orange-500 hover:bg-orange-400 px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition-all shadow-md shadow-orange-500/20 active:scale-95"
            >
              {isSelectedArtistCurrentlyPlaying ? (
                <>
                  <Pause className="h-4 w-4 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                  <span>Play All</span>
                </>
              )}
            </button>

            {/* Shuffle Play */}
            <button
              type="button"
              onClick={() => handlePlayArtist(currentArtist, true)}
              className="flex items-center gap-2 rounded-2xl bg-slate-800 hover:bg-slate-700 px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-white transition-all border border-slate-700/80 active:scale-95"
            >
              <Shuffle className="h-4 w-4 text-orange-400" />
              <span>Shuffle</span>
            </button>

            {/* Artist Radio */}
            <button
              type="button"
              onClick={handleStartArtistRadio}
              className="flex items-center gap-2 rounded-2xl bg-slate-800 hover:bg-slate-700 px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-amber-300 transition-all border border-slate-700/80 active:scale-95"
              title={`Create dynamic artist radio for ${currentArtist.artist}`}
            >
              <Radio className="h-4 w-4 text-amber-400" />
              <span>Artist Radio</span>
            </button>

            {/* Add All to Queue */}
            <button
              type="button"
              onClick={() => handleEnqueueArtist(currentArtist)}
              className="flex items-center gap-2 rounded-2xl bg-slate-800 hover:bg-slate-700 px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-white transition-all border border-slate-700/80 active:scale-95"
            >
              <ListPlus className="h-4 w-4 text-slate-400" />
              <span>Add to Queue</span>
            </button>

            {/* Favorite All */}
            <button
              type="button"
              onClick={handleToggleFavoriteAll}
              className={`flex items-center gap-2 rounded-2xl px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold transition-all border active:scale-95 ${
                areAllFavorites
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
                  : 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700/80'
              }`}
            >
              <Heart className={`h-4 w-4 ${areAllFavorites ? 'fill-rose-500 text-rose-500' : 'text-slate-400'}`} />
              <span>{areAllFavorites ? 'Favorited' : 'Favorite All'}</span>
            </button>

            {/* Download All / Offline */}
            <button
              type="button"
              onClick={handleCacheAllOffline}
              className={`flex items-center gap-2 rounded-2xl px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold transition-all border active:scale-95 ${
                areAllOffline
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                  : 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700/80'
              }`}
            >
              <Download className={`h-4 w-4 ${areAllOffline ? 'text-emerald-400' : 'text-slate-400'}`} />
              <span>{areAllOffline ? 'Saved Offline' : 'Save Offline'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Top Popular Tracks Leaderboard */}
      {topArtistTracks.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4.5 w-4.5 text-orange-400" />
              <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                Popular Tracks
              </h2>
            </div>
            <span className="text-xs text-slate-500">Ranked by plays</span>
          </div>

          <div className="space-y-1.5 rounded-3xl border border-slate-800/80 bg-slate-900/60 p-2.5 sm:p-4">
            {topArtistTracks.map((track, idx) => {
              const isCurrent = currentTrack?.id === track.id;
              const isTrackPlaying = isCurrent && isPlaying;

              let rankBadge = 'text-slate-500';
              if (idx === 0) rankBadge = 'text-amber-400 font-extrabold';
              else if (idx === 1) rankBadge = 'text-slate-300 font-bold';
              else if (idx === 2) rankBadge = 'text-amber-600 font-bold';

              const trackArt = track.coverArt || generateProceduralCoverArt(track.album || track.title, track.artist);

              return (
                <div
                  key={track.id}
                  onClick={() => {
                    if (isCurrent) {
                      actions.togglePlayPause();
                    } else {
                      actions.playTrack(track, currentArtist.tracks);
                    }
                  }}
                  className={`group flex items-center justify-between gap-3 rounded-2xl p-2 sm:px-3.5 transition-all cursor-pointer ${
                    isCurrent
                      ? 'bg-orange-500/15 border border-orange-500/30'
                      : 'hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`w-5 text-center text-xs font-mono tabular-nums ${rankBadge}`}>
                      {idx + 1}
                    </span>

                    <div className="relative h-9 w-9 sm:h-10 sm:w-10 shrink-0 overflow-hidden rounded-xl bg-slate-950 border border-white/10">
                      <img
                        src={trackArt}
                        alt={track.title}
                        onError={(e) => {
                          const target = e.currentTarget;
                          target.onerror = null;
                          target.src = generateProceduralCoverArt(track.album || track.title, track.artist);
                        }}
                        className="h-full w-full object-cover"
                      />
                      {isTrackPlaying && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                          <span className="h-2 w-2 rounded-full bg-orange-400 animate-ping" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className={`text-xs sm:text-sm font-bold truncate ${isCurrent ? 'text-orange-400' : 'text-white'}`}>
                        {track.title}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {track.album || 'Single Release'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    <span className="text-xs font-mono text-slate-400 tabular-nums hidden sm:inline">
                      {track.playCount || 0} plays
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        actions.toggleFavorite(track.id);
                      }}
                      className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                      title="Toggle favorite"
                    >
                      <Heart className={`h-4 w-4 ${track.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => openContextMenuGlobal(e, { type: 'track', track })}
                      className="p-1.5 text-slate-500 hover:text-white transition-colors"
                      title="More options"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Discography Albums / Releases Shelf */}
      {artistAlbums.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Disc className="h-4.5 w-4.5 text-orange-400" />
              <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                Albums & Releases
              </h2>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">{artistAlbums.length} collections</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-3.5">
            {artistAlbums.map((album) => {
              const albumArt = album.coverArt || generateProceduralCoverArt(album.albumName, currentArtist.artist);
              return (
                <div
                  key={album.albumName}
                  onClick={() => handlePlayAlbum(album.tracks, album.albumName)}
                  className="group relative flex flex-col rounded-2xl border border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 p-3 transition-all cursor-pointer hover:border-orange-500/40 hover:shadow-lg min-w-0"
                >
                  <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-sm mb-2.5">
                    <img
                      src={albumArt}
                      alt={album.albumName}
                      onError={(e) => {
                        const target = e.currentTarget;
                        target.onerror = null;
                        target.src = generateProceduralCoverArt(album.albumName, currentArtist.artist);
                      }}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-500 text-slate-950 shadow-md">
                        <Play className="h-4 w-4 fill-current ml-0.5" />
                      </div>
                    </div>
                  </div>
                  <h4 className="text-xs font-bold text-white truncate group-hover:text-orange-400 transition-colors">
                    {album.albumName}
                  </h4>
                  <p className="text-[11px] text-slate-400 truncate">
                    <span className="tabular-nums">{album.tracks.length}</span> {album.tracks.length === 1 ? 'track' : 'tracks'}
                    {album.year ? ` • ${album.year}` : ''}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Complete Interactive Tracklist */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
              All Tracks by {currentArtist.artist}
            </h2>
            <p className="text-xs text-slate-400">
              Select tracks to add to playlists, cache offline, or queue
            </p>
          </div>

          {/* Track Search Box */}
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Filter songs..."
              value={trackSearch}
              onChange={(e) => setTrackSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-900/80 pl-8 pr-7 py-1.5 text-xs text-white placeholder-slate-500 focus:border-orange-500/60 focus:outline-none"
            />
            {trackSearch && (
              <button
                type="button"
                onClick={() => setTrackSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Batch Action Dock if tracks are selected */}
        <BatchSelectionDock
          selectedCount={selectedTrackIds.length}
          totalCount={filteredArtistTracks.length}
          isAllSelected={filteredArtistTracks.length > 0 && selectedTrackIds.length === filteredArtistTracks.length}
          onToggleSelectAll={handleToggleSelectAll}
          onAddToPlaylist={handleBatchAddToPlaylist}
          onEnqueue={handleBatchEnqueue}
          onSaveOffline={handleBatchCacheOffline}
          onClearSelection={() => setSelectedTrackIds([])}
        />

        {/* Tracks Table / List */}
        <div className="rounded-3xl border border-slate-800/80 bg-slate-900/60 overflow-hidden shadow-xl">
          {/* Table Header */}
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={
                  filteredArtistTracks.length > 0 &&
                  filteredArtistTracks.every((t) => selectedTrackIds.includes(t.id))
                }
                onChange={handleToggleSelectAll}
                className="rounded border-slate-700 text-orange-500 focus:ring-0 cursor-pointer"
                title="Select all"
              />
              <span className="w-5 text-center">#</span>
              <span>Title</span>
            </div>
            <div className="flex items-center gap-6 sm:gap-8">
              <span className="hidden md:inline">Album</span>
              <span className="hidden sm:inline">Plays</span>
              <Clock className="h-3.5 w-3.5" />
              <span className="w-6" />
            </div>
          </div>

          {/* Track Rows */}
          {filteredArtistTracks.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              <p className="text-sm font-semibold">No tracks match &quot;{trackSearch}&quot;</p>
              <button
                type="button"
                onClick={() => setTrackSearch('')}
                className="mt-2 text-xs font-bold text-orange-400 hover:underline"
              >
                Clear filter
              </button>
            </div>
          ) : (
            <div
              ref={discographyTrackParentRef}
              className="max-h-[calc(100vh-360px)] overflow-y-auto divide-y divide-slate-800/50 relative overscroll-contain"
            >
              <div
                style={{
                  height: `${discographyVirtualizer.getTotalSize()}px`,
                  width: '100%',
                  position: 'relative',
                }}
              >
                {discographyVirtualizer.getVirtualItems().map((virtualRow) => {
                  const track = filteredArtistTracks[virtualRow.index];
                  if (!track) return null;
                  const idx = virtualRow.index;
                  const isCurrent = currentTrack?.id === track.id;
                  const isTrackPlaying = isCurrent && isPlaying;
                  const isSelected = selectedTrackIds.includes(track.id);

                  return (
                    <div
                      key={track.id}
                      ref={discographyVirtualizer.measureElement}
                      data-index={virtualRow.index}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translateY(${virtualRow.start}px)`,
                      }}
                      onClick={() => {
                        if (isCurrent) {
                          actions.togglePlayPause();
                        } else {
                          actions.playTrack(track, filteredArtistTracks);
                        }
                      }}
                      className={`group flex items-center justify-between px-3.5 sm:px-4 py-2.5 transition-colors cursor-pointer select-none ${
                        isCurrent
                          ? 'bg-orange-500/10 text-orange-400'
                          : isSelected
                          ? 'bg-orange-500/5'
                          : 'hover:bg-slate-800/60 text-slate-200'
                      }`}
                    >
                      {/* Left: Drag Handle, Checkbox, Index & Title */}
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                        {/* Dedicated Drag Handle (Prevents touch scrolling lockups on mobile/Wayland) */}
                        <div
                          draggable
                          onDragStart={(e) => handleDragStart(e, track)}
                          onDragEnd={handleDragEnd}
                          className="cursor-grab active:cursor-grabbing text-slate-600 group-hover:text-slate-400 shrink-0 p-0.5"
                          title="Drag track to queue"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <GripVertical className="h-3.5 w-3.5" />
                        </div>

                        {/* Select Checkbox */}
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            e.stopPropagation();
                            handleToggleSelectTrack(track.id);
                          }}
                          className="rounded border-slate-700 text-orange-500 focus:ring-0 cursor-pointer shrink-0"
                        />

                        {/* Number or Play/Pause Trigger */}
                        <div className="relative flex h-6 w-6 items-center justify-center shrink-0">
                          {isTrackPlaying ? (
                            <Pause className="h-3.5 w-3.5 fill-current text-orange-400" />
                          ) : (
                            <>
                              <span className={`text-xs font-mono tabular-nums group-hover:hidden ${isCurrent ? 'text-orange-400 font-bold' : 'text-slate-500'}`}>
                                {idx + 1}
                              </span>
                              <Play className="hidden group-hover:block h-3.5 w-3.5 fill-current text-orange-400 ml-0.5" />
                            </>
                          )}
                        </div>

                        {/* Title & Badge */}
                        <div className="min-w-0 pr-2 sm:pr-4 flex-1">
                          <div className="flex items-center gap-2">
                            <p className={`text-xs sm:text-sm font-semibold truncate ${isCurrent ? 'text-orange-400 font-bold' : 'group-hover:text-white'}`}>
                              {track.title}
                            </p>
                            {track.format && (
                              <span className="hidden sm:inline rounded bg-slate-800 px-1.5 py-0.2 text-[9px] font-mono text-slate-400 uppercase">
                                {track.format}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Album, Plays, Duration & Options */}
                      <div className="flex items-center gap-4 sm:gap-6 shrink-0 text-xs text-slate-400">
                        <span className="hidden md:inline truncate max-w-[140px] text-slate-400">
                          {track.album || 'Single'}
                        </span>

                        <span className="hidden sm:inline font-mono tabular-nums text-slate-500">
                          {track.playCount || 0}
                        </span>

                        <span className="font-mono tabular-nums text-slate-400">
                          {formatDurationSafe(track.duration)}
                        </span>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            actions.toggleFavorite(track.id);
                          }}
                          className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                          title="Favorite"
                        >
                          <Heart className={`h-3.5 w-3.5 ${track.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => openContextMenuGlobal(e, { type: 'track', track })}
                          className="p-1 text-slate-500 hover:text-white transition-colors"
                          title="More options"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
