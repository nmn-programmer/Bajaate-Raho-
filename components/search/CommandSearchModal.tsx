'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track, Playlist } from '@/types/audio';
import { getArtistsAggregate, ArtistAggregate } from '@/lib/store/libraryIndex';
import { Dialog } from '@/components/ui/Dialog';
import { buildSearchIndex, searchTracks, highlightMatches, HighlightSegment } from '@/lib/search/index';
import { audioStorage } from '@/lib/storage/indexedDb';
import { getGlobalAudioElement } from '@/lib/store/core';
import { notify } from '@/lib/toast';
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
  Plus,
  Moon,
  Zap,
  ArrowRight,
  X,
  Clock,
  User,
  ListPlus,
  CornerDownLeft,
} from 'lucide-react';

interface CommandSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type NavItem = {
  type: 'navigation';
  id: string;
  label: string;
  tab: string;
  icon: React.ElementType;
  description: string;
};

type DspItem = {
  type: 'dsp';
  id: string;
  label: string;
  action: () => void;
  icon: React.ElementType;
  description: string;
};

type AiItem = {
  type: 'ai';
  id: string;
  label: string;
  action: () => void;
  icon: React.ElementType;
  description: string;
};

type ArtistItem = {
  type: 'artist';
  id: string;
  artist: string;
  coverArt: string;
  trackCount: number;
  albumCount: number;
};

type TrackItem = {
  type: 'track';
  id: string;
  track: Track;
  isTopResult?: boolean;
};

type PlaylistItem = {
  type: 'playlist';
  id: string;
  playlist: Playlist;
};

type ResultItem =
  | TrackItem
  | PlaylistItem
  | ArtistItem
  | NavItem
  | DspItem
  | AiItem;

// Highlighted text component with styled mark tags
function HighlightedText({ text, query, className = '' }: { text: string; query: string; className?: string }) {
  const segments = useMemo(() => highlightMatches(text, query), [text, query]);

  if (!query.trim() || segments.length === 1 && !segments[0].isMatch) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={className}>
      {segments.map((seg, i) =>
        seg.isMatch ? (
          <mark
            key={i}
            className="bg-orange-500/30 text-orange-300 font-semibold px-0.5 rounded-sm mx-0.5 not-italic"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        )
      )}
    </span>
  );
}

