'use client';

/*
 * Render the Home View interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/store/playerStore.ts`, `types/audio.ts`.
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track, Playlist } from '@/types/audio';
import { notify } from '@/lib/toast';
import {
  ArtistAggregate,
  getAlbumsAggregate,
  getArtistsAggregate,
  getLibraryMetrics,
  getTrackMap,
  parseArtistNames,
} from '@/lib/store/libraryIndex';
import { setVisibleInterval } from '@/lib/utils/visibleInterval';
import { motion, AnimatePresence } from 'motion/react';
import { PlaylistCover } from '@/components/ui/PlaylistCover';
import { ArtworkImage } from '@/components/ui/ArtworkImage';
import { getTrackEnergyPercent } from '@/lib/audio/energy';
import { evaluatePlaylistRules } from '@/lib/audio/smartPlaylists';
import { sortTracks } from '@/lib/library/trackSort';
import {
  PageShell,
  PageHeader,
  SectionHeader,
  EmptyState,
  Button,
  IconButton,
  SegmentedControl,
} from '@/components/ui';
import {
  Play,
  Pause,
  Shuffle,
  Pin,
  PinOff,
  Heart,
  Clock,
  Sparkles,
  Moon,
  Sun,
  Sunset,
  TrendingUp,
  FolderPlus,
  Disc,
  User,
  ListMusic,
  Plus,
  ArrowRight,
  BarChart3,
  HardDrive,
  Sliders,
  Sparkle,
} from 'lucide-react';

const RECENT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export function HomeView() {
  const [
    {
      tracks,
      currentTrack,
      isPlaying,
      playlists,
      history,
      playEvents,
      cachedOfflineTrackIds,
      customization,
      playlistViewSorts,
    },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    playlists: s.playlists,
    history: s.history,
    playEvents: s.playEvents,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    customization: s.customization,
    playlistViewSorts: s.playlistViewSorts,
  }));

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [currentTimeGreeting, setCurrentTimeGreeting] = useState<{
    greeting: string;
    subtext: string;
    icon: 'sun' | 'sunset' | 'moon' | 'sparkles';
  }>({
    greeting: 'Welcome Back',
    subtext: 'Your Personal Hi-Fi Sanctuary',
    icon: 'sparkles',
  });

  const [statsWindow, setStatsWindow] = useState<'recent' | 'all'>('recent');
  const [pinMenuPlaylistId, setPinMenuPlaylistId] = useState<string | null>(null);
  const [referenceTime] = useState(() => Date.now());

  // 1. Calculate time-of-day greeting dynamically (aligned to minute boundary, visibility aware)
  useEffect(() => {
    const updateGreeting = () => {
      const hour = new Date().getHours();
      if (hour >= 5 && hour < 12) {
        setCurrentTimeGreeting({
          greeting: 'Good morning',
          subtext: 'Start your day with crisp morning acoustic & melodies',
          icon: 'sun',
        });
      } else if (hour >= 12 && hour < 17) {
        setCurrentTimeGreeting({
          greeting: 'Good afternoon',
          subtext: 'High-energy focus beats and studio master audio',
          icon: 'sun',
        });
      } else if (hour >= 17 && hour < 22) {
        setCurrentTimeGreeting({
          greeting: 'Good evening',
          subtext: 'Unwind with smooth evening mixes & soulful vibes',
          icon: 'sunset',
        });
      } else {
        setCurrentTimeGreeting({
          greeting: 'Late Night Studio',
          subtext: 'Atmospheric nocturnal synth & deep immersion',
          icon: 'moon',
        });
      }
    };

    updateGreeting();
    let cleanupInterval: (() => void) | null = null;
    const msToNextMinute = 60000 - (Date.now() % 60000);
    const initialTimer = setTimeout(() => {
      updateGreeting();
      cleanupInterval = setVisibleInterval(updateGreeting, 60000);
    }, msToNextMinute);

    return () => {
      clearTimeout(initialTimer);
      if (cleanupInterval) cleanupInterval();
    };
  }, []);

  // 2. Extract Pinned Playlists
  const pinnedPlaylists = useMemo(() => {
    return playlists.filter((pl) => pl.isPinned);
  }, [playlists]);

  const unpinnedPlaylists = useMemo(() => {
    return playlists.filter((pl) => !pl.isPinned);
  }, [playlists]);

  const trackMap = useMemo(() => getTrackMap(tracks), [tracks]);

  // 3. Recently Played Tracks (strictly actual played tracks, resolved against live tracks)
  const recentlyPlayedTracks = useMemo(() => {
    const resolved: Track[] = [];
    const seen = new Set<string>();

    if (history && history.length > 0) {
      for (const item of history) {
        const live = trackMap.get(item.id);
        if (live && !seen.has(live.id)) {
          seen.add(live.id);
          resolved.push(live);
          if (resolved.length >= 10) return resolved;
        }
      }
    }

    const byTimestamp = tracks
      .filter((t) => (t.lastPlayedAt || 0) > 0 && !seen.has(t.id))
      .sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0));

    for (const track of byTimestamp) {
      resolved.push(track);
      if (resolved.length >= 10) break;
    }

    return resolved;
  }, [history, tracks, trackMap]);

  // 4. Favorites List
  const favoriteTracks = useMemo(() => {
    return tracks.filter((t) => t.isFavorite);
  }, [tracks]);

  // 5. Recent (30d) & All-Time Play Stats
  const recentStats = useMemo(() => {
    const cutoff = referenceTime - RECENT_WINDOW_MS;
    const trackCounts = new Map<string, { count: number; lastPlayedAt: number }>();
    const artistCounts = new Map<string, { count: number; lastPlayedAt: number }>();

    for (const ev of playEvents) {
      if (ev.playedAt < cutoff) continue;
      const liveTrack = trackMap.get(ev.trackId);
      if (!liveTrack) continue;

      const prevTrack = trackCounts.get(ev.trackId);
      if (prevTrack) {
        prevTrack.count += 1;
        if (ev.playedAt > prevTrack.lastPlayedAt) prevTrack.lastPlayedAt = ev.playedAt;
      } else {
        trackCounts.set(ev.trackId, { count: 1, lastPlayedAt: ev.playedAt });
      }

      const artistNames = parseArtistNames(liveTrack.artist || ev.artist || 'Unknown Artist');
      for (const name of artistNames) {
        const key = name.toLowerCase();
        const prevArtist = artistCounts.get(key);
        if (prevArtist) {
          prevArtist.count += 1;
          if (ev.playedAt > prevArtist.lastPlayedAt) prevArtist.lastPlayedAt = ev.playedAt;
        } else {
          artistCounts.set(key, { count: 1, lastPlayedAt: ev.playedAt });
        }
      }
    }

    return { trackCounts, artistCounts };
  }, [playEvents, trackMap, referenceTime]);

  const topPlayedItems = useMemo(() => {
    if (statsWindow === 'recent') {
      const items: Array<{ track: Track; plays: number; lastPlayedAt: number }> = [];
      for (const [trackId, stat] of recentStats.trackCounts.entries()) {
        const track = trackMap.get(trackId);
        if (track && stat.count > 0) {
          items.push({ track, plays: stat.count, lastPlayedAt: stat.lastPlayedAt });
        }
      }
      return items
        .sort((a, b) => b.plays - a.plays || b.lastPlayedAt - a.lastPlayedAt)
        .slice(0, 8);
    }

    return tracks
      .filter((t) => (t.playCount || 0) > 0)
      .map((t) => ({
        track: t,
        plays: t.playCount || 0,
        lastPlayedAt: t.lastPlayedAt || 0,
      }))
      .sort((a, b) => b.plays - a.plays || b.lastPlayedAt - a.lastPlayedAt)
      .slice(0, 8);
  }, [statsWindow, recentStats, trackMap, tracks]);

  const topPlayedQueue = useMemo(() => topPlayedItems.map((item) => item.track), [topPlayedItems]);

  // 6. Recently Added Songs
  const recentlyAddedTracks = useMemo(() => {
    return [...tracks]
      .sort((a, b) => {
        const timeA = a.addedAt ? new Date(a.addedAt).getTime() : 0;
        const timeB = b.addedAt ? new Date(b.addedAt).getTime() : 0;
        return timeB - timeA;
      })
      .slice(0, 8);
  }, [tracks]);

  // 7. Albums Grouping (O(1) pre-indexed memoized aggregate)
  const albumsList = useMemo(() => {
    return getAlbumsAggregate(tracks);
  }, [tracks]);

  // 8. Artists Grouping & Timeframe Ranking
  const allArtists = useMemo(() => {
    return getArtistsAggregate(tracks);
  }, [tracks]);

  const topArtistItems = useMemo(() => {
    if (statsWindow === 'recent') {
      const items: Array<{ artist: ArtistAggregate; plays: number; lastPlayedAt: number }> = [];
      for (const artistEntry of allArtists) {
        const stat = recentStats.artistCounts.get(artistEntry.artist.toLowerCase());
        if (stat && stat.count > 0) {
          items.push({
            artist: artistEntry,
            plays: stat.count,
            lastPlayedAt: stat.lastPlayedAt,
          });
        }
      }
      return items
        .sort(
          (a, b) =>
            b.plays - a.plays ||
            b.lastPlayedAt - a.lastPlayedAt ||
            b.artist.tracks.length - a.artist.tracks.length
        )
        .slice(0, 6);
    }

    return allArtists
      .filter((a) => a.totalPlays > 0)
      .map((artistEntry) => ({
        artist: artistEntry,
        plays: artistEntry.totalPlays,
        lastPlayedAt: 0,
      }))
      .sort((a, b) => b.plays - a.plays || b.artist.tracks.length - a.artist.tracks.length)
      .slice(0, 6);
  }, [statsWindow, allArtists, recentStats]);

  const totalAllTimePlays = useMemo(() => {
    return tracks.reduce((sum, t) => sum + (t.playCount || 0), 0);
  }, [tracks]);

  const hasAnyAllTimePlays = totalAllTimePlays > 0;

  // 9. Top Spotlight Track
  const spotlightTrack = useMemo(() => {
    if (currentTrack) return currentTrack;
    if (recentlyPlayedTracks.length > 0) return recentlyPlayedTracks[0];
    if (favoriteTracks.length > 0) return favoriteTracks[0];
    if (topPlayedQueue.length > 0) return topPlayedQueue[0];
    return tracks[0] || null;
  }, [currentTrack, recentlyPlayedTracks, favoriteTracks, topPlayedQueue, tracks]);

  // 10. Library Analytics Metrics (O(1) pre-indexed memoized metrics)
  const { formattedTotalTime } = useMemo(() => {
    return getLibraryMetrics(tracks, cachedOfflineTrackIds);
  }, [tracks, cachedOfflineTrackIds]);

  // Handlers
  const handlePlayTrack = (track: Track, contextQueue?: Track[]) => {
    const queueToUse = contextQueue && contextQueue.length > 0 ? contextQueue : tracks;
    actions.playTrack(track, queueToUse);
  };

  const handleShufflePlayAll = () => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    actions.playTrack(shuffled[0], shuffled);
    notify.success('Shuffling Entire Library', `${tracks.length} tracks queued`);
  };

  const handlePlayPlaylist = (pl: Playlist, shuffle = false) => {
    const rawIds =
      pl.isSmart && pl.smartRules && pl.smartRules.length > 0
        ? evaluatePlaylistRules(pl, tracks)
        : pl.trackIds;
    const ordered = rawIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
    const savedSort = playlistViewSorts?.[pl.id];
    const plTracks = savedSort
      ? sortTracks(ordered, savedSort.sortBy, savedSort.sortDirection)
      : ordered;

    if (plTracks.length === 0) {
      notify.warning('Empty Playlist', 'Add some songs to this playlist first.');
      return;
    }
    const finalQueue = shuffle ? [...plTracks].sort(() => Math.random() - 0.5) : plTracks;
    actions.playTrack(finalQueue[0], finalQueue);
    notify.success(shuffle ? `Shuffling ${pl.name}` : `Playing ${pl.name}`, `${plTracks.length} tracks`);
  };

  const handlePlayCollection = (collectionTracks: Track[], title: string, shuffle = false) => {
    if (collectionTracks.length === 0) return;
    const finalQueue = shuffle ? [...collectionTracks].sort(() => Math.random() - 0.5) : collectionTracks;
    actions.playTrack(finalQueue[0], finalQueue);
    notify.success(shuffle ? `Shuffling ${title}` : `Playing ${title}`, `${collectionTracks.length} tracks loaded`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    actions.importLocalAudioFiles(Array.from(files));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const reduceMotion = Boolean(customization?.reduceMotion);

  return (
    <PageShell id="home-view-container" className="space-y-8 pb-16">
      {/* Hidden File Input for Add Files CTA */}
      <input
        type="file"
        ref={fileInputRef}
        multiple
        accept="audio/*,.mp3,.flac,.wav,.ogg,.m4a,.aac,.webm,.opus"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* ========================================================================= */}
      {/* 1. TOP DYNAMIC GREETING & ATMOSPHERIC HERO BAR                            */}
      {/* ========================================================================= */}
      <PageHeader
        variant="hero"
        icon={
          <>
            {currentTimeGreeting.icon === 'sun' && <Sun className="h-4.5 w-4.5 animate-spin-slow" />}
            {currentTimeGreeting.icon === 'sunset' && <Sunset className="h-4.5 w-4.5" />}
            {currentTimeGreeting.icon === 'moon' && <Moon className="h-4.5 w-4.5" />}
            {currentTimeGreeting.icon === 'sparkles' && <Sparkles className="h-4.5 w-4.5" />}
          </>
        }
        title={
          <>
            {currentTimeGreeting.greeting},{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-rose-400 to-pink-500">
              Listener
            </span>
          </>
        }
        subtitle={
          <>
            {currentTimeGreeting.subtext} ·{' '}
            <span className="text-slate-300 font-semibold tabular-nums">{tracks.length} tracks</span> ready in your library.
          </>
        }
        actions={
          <>
            <Button
              id="home-btn-shuffle-all"
              type="button"
              variant="accent"
              size="md"
              onClick={handleShufflePlayAll}
              disabled={tracks.length === 0}
              leftIcon={<Shuffle className="h-4 w-4" />}
            >
              <span>Shuffle Play All</span>
            </Button>

            <Button
              type="button"
              variant="purple"
              size="md"
              onClick={() => actions.setActiveTab('ai_magic')}
              leftIcon={<Sparkles className="h-4 w-4 text-purple-300" />}
            >
              <span>AI Mood Magic</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => fileInputRef.current?.click()}
              leftIcon={<FolderPlus className="h-4 w-4 text-[var(--accent-strong)]" />}
              className="hidden md:inline-flex"
            >
              <span>Add Audio Files</span>
            </Button>
          </>
        }
      />

      {/* ========================================================================= */}
      {/* 3-STEP GUIDED ONBOARDING SETUP CARD (When library is empty)               */}
      {/* ========================================================================= */}
      {tracks.length === 0 && (
        <motion.div
          initial={reduceMotion ? {} : { opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="rounded-3xl border border-orange-500/30 bg-gradient-to-br from-slate-900/95 via-slate-900/80 to-slate-950 p-6 sm:p-8 space-y-6 shadow-2xl"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
            <div>
              <div className="flex items-center gap-2 text-orange-400 font-extrabold text-sm">
                <Sparkles className="h-4 w-4" />
                <span>Get Started in 3 Simple Steps</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-white mt-1">
                Your Personal Audio Sanctuary is Ready
              </h2>
            </div>
            <span className="rounded-full bg-orange-500/15 border border-orange-500/30 px-3 py-1 text-xs font-bold text-orange-400 shrink-0 w-fit">
              Ready for Music
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Step 1 */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-5 flex flex-col justify-between space-y-4 hover:border-orange-500/40 transition-colors group">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400 font-black text-xs">
                    01
                  </span>
                  <FolderPlus className="h-5 w-5 text-slate-500 group-hover:text-orange-400 transition-colors" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Import Audio Files</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Drag and drop audio files anywhere, or select local folders. Supports FLAC, MP3, WAV, AAC, M4A, OGG.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 min-w-[110px]"
                >
                  Browse Files
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => actions.importDeviceMusicFolder()}
                  className="flex-1 min-w-[110px]"
                >
                  Scan Folder
                </Button>
              </div>
            </div>

            {/* Step 2 */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-5 flex flex-col justify-between space-y-4 hover:border-emerald-500/40 transition-colors group">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 font-black text-xs">
                    02
                  </span>
                  <HardDrive className="h-5 w-5 text-slate-500 group-hover:text-emerald-400 transition-colors" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Connect Remote Storage</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Stream your lossless audio collection directly from your Home NAS (Nextcloud WebDAV) or AWS S3 cloud buckets.
                  </p>
                </div>
              </div>

              <div className="pt-2">
                <Button
                  variant="success"
                  size="sm"
                  fullWidth
                  onClick={() => actions.setActiveTab('drives')}
                >
                  Connect Drive / Cloud
                </Button>
              </div>
            </div>

            {/* Step 3 */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-5 flex flex-col justify-between space-y-4 hover:border-purple-500/40 transition-colors group">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-500/20 text-purple-400 font-black text-xs">
                    03
                  </span>
                  <Sparkles className="h-5 w-5 text-slate-500 group-hover:text-purple-400 transition-colors" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">AI Magic & Smart Mixes</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Generate natural language mood mixes, acoustic vibe radios, and automatic sharded playlists.
                  </p>
                </div>
              </div>

              <div className="pt-2">
                <Button
                  variant="purple"
                  size="sm"
                  fullWidth
                  onClick={() => actions.setActiveTab('ai_magic')}
                >
                  Explore AI Magic
                </Button>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* ========================================================================= */}
      {/* 2. PINNED PLAYLISTS (NEW 1ST CLASS FEATURE)                               */}
      {/* ========================================================================= */}
      <motion.section
        initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.1 }}
        className="space-y-3.5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-[var(--accent-surface)] text-[var(--accent-strong)]">
              <Pin className="h-3.5 w-3.5 fill-current" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight flex items-center gap-2">
                Pinned Playlists
                <span className="rounded-full bg-[var(--accent-surface)] border border-[var(--accent-border)] px-2 py-0.2 text-2xs font-mono font-bold text-[var(--accent-strong)] tabular-nums">
                  {pinnedPlaylists.length} Pinned
                </span>
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Pin/Unpin Dropdown Trigger */}
            {unpinnedPlaylists.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setPinMenuPlaylistId(pinMenuPlaylistId ? null : 'toggle')}
                  className="focus-ring hit-44 flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
                  <span>Pin Another</span>
                </button>

                {/* Dropdown Menu to Pin other playlists */}
                <AnimatePresence>
                  {pinMenuPlaylistId && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: 6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: 6 }}
                      className="absolute right-0 top-full mt-2 w-56 rounded-2xl border border-slate-800 bg-slate-900/98 p-2 shadow-2xl z-30 space-y-1"
                    >
                      <p className="px-2 py-1 text-2xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800/80">
                        Select Playlist to Pin
                      </p>
                      <div className="max-h-48 overflow-y-auto space-y-1 scrollbar-spotify">
                        {unpinnedPlaylists.map((pl) => (
                          <button
                            type="button"
                            key={pl.id}
                            onClick={() => {
                              actions.togglePinPlaylist(pl.id);
                              setPinMenuPlaylistId(null);
                            }}
                            className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800 hover:text-[var(--accent-strong)] transition-colors text-left"
                          >
                            <span className="truncate">{pl.name}</span>
                            <Pin className="h-3 w-3 text-slate-400 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            <button
              type="button"
              onClick={() => actions.setActiveTab('playlists')}
              className="text-xs font-bold text-slate-400 hover:text-[var(--accent-strong)] flex items-center gap-1 transition-colors"
            >
              <span>All Playlists</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Pinned Playlists Shelf */}
        {pinnedPlaylists.length === 0 ? (
          <EmptyState
            compact
            icon={<Pin className="h-5 w-5" />}
            title="No Pinned Playlists Yet"
            description="Pin your favorite playlists to keep them docked right at the top of your Home screen for instant 1-tap playback."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                {playlists.slice(0, 2).map((pl) => (
                  <Button
                    key={pl.id}
                    variant="soft"
                    size="sm"
                    leftIcon={<Pin className="h-3 w-3" />}
                    onClick={() => actions.togglePinPlaylist(pl.id)}
                  >
                    Pin &ldquo;{pl.name}&rdquo;
                  </Button>
                ))}
              </div>
            }
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {pinnedPlaylists.map((pl) => {
              const plTracks = pl.trackIds
                .map((id) => trackMap.get(id))
                .filter((t): t is Track => Boolean(t));
              const isCurrentlyPlaying = plTracks.some((t) => t.id === currentTrack?.id) && isPlaying;

              return (
                <div
                  key={pl.id}
                  className="group relative overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/80 hover:bg-slate-900/95 p-3.5 transition-[background-color,border-color,box-shadow] duration-300 hover:border-[var(--accent-border)] hover:shadow-xl"
                >
                  <div className="flex items-center gap-3.5">
                    {/* Cover Art with Play Overlay */}
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-md">
                      <PlaylistCover
                        playlist={pl}
                        tracks={tracks}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      {/* 1-Tap Play Button Overlay */}
                      <button
                        type="button"
                        onClick={() => handlePlayPlaylist(pl)}
                        className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Play Playlist"
                      >
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] shadow-md">
                          {isCurrentlyPlaying ? (
                            <Pause className="h-4 w-4 fill-current" />
                          ) : (
                            <Play className="h-4 w-4 fill-current ml-0.5" />
                          )}
                        </div>
                      </button>
                    </div>

                    {/* Playlist Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[var(--accent-strong)]">
                          <Pin className="h-3 w-3 fill-current" />
                        </span>
                        <h3 className="text-xs sm:text-sm font-bold text-white truncate group-hover:text-[var(--accent-strong)] transition-colors">
                          {pl.name}
                        </h3>
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5 tabular-nums">
                        {plTracks.length} tracks • {pl.isFavorites ? 'Liked collection' : pl.description || 'Custom playlist'}
                      </p>

                      {/* Quick Actions Row */}
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() => handlePlayPlaylist(pl)}
                          className="flex items-center gap-1 rounded-lg bg-[var(--accent-surface)] hover:bg-[var(--accent-surface)] px-2 py-0.5 text-2xs font-bold text-[var(--accent-strong)] transition-colors"
                        >
                          <Play className="h-2.5 w-2.5 fill-current" />
                          <span>Play</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePlayPlaylist(pl, true)}
                          className="flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2 py-0.5 text-2xs font-semibold text-slate-300 transition-colors"
                          title="Shuffle Playlist"
                        >
                          <Shuffle className="h-2.5 w-2.5" />
                          <span>Shuffle</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => actions.togglePinPlaylist(pl.id)}
                          className="ml-auto text-slate-500 hover:text-slate-300 p-1 rounded-lg transition-colors"
                          title="Unpin from Home"
                        >
                          <PinOff className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </motion.section>

      {/* ========================================================================= */}
      {/* 3. "FOR YOU NOW" HERO SPOTLIGHT & QUICK JUMP GRID                         */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Featured Track Spotlight Banner (5 Cols) */}
        {spotlightTrack && (
          <motion.div
            initial={reduceMotion ? {} : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.15 }}
            className="lg:col-span-5 relative overflow-hidden rounded-3xl border border-slate-800/90 bg-slate-900/90 p-5 sm:p-6 shadow-2xl flex flex-col justify-between group"
          >
            {/* Cheap CSS radial glow instead of heavyweight GPU blur */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,var(--accent-surface),transparent_65%)] opacity-80 transition-opacity duration-500 group-hover:opacity-100"
            />

            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 rounded-full bg-[var(--accent-surface)] border border-[var(--accent-border)] px-3 py-1 text-[11px] font-bold text-[var(--accent-strong)]">
                  <Sparkles className="h-3 w-3" />
                  <span>Spotlight For You</span>
                </span>

                {spotlightTrack.isFavorite && (
                  <span className="flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-500/30 px-2.5 py-0.5 text-2xs font-bold text-rose-300">
                    <Heart className="h-3 w-3 fill-rose-500 text-rose-500" />
                    <span>Favorited</span>
                  </span>
                )}
              </div>

              {/* Cover Artwork & Specs */}
              <div className="flex items-center gap-4">
                <div className="relative h-24 w-24 sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-2xl border border-white/10 shadow-xl bg-slate-950">
                  <ArtworkImage
                    src={spotlightTrack.coverArt}
                    coverKey={spotlightTrack.coverKey}
                    alt={spotlightTrack.title}
                    fill
                    priority
                    sizes="112px"
                    className="h-full w-full object-cover"
                  />
                  {isPlaying && currentTrack?.id === spotlightTrack.id && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                      <div className="flex items-end gap-1 h-6">
                        <span className="w-1 bg-[var(--accent)] rounded-full animate-wave-1" />
                        <span className="w-1 bg-[var(--accent)] rounded-full animate-wave-2" />
                        <span className="w-1 bg-[var(--accent)] rounded-full animate-wave-3" />
                        <span className="w-1 bg-[var(--accent)] rounded-full animate-wave-4" />
                      </div>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="text-base sm:text-lg font-black text-white truncate group-hover:text-[var(--accent-strong)] transition-colors">
                    {spotlightTrack.title}
                  </h3>
                  <p className="text-xs sm:text-sm font-semibold text-slate-300 truncate">
                    {spotlightTrack.artist}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {spotlightTrack.album || 'Single Track'} • {spotlightTrack.genre || 'Lossless Audio'}
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    {spotlightTrack.bpm && (
                      <span className="rounded-lg bg-slate-800 px-2 py-0.5 text-2xs font-mono text-slate-300 tabular-nums">
                        {spotlightTrack.bpm} BPM
                      </span>
                    )}
                    {getTrackEnergyPercent(spotlightTrack) !== null && (
                      <span className="rounded-lg bg-[var(--accent-surface)] text-[var(--accent-strong)] px-2 py-0.5 text-2xs font-bold tabular-nums">
                        {getTrackEnergyPercent(spotlightTrack)}% Energy
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Playback Controls & Utility Actions */}
            <div className="relative z-10 pt-5 mt-4 border-t border-slate-800/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => handlePlayTrack(spotlightTrack)}
                  leftIcon={
                    isPlaying && currentTrack?.id === spotlightTrack.id ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    )
                  }
                >
                  <span>{isPlaying && currentTrack?.id === spotlightTrack.id ? 'Pause' : 'Play Now'}</span>
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    actions.addToQueue(spotlightTrack);
                    notify.success('Added to Queue', spotlightTrack.title);
                  }}
                  leftIcon={<ListMusic className="h-3.5 w-3.5 text-[var(--accent-strong)]" />}
                >
                  <span>Queue Next</span>
                </Button>
              </div>

              <div className="flex items-center gap-1.5">
                <IconButton
                  size="sm"
                  variant={spotlightTrack.isFavorite ? 'danger' : 'ghost'}
                  aria-label={spotlightTrack.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  title={spotlightTrack.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  onClick={() => actions.toggleFavorite(spotlightTrack.id)}
                >
                  <Heart className={`h-4 w-4 ${spotlightTrack.isFavorite ? 'fill-current' : ''}`} />
                </IconButton>

                <IconButton
                  size="sm"
                  variant="ghost"
                  aria-label="Add to Playlist"
                  title="Add to Playlist"
                  onClick={() => actions.openAddToPlaylistModal(spotlightTrack)}
                >
                  <FolderPlus className="h-4 w-4" />
                </IconButton>

                <IconButton
                  size="sm"
                  variant="soft"
                  aria-label="Smart Identifier (Metadata & Lyrics)"
                  title="Smart Identifier (Metadata & Lyrics)"
                  onClick={() => actions.openSongAssistant(spotlightTrack)}
                >
                  <Sparkles className="h-4 w-4" />
                </IconButton>
              </div>
            </div>
          </motion.div>
        )}

        {/* Right: Quick Jump / Recently Played Grid (7 Cols) */}
        <motion.div
          initial={reduceMotion ? {} : { opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className={`${
            spotlightTrack ? 'lg:col-span-7' : 'lg:col-span-12'
          } flex flex-col justify-between space-y-3.5`}
        >
          <SectionHeader
            icon={<Clock className="h-4 w-4" />}
            title="Jump Back In (History & Recents)"
            action={
              <button
                type="button"
                onClick={() => actions.setActiveTab('library')}
                className="text-xs font-bold text-slate-400 hover:text-[var(--accent-strong)] flex items-center gap-1 transition-colors"
              >
                <span>View Library</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />

          {/* Quick-Jump Compact Tile Grid */}
          {recentlyPlayedTracks.length === 0 ? (
            <EmptyState
              compact
              icon={<Clock className="h-5 w-5" />}
              title="No Listening History Yet"
              description="Play any song from your library to build your persistent recent listening shelf."
              action={
                <Button
                  variant="soft"
                  size="sm"
                  onClick={() => actions.setActiveTab('library')}
                >
                  Browse Library
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {recentlyPlayedTracks.slice(0, 6).map((track) => {
                const isCurrent = currentTrack?.id === track.id;
                const isItemPlaying = isCurrent && isPlaying;

                return (
                  <div
                    key={track.id}
                    data-context-type="track"
                    data-track-id={track.id}
                    draggable={true}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/json', JSON.stringify({ trackIds: [track.id] }));
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => handlePlayTrack(track, recentlyPlayedTracks)}
                    className={`group relative flex items-center gap-3 rounded-2xl border p-2.5 transition-[background-color,border-color,box-shadow] duration-200 cursor-pointer overflow-hidden ${
                      isCurrent
                        ? 'border-[var(--accent-border)] bg-gradient-to-r from-[var(--accent-surface)] via-slate-900 to-slate-900 shadow-md'
                        : 'border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 hover:border-slate-700'
                    }`}
                  >
                    {/* Square Cover Art */}
                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-sm">
                      <ArtworkImage
                        src={track.coverArt}
                        coverKey={track.coverKey}
                        alt={track.title}
                        fill
                        sizes="48px"
                        className="h-full w-full object-cover"
                      />
                      {isItemPlaying && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                          <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                        </div>
                      )}
                    </div>

                    {/* Title & Artist */}
                    <div className="min-w-0 flex-1">
                      <p className={`text-xs font-bold truncate ${isCurrent ? 'text-[var(--accent-strong)]' : 'text-slate-200 group-hover:text-white'}`}>
                        {track.title}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {track.artist}
                      </p>
                    </div>

                    {/* Floating Hover Play Button */}
                    <div className="pr-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] shadow-md">
                        {isItemPlaying ? (
                          <Pause className="h-3.5 w-3.5 fill-current" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </motion.div>
      </div>

      {/* ========================================================================= */}
      {/* 4. TOP TRACKS & FAVORITES LEADERBOARD                                     */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Top Tracks Ranking (7 Cols) */}
        <motion.section
          initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.15 }}
          className="lg:col-span-7 space-y-3.5 rounded-3xl border border-slate-800/90 bg-slate-900/80 p-5 sm:p-6 shadow-xl"
        >
          <SectionHeader
            icon={<TrendingUp className="h-4.5 w-4.5" />}
            title="Most Played / Top Tracks"
            description={
              statsWindow === 'recent'
                ? 'Last 30 days · Ranked by persisted plays'
                : 'All-Time · Ranked by lifetime play count'
            }
            action={
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  size="xs"
                  aria-label="Top stats timeframe"
                  value={statsWindow}
                  onChange={setStatsWindow}
                  options={[
                    { value: 'recent', label: 'Recent (30d)' },
                    { value: 'all', label: 'All-Time' },
                  ]}
                />
                {topPlayedQueue.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      handlePlayCollection(
                        topPlayedQueue,
                        statsWindow === 'recent' ? 'Top Tracks (30d)' : 'Top Tracks (All-Time)'
                      )
                    }
                    className="flex items-center gap-1.5 rounded-xl bg-[var(--accent-surface)] hover:bg-[var(--accent-surface)] px-3 py-1.5 text-xs font-bold text-[var(--accent-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>Play All</span>
                  </button>
                )}
              </div>
            }
          />

          {topPlayedItems.length === 0 ? (
            <EmptyState
              compact
              icon={<TrendingUp className="h-5 w-5" />}
              title={
                statsWindow === 'recent'
                  ? 'No Plays Recorded in the Last 30 Days'
                  : 'No Track Plays Recorded Yet'
              }
              description={
                statsWindow === 'recent' && hasAnyAllTimePlays
                  ? 'Your older listening stats are preserved under All-Time.'
                  : 'Start playing tracks to track your durable Recent (30d) and All-Time charts.'
              }
              action={
                statsWindow === 'recent' && hasAnyAllTimePlays ? (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => setStatsWindow('all')}
                  >
                    View All-Time Top Tracks
                  </Button>
                ) : tracks.length > 0 ? (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={handleShufflePlayAll}
                  >
                    Shuffle Play Library
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-1.5">
              {topPlayedItems.slice(0, 6).map(({ track, plays }, index) => {
                const isCurrent = currentTrack?.id === track.id;
                const isItemPlaying = isCurrent && isPlaying;

                // Rank color styling
                let rankBadge = 'text-slate-400';
                if (index === 0) rankBadge = 'text-amber-400 font-extrabold';
                else if (index === 1) rankBadge = 'text-slate-300 font-bold';
                else if (index === 2) rankBadge = 'text-amber-600 font-bold';

                return (
                  <div
                    key={track.id}
                    data-context-type="track"
                    data-track-id={track.id}
                    onClick={() => handlePlayTrack(track, topPlayedQueue)}
                    className={`group flex items-center justify-between gap-3 rounded-2xl p-2.5 sm:px-3.5 transition-[background-color,border-color] cursor-pointer ${
                      isCurrent
                        ? 'bg-[var(--accent-surface)] border border-[var(--accent-border)]'
                        : 'hover:bg-slate-800/70 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Rank Number */}
                      <span className={`w-5 text-center text-xs font-mono tabular-nums ${rankBadge}`}>
                        {index + 1}
                      </span>

                      {/* Small Cover */}
                      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-slate-950 border border-white/10">
                        <ArtworkImage
                          src={track.coverArt}
                          coverKey={track.coverKey}
                          alt={track.title}
                          fill
                          sizes="40px"
                          className="h-full w-full object-cover"
                        />
                        {isItemPlaying && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                            <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                          </div>
                        )}
                      </div>

                      {/* Info */}
                      <div className="min-w-0">
                        <p className={`text-xs sm:text-sm font-bold truncate ${isCurrent ? 'text-[var(--accent-strong)]' : 'text-slate-200 group-hover:text-white'}`}>
                          {track.title}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {track.artist}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {plays} {plays === 1 ? 'play' : 'plays'}
                      </span>

                      <IconButton
                        size="xs"
                        variant="ghost"
                        aria-label={track.isFavorite ? `Remove ${track.title} from favorites` : `Favorite ${track.title}`}
                        title="Favorite"
                        onClick={(e) => {
                          e.stopPropagation();
                          actions.toggleFavorite(track.id);
                        }}
                        className="hover:text-rose-400"
                      >
                        <Heart className={`h-3.5 w-3.5 ${track.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                      </IconButton>

                      <IconButton
                        size="xs"
                        variant="ghost"
                        aria-label={`Add ${track.title} to playlist`}
                        title="Add to Playlist"
                        onClick={(e) => {
                          e.stopPropagation();
                          actions.openAddToPlaylistModal(track);
                        }}
                        className="hover:text-[var(--accent-strong)]"
                      >
                        <FolderPlus className="h-3.5 w-3.5" />
                      </IconButton>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </motion.section>

        {/* Favorites Songs Quick Access (5 Cols) */}
        <motion.section
          initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.2 }}
          className="lg:col-span-5 space-y-3.5 rounded-3xl border border-slate-800/90 bg-slate-900/80 p-5 sm:p-6 shadow-xl flex flex-col justify-between"
        >
          <SectionHeader
            icon={<Heart className="h-4.5 w-4.5 text-rose-500 fill-rose-500" />}
            title="Favorite Songs"
            description={`${favoriteTracks.length} liked tracks`}
            action={
              <button
                type="button"
                onClick={() => handlePlayCollection(favoriteTracks, 'Favorites')}
                disabled={favoriteTracks.length === 0}
                className="flex items-center gap-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 px-3 py-1.5 text-xs font-bold text-rose-300 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Play All</span>
              </button>
            }
          />

          <div className="space-y-2">
            {favoriteTracks.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center text-slate-500 space-y-2">
                <Heart className="h-8 w-8 text-slate-600" />
                <p className="text-xs">No favorites added yet. Tap the heart on any song to save it here!</p>
              </div>
            ) : (
              favoriteTracks.slice(0, 5).map((track) => {
                const isCurrent = currentTrack?.id === track.id;
                return (
                  <div
                    key={track.id}
                    onClick={() => handlePlayTrack(track, favoriteTracks)}
                    className="group flex items-center justify-between gap-3 rounded-2xl p-2 hover:bg-slate-800/60 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-xl bg-slate-950 border border-white/10">
                        <ArtworkImage
                          src={track.coverArt}
                          coverKey={track.coverKey}
                          alt={track.title}
                          fill
                          sizes="36px"
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className={`text-xs font-bold truncate ${isCurrent ? 'text-rose-400' : 'text-slate-200 group-hover:text-white'}`}>
                          {track.title}
                        </p>
                        <p className="text-2xs text-slate-400 truncate">
                          {track.artist}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-2xs uppercase font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                        {track.format}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              const favPl = playlists.find((p) => p.isFavorites || p.isSystem || p.id === 'pl-favorites');
              actions.openPlaylist(favPl?.id || 'pl-favorites');
            }}
            className="focus-ring w-full text-center text-xs font-bold text-slate-400 hover:text-white py-2 rounded-xl bg-slate-800/40 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            View Full Favorites Playlist ›
          </button>
        </motion.section>
      </div>

      {/* ========================================================================= */}
      {/* 6. RECENTLY ADDED SONGS & ALBUMS SHELF                                    */}
      {/* ========================================================================= */}
      <motion.section
        initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.4 }}
        className="space-y-4"
      >
        <SectionHeader
          icon={<Sparkle className="h-4.5 w-4.5" />}
          title="Recently Added Songs"
          action={
            <button
              type="button"
              onClick={() => actions.setActiveTab('library')}
              className="text-xs font-bold text-slate-400 hover:text-[var(--accent-strong)] flex items-center gap-1 transition-colors"
            >
              <span>See All</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          }
        />

        {/* Recently Added Track Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
          {recentlyAddedTracks.map((track) => {
            const isCurrent = currentTrack?.id === track.id;
            const isItemPlaying = isCurrent && isPlaying;

            return (
              <div
                key={track.id}
                onClick={() => handlePlayTrack(track, recentlyAddedTracks)}
                className="group relative flex flex-col rounded-2xl border border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 p-2.5 transition-[background-color,border-color,box-shadow] cursor-pointer hover:border-[var(--accent-border)] hover:shadow-lg"
              >
                {/* Square Artwork */}
                <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-sm mb-2.5">
                  <ArtworkImage
                    src={track.coverArt}
                    coverKey={track.coverKey}
                    alt={track.title}
                    fill
                    sizes="180px"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  {/* Play Button Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] shadow-md">
                      {isItemPlaying ? (
                        <Pause className="h-4 w-4 fill-current" />
                      ) : (
                        <Play className="h-4 w-4 fill-current ml-0.5" />
                      )}
                    </div>
                  </div>
                </div>

                {/* Track Details */}
                <p className={`text-xs font-bold truncate ${isCurrent ? 'text-[var(--accent-strong)]' : 'text-slate-200 group-hover:text-white'}`}>
                  {track.title}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  {track.artist}
                </p>
              </div>
            );
          })}
        </div>
      </motion.section>

      {/* ========================================================================= */}
      {/* 7. RECENTLY PLAYED ALBUMS & TOP ARTISTS                                   */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Albums (7 Cols) */}
        <motion.section
          initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.45 }}
          className="lg:col-span-7 space-y-3.5"
        >
          <SectionHeader
            icon={<Disc className="h-4.5 w-4.5" />}
            title="Albums in Your Vault"
          />

          {albumsList.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-6 text-sm text-slate-400">
              <p>No albums in your library yet.</p>
              <button type="button" onClick={() => actions.setActiveTab('library')} className="mt-3 font-bold text-[var(--accent-strong)] hover:underline">Add music to your library →</button>
            </div>
          ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {albumsList.slice(0, 6).map((album) => (
              <div
                key={`${album.artist}-${album.album}`}
                onClick={() => handlePlayCollection(album.tracks, album.album)}
                className="group relative flex flex-col rounded-2xl border border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 p-3 transition-[background-color,border-color,box-shadow] cursor-pointer hover:border-[var(--accent-border)] hover:shadow-lg"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-sm mb-2">
                  <ArtworkImage
                    src={album.coverArt}
                    coverKey={album.tracks[0]?.coverKey}
                    alt={album.album}
                    fill
                    sizes="180px"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] shadow-md">
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    </div>
                  </div>
                </div>
                <p className="text-xs font-bold text-white truncate group-hover:text-[var(--accent-strong)] transition-colors">
                  {album.album}
                </p>
                <p className="text-2xs text-slate-400 truncate tabular-nums">
                  {album.artist} · {album.tracks.length} {album.tracks.length === 1 ? 'track' : 'tracks'}
                </p>
              </div>
            ))}
          </div>
          )}
        </motion.section>

        {/* Artists (5 Cols) */}
        <motion.section
          initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.3 }}
          className="lg:col-span-5 space-y-3.5"
        >
          <SectionHeader
            icon={<User className="h-4.5 w-4.5" />}
            title="Top Artists"
            description={
              statsWindow === 'recent'
                ? 'Last 30 days · Most played artists'
                : 'All-Time · Lifetime artist plays'
            }
            action={
              <div className="flex items-center gap-2">
                <SegmentedControl
                  size="xs"
                  aria-label="Top artists timeframe"
                  value={statsWindow}
                  onChange={setStatsWindow}
                  options={[
                    { value: 'recent', label: '30d' },
                    { value: 'all', label: 'All-Time' },
                  ]}
                />
                <button
                  type="button"
                  onClick={() => actions.openArtist()}
                  className="text-xs font-bold text-[var(--accent-strong)] hover:underline flex items-center gap-1 transition-colors group cursor-pointer whitespace-nowrap shrink-0"
                  title="View all artists and discographies"
                >
                  <span>All</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>
            }
          />

          {topArtistItems.length === 0 ? (
            <EmptyState
              compact
              icon={<User className="h-5 w-5" />}
              title={
                allArtists.length === 0
                  ? 'No Artists in Library Yet'
                  : statsWindow === 'recent'
                  ? 'No Artist Plays in Last 30 Days'
                  : 'No Artist Plays Recorded Yet'
              }
              description={
                allArtists.length === 0
                  ? 'Artists will appear here once you add music.'
                  : statsWindow === 'recent' && hasAnyAllTimePlays
                  ? 'Switch to All-Time to inspect your lifetime top artists.'
                  : 'Play tracks to rank your top artists automatically.'
              }
              action={
                statsWindow === 'recent' && hasAnyAllTimePlays ? (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => setStatsWindow('all')}
                  >
                    View All-Time Artists
                  </Button>
                ) : allArtists.length > 0 ? (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => actions.openArtist()}
                  >
                    Browse All Artists
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {topArtistItems.map(({ artist, plays }) => (
                <div
                  key={artist.artist}
                  onClick={() => actions.openArtist(artist.artist)}
                  className="group flex flex-col items-center text-center rounded-2xl border border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 p-3 transition-[background-color,border-color,box-shadow] cursor-pointer hover:border-[var(--accent-border)] hover:shadow-lg relative"
                >
                  <div className="relative h-16 w-16 overflow-hidden rounded-full bg-slate-950 border border-white/10 shadow-md mb-2">
                    <ArtworkImage
                      src={artist.coverArt}
                      coverKey={artist.topTrack?.coverKey ?? artist.tracks[0]?.coverKey}
                      alt={artist.artist}
                      fill
                      sizes="64px"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePlayCollection(artist.tracks, `${artist.artist} Radio`);
                      }}
                      className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity"
                      title={`Play ${artist.artist}`}
                    >
                      <Play className="h-4 w-4 fill-[var(--accent)] text-[var(--accent)] ml-0.5" />
                    </button>
                  </div>
                  <p className="text-xs font-bold text-white truncate max-w-full group-hover:text-[var(--accent-strong)] transition-colors">
                    {artist.artist}
                  </p>
                  <p className="text-2xs text-slate-400 tabular-nums mt-0.5">
                    {plays} {plays === 1 ? 'play' : 'plays'} · {artist.tracks.length} {artist.tracks.length === 1 ? 'song' : 'songs'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </motion.section>
      </div>

      {/* ========================================================================= */}
      {/* 7. LISTENING STATS & ANALYTICS WIDGET                                     */}
      {/* ========================================================================= */}
      <motion.section
        initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.35 }}
        className="rounded-3xl border border-slate-800/90 bg-gradient-to-r from-slate-900/96 via-slate-900/92 to-slate-950/98 p-5 sm:p-7 shadow-xl"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-surface)] text-[var(--accent-strong)]">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white tracking-tight">
                Listening Stats & Library Health
              </h2>
              <p className="text-xs text-slate-400">Persisted listening history and library health</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => actions.setActiveTab('equalizer')}
              leftIcon={<Sliders className="h-3.5 w-3.5 text-cyan-400" />}
            >
              <span>Equalizer DSP</span>
            </Button>
          </div>
        </div>

        {/* 4 Stat Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 pt-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-400">Total Playtime</p>
            <p className="text-lg sm:text-xl font-black text-white mt-1 tabular-nums">{formattedTotalTime}</p>
            <p className="text-2xs text-slate-500 mt-0.5">Across entire library</p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-400">Total Tracks</p>
            <p className="text-lg sm:text-xl font-black text-[var(--accent-strong)] mt-1 tabular-nums">{tracks.length}</p>
            <p className="text-2xs text-slate-500 mt-0.5 tabular-nums">{albumsList.length} unique albums</p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-400">Lifetime Plays</p>
            <p className="text-lg sm:text-xl font-black text-emerald-400 mt-1 tabular-nums">{totalAllTimePlays}</p>
            <p className="text-2xs text-slate-500 mt-0.5 tabular-nums">{recentlyPlayedTracks.length} in recent history</p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-400">Favorites</p>
            <p className="text-lg sm:text-xl font-black text-rose-400 mt-1 tabular-nums">{favoriteTracks.length}</p>
            <p className="text-2xs text-slate-500 mt-0.5 tabular-nums">{Math.round((favoriteTracks.length / (tracks.length || 1)) * 100)}% liked ratio</p>
          </div>
        </div>
      </motion.section>
    </PageShell>
  );
}
