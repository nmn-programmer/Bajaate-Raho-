'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track, Playlist } from '@/types/audio';
import { notify } from '@/lib/toast';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play,
  Pause,
  Shuffle,
  Pin,
  PinOff,
  Heart,
  Clock,
  Sparkles,
  Flame,
  Radio,
  BookOpen,
  Moon,
  Sun,
  Sunset,
  Zap,
  TrendingUp,
  FolderPlus,
  Compass,
  Disc,
  User,
  ListMusic,
  Plus,
  Check,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  HardDrive,
  Youtube,
  Music,
  Sliders,
  Sparkle,
  Layers,
  Search,
  X,
  Users,
} from 'lucide-react';

export function HomeView() {
  const [
    {
      tracks,
      currentTrack,
      isPlaying,
      playlists,
      history,
      cachedOfflineTrackIds,
      customization,
      isBrowseAllArtistsOpen,
    },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    playlists: s.playlists,
    history: s.history,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    customization: s.customization,
    isBrowseAllArtistsOpen: s.isBrowseAllArtistsOpen,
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

  const [selectedMixCategory, setSelectedMixCategory] = useState<string>('all');
  const [pinMenuPlaylistId, setPinMenuPlaylistId] = useState<string | null>(null);

  // Artist Discovery States
  const [artistSearchQuery, setArtistSearchQuery] = useState('');
  const [artistSortBy, setArtistSortBy] = useState<'tracks' | 'alpha' | 'duration'>('tracks');
  const [selectedArtistNames, setSelectedArtistNames] = useState<string[]>([]);

  // 1. Calculate time-of-day greeting dynamically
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
    const interval = setInterval(updateGreeting, 60000);
    return () => clearInterval(interval);
  }, []);

  // 2. Extract Pinned Playlists
  const pinnedPlaylists = useMemo(() => {
    return playlists.filter((pl) => pl.isPinned);
  }, [playlists]);

  const unpinnedPlaylists = useMemo(() => {
    return playlists.filter((pl) => !pl.isPinned);
  }, [playlists]);

  // 3. Recently Played Tracks (from history or recent timestamps)
  const recentlyPlayedTracks = useMemo(() => {
    if (history && history.length > 0) {
      return history.slice(0, 10);
    }
    // Fallback to tracks sorted by lastPlayedAt or initial tracks
    return [...tracks]
      .sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0))
      .slice(0, 10);
  }, [history, tracks]);

  // 4. Favorites List
  const favoriteTracks = useMemo(() => {
    return tracks.filter((t) => t.isFavorite);
  }, [tracks]);

  // 5. Most Played / Top Tracks
  const topPlayedTracks = useMemo(() => {
    return [...tracks]
      .sort((a, b) => (b.playCount || 0) - (a.playCount || 0))
      .slice(0, 8);
  }, [tracks]);

  // 6. On Repeat (Tracks with highest play count or played multiple times)
  const onRepeatTracks = useMemo(() => {
    const highRotation = tracks.filter((t) => (t.playCount || 0) >= 2);
    if (highRotation.length >= 3) {
      return highRotation.sort((a, b) => (b.playCount || 0) - (a.playCount || 0)).slice(0, 6);
    }
    return topPlayedTracks.slice(0, 6);
  }, [tracks, topPlayedTracks]);

  // 7. Recently Added Songs
  const recentlyAddedTracks = useMemo(() => {
    return [...tracks]
      .sort((a, b) => {
        const timeA = a.addedAt ? new Date(a.addedAt).getTime() : 0;
        const timeB = b.addedAt ? new Date(b.addedAt).getTime() : 0;
        return timeB - timeA;
      })
      .slice(0, 8);
  }, [tracks]);

  // 8. Smart Curated Mixes
  const smartMixes = useMemo(() => {
    // A: Evening Mix / Chill (Mellow BPM < 115, energy < 65 or mood tags)
    const eveningTracks = tracks.filter((t) => {
      const bpm = t.bpm || 95;
      const energy = t.energy !== undefined ? t.energy : 50;
      return bpm <= 115 && energy <= 65;
    });

    // B: Study Time & Focus Flow (BPM 70-110, Lo-Fi, Ambient, Electronic)
    const studyTracks = tracks.filter((t) => {
      const genre = (t.genre || '').toLowerCase();
      const title = (t.title || '').toLowerCase();
      const bpm = t.bpm || 85;
      return (
        genre.includes('chill') ||
        genre.includes('lo-fi') ||
        genre.includes('ambient') ||
        genre.includes('acoustic') ||
        genre.includes('electronic') ||
        title.includes('study') ||
        (bpm >= 65 && bpm <= 105)
      );
    });

    // C: For You Now (Adaptive mix combining favorites, top tracks, and recent vibes)
    const forYouTracks = Array.from(
      new Set([...favoriteTracks.slice(0, 5), ...topPlayedTracks.slice(0, 5), ...tracks.slice(0, 4)])
    );

    // D: Rediscover (Tracks not in history or low play count)
    const historyIds = new Set(history.map((h) => h.id));
    const rediscoverTracks = tracks.filter((t) => !historyIds.has(t.id) || (t.playCount || 0) <= 1);

    // E: Energy Surge / Workout (High BPM > 120 or Energy > 70)
    const energyTracks = tracks.filter((t) => {
      const bpm = t.bpm || 110;
      const energy = t.energy !== undefined ? t.energy : 50;
      return bpm >= 120 || energy >= 70;
    });

    return [
      {
        id: 'mix-for-you',
        title: 'For You Now',
        subtitle: 'Personalized blend based on your taste & daily rhythms',
        tracks: forYouTracks.length > 0 ? forYouTracks : tracks.slice(0, 6),
        icon: Sparkles,
        gradient: 'from-orange-500 via-rose-500 to-pink-600',
        badge: 'Recommended',
        tag: 'Dynamic Taste',
      },
      {
        id: 'mix-evening',
        title: 'Evening Sunset Chill',
        subtitle: 'Mellow melodies, warm harmonies & relaxing downtime',
        tracks: eveningTracks.length > 0 ? eveningTracks : tracks.slice(0, 5),
        icon: Sunset,
        gradient: 'from-amber-500 via-orange-600 to-purple-800',
        badge: 'Evening Vibe',
        tag: 'Downtime',
      },
      {
        id: 'mix-study',
        title: 'Study Time & Focus',
        subtitle: 'Instrumental clarity, Lo-Fi beats & deep flow state',
        tracks: studyTracks.length > 0 ? studyTracks : tracks.slice(0, 5),
        icon: BookOpen,
        gradient: 'from-emerald-500 via-teal-600 to-cyan-800',
        badge: 'Focus State',
        tag: 'Deep Flow',
      },
      {
        id: 'mix-rediscover',
        title: 'Rediscover Vault',
        subtitle: 'Hidden treasures & gems from your library waiting to be heard',
        tracks: rediscoverTracks.length > 0 ? rediscoverTracks : tracks.slice(0, 5),
        icon: Compass,
        gradient: 'from-indigo-500 via-purple-600 to-rose-700',
        badge: 'Forgotten Gems',
        tag: 'Explore',
      },
      {
        id: 'mix-energy',
        title: 'Energy Surge & Cardio',
        subtitle: 'High-tempo driving rhythms and explosive basslines',
        tracks: energyTracks.length > 0 ? energyTracks : tracks.slice(0, 5),
        icon: Zap,
        gradient: 'from-rose-500 via-red-600 to-amber-600',
        badge: 'High Octane',
        tag: 'Upbeat',
      },
      {
        id: 'mix-on-repeat',
        title: 'On Repeat',
        subtitle: 'The tracks you simply cannot get enough of lately',
        tracks: onRepeatTracks.length > 0 ? onRepeatTracks : tracks.slice(0, 5),
        icon: Flame,
        gradient: 'from-violet-600 via-fuchsia-600 to-rose-600',
        badge: 'Heavy Rotation',
        tag: 'Frequent',
      },
    ];
  }, [tracks, favoriteTracks, topPlayedTracks, history, onRepeatTracks]);

  // 9. Albums Grouping
  const albumsList = useMemo(() => {
    const map = new Map<string, { album: string; artist: string; coverArt: string; tracks: Track[] }>();
    tracks.forEach((t) => {
      const albumName = t.album || 'Single Releases';
      if (!map.has(albumName)) {
        map.set(albumName, {
          album: albumName,
          artist: t.artist || 'Various Artists',
          coverArt: t.coverArt,
          tracks: [t],
        });
      } else {
        const item = map.get(albumName)!;
        item.tracks.push(t);
      }
    });
    return Array.from(map.values()).slice(0, 8);
  }, [tracks]);

  // 10. Artists Grouping (Full catalog and top ranked)
  const allArtistsList = useMemo(() => {
    const map = new Map<string, { artist: string; coverArt: string; tracks: Track[]; totalDuration: number }>();
    tracks.forEach((t) => {
      const artistName = (t.artist || 'Unknown Artist').trim();
      if (!map.has(artistName)) {
        map.set(artistName, {
          artist: artistName,
          coverArt: t.coverArt || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&auto=format&fit=crop&q=80',
          tracks: [t],
          totalDuration: t.duration || 0,
        });
      } else {
        const item = map.get(artistName)!;
        item.tracks.push(t);
        item.totalDuration += (t.duration || 0);
      }
    });
    return Array.from(map.values()).sort((a, b) => b.tracks.length - a.tracks.length);
  }, [tracks]);

  const topArtistsList = useMemo(() => {
    return allArtistsList.slice(0, 6);
  }, [allArtistsList]);

  const filteredAllArtists = useMemo(() => {
    let list = allArtistsList;
    if (artistSearchQuery.trim()) {
      const q = artistSearchQuery.toLowerCase().trim();
      list = list.filter((a) => a.artist.toLowerCase().includes(q));
    }
    return [...list].sort((a, b) => {
      if (artistSortBy === 'alpha') {
        return a.artist.localeCompare(b.artist);
      }
      if (artistSortBy === 'duration') {
        return b.totalDuration - a.totalDuration;
      }
      return b.tracks.length - a.tracks.length;
    });
  }, [allArtistsList, artistSearchQuery, artistSortBy]);

  // 11. Top Spotlight Track
  const spotlightTrack = useMemo(() => {
    if (currentTrack) return currentTrack;
    if (favoriteTracks.length > 0) return favoriteTracks[0];
    if (topPlayedTracks.length > 0) return topPlayedTracks[0];
    return tracks[0] || null;
  }, [currentTrack, favoriteTracks, topPlayedTracks, tracks]);

  // 12. Library Analytics Metrics
  const totalDurationSec = useMemo(() => {
    return tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  }, [tracks]);

  const formattedTotalTime = useMemo(() => {
    const hours = (totalDurationSec / 3600).toFixed(1);
    return `${hours} hrs`;
  }, [totalDurationSec]);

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
    const plTracks = tracks.filter((t) => pl.trackIds.includes(t.id));
    if (plTracks.length === 0) {
      notify.warning('Empty Playlist', 'Add some songs to this playlist first.');
      return;
    }
    const finalQueue = shuffle ? [...plTracks].sort(() => Math.random() - 0.5) : plTracks;
    actions.playTrack(finalQueue[0], finalQueue);
    notify.success(shuffle ? `Shuffling ${pl.name}` : `Playing ${pl.name}`, `${plTracks.length} tracks`);
  };

  const handlePlayMix = (mixTracks: Track[], mixTitle: string, shuffle = false) => {
    if (mixTracks.length === 0) return;
    const finalQueue = shuffle ? [...mixTracks].sort(() => Math.random() - 0.5) : mixTracks;
    actions.playTrack(finalQueue[0], finalQueue);
    notify.success(shuffle ? `Shuffling ${mixTitle}` : `Playing ${mixTitle}`, `${mixTracks.length} tracks loaded`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    actions.importLocalAudioFiles(Array.from(files));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const reduceMotion = Boolean(customization?.reduceMotion);

  return (
    <div id="home-view-container" className="w-full space-y-8 pb-16 select-none">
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
      <motion.div
        initial={reduceMotion ? {} : { opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative overflow-hidden rounded-3xl border border-slate-800/90 bg-gradient-to-br from-slate-900/95 via-slate-900/80 to-slate-950/95 p-5 sm:p-7 shadow-2xl backdrop-blur-2xl"
      >
        {/* Ambient Top Glow Orbs */}
        <div className="pointer-events-none absolute -top-24 -left-24 h-64 w-64 rounded-full bg-orange-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-rose-500/20 blur-3xl" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
          {/* Greeting Text & Dynamic Time Icon */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-tr from-orange-500/20 to-rose-500/20 border border-orange-500/30 text-orange-400 shadow-md">
                {currentTimeGreeting.icon === 'sun' && <Sun className="h-4.5 w-4.5 animate-spin-slow" />}
                {currentTimeGreeting.icon === 'sunset' && <Sunset className="h-4.5 w-4.5" />}
                {currentTimeGreeting.icon === 'moon' && <Moon className="h-4.5 w-4.5" />}
                {currentTimeGreeting.icon === 'sparkles' && <Sparkles className="h-4.5 w-4.5" />}
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2">
                  {currentTimeGreeting.greeting}, <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-rose-400 to-pink-500">Listener</span>
                </h1>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-xl">
              {currentTimeGreeting.subtext} • <span className="text-slate-300 font-semibold">{tracks.length} lossless tracks</span> ready in your local library.
            </p>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <button
              id="home-btn-shuffle-all"
              onClick={handleShufflePlayAll}
              disabled={tracks.length === 0}
              className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-lg shadow-orange-500/25 hover:brightness-110 active:scale-95 transition-all disabled:opacity-50"
            >
              <Shuffle className="h-4 w-4" />
              <span>Shuffle Play All</span>
            </button>

            <button
              onClick={() => actions.setActiveTab('ai_magic')}
              className="flex items-center gap-1.5 rounded-2xl border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-purple-300 hover:text-white transition-all active:scale-95 shadow-sm"
            >
              <Sparkles className="h-4 w-4 text-purple-400" />
              <span>AI Mood Magic</span>
            </button>

            <button
              onClick={() => actions.openYouTubeImportModal()}
              className="flex items-center gap-1.5 rounded-2xl border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-red-300 hover:text-white transition-all active:scale-95 shadow-sm hidden sm:flex"
            >
              <Youtube className="h-4 w-4 text-red-400" />
              <span>Import YouTube</span>
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-2xl border border-slate-700/80 bg-slate-800/80 hover:bg-slate-700 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-slate-200 hover:text-white transition-all active:scale-95 shadow-sm hidden md:flex"
            >
              <FolderPlus className="h-4 w-4 text-orange-400" />
              <span>Add Audio Files</span>
            </button>
          </div>
        </div>
      </motion.div>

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
            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
              <Pin className="h-3.5 w-3.5 fill-current" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight flex items-center gap-2">
                Pinned Playlists
                <span className="rounded-full bg-orange-500/15 border border-orange-500/30 px-2 py-0.2 text-[10px] font-mono font-bold text-orange-400">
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
                  onClick={() => setPinMenuPlaylistId(pinMenuPlaylistId ? null : 'toggle')}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white transition-all"
                >
                  <Plus className="h-3.5 w-3.5 text-orange-400" />
                  <span>Pin Another</span>
                </button>

                {/* Dropdown Menu to Pin other playlists */}
                <AnimatePresence>
                  {pinMenuPlaylistId && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: 6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: 6 }}
                      className="absolute right-0 top-full mt-2 w-56 rounded-2xl border border-slate-800 bg-slate-900/95 p-2 shadow-2xl backdrop-blur-xl z-30 space-y-1"
                    >
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800/80">
                        Select Playlist to Pin
                      </p>
                      <div className="max-h-48 overflow-y-auto space-y-1 scrollbar-spotify">
                        {unpinnedPlaylists.map((pl) => (
                          <button
                            key={pl.id}
                            onClick={() => {
                              actions.togglePinPlaylist(pl.id);
                              setPinMenuPlaylistId(null);
                            }}
                            className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800 hover:text-orange-300 transition-colors text-left"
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
              onClick={() => actions.setActiveTab('playlists')}
              className="text-xs font-bold text-slate-400 hover:text-orange-400 flex items-center gap-1 transition-colors"
            >
              <span>All Playlists</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Pinned Playlists Shelf */}
        {pinnedPlaylists.length === 0 ? (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-3xl border border-dashed border-slate-800 bg-slate-900/40 p-6 text-center sm:text-left">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-500/10 text-orange-400">
                <Pin className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">No Pinned Playlists Yet</h3>
                <p className="text-xs text-slate-400">
                  Pin your favorite playlists to keep them docked right at the top of your Home screen for instant 1-tap playback.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {playlists.slice(0, 2).map((pl) => (
                <button
                  key={pl.id}
                  onClick={() => actions.togglePinPlaylist(pl.id)}
                  className="flex items-center gap-1.5 rounded-xl border border-orange-500/30 bg-orange-500/10 px-3 py-1.5 text-xs font-bold text-orange-300 hover:bg-orange-500/20 transition-all"
                >
                  <Pin className="h-3 w-3" />
                  <span>Pin &ldquo;{pl.name}&rdquo;</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {pinnedPlaylists.map((pl) => {
              const plTracks = tracks.filter((t) => pl.trackIds.includes(t.id));
              const isCurrentlyPlaying = plTracks.some((t) => t.id === currentTrack?.id) && isPlaying;
              const cover = pl.coverArt || (plTracks[0]?.coverArt || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800');

              return (
                <div
                  key={pl.id}
                  className="group relative overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/80 hover:bg-slate-900/95 p-3.5 transition-all duration-300 hover:border-orange-500/50 hover:shadow-xl hover:shadow-orange-500/10"
                >
                  <div className="flex items-center gap-3.5">
                    {/* Cover Art with Play Overlay */}
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-md">
                      <img
                        src={cover}
                        alt={pl.name}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      {/* 1-Tap Play Button Overlay */}
                      <button
                        onClick={() => handlePlayPlaylist(pl)}
                        className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-[2px]"
                        title="Play Playlist"
                      >
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-500 text-slate-950 shadow-md">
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
                        <span className="text-orange-400">
                          <Pin className="h-3 w-3 fill-current" />
                        </span>
                        <h3 className="text-xs sm:text-sm font-bold text-white truncate group-hover:text-orange-400 transition-colors">
                          {pl.name}
                        </h3>
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        {plTracks.length} tracks • {pl.isFavorites ? 'Liked collection' : pl.description || 'Custom playlist'}
                      </p>

                      {/* Quick Actions Row */}
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          onClick={() => handlePlayPlaylist(pl)}
                          className="flex items-center gap-1 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 px-2 py-0.5 text-[10px] font-bold text-orange-300 transition-colors"
                        >
                          <Play className="h-2.5 w-2.5 fill-current" />
                          <span>Play</span>
                        </button>

                        <button
                          onClick={() => handlePlayPlaylist(pl, true)}
                          className="flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-300 transition-colors"
                          title="Shuffle Playlist"
                        >
                          <Shuffle className="h-2.5 w-2.5" />
                          <span>Shuffle</span>
                        </button>

                        <button
                          onClick={() => actions.togglePinPlaylist(pl.id)}
                          className="ml-auto text-slate-500 hover:text-slate-300 p-1 rounded-md transition-colors"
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
            {/* Ambient Cover Art Blur Background */}
            <div
              className="pointer-events-none absolute inset-0 opacity-25 filter blur-3xl scale-150 transition-all duration-700 group-hover:opacity-35"
              style={{
                backgroundImage: `url(${spotlightTrack.coverArt})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            />

            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-orange-500/20 to-rose-500/20 border border-orange-500/30 px-3 py-1 text-[11px] font-bold text-orange-400">
                  <Sparkles className="h-3 w-3" />
                  <span>Spotlight For You</span>
                </span>

                {spotlightTrack.isFavorite && (
                  <span className="flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-500/30 px-2.5 py-0.5 text-[10px] font-bold text-rose-300">
                    <Heart className="h-3 w-3 fill-rose-500 text-rose-500" />
                    <span>Favorited</span>
                  </span>
                )}
              </div>

              {/* Cover Artwork & Specs */}
              <div className="flex items-center gap-4">
                <div className="relative h-24 w-24 sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-2xl border border-white/10 shadow-xl bg-slate-950">
                  <img
                    src={spotlightTrack.coverArt}
                    alt={spotlightTrack.title}
                    className="h-full w-full object-cover"
                  />
                  {isPlaying && currentTrack?.id === spotlightTrack.id && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[1px]">
                      <div className="flex items-end gap-1 h-6">
                        <span className="w-1 bg-orange-400 rounded-full animate-wave-1" />
                        <span className="w-1 bg-orange-400 rounded-full animate-wave-2" />
                        <span className="w-1 bg-orange-400 rounded-full animate-wave-3" />
                        <span className="w-1 bg-orange-400 rounded-full animate-wave-4" />
                      </div>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="text-base sm:text-lg font-black text-white truncate group-hover:text-orange-400 transition-colors">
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
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-slate-300">
                        {spotlightTrack.bpm} BPM
                      </span>
                    )}
                    {spotlightTrack.energy !== undefined && (
                      <span className="rounded-md bg-orange-500/10 text-orange-300 px-2 py-0.5 text-[10px] font-bold">
                        {spotlightTrack.energy}% Energy
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Playback Controls & Utility Actions */}
            <div className="relative z-10 pt-5 mt-4 border-t border-slate-800/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handlePlayTrack(spotlightTrack)}
                  className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 to-rose-500 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-lg shadow-orange-500/30 hover:brightness-110 active:scale-95 transition-all"
                >
                  {isPlaying && currentTrack?.id === spotlightTrack.id ? (
                    <>
                      <Pause className="h-4 w-4 fill-current" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                      <span>Play Now</span>
                    </>
                  )}
                </button>

                <button
                  onClick={() => {
                    actions.addToQueue(spotlightTrack);
                    notify.success('Added to Queue', spotlightTrack.title);
                  }}
                  className="flex items-center gap-1.5 rounded-2xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 transition-all"
                >
                  <ListMusic className="h-3.5 w-3.5 text-orange-400" />
                  <span>Queue Next</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => actions.toggleFavorite(spotlightTrack.id)}
                  className={`p-2 rounded-xl border transition-all ${
                    spotlightTrack.isFavorite
                      ? 'border-rose-500/50 bg-rose-500/15 text-rose-400'
                      : 'border-slate-800 bg-slate-800/60 text-slate-400 hover:text-white'
                  }`}
                  title={spotlightTrack.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                >
                  <Heart className={`h-4 w-4 ${spotlightTrack.isFavorite ? 'fill-current' : ''}`} />
                </button>

                <button
                  onClick={() => actions.openAddToPlaylistModal(spotlightTrack)}
                  className="p-2 rounded-xl border border-slate-800 bg-slate-800/60 text-slate-400 hover:text-orange-400 hover:border-orange-500/40 transition-all"
                  title="Add to Playlist"
                >
                  <FolderPlus className="h-4 w-4" />
                </button>

                <button
                  onClick={() => actions.openSongAssistant(spotlightTrack)}
                  className="p-2 rounded-xl border border-orange-500/30 bg-orange-500/10 text-orange-400 hover:bg-orange-500/20 transition-all"
                  title="Smart Identifier (Metadata & Lyrics)"
                >
                  <Sparkles className="h-4 w-4" />
                </button>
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
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-orange-400" />
              <h2 className="text-base font-extrabold text-white tracking-tight">
                Jump Back In (History & Recents)
              </h2>
            </div>
            <button
              onClick={() => actions.setActiveTab('library')}
              className="text-xs font-bold text-slate-400 hover:text-orange-400 flex items-center gap-1 transition-colors"
            >
              <span>View Library</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Quick-Jump Compact Tile Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {recentlyPlayedTracks.slice(0, 6).map((track) => {
              const isCurrent = currentTrack?.id === track.id;
              const isItemPlaying = isCurrent && isPlaying;

              return (
                <div
                  key={track.id}
                  onClick={() => handlePlayTrack(track, recentlyPlayedTracks)}
                  className={`group relative flex items-center gap-3 rounded-2xl border p-2.5 transition-all duration-200 cursor-pointer overflow-hidden ${
                    isCurrent
                      ? 'border-orange-500/60 bg-gradient-to-r from-orange-500/15 via-slate-900 to-slate-900 shadow-md'
                      : 'border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 hover:border-slate-700'
                  }`}
                >
                  {/* Square Cover Art */}
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-sm">
                    <img src={track.coverArt} alt={track.title} className="h-full w-full object-cover" />
                    {isItemPlaying && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                        <span className="h-2 w-2 rounded-full bg-orange-400 animate-ping" />
                      </div>
                    )}
                  </div>

                  {/* Title & Artist */}
                  <div className="min-w-0 flex-1">
                    <p className={`text-xs font-bold truncate ${isCurrent ? 'text-orange-400' : 'text-slate-200 group-hover:text-white'}`}>
                      {track.title}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {track.artist}
                    </p>
                  </div>

                  {/* Floating Hover Play Button */}
                  <div className="pr-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-500 text-slate-950 shadow-md">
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
        </motion.div>
      </div>

      {/* ========================================================================= */}
      {/* 4. SMART MIXES & MOOD RADIOS                                              */}
      {/* ========================================================================= */}
      <motion.section
        initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.25 }}
        className="space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radio className="h-4.5 w-4.5 text-orange-400 animate-pulse" />
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                Curated Smart Mixes & Radios
              </h2>
              <p className="text-xs text-slate-400">
                Algorithmically balanced based on BPM, energy acoustics, and mood tags
              </p>
            </div>
          </div>

          {/* Filter pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-spotify">
            {['all', 'chill', 'focus', 'energy', 'repeat'].map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedMixCategory(cat)}
                className={`rounded-xl px-3 py-1 text-xs font-bold transition-all uppercase tracking-wider ${
                  selectedMixCategory === cat
                    ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20'
                    : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Smart Mix Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {smartMixes.map((mix) => {
            const Icon = mix.icon;
            const isPlayingThisMix = mix.tracks.some((t) => t.id === currentTrack?.id) && isPlaying;

            return (
              <div
                key={mix.id}
                className="group relative overflow-hidden rounded-3xl border border-slate-800/90 bg-gradient-to-br from-slate-900/95 to-slate-950/95 p-5 shadow-xl hover:border-orange-500/50 hover:shadow-2xl hover:shadow-orange-500/10 transition-all duration-300 flex flex-col justify-between"
              >
                {/* Header Badge */}
                <div className="flex items-center justify-between mb-4">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br ${mix.gradient} text-white shadow-lg`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-slate-800/80 border border-slate-700/80 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
                    {mix.badge}
                  </span>
                </div>

                {/* Mix Info */}
                <div className="space-y-1 mb-4">
                  <h3 className="text-base font-black text-white group-hover:text-orange-400 transition-colors">
                    {mix.title}
                  </h3>
                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                    {mix.subtitle}
                  </p>
                </div>

                {/* Track Avatars Stack & Play Controls */}
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between">
                  <div className="flex items-center">
                    <div className="flex -space-x-2 overflow-hidden">
                      {mix.tracks.slice(0, 4).map((t, idx) => (
                        <img
                          key={idx}
                          src={t.coverArt}
                          alt={t.title}
                          className="inline-block h-6 w-6 rounded-full ring-2 ring-slate-900 object-cover"
                        />
                      ))}
                    </div>
                    <span className="ml-2 text-[11px] font-bold text-slate-400">
                      {mix.tracks.length} tracks
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handlePlayMix(mix.tracks, mix.title, true)}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                      title="Shuffle Mix"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                    </button>

                    <button
                      onClick={() => handlePlayMix(mix.tracks, mix.title, false)}
                      className="flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition-all shadow-md shadow-orange-500/20 active:scale-95"
                    >
                      {isPlayingThisMix ? (
                        <>
                          <Pause className="h-3.5 w-3.5 fill-current" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                          <span>Play Mix</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </motion.section>

      {/* ========================================================================= */}
      {/* 5. TOP TRACKS & ON REPEAT LEADERBOARD                                     */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Top Tracks Ranking (7 Cols) */}
        <motion.section
          initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.3 }}
          className="lg:col-span-7 space-y-3.5 rounded-3xl border border-slate-800/90 bg-slate-900/80 p-5 sm:p-6 shadow-xl"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4.5 w-4.5 text-orange-400" />
              <div>
                <h2 className="text-base font-black text-white tracking-tight">
                  Most Played / Top Tracks
                </h2>
                <p className="text-xs text-slate-400">Ranked by your total session play counts</p>
              </div>
            </div>

            <button
              onClick={() => handlePlayMix(topPlayedTracks, 'Top Played Tracks')}
              className="flex items-center gap-1.5 rounded-xl bg-orange-500/15 hover:bg-orange-500/25 px-3 py-1.5 text-xs font-bold text-orange-300 transition-colors"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Play All</span>
            </button>
          </div>

          <div className="space-y-1.5">
            {topPlayedTracks.slice(0, 6).map((track, index) => {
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
                  onClick={() => handlePlayTrack(track, topPlayedTracks)}
                  className={`group flex items-center justify-between gap-3 rounded-2xl p-2.5 sm:px-3.5 transition-all cursor-pointer ${
                    isCurrent
                      ? 'bg-orange-500/15 border border-orange-500/40'
                      : 'hover:bg-slate-800/70 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Rank Number */}
                    <span className={`w-5 text-center text-xs font-mono ${rankBadge}`}>
                      {index + 1}
                    </span>

                    {/* Small Cover */}
                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-slate-950 border border-white/10">
                      <img src={track.coverArt} alt={track.title} className="h-full w-full object-cover" />
                      {isItemPlaying && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                          <span className="h-2 w-2 rounded-full bg-orange-400 animate-ping" />
                        </div>
                      )}
                    </div>

                    {/* Info */}
                    <div className="min-w-0">
                      <p className={`text-xs sm:text-sm font-bold truncate ${isCurrent ? 'text-orange-400' : 'text-slate-200 group-hover:text-white'}`}>
                        {track.title}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {track.artist}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-[11px] font-mono text-slate-400 hidden sm:inline">
                      {track.playCount || 1} plays
                    </span>

                    <button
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
                      onClick={(e) => {
                        e.stopPropagation();
                        actions.openAddToPlaylistModal(track);
                      }}
                      className="p-1 text-slate-500 hover:text-orange-400 transition-colors"
                      title="Add to Playlist"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.section>

        {/* Favorites Songs Quick Access (5 Cols) */}
        <motion.section
          initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.35 }}
          className="lg:col-span-5 space-y-3.5 rounded-3xl border border-slate-800/90 bg-slate-900/80 p-5 sm:p-6 shadow-xl flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Heart className="h-4.5 w-4.5 text-rose-500 fill-rose-500" />
              <div>
                <h2 className="text-base font-black text-white tracking-tight">
                  Favorite Songs
                </h2>
                <p className="text-xs text-slate-400">{favoriteTracks.length} liked tracks</p>
              </div>
            </div>

            <button
              onClick={() => handlePlayMix(favoriteTracks, 'Favorites')}
              disabled={favoriteTracks.length === 0}
              className="flex items-center gap-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 px-3 py-1.5 text-xs font-bold text-rose-300 transition-colors disabled:opacity-50"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Play All</span>
            </button>
          </div>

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
                        <img src={track.coverArt} alt={track.title} className="h-full w-full object-cover" />
                      </div>
                      <div className="min-w-0">
                        <p className={`text-xs font-bold truncate ${isCurrent ? 'text-rose-400' : 'text-slate-200 group-hover:text-white'}`}>
                          {track.title}
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {track.artist}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                        {track.format}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <button
            onClick={() => actions.setActiveTab('playlists')}
            className="w-full text-center text-xs font-bold text-slate-400 hover:text-white py-2 rounded-xl bg-slate-800/40 hover:bg-slate-800 transition-colors"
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
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkle className="h-4.5 w-4.5 text-orange-400" />
            <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
              Recently Added Songs
            </h2>
          </div>
          <button
            onClick={() => actions.setActiveTab('library')}
            className="text-xs font-bold text-slate-400 hover:text-orange-400 flex items-center gap-1 transition-colors"
          >
            <span>See All</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Recently Added Track Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
          {recentlyAddedTracks.map((track) => {
            const isCurrent = currentTrack?.id === track.id;
            const isItemPlaying = isCurrent && isPlaying;

            return (
              <div
                key={track.id}
                onClick={() => handlePlayTrack(track, recentlyAddedTracks)}
                className="group relative flex flex-col rounded-2xl border border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 p-2.5 transition-all cursor-pointer hover:border-orange-500/40 hover:shadow-lg"
              >
                {/* Square Artwork */}
                <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-sm mb-2.5">
                  <img
                    src={track.coverArt}
                    alt={track.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  {/* Play Button Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-500 text-slate-950 shadow-md">
                      {isItemPlaying ? (
                        <Pause className="h-4 w-4 fill-current" />
                      ) : (
                        <Play className="h-4 w-4 fill-current ml-0.5" />
                      )}
                    </div>
                  </div>
                </div>

                {/* Track Details */}
                <p className={`text-xs font-bold truncate ${isCurrent ? 'text-orange-400' : 'text-slate-200 group-hover:text-white'}`}>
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
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Disc className="h-4.5 w-4.5 text-orange-400" />
              <h2 className="text-base font-extrabold text-white tracking-tight">
                Albums in Your Vault
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {albumsList.slice(0, 6).map((album, idx) => (
              <div
                key={idx}
                onClick={() => handlePlayMix(album.tracks, album.album)}
                className="group relative flex flex-col rounded-2xl border border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 p-3 transition-all cursor-pointer hover:border-orange-500/40 hover:shadow-lg"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-sm mb-2">
                  <img
                    src={album.coverArt}
                    alt={album.album}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-500 text-slate-950 shadow-md">
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    </div>
                  </div>
                </div>
                <p className="text-xs font-bold text-white truncate group-hover:text-orange-400 transition-colors">
                  {album.album}
                </p>
                <p className="text-[10px] text-slate-400 truncate">
                  {album.artist} • {album.tracks.length} tracks
                </p>
              </div>
            ))}
          </div>
        </motion.section>

        {/* Artists (5 Cols) */}
        <motion.section
          initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.5 }}
          className="lg:col-span-5 space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <User className="h-4.5 w-4.5 text-orange-400" />
              <h2 className="text-base font-extrabold text-white tracking-tight">
                Top Artists
              </h2>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                {allArtistsList.length}
              </span>
            </div>
            {allArtistsList.length > 0 && (
              <button
                type="button"
                onClick={() => actions.toggleBrowseAllArtistsModal(true)}
                className="flex items-center gap-1.5 text-xs font-semibold text-orange-400 hover:text-orange-300 transition-colors"
              >
                <span>Browse All</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {topArtistsList.map((artist, idx) => (
              <div
                key={idx}
                onClick={() => actions.openArtist(artist.artist)}
                className="group relative flex flex-col items-center text-center rounded-2xl border border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 p-3 transition-all cursor-pointer hover:border-orange-500/40 hover:shadow-lg"
              >
                <div className="relative h-16 w-16 overflow-hidden rounded-full bg-slate-950 border border-white/10 shadow-md mb-2">
                  <img
                    src={artist.coverArt}
                    alt={artist.artist}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                  />
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlayMix(artist.tracks, artist.artist, false);
                    }}
                    title="Play all tracks"
                    className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/60"
                  >
                    <Play className="h-4 w-4 fill-orange-400 text-orange-400 ml-0.5" />
                  </div>
                </div>
                <p className="text-xs font-bold text-white truncate max-w-full group-hover:text-orange-400 transition-colors">
                  {artist.artist}
                </p>
                <p className="text-[10px] text-slate-400">
                  {artist.tracks.length} {artist.tracks.length === 1 ? 'song' : 'songs'}
                </p>

                {/* Quick Play & Shuffle Action Buttons */}
                <div className="flex items-center gap-1.5 mt-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlayMix(artist.tracks, artist.artist, false);
                    }}
                    title="Play all"
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-500/20 text-orange-400 hover:bg-orange-500 hover:text-white transition-all"
                  >
                    <Play className="h-3 w-3 fill-current ml-0.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlayMix(artist.tracks, artist.artist, true);
                    }}
                    title="Shuffle"
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white transition-all"
                  >
                    <Shuffle className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </motion.section>
      </div>

      {/* ========================================================================= */}
      {/* 8. LISTENING STATS & ANALYTICS WIDGET                                     */}
      {/* ========================================================================= */}
      <motion.section
        initial={reduceMotion ? {} : { opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.55 }}
        className="rounded-3xl border border-slate-800/90 bg-gradient-to-r from-slate-900/90 via-slate-900/70 to-slate-950/90 p-5 sm:p-7 shadow-xl backdrop-blur-md"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white tracking-tight">
                Listening Stats & Library Health
              </h2>
              <p className="text-xs text-slate-400">Real-time local catalog analysis & offline status</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => actions.setActiveTab('equalizer')}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:text-white transition-colors"
            >
              <Sliders className="h-3.5 w-3.5 text-cyan-400" />
              <span>Equalizer DSP</span>
            </button>
            <button
              onClick={() => actions.setActiveTab('offline')}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20 transition-colors"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Offline Vault</span>
            </button>
          </div>
        </div>

        {/* 4 Stat Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 pt-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-400">Total Playtime</p>
            <p className="text-lg sm:text-xl font-black text-white mt-1">{formattedTotalTime}</p>
            <p className="text-[10px] text-slate-500 mt-0.5">Across entire library</p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-400">Total Tracks</p>
            <p className="text-lg sm:text-xl font-black text-orange-400 mt-1">{tracks.length}</p>
            <p className="text-[10px] text-slate-500 mt-0.5">{albumsList.length} unique albums</p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-400">Favorites</p>
            <p className="text-lg sm:text-xl font-black text-rose-400 mt-1">{favoriteTracks.length}</p>
            <p className="text-[10px] text-slate-500 mt-0.5">{Math.round((favoriteTracks.length / (tracks.length || 1)) * 100)}% liked ratio</p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-400">Offline Ready</p>
            <p className="text-lg sm:text-xl font-black text-emerald-400 mt-1">{cachedOfflineTrackIds.length}</p>
            <p className="text-[10px] text-slate-500 mt-0.5">Cached in IndexedDB</p>
          </div>
        </div>
      </motion.section>

      {/* ========================================================================= */}
      {/* 9. BROWSE ALL ARTISTS MODAL                                               */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {isBrowseAllArtistsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col w-full max-w-6xl max-h-[92vh] w-[95vw] rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-500/20 text-orange-400 border border-orange-500/30">
                    <User className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">All Artists in Library</h3>
                    <p className="text-xs text-slate-400">
                      {allArtistsList.length} {allArtistsList.length === 1 ? 'artist' : 'artists'} available • Select one or more artists to listen, shuffle, or view profiles
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => actions.toggleBrowseAllArtistsModal(false)}
                  className="rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Multi-Select Action Toolbar (when artists selected) */}
              {selectedArtistNames.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 bg-orange-500/10 border-b border-orange-500/30 px-6 py-3 text-xs animate-slideDown">
                  <div className="flex items-center gap-3">
                    <span className="font-extrabold text-orange-400">
                      {selectedArtistNames.length} artists selected
                    </span>
                    <button
                      onClick={() => {
                        if (selectedArtistNames.length === filteredAllArtists.length) {
                          setSelectedArtistNames([]);
                        } else {
                          setSelectedArtistNames(filteredAllArtists.map(a => a.artist));
                        }
                      }}
                      className="font-bold text-slate-300 hover:text-white underline cursor-pointer"
                    >
                      {selectedArtistNames.length === filteredAllArtists.length ? 'Deselect All' : 'Select All Filtered'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => {
                        const selectedObjs = allArtistsList.filter(a => selectedArtistNames.includes(a.artist));
                        const tracksList: Track[] = [];
                        selectedObjs.forEach(a => tracksList.push(...a.tracks));
                        if (tracksList.length === 0) return;
                        actions.playTrack(tracksList[0], tracksList);
                        notify.success(`Playing ${tracksList.length} tracks from ${selectedArtistNames.length} artists`);
                      }}
                      className="flex items-center gap-1.5 rounded-xl bg-orange-500 text-slate-950 px-3.5 py-1.5 font-bold hover:bg-orange-600 transition-all cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Play Selected</span>
                    </button>

                    <button
                      onClick={() => {
                        const selectedObjs = allArtistsList.filter(a => selectedArtistNames.includes(a.artist));
                        const tracksList: Track[] = [];
                        selectedObjs.forEach(a => tracksList.push(...a.tracks));
                        if (tracksList.length === 0) return;
                        const shuffled = [...tracksList].sort(() => Math.random() - 0.5);
                        actions.playTrack(shuffled[0], shuffled);
                        notify.success(`Shuffling ${tracksList.length} tracks from ${selectedArtistNames.length} artists`);
                      }}
                      className="flex items-center gap-1.5 rounded-xl bg-slate-800 border border-slate-700 px-3.5 py-1.5 font-bold text-white hover:bg-slate-700 transition-all cursor-pointer"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      <span>Shuffle Selected</span>
                    </button>

                    <button
                      onClick={() => {
                        const selectedObjs = allArtistsList.filter(a => selectedArtistNames.includes(a.artist));
                        const tracksList: Track[] = [];
                        selectedObjs.forEach(a => tracksList.push(...a.tracks));
                        if (tracksList.length === 0) return;
                        actions.addToQueue(tracksList);
                        notify.success(`Added ${tracksList.length} tracks to queue`);
                      }}
                      className="flex items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 px-3.5 py-1.5 font-bold text-amber-300 hover:bg-amber-500/30 transition-all cursor-pointer"
                    >
                      <ListMusic className="h-3.5 w-3.5" />
                      <span>Add to Queue</span>
                    </button>

                    <button
                      onClick={() => setSelectedArtistNames([])}
                      className="rounded-xl bg-slate-800 border border-slate-700 px-3 py-1.5 font-bold text-slate-300 hover:text-white cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

              {/* Filter & Sort Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 border-b border-slate-800/80 px-6 py-3 bg-slate-950/50">
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={artistSearchQuery}
                    onChange={(e) => setArtistSearchQuery(e.target.value)}
                    placeholder="Search artists by name..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-900/90 pl-10 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                  />
                  {artistSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setArtistSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400 font-medium">Sort:</span>
                  <select
                    value={artistSortBy}
                    onChange={(e) => setArtistSortBy(e.target.value as any)}
                    className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-orange-500 focus:outline-none cursor-pointer"
                  >
                    <option value="tracks">Most Songs</option>
                    <option value="alpha">Alphabetical (A–Z)</option>
                    <option value="duration">Total Duration</option>
                  </select>
                </div>
              </div>

              {/* Artists Grid Scroll Area */}
              <div className="flex-1 overflow-y-auto p-6">
                {filteredAllArtists.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center text-slate-400">
                    <User className="h-10 w-10 text-slate-600 mb-2" />
                    <p className="text-sm font-semibold text-slate-300">No artists match your search</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Try searching with different keywords
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                    {filteredAllArtists.map((artist, idx) => {
                      const isSelected = selectedArtistNames.includes(artist.artist);
                      return (
                        <div
                          key={idx}
                          onClick={() => {
                            actions.toggleBrowseAllArtistsModal(false);
                            actions.openArtist(artist.artist);
                          }}
                          className={`group flex items-center justify-between rounded-2xl border bg-slate-950/40 p-3.5 transition-all cursor-pointer ${
                            isSelected ? 'border-orange-500 bg-orange-500/10 shadow-lg' : 'border-slate-800/80 hover:bg-slate-800/60 hover:border-orange-500/40'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {/* Checkbox for Multi-Select */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedArtistNames((prev) =>
                                  prev.includes(artist.artist) ? prev.filter((n) => n !== artist.artist) : [...prev, artist.artist]
                                );
                              }}
                              className={`h-5 w-5 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                isSelected ? 'bg-orange-500 border-orange-500 text-slate-950' : 'border-slate-700 bg-slate-900 hover:border-slate-500'
                              }`}
                            >
                              {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                            </button>

                            <img
                              src={artist.coverArt}
                              alt={artist.artist}
                              className="h-11 w-11 rounded-full object-cover border border-white/10 shrink-0 group-hover:scale-105 transition-transform"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate group-hover:text-orange-400 transition-colors">
                                {artist.artist}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">
                                {artist.tracks.length} {artist.tracks.length === 1 ? 'song' : 'songs'} • {Math.round(artist.totalDuration / 60)}m
                              </p>
                            </div>
                          </div>

                          {/* Quick Play & Shuffle Buttons */}
                          <div className="flex items-center gap-1 shrink-0 ml-2">
                            <button
                              type="button"
                              title="Play all tracks"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePlayMix(artist.tracks, artist.artist, false);
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:bg-orange-500 hover:text-white transition-colors cursor-pointer"
                            >
                              <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                            </button>
                            <button
                              type="button"
                              title="Shuffle tracks"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePlayMix(artist.tracks, artist.artist, true);
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:bg-rose-500 hover:text-white transition-colors cursor-pointer"
                            >
                              <Shuffle className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