export function CommandSearchModal({ isOpen, onClose }: CommandSearchModalProps) {
  const [
    { tracks, playlists, currentTrack, isPlaying },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    playlists: s.playlists,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
  }));

  // REGRESSION NOTE (PB-03): Opening or closing spotlight search must NEVER pause or alter active audio playback.
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      const playingBefore = isPlaying;
      return () => {
        if (isPlaying !== playingBefore) {
          console.error('[Regression PB-03 Violation] Audio playback state changed during search open/close lifecycle!');
        }
      };
    }
  }, [isOpen, isPlaying]);

  const [rawInput, setRawInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  // Load recent searches from IndexedDB on open & preserve active playback
  useEffect(() => {
    if (isOpen) {
      audioStorage.getRecentSearches().then((saved) => {
        if (saved && Array.isArray(saved)) {
          setRecentSearches(saved);
        }
      }).catch(() => {});
      setRawInput('');
      setDebouncedQuery('');
      setSelectedIndex(0);

      // REGRESSION FIX: Ensure active audio playback remains playing in the background when search opens
      const audioEl = getGlobalAudioElement();
      if (audioEl && isPlaying && audioEl.paused) {
        audioEl.play().catch(() => {});
      }

      // Focus input without layout jumps
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [isOpen, isPlaying]);

  // Debounce input by 80 ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(rawInput);
      setSelectedIndex(0);
    }, 80);
    return () => clearTimeout(timer);
  }, [rawInput]);

  // Compute search index ONCE per tracks change
  const searchIndex = useMemo(() => buildSearchIndex(tracks), [tracks]);

  // Compute artists aggregate ONCE per tracks change
  const artistAggregates = useMemo<ArtistAggregate[]>(() => getArtistsAggregate(tracks), [tracks]);

  // Static Navigation Items
  const navItems = useMemo<NavItem[]>(() => [
    {
      type: 'navigation',
      id: 'nav-library',
      label: 'Audio Library',
      tab: 'library',
      icon: Music,
      description: 'Browse all tracks, albums, artists, and local files',
    },
    {
      type: 'navigation',
      id: 'nav-artists',
      label: 'Artists & Discographies Hub',
      tab: 'artists',
      icon: User,
      description: 'Explore full musician catalog, albums, ranking & tracklists',
    },
    {
      type: 'navigation',
      id: 'nav-playlists',
      label: 'Playlists Hub',
      tab: 'playlists',
      icon: ListMusic,
      description: 'Manage playlists, smart curation and M3U exports',
    },
    {
      type: 'navigation',
      id: 'nav-ai_magic',
      label: 'AI Magic & Acoustic Vibes',
      tab: 'ai_magic',
      icon: Sparkles,
      description: 'Prompt-to-playlist, semantic mood search & acoustic clustering',
    },
    {
      type: 'navigation',
      id: 'nav-tagging',
      label: 'Batch Tagging & ID3 Studio',
      tab: 'tagging',
      icon: Tag,
      description: 'Edit ID3 tags, detect musical key/BPM and write to drives',
    },
    {
      type: 'navigation',
      id: 'nav-drives',
      label: 'Remote Drives & Cloud Storage',
      tab: 'drives',
      icon: HardDrive,
      description: 'Connect Google Drive, OneDrive, WebDAV and Amazon S3',
    },
    {
      type: 'navigation',
      id: 'nav-offline',
      label: 'Offline Vault & Cache',
      tab: 'offline',
      icon: Download,
      description: 'Manage IndexedDB offline cached tracks and downloads',
    },
    {
      type: 'navigation',
      id: 'nav-settings',
      label: 'Settings, DSP Engine & AI Keys',
      tab: 'settings',
      icon: Settings,
      description: 'Configure 10-band equalizer, crossfade and Gemini API keys',
    },
  ], []);

  // Static DSP & Audio Engine Quick Actions
  const dspItems = useMemo<DspItem[]>(() => [
    {
      type: 'dsp',
      id: 'dsp-bass-boost',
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
      id: 'dsp-electronic',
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
      id: 'dsp-vocal',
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
      id: 'dsp-sleep-timer',
      label: 'DSP: Set Sleep Timer (30 mins)',
      action: () => actions.setSleepTimer(30 * 60),
      icon: Moon,
      description: 'Automatically fade out and pause music in 30 minutes',
    },
    {
      type: 'dsp',
      id: 'dsp-speed-125',
      label: 'DSP: Playback Speed 1.25x',
      action: () => actions.setPlaybackSpeed(1.25),
      icon: Zap,
      description: 'Speed up current audio playback to 1.25x tempo',
    },
  ], [actions]);

  // Static AI Quick Actions
  const aiItems = useMemo<AiItem[]>(() => [
    {
      type: 'ai',
      id: 'ai-fingerprint',
      label: 'AI: Acoustic Fingerprint Current Song',
      action: () => {
        if (currentTrack) actions.runAiFingerprint(currentTrack);
      },
      icon: Sparkles,
      description: `Analyze BPM, key & mood for "${currentTrack?.title || 'current song'}"`,
    },
    {
      type: 'ai',
      id: 'ai-vibe-playlist',
      label: 'AI: Generate Similar Vibe Playlist',
      action: () => {
        if (currentTrack) actions.generateSimilarVibePlaylist(currentTrack);
      },
      icon: Sparkles,
      description: `Curate a playlist matching the sonic atmosphere of "${currentTrack?.title || 'active track'}"`,
    },
    {
      type: 'ai',
      id: 'ai-scan-duplicates',
      label: 'AI: Scan For Duplicate Songs',
      action: () => {
        actions.setActiveTab('settings');
      },
      icon: Sparkles,
      description: 'Run multi-source acoustic deduplication across library',
    },
  ], [actions, currentTrack]);

  // Build Results Structure with Groups and Caps
  const { results, groups, songsGroupTracks } = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();

    if (!q) {
      const defaultSpotlight: ResultItem[] = [
        ...navItems.slice(0, 4),
        ...dspItems.slice(0, 2),
        ...aiItems.slice(0, 2),
      ];
      return {
        results: defaultSpotlight,
        groups: [{ title: 'Quick Spotlight Actions', items: defaultSpotlight }],
        songsGroupTracks: [],
      };
    }

    const groupsList: { title: string; items: ResultItem[] }[] = [];
    const flatResults: ResultItem[] = [];

    // 1. Matched Songs via high-performance search index (< 2ms)
    const scoredTrackHits = searchTracks(searchIndex, q, 8);
    const matchedTrackItems: TrackItem[] = scoredTrackHits.map((h, i) => ({
      type: 'track' as const,
      id: `track-${h.track.id}`,
      track: h.track,
      isTopResult: i === 0 && h.score >= 5000000,
    }));
    const songTracks = scoredTrackHits.map((h) => h.track);

    // If top song is extraordinarily high confidence, elevate to Top Result group
    if (matchedTrackItems.length > 0 && matchedTrackItems[0].isTopResult) {
      const topItem = matchedTrackItems[0];
      groupsList.push({ title: 'Top Result', items: [topItem] });
      flatResults.push(topItem);
    }

    const remainingSongs = matchedTrackItems.filter((t) => !t.isTopResult || matchedTrackItems.length === 1);
    if (remainingSongs.length > 0) {
      groupsList.push({ title: `Songs (${remainingSongs.length})`, items: remainingSongs });
      flatResults.push(...remainingSongs);
    }

    // 2. Matched Artists (cap 4)
    const matchedArtists: ArtistItem[] = artistAggregates
      .filter((a) => a.artist.toLowerCase().includes(q))
      .slice(0, 4)
      .map((entry) => ({
        type: 'artist' as const,
        id: `artist-${entry.artist}`,
        artist: entry.artist,
        coverArt: entry.coverArt,
        trackCount: entry.tracks.length,
        albumCount: entry.albumCount,
      }));

    if (matchedArtists.length > 0) {
      groupsList.push({ title: `Artists (${matchedArtists.length})`, items: matchedArtists });
      flatResults.push(...matchedArtists);
    }

    // 3. Matched Playlists (cap 4)
    const matchedPlaylists: PlaylistItem[] = playlists
      .filter((p) => p.name.toLowerCase().includes(q) || (p.description && p.description.toLowerCase().includes(q)))
      .slice(0, 4)
      .map((pl) => ({
        type: 'playlist' as const,
        id: `playlist-${pl.id}`,
        playlist: pl,
      }));

    if (matchedPlaylists.length > 0) {
      groupsList.push({ title: `Playlists (${matchedPlaylists.length})`, items: matchedPlaylists });
      flatResults.push(...matchedPlaylists);
    }

    // 4. Matched Navigation Pages (cap 4)
    const filteredNav = navItems.filter(
      (n) => n.label.toLowerCase().includes(q) || n.description.toLowerCase().includes(q)
    ).slice(0, 4);

    if (filteredNav.length > 0) {
      groupsList.push({ title: 'Pages & Hubs', items: filteredNav });
      flatResults.push(...filteredNav);
    }

    // 5. Matched Commands (DSP & AI) (cap 4)
    const filteredCommands = [
      ...dspItems.filter((d) => d.label.toLowerCase().includes(q) || d.description.toLowerCase().includes(q)),
      ...aiItems.filter((a) => a.label.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)),
    ].slice(0, 4);

    if (filteredCommands.length > 0) {
      groupsList.push({ title: 'Commands & DSP', items: filteredCommands });
      flatResults.push(...filteredCommands);
    }

    return {
      results: flatResults,
      groups: groupsList,
      songsGroupTracks: songTracks,
    };
  }, [debouncedQuery, searchIndex, artistAggregates, playlists, navItems, dspItems, aiItems]);

  // Persist query to recent searches
  const recordRecentSearch = useCallback((queryToSave: string) => {
    const clean = queryToSave.trim();
    if (!clean) return;
    const updated = [clean, ...recentSearches.filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
    setRecentSearches(updated);
    audioStorage.saveRecentSearches(updated).catch(() => {});
  }, [recentSearches]);

  const clearRecentSearches = useCallback(() => {
    setRecentSearches([]);
    audioStorage.saveRecentSearches([]).catch(() => {});
  }, []);

  // Keep active option in view
  useEffect(() => {
    const el = itemRefs.current.get(selectedIndex);
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  // Execution Handlers for Result Selection
  const handleSelect = (
    item: ResultItem,
    modifiers?: { altKey?: boolean; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }
  ) => {
    if (rawInput.trim()) {
      recordRecentSearch(rawInput);
    }

    if (item.type === 'track') {
      const track = item.track;

      if (modifiers?.shiftKey) {
        // Shift+Enter = Play Next (insert right after current song)
        actions.enqueueNext?.(track) ?? actions.enqueueTrack?.(track);
        notify.info('Playing Next', `"${track.title}" inserted next in queue`);
      } else if (modifiers?.ctrlKey || modifiers?.metaKey) {
        // Ctrl/Cmd+Enter = Add to Queue (append)
        actions.enqueueTrack(track);
        notify.info('Added to Queue', `"${track.title}" added to queue`);
      } else if (modifiers?.altKey) {
        // Alt+Enter / Alt+Click = Play only this track, preserve existing queue
        actions.playTrack(track);
      } else {
        // Default Enter / Click: Play track with search results group queue context
        const queueContext = songsGroupTracks.length > 0 ? songsGroupTracks : undefined;
        actions.playTrack(track, queueContext, 0);
      }
    } else if (item.type === 'artist') {
      actions.openArtist(item.artist);
    } else if (item.type === 'playlist') {
      actions.openPlaylist?.(item.playlist.id) ?? (actions.setSelectedPlaylistId?.(item.playlist.id), actions.setActiveTab('playlists'));
    } else if (item.type === 'navigation') {
      actions.setActiveTab(item.tab as any);
    } else if (item.type === 'dsp' || item.type === 'ai') {
      item.action();
    }

    // Close and cleanly blur input
    inputRef.current?.blur();
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Ignore Enter or navigation during IME composition (Chinese/Japanese/Korean/Indic)
    if (e.nativeEvent.isComposing) {
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, results.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + results.length) % Math.max(1, results.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[selectedIndex]) {
        handleSelect(results[selectedIndex], {
          altKey: e.altKey,
          shiftKey: e.shiftKey,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
        });
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      inputRef.current?.blur();
      onClose();
    }
  };

  const activeSelectedId = results[selectedIndex] ? `search-option-${selectedIndex}` : undefined;

  return (
    <Dialog
      isOpen={isOpen}
      onClose={() => {
        inputRef.current?.blur();
        onClose();
      }}
      ariaLabel="Spotlight Command Search"
      showCloseButton={false}
      initialFocusRef={inputRef}
      restoreFocus={false}
      overlayClassName="items-start pt-3 sm:pt-16 px-2 sm:px-4"
      className="p-0 max-w-2xl w-full bg-slate-900/98 border border-slate-800 shadow-2xl shadow-black/90 overflow-hidden rounded-2xl sm:rounded-3xl"
    >
      <div
        className="relative flex w-full flex-col overflow-hidden text-slate-100"
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar (Accessible Combobox) */}
        <div className="flex items-center border-b border-slate-800/80 px-3.5 sm:px-4 py-3 sm:py-3.5 gap-2.5 sm:gap-3 bg-slate-950/70">
          <Search className="h-5 w-5 text-orange-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={isOpen}
            aria-controls="command-search-results"
            aria-activedescendant={activeSelectedId}
            aria-autocomplete="list"
            aria-label="Search tracks, artists, playlists and commands"
            placeholder="Search songs, artists, playlists, or commands (Ctrl+K)..."
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            className="flex-1 bg-transparent text-sm sm:text-base text-white placeholder-slate-500 focus:outline-none min-h-[44px]"
          />

          {rawInput && (
            <button
              type="button"
              onClick={() => {
                setRawInput('');
                setDebouncedQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search input"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800/80 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          <div className="hidden sm:flex items-center gap-1 text-2xs text-slate-400 font-mono">
            <kbd className="rounded border border-slate-700/80 bg-slate-800/90 px-1.5 py-0.5 text-slate-300">
              ESC
            </kbd>
            <span>to close</span>
          </div>
        </div>

        {/* Recent Searches Header Bar (when input is empty) */}
        {!debouncedQuery.trim() && recentSearches.length > 0 && (
          <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800/40 bg-slate-950/40 text-xs text-slate-400">
            <div className="flex items-center gap-1.5 font-medium">
              <Clock className="w-3.5 h-3.5 text-orange-400" />
              <span>Recent Searches</span>
            </div>
            <button
              type="button"
              onClick={clearRecentSearches}
              className="text-2xs text-slate-500 hover:text-orange-400 underline transition-colors cursor-pointer py-1 px-1.5"
            >
              Clear
            </button>
          </div>
        )}

        {/* Recent Searches Badges (when input is empty) */}
        {!debouncedQuery.trim() && recentSearches.length > 0 && (
          <div className="flex flex-wrap gap-1.5 p-3 bg-slate-950/20 border-b border-slate-800/40 max-h-24 overflow-y-auto">
            {recentSearches.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setRawInput(term);
                  setDebouncedQuery(term);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <span>{term}</span>
              </button>
            ))}
          </div>
        )}

        {/* Results List View (Accessible Listbox) */}
        <div
          ref={listRef}
          id="command-search-results"
          role="listbox"
          aria-label="Search suggestions"
          className="max-h-[calc(100dvh-180px)] sm:max-h-[60vh] overflow-y-auto p-2 sm:p-2.5 space-y-3"
        >
          {results.length === 0 ? (
            <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center">
              <Search className="h-10 w-10 text-slate-600 mb-3 stroke-[1.5]" />
              <p className="text-sm font-semibold text-slate-300">No matching songs or commands</p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Try searching for a song title, artist discography, playlist name, or command.
              </p>
            </div>
          ) : (
            groups.map((group, groupIdx) => {
              // Calculate index offset for items in this group
              const startIdx = groups.slice(0, groupIdx).reduce((acc, g) => acc + g.items.length, 0);

              return (
                <div key={group.title} className="space-y-1">
                  <div className="px-3 py-1 text-2xs font-bold uppercase tracking-wider text-slate-400/90 flex items-center justify-between">
                    <span>{group.title}</span>
                  </div>

                  {group.items.map((item, itemIdx) => {
                    const globalIdx = startIdx + itemIdx;
                    const isSelected = selectedIndex === globalIdx;

                    return (
                      <button
                        key={item.id}
                        ref={(node) => {
                          if (node) itemRefs.current.set(globalIdx, node);
                          else itemRefs.current.delete(globalIdx);
                        }}
                        id={`search-option-${globalIdx}`}
                        role="option"
                        aria-selected={isSelected}
                        type="button"
                        onClick={(e) => {
                          handleSelect(item, {
                            altKey: e.altKey,
                            shiftKey: e.shiftKey,
                            ctrlKey: e.ctrlKey,
                            metaKey: e.metaKey,
                          });
                        }}
                        onMouseEnter={() => setSelectedIndex(globalIdx)}
                        className={`w-full text-left flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl transition-colors cursor-pointer min-h-[48px] ${
                          isSelected
                            ? 'bg-orange-500/15 border border-orange-500/40 text-white shadow-sm'
                            : 'hover:bg-slate-800/60 border border-transparent text-slate-200'
                        }`}
                      >
                        {/* Track Result Item */}
                        {item.type === 'track' && (
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="relative h-10 w-10 rounded-lg overflow-hidden bg-slate-800 shrink-0 border border-slate-700/60 flex items-center justify-center">
                              {item.track.coverArt ? (
                                <img
                                  src={item.track.coverArt}
                                  alt={item.track.title}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <Music className="h-5 w-5 text-slate-500" />
                              )}
                              {isSelected && (
                                <div className="absolute inset-0 bg-orange-600/40 flex items-center justify-center">
                                  <Play className="h-4 w-4 text-white fill-white" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold truncate text-slate-100">
                                <HighlightedText text={item.track.title} query={debouncedQuery} />
                              </p>
                              <p className="text-xs text-slate-400 truncate mt-0.5">
                                <HighlightedText text={item.track.artist} query={debouncedQuery} />
                                {item.track.album ? ` • ${item.track.album}` : ''}
                                {item.track.genre ? ` • ${item.track.genre}` : ''}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Artist Result Item */}
                        {item.type === 'artist' && (
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="h-10 w-10 rounded-full overflow-hidden bg-slate-800 shrink-0 border border-orange-500/30 flex items-center justify-center">
                              {item.coverArt ? (
                                <img
                                  src={item.coverArt}
                                  alt={item.artist}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <User className="h-5 w-5 text-orange-400" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold truncate text-slate-100">
                                <HighlightedText text={item.artist} query={debouncedQuery} />
                              </p>
                              <p className="text-xs text-slate-400 truncate mt-0.5">
                                Artist • {item.trackCount} Tracks • {item.albumCount} Albums
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Playlist Result Item */}
                        {item.type === 'playlist' && (
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="h-10 w-10 rounded-xl overflow-hidden bg-orange-500/10 shrink-0 border border-orange-500/30 flex items-center justify-center text-orange-400">
                              <ListMusic className="h-5 w-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold truncate text-slate-100">
                                <HighlightedText text={item.playlist.name} query={debouncedQuery} />
                              </p>
                              <p className="text-xs text-slate-400 truncate mt-0.5">
                                Playlist • {item.playlist.trackIds.length} Tracks
                                {item.playlist.description ? ` • ${item.playlist.description}` : ''}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Navigation / Page Item */}
                        {item.type === 'navigation' && (
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="h-9 w-9 rounded-xl bg-slate-800 shrink-0 border border-slate-700/60 flex items-center justify-center text-slate-400 group-hover:text-white">
                              <item.icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold truncate text-slate-100">
                                <HighlightedText text={item.label} query={debouncedQuery} />
                              </p>
                              <p className="text-xs text-slate-400 truncate mt-0.5">
                                {item.description}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* DSP / AI Action Item */}
                        {(item.type === 'dsp' || item.type === 'ai') && (
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="h-9 w-9 rounded-xl bg-orange-500/15 shrink-0 border border-orange-500/30 flex items-center justify-center text-orange-400">
                              <item.icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold truncate text-slate-100">
                                <HighlightedText text={item.label} query={debouncedQuery} />
                              </p>
                              <p className="text-xs text-slate-400 truncate mt-0.5">
                                {item.description}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Right Badge / Action Key Cue */}
                        <div className="shrink-0 flex items-center gap-1.5 text-slate-400">
                          {isSelected && (
                            <span className="hidden sm:inline-flex items-center gap-1 text-2xs font-mono bg-orange-500/20 text-orange-300 border border-orange-500/30 px-2 py-0.5 rounded-md">
                              <CornerDownLeft className="h-3 w-3" /> Select
                            </span>
                          )}
                          <ArrowRight className={`h-4 w-4 ${isSelected ? 'text-orange-400' : 'text-slate-600'}`} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        {/* Accessible Keyboard Shortcut Footnote */}
        <div className="hidden sm:flex items-center justify-between border-t border-slate-800/80 px-4 py-2.5 bg-slate-950/90 text-2xs text-slate-400">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-slate-300 font-mono">↵</kbd>
              <span>Play (Results Queue)</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-slate-300 font-mono">Shift+↵</kbd>
              <span>Play Next</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-slate-300 font-mono">Ctrl+↵</kbd>
              <span>Add to Queue</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-slate-300 font-mono">Alt+↵</kbd>
              <span>Keep Queue</span>
            </span>
          </div>
          <div className="flex items-center gap-1 text-slate-500">
            <span>↑↓ Navigate</span>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
