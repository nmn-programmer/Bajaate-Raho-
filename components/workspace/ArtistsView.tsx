'use client';

import React, { useState, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import { getArtistsAggregate, ArtistAggregate } from '@/lib/store/libraryIndex';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
import { notify } from '@/lib/toast';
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
  SlidersHorizontal,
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
  Music,
  ArrowUpDown,
  Filter,
  X,
  Share2,
} from 'lucide-react';

const ALPHABET_NAV = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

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
  }));

  const reduceMotion = Boolean(customization?.reduceMotion);

  // Local state
  const [searchFilter, setSearchFilter] = useState(artistViewState.searchQuery || '');
  const [activeLetter, setActiveLetter] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(artistViewState.viewMode || 'grid');
  const [sortBy, setSortBy] = useState<'trackCount' | 'name' | 'playCount' | 'recent'>(
    artistViewState.sortBy || 'trackCount'
  );
  const [selectedGenre, setSelectedGenre] = useState<string>(artistViewState.filterGenre || 'ALL');

  // Tracklist state within Artist Discography View
  const [trackSearch, setTrackSearch] = useState('');
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const [draggedTrackId, setDraggedTrackId] = useState<string | null>(null);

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

    // Alphabetical filter
    if (activeLetter) {
      if (activeLetter === '#') {
        list = list.filter((a) => !/^[a-zA-Z]/.test(a.artist.trim()));
      } else {
        list = list.filter((a) =>
          a.artist.trim().toUpperCase().startsWith(activeLetter)
        );
      }
    }

    // Sorting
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
          const maxDateA = Math.max(
            ...a.tracks.map((t) => (t.addedAt ? new Date(t.addedAt).getTime() : 0))
          );
          const maxDateB = Math.max(
            ...b.tracks.map((t) => (t.addedAt ? new Date(t.addedAt).getTime() : 0))
          );
          return maxDateB - maxDateA;
        });
        break;
    }

    return list;
  }, [allArtists, searchFilter, selectedGenre, activeLetter, sortBy]);

  // Current selected artist (if viewing an artist profile)
  const currentArtist = useMemo(() => {
    if (!selectedArtistName) return null;
    const cleanTarget = selectedArtistName.trim().toLowerCase();
    return allArtists.find((a) => a.artist.trim().toLowerCase() === cleanTarget) || null;
  }, [allArtists, selectedArtistName]);

  // Group artist tracks by Album for Discography Shelf
  const artistAlbums = useMemo(() => {
    if (!currentArtist) return [];
    const map = new Map<string, { albumName: string; coverArt: string; year?: string; tracks: Track[] }>();

    for (const t of currentArtist.tracks) {
      const albumKey = t.album ? t.album.trim() : 'Single Releases';
      let entry = map.get(albumKey);
      if (!entry) {
        entry = {
          albumName: albumKey,
          coverArt: t.coverArt,
          year: t.year ? String(t.year) : undefined,
          tracks: [],
        };
        map.set(albumKey, entry);
      }
      entry.tracks.push(t);
    }
    return Array.from(map.values());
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

  // Check if all artist tracks are favorites
  const areAllFavorites = useMemo(() => {
    if (!currentArtist || currentArtist.tracks.length === 0) return false;
    return currentArtist.tracks.every((t) => t.isFavorite);
  }, [currentArtist]);

  // Check if all artist tracks are cached offline
  const areAllOffline = useMemo(() => {
    if (!currentArtist || currentArtist.tracks.length === 0) return false;
    return currentArtist.tracks.every((t) => cachedOfflineTrackIds.includes(t.id));
  }, [currentArtist, cachedOfflineTrackIds]);

  // -------------------------------------------------------------
  // Actions: Playback Triggers
  // -------------------------------------------------------------
  const handlePlayArtist = useCallback(
    (artist: ArtistAggregate, shuffle = false) => {
      if (artist.tracks.length === 0) return;
      if (shuffle) {
        actions.setShuffle(true);
        const shuffled = [...artist.tracks].sort(() => Math.random() - 0.5);
        actions.playTrack(shuffled[0], shuffled);
      } else {
        actions.setShuffle(false);
        actions.playTrack(artist.tracks[0], artist.tracks);
      }
      notify.success(
        shuffle ? `Shuffling ${artist.artist}` : `Playing ${artist.artist}`,
        `${artist.tracks.length} tracks queued`
      );
    },
    [actions]
  );

  const handlePlayAlbum = useCallback(
    (tracks: Track[], albumName: string) => {
      if (tracks.length === 0) return;
      actions.playTrack(tracks[0], tracks);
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

  const handleToggleFavoriteAll = useCallback(() => {
    if (!currentArtist) return;
    const shouldFav = !areAllFavorites;
    for (const t of currentArtist.tracks) {
      if (t.isFavorite !== shouldFav) {
        actions.toggleFavorite(t.id);
      }
    }
    notify.success(
      shouldFav ? `Saved all to favorites` : `Removed all from favorites`,
      currentArtist.artist
    );
  }, [currentArtist, areAllFavorites, actions]);

  const handleCacheAllOffline = useCallback(async () => {
    if (!currentArtist) return;
    notify.info(`Downloading discography...`, `${currentArtist.tracks.length} tracks to offline vault`);
    for (const t of currentArtist.tracks) {
      if (!cachedOfflineTrackIds.includes(t.id)) {
        await actions.cacheTrackOffline(t.id);
      }
    }
    notify.success(`Offline ready`, `All tracks from ${currentArtist.artist} cached`);
  }, [currentArtist, cachedOfflineTrackIds, actions]);

  // Batch actions on selected tracks
  const handleToggleSelectAll = useCallback(() => {
    if (selectedTrackIds.length === filteredArtistTracks.length) {
      setSelectedTrackIds([]);
    } else {
      setSelectedTrackIds(filteredArtistTracks.map((t) => t.id));
    }
  }, [selectedTrackIds.length, filteredArtistTracks]);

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
  }, [selectedTrackIds, actions]);

  const handleBatchCacheOffline = useCallback(() => {
    const selectedTracks = tracks.filter((t) => selectedTrackIds.includes(t.id));
    if (selectedTracks.length === 0) return;
    selectedTracks.forEach((t) => actions.cacheTrackOffline(t.id));
    notify.info(`Caching ${selectedTracks.length} selected tracks...`);
    setSelectedTrackIds([]);
  }, [selectedTrackIds, tracks, actions]);

  // Drag and drop support
  const handleDragStart = (e: React.DragEvent, track: Track) => {
    setDraggedTrackId(track.id);
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', track.id);
    e.dataTransfer.setData('application/json', JSON.stringify(track));
  };

  const handleDragEnd = () => {
    setDraggedTrackId(null);
  };

  // =========================================================================
  // VIEW MODE 1: ALL ARTISTS DIRECTORY VIEW
  // =========================================================================
  if (!currentArtist) {
    return (
      <div className="space-y-6 pb-20 animate-in fade-in duration-200">
        {/* 1. Header & Hero Metrics Banner */}
        <section className="relative overflow-hidden rounded-3xl border border-slate-800/80 bg-gradient-to-br from-slate-900/90 via-slate-900/60 to-slate-950 p-6 sm:p-8 shadow-2xl backdrop-blur-md">
          {/* Subtle Ambient Radial Lighting */}
          <div className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-orange-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-rose-500/10 blur-3xl" />

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-orange-400">
                <Users className="h-4 w-4" />
                <span>DISCOGRAPHY CATALOG</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight text-balance">
                Music Artists & Creators
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Explore your complete library organized by performer. Jump into full discographies,
                browse album collections, or launch instant smart radio mixes.
              </p>
            </div>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 md:gap-4 shrink-0">
              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3.5 flex flex-col justify-center">
                <span className="text-[11px] font-semibold text-slate-400">Total Artists</span>
                <span className="text-xl sm:text-2xl font-black text-white tabular-nums">
                  {metrics.totalArtists}
                </span>
              </div>

              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3.5 flex flex-col justify-center">
                <span className="text-[11px] font-semibold text-slate-400">Total Songs</span>
                <span className="text-xl sm:text-2xl font-black text-orange-400 tabular-nums">
                  {metrics.totalTracks}
                </span>
              </div>

              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3.5 flex flex-col justify-center">
                <span className="text-[11px] font-semibold text-slate-400">Vault Audio</span>
                <span className="text-xl sm:text-2xl font-black text-amber-400 tabular-nums">
                  {metrics.totalHours}h
                </span>
              </div>

              {metrics.topArtist && (
                <div
                  onClick={() => actions.openArtist(metrics.topArtist!.artist)}
                  className="rounded-2xl border border-orange-500/30 bg-orange-500/10 p-3.5 flex flex-col justify-center cursor-pointer hover:bg-orange-500/20 transition-colors group"
                >
                  <span className="text-[11px] font-semibold text-orange-300 flex items-center gap-1">
                    <TrendingUp className="h-3 w-3" /> Top Artist
                  </span>
                  <span className="text-xs sm:text-sm font-black text-white truncate group-hover:text-orange-300">
                    {metrics.topArtist.artist}
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 2. Search, Filter, Sort & View Controls */}
        <section className="space-y-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            {/* Search Bar */}
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search artists, genres, or albums..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="w-full rounded-2xl border border-slate-800 bg-slate-900/80 pl-10 pr-9 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-orange-500/60 focus:outline-none transition-colors"
              />
              {searchFilter && (
                <button
                  onClick={() => setSearchFilter('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white rounded-md"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Controls Suite */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {/* Sort By Dropdown */}
              <div className="flex items-center gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-300">
                <ArrowUpDown className="h-3.5 w-3.5 text-orange-400" />
                <span className="hidden sm:inline text-slate-400">Sort:</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="bg-transparent text-white font-bold focus:outline-none cursor-pointer"
                >
                  <option value="trackCount" className="bg-slate-900 text-white">Most Songs</option>
                  <option value="name" className="bg-slate-900 text-white">Name (A–Z)</option>
                  <option value="playCount" className="bg-slate-900 text-white">Most Played</option>
                  <option value="recent" className="bg-slate-900 text-white">Recently Added</option>
                </select>
              </div>

              {/* Grid / List Layout Toggle */}
              <div className="flex items-center rounded-2xl border border-slate-800 bg-slate-900/80 p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-xl transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-orange-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Grid view"
                  aria-label="Grid view"
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded-xl transition-colors ${
                    viewMode === 'list'
                      ? 'bg-orange-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="List view"
                  aria-label="List view"
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Genre Filter Segmented Bar */}
          {availableGenres.length > 2 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 scrollbar-thin">
              {availableGenres.map((genre) => {
                const isSelected = selectedGenre === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => setSelectedGenre(genre)}
                    className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'bg-orange-500 text-slate-950 font-bold shadow-sm'
                        : 'bg-slate-900/70 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {genre === 'ALL' ? 'All Genres' : genre}
                  </button>
                );
              })}
            </div>
          )}

          {/* Alphabetical Quick Jump Rail */}
          <div className="flex items-center justify-between gap-1 overflow-x-auto py-1 px-1 rounded-2xl border border-slate-800/60 bg-slate-950/40 text-[11px] font-mono scrollbar-none">
            <button
              onClick={() => setActiveLetter(null)}
              className={`px-2 py-0.5 rounded-lg transition-colors ${
                activeLetter === null
                  ? 'bg-orange-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              ALL
            </button>
            {ALPHABET_NAV.map((letter) => {
              const isSelected = activeLetter === letter;
              return (
                <button
                  key={letter}
                  onClick={() => setActiveLetter(isSelected ? null : letter)}
                  className={`px-1.5 py-0.5 rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-orange-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {letter}
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Artists Catalog Grid / List */}
        {filteredArtists.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-800/80 bg-slate-900/40 py-16 text-center space-y-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-800 text-slate-500">
              <User className="h-7 w-7" />
            </div>
            <p className="text-base font-bold text-white">No artists match your criteria</p>
            <p className="text-xs text-slate-400 max-w-sm">
              Try clearing your search query, selecting another genre, or resetting the alphabetical jump filter.
            </p>
            <button
              onClick={() => {
                setSearchFilter('');
                setSelectedGenre('ALL');
                setActiveLetter(null);
              }}
              className="mt-2 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-orange-400 transition-colors"
            >
              Reset All Filters
            </button>
          </div>
        ) : viewMode === 'grid' ? (
          /* Grid View Mode */
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {filteredArtists.map((artist) => {
              const isThisArtistPlaying =
                isPlaying && currentTrack?.artist.trim().toLowerCase() === artist.artist.trim().toLowerCase();

              return (
                <motion.div
                  key={artist.artist}
                  whileHover={reduceMotion ? {} : { y: -4 }}
                  transition={{ duration: 0.2 }}
                  onClick={() => actions.openArtist(artist.artist)}
                  className="group relative flex flex-col items-center text-center rounded-3xl border border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 p-4 transition-all cursor-pointer hover:border-orange-500/40 hover:shadow-xl shadow-slate-950/40"
                >
                  {/* Circular Avatar with Vinyl Groove Ring */}
                  <div className="relative mb-3.5 h-28 w-28 sm:h-32 sm:w-32 shrink-0">
                    {/* Vinyl Outer Ring Styling */}
                    <div className="absolute inset-0 rounded-full border-2 border-slate-800/80 group-hover:border-orange-500/50 transition-colors" />
                    <div className="absolute inset-1 rounded-full border border-slate-800/40" />

                    <div className="relative h-full w-full overflow-hidden rounded-full bg-slate-950 shadow-md">
                      <img
                        src={artist.coverArt}
                        alt={artist.artist}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-108"
                        loading="lazy"
                      />

                      {/* Play Button Overlay on Hover */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePlayArtist(artist);
                        }}
                        className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity"
                        title={`Play all songs by ${artist.artist}`}
                        aria-label={`Play all songs by ${artist.artist}`}
                      >
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-orange-500 text-slate-950 shadow-lg hover:bg-orange-400 active:scale-95 transition-transform">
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
                  <h3 className="w-full truncate text-sm font-bold text-white group-hover:text-orange-400 transition-colors">
                    {artist.artist}
                  </h3>

                  {/* Clean unboxed metadata with dot separators */}
                  <div className="mt-1 flex items-center justify-center gap-1.5 text-xs text-slate-400">
                    <span>{artist.tracks.length} {artist.tracks.length === 1 ? 'song' : 'songs'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{artist.albumCount} {artist.albumCount === 1 ? 'album' : 'albums'}</span>
                  </div>

                  {artist.dominantGenre && artist.dominantGenre !== 'Other' && (
                    <span className="mt-1 text-[11px] text-slate-500 truncate max-w-full">
                      {artist.dominantGenre}
                    </span>
                  )}
                </motion.div>
              );
            })}
          </div>
        ) : (
          /* List View Mode */
          <div className="space-y-1.5 rounded-3xl border border-slate-800/80 bg-slate-900/60 p-2 sm:p-3">
            {filteredArtists.map((artist, index) => {
              const isThisArtistPlaying =
                isPlaying && currentTrack?.artist.trim().toLowerCase() === artist.artist.trim().toLowerCase();

              return (
                <div
                  key={artist.artist}
                  onClick={() => actions.openArtist(artist.artist)}
                  className="group flex items-center justify-between gap-3 rounded-2xl p-2.5 sm:px-4 hover:bg-slate-800/60 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-6 text-center text-xs font-mono text-slate-500">
                      {index + 1}
                    </span>

                    {/* Circular Avatar */}
                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full bg-slate-950 border border-slate-800">
                      <img src={artist.coverArt} alt={artist.artist} className="h-full w-full object-cover" />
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
                        <span>{artist.tracks.length} tracks</span>
                        <span aria-hidden="true">·</span>
                        <span>{artist.albumCount} releases</span>
                        {artist.dominantGenre && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-500">{artist.dominantGenre}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-mono text-slate-400 hidden sm:inline tabular-nums">
                      {artist.totalPlays} plays
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePlayArtist(artist);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 group-hover:bg-orange-500 text-slate-300 group-hover:text-slate-950 transition-colors shadow-sm"
                      title={`Play ${artist.artist}`}
                    >
                      <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW MODE 2: SINGLE ARTIST PROFILE & DISCOGRAPHY VIEW
  // =========================================================================
  return (
    <div className="space-y-7 pb-24 animate-in fade-in duration-200">
      {/* 1. Atmospheric Hero Header */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-800/90 bg-slate-900/95 p-6 sm:p-8 md:p-10 shadow-2xl">
        {/* Dynamic Art Backdrop Glow */}
        <div
          className="pointer-events-none absolute inset-0 opacity-20 bg-cover bg-center blur-2xl scale-125"
          style={{ backgroundImage: `url(${currentArtist.coverArt})` }}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/70 to-transparent" />

        <div className="relative z-10 space-y-6">
          {/* Breadcrumb Back Button */}
          <div>
            <button
              onClick={() => actions.clearSelectedArtist()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white transition-colors border border-slate-700/60"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back to All Artists</span>
            </button>
          </div>

          {/* Artist Bio & Visual Lockup */}
          <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6 sm:gap-8 text-center sm:text-left">
            {/* Glowing Circular Avatar */}
            <div className="relative h-32 w-32 sm:h-40 sm:w-40 shrink-0 overflow-hidden rounded-full bg-slate-950 border-4 border-slate-800/90 shadow-2xl ring-4 ring-orange-500/20">
              <img
                src={currentArtist.coverArt}
                alt={currentArtist.artist}
                className="h-full w-full object-cover"
              />
            </div>

            {/* Title & Metadata */}
            <div className="space-y-2 min-w-0 flex-1">
              <div className="flex items-center justify-center sm:justify-start gap-2 text-xs font-semibold text-orange-400">
                <Sparkles className="h-3.5 w-3.5" />
                <span>VERIFIED ARTIST PROFILE</span>
              </div>

              <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight truncate max-w-full">
                {currentArtist.artist}
              </h1>

              {/* Clean unboxed metadata with separators */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs sm:text-sm text-slate-300">
                <span>{currentArtist.tracks.length} Songs</span>
                <span aria-hidden="true">·</span>
                <span>{currentArtist.albumCount} Albums</span>
                <span aria-hidden="true">·</span>
                <span>{currentArtist.formattedDuration}</span>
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
          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800/80">
            {/* Play All */}
            <button
              onClick={() => handlePlayArtist(currentArtist, false)}
              className="flex items-center gap-2 rounded-2xl bg-orange-500 hover:bg-orange-400 px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition-all shadow-md shadow-orange-500/20 active:scale-95"
            >
              <Play className="h-4 w-4 fill-current ml-0.5" />
              <span>Play All</span>
            </button>

            {/* Shuffle Play */}
            <button
              onClick={() => handlePlayArtist(currentArtist, true)}
              className="flex items-center gap-2 rounded-2xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs sm:text-sm font-bold text-white transition-all border border-slate-700/80 active:scale-95"
            >
              <Shuffle className="h-4 w-4 text-orange-400" />
              <span>Shuffle</span>
            </button>

            {/* Add All to Queue */}
            <button
              onClick={() => handleEnqueueArtist(currentArtist)}
              className="flex items-center gap-2 rounded-2xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs sm:text-sm font-bold text-white transition-all border border-slate-700/80 active:scale-95"
            >
              <ListPlus className="h-4 w-4 text-slate-400" />
              <span>Add to Queue</span>
            </button>

            {/* Favorite All */}
            <button
              onClick={handleToggleFavoriteAll}
              className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all border active:scale-95 ${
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
              onClick={handleCacheAllOffline}
              className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all border active:scale-95 ${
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
            <span className="text-xs text-slate-500">Ranked by session plays</span>
          </div>

          <div className="space-y-1.5 rounded-3xl border border-slate-800/80 bg-slate-900/60 p-3 sm:p-4">
            {topArtistTracks.map((track, idx) => {
              const isCurrent = currentTrack?.id === track.id;
              const isTrackPlaying = isCurrent && isPlaying;

              let rankBadge = 'text-slate-500';
              if (idx === 0) rankBadge = 'text-amber-400 font-extrabold';
              else if (idx === 1) rankBadge = 'text-slate-300 font-bold';
              else if (idx === 2) rankBadge = 'text-amber-600 font-bold';

              return (
                <div
                  key={track.id}
                  onClick={() => actions.playTrack(track, currentArtist.tracks)}
                  className={`group flex items-center justify-between gap-3 rounded-2xl p-2.5 sm:px-3.5 transition-all cursor-pointer ${
                    isCurrent
                      ? 'bg-orange-500/15 border border-orange-500/30'
                      : 'hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`w-5 text-center text-xs font-mono ${rankBadge}`}>
                      {idx + 1}
                    </span>

                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-slate-950 border border-white/10">
                      <img src={track.coverArt} alt={track.title} className="h-full w-full object-cover" />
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

                  <div className="flex items-center gap-3 shrink-0">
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
            <span className="text-xs text-slate-500">{artistAlbums.length} collections</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
            {artistAlbums.map((album) => (
              <div
                key={album.albumName}
                onClick={() => handlePlayAlbum(album.tracks, album.albumName)}
                className="group relative flex flex-col rounded-2xl border border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 p-3 transition-all cursor-pointer hover:border-orange-500/40 hover:shadow-lg"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-sm mb-2.5">
                  <img
                    src={album.coverArt}
                    alt={album.albumName}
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
                  {album.tracks.length} {album.tracks.length === 1 ? 'track' : 'tracks'}
                  {album.year ? ` • ${album.year}` : ''}
                </p>
              </div>
            ))}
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
              Drag tracks to queue or select multiple to add to playlists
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
                onClick={() => setTrackSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Batch Action Bar if tracks are selected */}
        {selectedTrackIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-500/40 bg-orange-500/10 p-3 sm:px-4 text-xs font-semibold animate-in fade-in duration-150">
            <div className="flex items-center gap-2 text-orange-300 font-bold">
              <Check className="h-4 w-4" />
              <span>{selectedTrackIds.length} tracks selected</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleBatchAddToPlaylist}
                className="flex items-center gap-1.5 rounded-xl bg-orange-500 text-slate-950 px-3 py-1.5 font-bold hover:bg-orange-400 transition-colors shadow-sm"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>Add to Playlist</span>
              </button>

              <button
                onClick={handleBatchEnqueue}
                className="flex items-center gap-1.5 rounded-xl bg-slate-800 text-white px-3 py-1.5 hover:bg-slate-700 transition-colors"
              >
                <ListPlus className="h-3.5 w-3.5" />
                <span>Enqueue</span>
              </button>

              <button
                onClick={handleBatchCacheOffline}
                className="flex items-center gap-1.5 rounded-xl bg-slate-800 text-white px-3 py-1.5 hover:bg-slate-700 transition-colors"
              >
                <Download className="h-3.5 w-3.5 text-emerald-400" />
                <span>Save Offline</span>
              </button>

              <button
                onClick={() => setSelectedTrackIds([])}
                className="p-1.5 text-slate-400 hover:text-white transition-colors"
                title="Deselect all"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Tracks Table / List */}
        <div className="rounded-3xl border border-slate-800/80 bg-slate-900/60 overflow-hidden shadow-xl">
          {/* Table Header */}
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={
                  filteredArtistTracks.length > 0 &&
                  selectedTrackIds.length === filteredArtistTracks.length
                }
                onChange={handleToggleSelectAll}
                className="rounded border-slate-700 text-orange-500 focus:ring-0 cursor-pointer"
                title="Select all"
              />
              <span className="w-6 text-center">#</span>
              <span>Title</span>
            </div>
            <div className="flex items-center gap-8">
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
                onClick={() => setTrackSearch('')}
                className="mt-2 text-xs font-bold text-orange-400 hover:underline"
              >
                Clear filter
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/50">
              {filteredArtistTracks.map((track, idx) => {
                const isCurrent = currentTrack?.id === track.id;
                const isTrackPlaying = isCurrent && isPlaying;
                const isSelected = selectedTrackIds.includes(track.id);

                return (
                  <div
                    key={track.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, track)}
                    onDragEnd={handleDragEnd}
                    onClick={() => actions.playTrack(track, currentArtist.tracks)}
                    className={`group flex items-center justify-between px-4 py-2.5 transition-colors cursor-pointer select-none ${
                      isCurrent
                        ? 'bg-orange-500/10 text-orange-400'
                        : isSelected
                        ? 'bg-orange-500/5'
                        : 'hover:bg-slate-800/60 text-slate-200'
                    }`}
                  >
                    {/* Left: Drag Handle, Checkbox, Index & Title */}
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {/* Drag Handle */}
                      <div
                        className="cursor-grab active:cursor-grabbing text-slate-600 group-hover:text-slate-400"
                        title="Drag track"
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
                        className="rounded border-slate-700 text-orange-500 focus:ring-0 cursor-pointer"
                      />

                      {/* Number or Play Trigger */}
                      <div className="relative flex h-6 w-6 items-center justify-center shrink-0">
                        <span className={`text-xs font-mono group-hover:hidden ${isCurrent ? 'text-orange-400 font-bold' : 'text-slate-500'}`}>
                          {idx + 1}
                        </span>
                        <Play className="hidden group-hover:block h-3.5 w-3.5 fill-current text-orange-400 ml-0.5" />
                      </div>

                      {/* Title & Badge */}
                      <div className="min-w-0 pr-4">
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
                    <div className="flex items-center gap-6 shrink-0 text-xs text-slate-400">
                      <span className="hidden md:inline truncate max-w-[160px] text-slate-400">
                        {track.album || 'Single'}
                      </span>

                      <span className="hidden sm:inline font-mono tabular-nums text-slate-500">
                        {track.playCount || 0}
                      </span>

                      <span className="font-mono tabular-nums text-slate-400">
                        {Math.floor(track.duration / 60)}:{(Math.floor(track.duration % 60)).toString().padStart(2, '0')}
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
          )}
        </div>
      </section>
    </div>
  );
}
