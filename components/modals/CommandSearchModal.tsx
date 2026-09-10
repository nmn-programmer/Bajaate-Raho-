'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track, Playlist } from '@/types/audio';
import { Dialog } from '@/components/ui/Dialog';
import {
  Search,
  Music,
  ListMusic,
  Sparkles,
  Tag,
  HardDrive,
  Download,
  Settings,
  Sliders,
  Play,
  Shuffle,
  Plus,
  Volume2,
  Moon,
  Zap,
  ArrowRight,
  X,
  Clock,
  Check,
  User,
} from 'lucide-react';

interface CommandSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type NavItem = { type: 'navigation'; label: string; tab: string; icon: React.ElementType; description: string };
type DspItem = { type: 'dsp'; label: string; action: () => void; icon: React.ElementType; description: string };
type AiItem = { type: 'ai'; label: string; action: () => void; icon: React.ElementType; description: string };
type ArtistItem = { type: 'artist'; artistName: string; trackCount: number; coverArt?: string; tracks: Track[] };
type BrowseArtistsItem = { type: 'browse_artists'; label: string; action: () => void; icon: React.ElementType; description: string };

type ResultItem =
  | { type: 'track'; track: Track }
  | { type: 'playlist'; playlist: Playlist }
  | ArtistItem
  | NavItem
  | DspItem
  | AiItem
  | BrowseArtistsItem;

export function CommandSearchModal({ isOpen, onClose }: CommandSearchModalProps) {
  const [
    { tracks, playlists, currentTrack, isPlaying, audioSettings },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    playlists: s.playlists,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    audioSettings: s.audioSettings,
  }));

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        setQuery('');
        setSelectedIndex(0);
        inputRef.current?.focus();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const results = useMemo<ResultItem[]>(() => {
    const q = query.toLowerCase().trim();

    // 1. Navigation items
    const navItems: NavItem[] = [
      {
        type: 'navigation',
        label: 'Audio Library',
        tab: 'library',
        icon: Music,
        description: 'Browse all tracks, albums, artists and local files',
      },
      {
        type: 'navigation',
        label: 'Playlists Hub',
        tab: 'playlists',
        icon: ListMusic,
        description: 'Manage playlists, smart curation and M3U exports',
      },
      {
        type: 'navigation',
        label: 'AI Magic & Acoustic Vibes',
        tab: 'ai_magic',
        icon: Sparkles,
        description: 'Prompt-to-playlist, semantic mood search & acoustic clustering',
      },
      {
        type: 'navigation',
        label: 'Batch Tagging & ID3 Studio',
        tab: 'tagging',
        icon: Tag,
        description: 'Edit ID3 tags, detect musical key/BPM and write to drives',
      },
      {
        type: 'navigation',
        label: 'Remote Drives & Cloud Storage',
        tab: 'drives',
        icon: HardDrive,
        description: 'Connect Google Drive, OneDrive, WebDAV and Amazon S3',
      },
      {
        type: 'navigation',
        label: 'Offline Vault & Cache',
        tab: 'offline',
        icon: Download,
        description: 'Manage IndexedDB offline cached tracks and downloads',
      },
      {
        type: 'navigation',
        label: 'Settings, DSP Engine & AI Keys',
        tab: 'settings',
        icon: Settings,
        description: 'Configure 10-band equalizer, crossfade and Gemini API keys',
      },
    ];

    // 2. DSP & Audio Engine Quick Actions
    const dspItems: DspItem[] = [
      {
        type: 'dsp',
        label: 'DSP: Bass Boost Equalizer Preset',
        action: () => {
          actions.setEqualizerPreset('bass_boost');
          actions.setActiveTab('settings');
        },
        icon: Sliders,
        description: 'Activate low-end subwoofer bass boost filter',
      },
      {
        type: 'dsp',
        label: 'DSP: Electronic Club Preset',
        action: () => {
          actions.setEqualizerPreset('electronic');
          actions.setActiveTab('settings');
        },
        icon: Sliders,
        description: 'Enhanced treble highs and deep punchy kicks',
      },
      {
        type: 'dsp',
        label: 'DSP: Vocal Clarity Preset',
        action: () => {
          actions.setEqualizerPreset('vocal');
          actions.setActiveTab('settings');
        },
        icon: Sliders,
        description: 'Boost midrange vocal presence and lyrics clarity',
      },
      {
        type: 'dsp',
        label: 'DSP: Set Sleep Timer (30 mins)',
        action: () => actions.setSleepTimer(30 * 60),
        icon: Moon,
        description: 'Automatically fade out and pause music in 30 minutes',
      },
      {
        type: 'dsp',
        label: 'DSP: Playback Speed 1.25x',
        action: () => actions.setPlaybackSpeed(1.25),
        icon: Zap,
        description: 'Speed up current audio playback to 1.25x tempo',
      },
    ];

    // 3. AI Quick Actions
    const aiItems: AiItem[] = [
      {
        type: 'ai',
        label: 'AI: Acoustic Fingerprint Current Song',
        action: () => {
          if (currentTrack) actions.runAiFingerprint(currentTrack);
        },
        icon: Sparkles,
        description: `Analyze BPM, key & mood for "${currentTrack?.title || 'current song'}"`,
      },
      {
        type: 'ai',
        label: 'AI: Generate Similar Vibe Playlist',
        action: () => {
          if (currentTrack) actions.generateSimilarVibePlaylist(currentTrack);
        },
        icon: Sparkles,
        description: `Curate a playlist matching the sonic atmosphere of "${currentTrack?.title || 'active track'}"`,
      },
      {
        type: 'ai',
        label: 'AI: Scan For Duplicate Songs',
        action: () => {
          actions.setActiveTab('settings');
        },
        icon: Sparkles,
        description: 'Run multi-source acoustic deduplication across library',
      },
    ];

    const uniqueArtists = Array.from(new Set(tracks.map((t) => (t.artist || '').trim()))).filter(Boolean);
    const browseArtistsAction: BrowseArtistsItem = {
      type: 'browse_artists',
      label: 'Browse All Artists Directory',
      action: () => actions.toggleBrowseAllArtistsModal(true),
      icon: User,
      description: `Open the full artist library (${uniqueArtists.length} artists available)`,
    };

    if (!q) {
      // Default initial spotlight items
      return [browseArtistsAction, ...navItems, ...dspItems.slice(0, 2), ...aiItems.slice(0, 2)];
    }

    const matchesBrowse = 'browse all artists directory'.includes(q) || 'artists'.includes(q) || 'artist'.includes(q);
    const browseResult = matchesBrowse ? [browseArtistsAction] : [];
    const matchedTracks = tracks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          (t.album && t.album.toLowerCase().includes(q)) ||
          (t.genre && t.genre.toLowerCase().includes(q)) ||
          (t.musicalKey && t.musicalKey.toLowerCase().includes(q))
      )
      .slice(0, 8)
      .map((track) => ({ type: 'track' as const, track }));

    // Match playlists
    const matchedPlaylists = playlists
      .filter((p) => p.name.toLowerCase().includes(q) || (p.description && p.description.toLowerCase().includes(q)))
      .slice(0, 4)
      .map((playlist) => ({ type: 'playlist' as const, playlist }));

    // Match unique artists (First-Class Search Results)
    const matchedArtists = uniqueArtists
      .filter((artist) => artist.toLowerCase().includes(q))
      .slice(0, 5)
      .map((artistName) => {
        const artistTracks = tracks.filter((t) => t.artist.toLowerCase() === artistName.toLowerCase());
        return {
          type: 'artist' as const,
          artistName,
          trackCount: artistTracks.length,
          coverArt: artistTracks[0]?.coverArt,
          tracks: artistTracks,
        };
      });

    // Filter nav items
    const filteredNav = navItems.filter(
      (n) => n.label.toLowerCase().includes(q) || n.description.toLowerCase().includes(q)
    );

    // Filter dsp items
    const filteredDsp = dspItems.filter(
      (d) => d.label.toLowerCase().includes(q) || d.description.toLowerCase().includes(q)
    );

    // Filter ai items
    const filteredAi = aiItems.filter(
      (a) => a.label.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)
    );

    // Prioritize first-class artist matches directly at the top of results
    return [...browseResult, ...matchedArtists, ...matchedTracks, ...matchedPlaylists, ...filteredNav, ...filteredDsp, ...filteredAi];
  }, [query, tracks, playlists, currentTrack, actions]);

  const handleSelect = (item: ResultItem) => {
    if (item.type === 'track') {
      actions.playTrack(item.track);
    } else if (item.type === 'artist') {
      actions.openArtist(item.artistName);
    } else if (item.type === 'playlist') {
      actions.setActiveTab('playlists');
    } else if (item.type === 'navigation') {
      actions.setActiveTab(item.tab as any);
    } else if (item.type === 'dsp') {
      item.action();
    } else if (item.type === 'ai') {
      item.action();
    } else if (item.type === 'browse_artists') {
      item.action();
    }
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, results.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + results.length) % Math.max(1, results.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[selectedIndex]) {
        handleSelect(results[selectedIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Spotlight Command Search"
      showCloseButton={false}
      initialFocusRef={inputRef}
      overlayClassName="items-start pt-16 sm:pt-24"
      className="p-0 max-w-2xl bg-slate-900 border-slate-800/90 shadow-black/80 overflow-hidden"
    >
      <div
        className="relative flex w-full flex-col overflow-hidden"
        onKeyDown={handleKeyDown}
      >
        {/* Top Search Input Box */}
        <div className="flex items-center border-b border-slate-800 px-4 py-3.5 gap-3 bg-slate-950/60">
          <Search className="h-5 w-5 text-orange-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Type a song title, artist, playlist, setting, or command..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            className="flex-1 bg-transparent text-sm sm:text-base text-white placeholder-slate-500 focus:outline-none"
          />
          {query && (
            <button
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-block rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-slate-400">
            ESC to close
          </kbd>
        </div>

        {/* Results List View */}
        <div ref={listRef} className="max-h-[60vh] overflow-y-auto p-2 space-y-1">
          {results.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              <Search className="mx-auto h-8 w-8 mb-2 opacity-40" />
              <p className="text-sm font-semibold">No matching songs, commands or settings found</p>
              <p className="text-xs text-slate-600 mt-1">Try searching for an artist, genre, or &quot;Equalizer&quot;</p>
            </div>
          ) : (
            results.map((item, idx) => {
              const isSelected = idx === selectedIndex;

              if (item.type === 'track') {
                const track = item.track;
                const isPlayingThis = isPlaying && currentTrack?.id === track.id;
                return (
                  <div
                    key={`track-${track.id}`}
                    onClick={() => handleSelect(item)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 transition-colors ${
                      isSelected ? 'bg-orange-500/20 text-white' : 'hover:bg-slate-800/60 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={track.coverArt}
                        alt={track.title}
                        className="h-9 w-9 rounded-lg object-cover border border-slate-800 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className={`truncate text-xs sm:text-sm font-bold ${isSelected ? 'text-orange-400' : 'text-white'}`}>
                            {track.title}
                          </p>
                          {isPlayingThis && (
                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.2 text-[9px] font-bold text-emerald-400">
                              PLAYING
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-slate-400">
                          {track.artist} {track.album ? `• ${track.album}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      <span className="text-[10px] text-slate-500 font-mono">
                        {Math.floor(track.duration / 60)}:{(Math.floor(track.duration % 60)).toString().padStart(2, '0')}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          actions.playTrack(track);
                          onClose();
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-500 text-slate-950 shadow-md hover:bg-orange-400 active:scale-95"
                      >
                        <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                      </button>
                    </div>
                  </div>
                );
              }

              if (item.type === 'artist') {
                return (
                  <div
                    key={`artist-${item.artistName}`}
                    onClick={() => handleSelect(item)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`group flex cursor-pointer items-center justify-between rounded-2xl px-3.5 py-3 transition-colors ${
                      isSelected ? 'bg-orange-500/20 text-white' : 'hover:bg-slate-800/60 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {item.coverArt ? (
                        <img
                          src={item.coverArt}
                          alt={item.artistName}
                          className="h-10 w-10 rounded-full object-cover border border-white/10 shrink-0"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-500/20 text-orange-400 border border-orange-500/30 shrink-0">
                          <User className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className={`text-xs sm:text-sm font-bold truncate ${isSelected ? 'text-orange-400' : 'text-white'}`}>
                            {item.artistName}
                          </p>
                          <span className="rounded-full bg-orange-500/10 border border-orange-500/30 px-2 py-0.5 text-[9px] font-bold text-orange-400 shrink-0">
                            Artist Profile
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">
                          {item.trackCount} {item.trackCount === 1 ? 'song' : 'songs'} in library • Click to view discography
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 ml-3">
                      <button
                        type="button"
                        title="Play all tracks"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (item.tracks && item.tracks.length > 0) {
                            actions.playTrack(item.tracks[0], item.tracks);
                            onClose();
                          }
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800/90 text-slate-300 hover:bg-orange-500 hover:text-white transition-colors"
                      >
                        <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                      </button>
                      <button
                        type="button"
                        title="Shuffle tracks"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (item.tracks && item.tracks.length > 0) {
                            const sh = [...item.tracks].sort(() => Math.random() - 0.5);
                            actions.playTrack(sh[0], sh);
                            onClose();
                          }
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800/90 text-slate-300 hover:bg-rose-500 hover:text-white transition-colors"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                      </button>
                      <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-white transition-colors ml-1" />
                    </div>
                  </div>
                );
              }

              if (item.type === 'playlist') {
                const pl = item.playlist;
                return (
                  <div
                    key={`playlist-${pl.id}`}
                    onClick={() => handleSelect(item)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 transition-colors ${
                      isSelected ? 'bg-rose-500/20 text-white' : 'hover:bg-slate-800/60 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/30">
                        <ListMusic className="h-4 w-4" />
                      </div>
                      <div>
                        <p className={`text-xs sm:text-sm font-bold ${isSelected ? 'text-rose-400' : 'text-white'}`}>
                          {pl.name}
                        </p>
                        <p className="text-[11px] text-slate-400">{pl.trackIds.length} tracks • Playlist</p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-500" />
                  </div>
                );
              }

              if (item.type === 'browse_artists') {
                const Icon = item.icon;
                return (
                  <div
                    key="browse-artists"
                    onClick={() => handleSelect(item)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 transition-colors ${
                      isSelected ? 'bg-orange-500/20 text-white' : 'hover:bg-slate-800/60 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400 border border-orange-500/30">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className={`text-xs sm:text-sm font-bold ${isSelected ? 'text-orange-400' : 'text-white'}`}>
                          {item.label}
                        </p>
                        <p className="text-[11px] text-slate-400">{item.description}</p>
                      </div>
                    </div>
                    <span className="rounded bg-orange-500/20 px-2 py-0.5 text-[10px] font-bold text-orange-400">
                      ARTISTS
                    </span>
                  </div>
                );
              }

              if (item.type === 'navigation') {
                const Icon = item.icon;
                return (
                  <div
                    key={`nav-${item.tab}`}
                    onClick={() => handleSelect(item)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 transition-colors ${
                      isSelected ? 'bg-orange-500/20 text-white' : 'hover:bg-slate-800/60 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 text-orange-400 border border-slate-700">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className={`text-xs sm:text-sm font-bold ${isSelected ? 'text-orange-400' : 'text-white'}`}>
                          {item.label}
                        </p>
                        <p className="text-[11px] text-slate-400">{item.description}</p>
                      </div>
                    </div>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-400">
                      VIEW
                    </span>
                  </div>
                );
              }

              if (item.type === 'dsp') {
                const Icon = item.icon;
                return (
                  <div
                    key={`dsp-${item.label}`}
                    onClick={() => handleSelect(item)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 transition-colors ${
                      isSelected ? 'bg-emerald-500/20 text-white' : 'hover:bg-slate-800/60 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className={`text-xs sm:text-sm font-bold ${isSelected ? 'text-emerald-400' : 'text-white'}`}>
                          {item.label}
                        </p>
                        <p className="text-[11px] text-slate-400">{item.description}</p>
                      </div>
                    </div>
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                      APPLY
                    </span>
                  </div>
                );
              }

              if (item.type === 'ai') {
                const Icon = item.icon;
                return (
                  <div
                    key={`ai-${item.label}`}
                    onClick={() => handleSelect(item)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 transition-colors ${
                      isSelected ? 'bg-purple-500/20 text-white' : 'hover:bg-slate-800/60 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-500/20 text-purple-400 border border-purple-500/30">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className={`text-xs sm:text-sm font-bold ${isSelected ? 'text-purple-400' : 'text-white'}`}>
                          {item.label}
                        </p>
                        <p className="text-[11px] text-slate-400">{item.description}</p>
                      </div>
                    </div>
                    <span className="rounded bg-purple-500/20 px-2 py-0.5 text-[10px] font-bold text-purple-400">
                      RUN AI
                    </span>
                  </div>
                );
              }

              return null;
            })
          )}
        </div>

        {/* Footer Keyboard Hints */}
        <div className="flex flex-wrap items-center justify-between border-t border-slate-800 bg-slate-950/80 px-4 py-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="font-mono text-slate-400">↑↓</kbd> navigate
            </span>
            <span>
              <kbd className="font-mono text-slate-400">↵</kbd> select
            </span>
            <span>
              <kbd className="font-mono text-slate-400">esc</kbd> close
            </span>
          </div>
          <span className="font-semibold text-orange-400/80">Bajaate Raho Spotlight Search</span>
        </div>
      </div>
    </Dialog>
  );
}
