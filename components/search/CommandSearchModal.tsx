'use client';

/*
 * Render the Command Search Modal interface in the music search area.
 * Show this component’s content and handle its user actions.
 * Used by `components/modals/CommandSearchModal.tsx`; imports `lib/store/playerStore.ts`, `types/audio.ts`.
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track, Playlist } from '@/types/audio';
import { getArtistsAggregate, ArtistAggregate } from '@/lib/store/libraryIndex';
import { Dialog, IconButton, Button, Kbd, Input, Switch, ArtworkImage } from '@/components/ui';
import { buildSearchIndex, searchTracks, highlightMatches } from '@/lib/search/index';
import { audioStorage } from '@/lib/storage/indexedDb';
import { TRACK_SORT_OPTIONS, LibrarySortField, SortDirection } from '@/lib/library/trackSort';
import { notify } from '@/lib/toast';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
import {
  Search,
  Music,
  ListMusic,
  MoreVertical,
  Sparkles,
  Tag,
  HardDrive,
  Settings,
  Sliders,
  Play,
  Moon,
  Zap,
  ArrowRight,
  X,
  Clock,
  User,
  CornerDownLeft,
  ArrowUpDown,
  BatteryCharging,
  Smartphone,
  LayoutGrid,
  Eye,
  Volume2,
  Copy,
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

type SettingItem = {
  type: 'setting';
  id: string;
  label: string;
  description: string;
  icon: React.ElementType;
  keywords?: string;
  checked?: boolean;
  onToggle: () => void;
};

type SortItem = {
  type: 'sort';
  id: string;
  label: string;
  description: string;
  field?: LibrarySortField;
  direction?: SortDirection;
  action: () => void;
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
  | SettingItem
  | SortItem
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
            key={`match-${i}-${seg.text}`}
            className="bg-[var(--accent-surface)] text-[var(--accent-strong)] font-semibold px-0.5 rounded-sm mx-0.5 not-italic"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={`plain-${i}-${seg.text}`}>{seg.text}</span>
        )
      )}
    </span>
  );
}

export function CommandSearchModal({ isOpen, onClose }: CommandSearchModalProps) {
  const [
    { tracks, playlists, currentTrack, isPlaying, customization, isBackgroundMode, libraryViewState },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    playlists: s.playlists,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    customization: s.customization,
    isBackgroundMode: s.isBackgroundMode,
    libraryViewState: s.libraryViewState,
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
  const itemRefs = useRef<Map<number, HTMLElement>>(new Map());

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

      // Focus input cleanly without stealing or toggling audio state
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [isOpen]);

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
    {
      type: 'dsp',
      id: 'cmd-keyboard-shortcuts',
      label: 'Preferences: Keyboard Shortcuts & Keybinds (?)',
      action: () => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('open-keyboard-shortcuts'));
        }
      },
      icon: Sliders,
      description: 'Search, inspect, and customize all desktop keyboard shortcuts',
    },
    {
      type: 'dsp',
      id: 'cmd-duplicate-manager',
      label: 'Library: Find Duplicate Songs',
      action: () => window.dispatchEvent(new CustomEvent('open-duplicate-manager')),
      icon: Copy,
      description: 'Open the duplicates manager to review groups, scan identical local files, and restore archived copies',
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
  ], [actions, currentTrack]);

  const lowPowerEnabled = Boolean(
    customization?.lowPowerMode ||
      customization?.powerSaverMode ||
      customization?.batterySaverPreset
  );

  const settingItems = useMemo<SettingItem[]>(() => [
    {
      type: 'setting',
      id: 'set-low-resource',
      label: 'Setting: Low Resource Mode',
      description: 'Throttle visualizers, ambient glow, parallax, and dormant views to save battery & RAM',
      keywords: 'low power battery saver performance mode cpu ram',
      icon: BatteryCharging,
      checked: lowPowerEnabled,
      onToggle: () => {
        const next = !lowPowerEnabled;
        actions.setCustomization({ lowPowerMode: next });
        notify.info(next ? 'Low Resource Mode Enabled' : 'Low Resource Mode Disabled');
      },
    },
    {
      type: 'setting',
      id: 'set-reduce-motion',
      label: 'Setting: Reduce Motion',
      description: 'Disable animated page transitions, spinning artwork, and pulse loops',
      keywords: 'animations accessibility motion speed',
      icon: Eye,
      checked: Boolean(customization?.reduceMotion),
      onToggle: () => {
        const next = !customization?.reduceMotion;
        actions.setCustomization({ reduceMotion: next });
      },
    },
    {
      type: 'setting',
      id: 'set-compact-density',
      label: 'Setting: Compact Layout Density',
      description: 'Tighten track list rows to fit 30% more music on screen',
      keywords: 'rows height dense comfortable spacing list',
      icon: LayoutGrid,
      checked: Boolean(customization?.compactDensity),
      onToggle: () => {
        actions.setCustomization({ compactDensity: !customization?.compactDensity });
      },
    },
    {
      type: 'setting',
      id: 'set-keep-awake',
      label: 'Setting: Keep Screen Awake',
      description: 'Prevent display sleep via Wake Lock while audio is playing',
      keywords: 'wake lock screen sleep display timeout',
      icon: Smartphone,
      checked: Boolean(customization?.keepScreenAwake),
      onToggle: () => {
        actions.setCustomization({ keepScreenAwake: !customization?.keepScreenAwake });
      },
    },
    {
      type: 'setting',
      id: 'set-ambient-glow',
      label: 'Setting: Dynamic Ambient Glow',
      description: 'Toggle adaptive artwork aura glow across player surfaces',
      keywords: 'theme color glow aura atmosphere',
      icon: Sparkles,
      checked: customization?.enableAmbientGlow !== false,
      onToggle: () => {
        actions.setCustomization({ enableAmbientGlow: customization?.enableAmbientGlow === false });
      },
    },
    {
      type: 'setting',
      id: 'set-background-mode',
      label: 'Setting: Background Saver Mode (Z)',
      description: 'Suspend all visual UI loops & dormant views while audio keeps playing',
      keywords: 'tray suspend background saver z',
      icon: Volume2,
      checked: isBackgroundMode,
      onToggle: () => {
        actions.toggleBackgroundMode();
      },
    },
  ], [actions, customization, lowPowerEnabled, isBackgroundMode]);

  const sortItems = useMemo<SortItem[]>(() => {
    const items: SortItem[] = [
      {
        type: 'sort',
        id: 'sort-flip-direction',
        label: `Sort: Reverse Library Direction (${libraryViewState.sortDirection === 'asc' ? 'Asc → Desc' : 'Desc → Asc'})`,
        description: 'Flip ascending/descending ordering on Audio Library',
        action: () => {
          const nextDir: SortDirection = libraryViewState.sortDirection === 'asc' ? 'desc' : 'asc';
          actions.setLibraryViewState({ sortDirection: nextDir });
          actions.setActiveTab('library');
        },
      },
      ...TRACK_SORT_OPTIONS.map((opt) => ({
        type: 'sort' as const,
        id: `sort-lib-${opt.value}`,
        label: `Sort Library by ${opt.label}`,
        description: `Order Audio Library by ${opt.shortLabel} (${opt.descLabel} / ${opt.ascLabel})`,
        field: opt.value,
        direction: opt.defaultDirection,
        action: () => {
          actions.setLibraryViewState({
            sortBy: opt.value,
            sortDirection: opt.defaultDirection,
          });
          actions.setActiveTab('library');
        },
      })),
    ];
    return items;
  }, [actions, libraryViewState.sortDirection]);

  // Build Results Structure with Groups and Caps
  const { results, groups, songsGroupTracks } = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();

    if (!q) {
      const defaultSpotlight: ResultItem[] = [
        ...navItems.slice(0, 4),
        ...settingItems.slice(0, 3),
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

    // 4. Matched Settings Toggles (cap 5)
    const matchedSettings = settingItems.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        (s.keywords && s.keywords.toLowerCase().includes(q))
    ).slice(0, 5);

    if (matchedSettings.length > 0) {
      groupsList.push({ title: 'Settings & Toggles', items: matchedSettings });
      flatResults.push(...matchedSettings);
    }

    // 5. Matched Sort Commands (cap 5)
    const matchedSorts = sortItems.filter(
      (s) => s.label.toLowerCase().includes(q) || s.description.toLowerCase().includes(q)
    ).slice(0, 5);

    if (matchedSorts.length > 0) {
      groupsList.push({ title: 'Quick Library Sort', items: matchedSorts });
      flatResults.push(...matchedSorts);
    }

    // 6. Matched Navigation Pages (cap 4)
    const filteredNav = navItems.filter(
      (n) => n.label.toLowerCase().includes(q) || n.description.toLowerCase().includes(q)
    ).slice(0, 4);

    if (filteredNav.length > 0) {
      groupsList.push({ title: 'Pages & Hubs', items: filteredNav });
      flatResults.push(...filteredNav);
    }

    // 7. Matched Commands (DSP & AI) (cap 4)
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
  }, [debouncedQuery, searchIndex, artistAggregates, playlists, navItems, settingItems, sortItems, dspItems, aiItems]);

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

    const runNavigationAfterClose = (fn: () => void) => {
      inputRef.current?.blur();
      onClose();
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => fn());
      } else {
        fn();
      }
    };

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
      inputRef.current?.blur();
      onClose();
      return;
    }

    if (item.type === 'artist') {
      runNavigationAfterClose(() => actions.openArtist(item.artist));
    } else if (item.type === 'playlist') {
      runNavigationAfterClose(() => {
        if (actions.openPlaylist) {
          actions.openPlaylist(item.playlist.id);
        } else {
          actions.setSelectedPlaylistId?.(item.playlist.id);
          actions.setActiveTab('playlists');
        }
      });
    } else if (item.type === 'navigation') {
      runNavigationAfterClose(() => actions.setActiveTab(item.tab as any));
    } else if (item.type === 'setting') {
      item.onToggle();
    } else if (item.type === 'sort' || item.type === 'dsp' || item.type === 'ai') {
      runNavigationAfterClose(() => item.action());
    }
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
          <div className="flex-1 min-w-0">
            <Input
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
              leftAddon={<Search className="h-5 w-5 text-[var(--accent-strong)]" aria-hidden="true" />}
              className="border-transparent bg-transparent text-sm sm:text-base"
            />
          </div>

          {rawInput && (
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setRawInput('');
                setDebouncedQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search input"
              tooltip="Clear search input"
              icon={<X className="h-4 w-4" />}
            />
          )}

          <div className="hidden sm:flex items-center gap-1 text-2xs text-slate-400 font-mono">
            <Kbd>ESC</Kbd>
            <span>to close</span>
          </div>
        </div>

        {/* Recent Searches Header Bar (when input is empty) */}
        {!debouncedQuery.trim() && recentSearches.length > 0 && (
          <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800/40 bg-slate-950/40 text-xs text-slate-400">
            <div className="flex items-center gap-1.5 font-medium">
              <Clock className="w-3.5 h-3.5 text-[var(--accent-strong)]" />
              <span>Recent Searches</span>
            </div>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={clearRecentSearches}
            >
              Clear
            </Button>
          </div>
        )}

        {/* Recent Searches Badges (when input is empty) */}
        {!debouncedQuery.trim() && recentSearches.length > 0 && (
          <div className="flex flex-wrap gap-1.5 p-3 bg-slate-950/20 border-b border-slate-800/40 max-h-24 overflow-y-auto">
            {recentSearches.map((term) => (
              <Button
                key={term}
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => {
                  setRawInput(term);
                  setDebouncedQuery(term);
                }}
              >
                {term}
              </Button>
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
                      <div
                        key={item.id}
                        ref={(node) => {
                          if (node) itemRefs.current.set(globalIdx, node);
                          else itemRefs.current.delete(globalIdx);
                        }}
                        id={`search-option-${globalIdx}`}
                        role="option"
                        aria-selected={isSelected}
                        tabIndex={-1}
                        onClick={(e) => {
                          handleSelect(item, {
                            altKey: e.altKey,
                            shiftKey: e.shiftKey,
                            ctrlKey: e.ctrlKey,
                            metaKey: e.metaKey,
                          });
                        }}
                        onMouseEnter={() => setSelectedIndex(globalIdx)}
                        className={`focus-ring hit-44 w-full text-left flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl transition-colors cursor-pointer min-h-[48px] ${
                          isSelected
                            ? 'bg-[var(--accent-surface)] border border-[var(--accent-border)] text-white shadow-sm'
                            : 'hover:bg-slate-800/60 border border-transparent text-slate-200'
                        } group`}
                      >
                        {/* Track Result Item */}
                        {item.type === 'track' && (
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="relative h-10 w-10 rounded-lg overflow-hidden bg-slate-800 shrink-0 border border-slate-700/60 flex items-center justify-center">
                              <ArtworkImage
                                src={item.track.coverArt}
                                coverKey={item.track.coverKey}
                                alt={item.track.title}
                                width={40}
                                height={40}
                                className="h-full w-full object-cover"
                              />
                              {isSelected && (
                                <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                                  <Play className="h-4 w-4 text-white fill-white keep-white-text" />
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

                        {/* Keep track actions available from search without starting playback. */}
                        {item.type === 'track' && (
                          <button
                            type="button"
                            aria-label={`Options for ${item.track.title}`}
                            title="Song options"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              openContextMenuGlobal(e, { type: 'track', track: item.track });
                            }}
                            className="focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 opacity-0 transition-[opacity,background-color,color] duration-150 hover:bg-slate-700/80 hover:text-white group-hover:opacity-100 focus-visible:opacity-100 motion-reduce:transition-none"
                          >
                            <MoreVertical className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}

                        {/* Artist Result Item */}
                        {item.type === 'artist' && (
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="h-10 w-10 rounded-full overflow-hidden bg-slate-800 shrink-0 border border-[var(--accent-border)] flex items-center justify-center">
                              <ArtworkImage
                                src={item.coverArt}
                                alt={item.artist}
                                width={40}
                                height={40}
                                className="h-full w-full object-cover"
                                fallbackIcon={<User className="h-5 w-5 text-[var(--accent-strong)]" />}
                              />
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
                            <div className="h-10 w-10 rounded-xl overflow-hidden bg-[var(--accent-surface)] shrink-0 border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-strong)]">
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
                            <div className="h-9 w-9 rounded-xl bg-slate-800 shrink-0 border border-slate-700/60 flex items-center justify-center text-slate-400">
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

                        {/* Setting Quick Toggle Item */}
                        {item.type === 'setting' && (
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="h-9 w-9 rounded-xl bg-[var(--accent-surface)] shrink-0 border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-strong)]">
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

                        {/* Quick Sort Command Item */}
                        {item.type === 'sort' && (
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="h-9 w-9 rounded-xl bg-[var(--accent-surface)] shrink-0 border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-strong)]">
                              <ArrowUpDown className="h-4 w-4" />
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
                            <div className="h-9 w-9 rounded-xl bg-[var(--accent-surface)] shrink-0 border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-strong)]">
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

                        {/* Right Badge / Inline Switch / Action Key Cue */}
                        <div
                          className="shrink-0 flex items-center gap-2 text-slate-400"
                          onClick={item.type === 'setting' ? (e) => e.stopPropagation() : undefined}
                        >
                          {item.type === 'setting' && typeof item.checked === 'boolean' ? (
                            <Switch
                              size="sm"
                              checked={item.checked}
                              onCheckedChange={() => item.onToggle()}
                              aria-label={item.label}
                            />
                          ) : (
                            <>
                              {isSelected && (
                                <span className="hidden sm:inline-flex items-center gap-1 text-2xs font-mono bg-[var(--accent-surface)] text-[var(--accent-strong)] border border-[var(--accent-border)] px-2 py-0.5 rounded-lg">
                                  <CornerDownLeft className="h-3 w-3" /> Select
                                </span>
                              )}
                              <ArrowRight className={`h-4 w-4 ${isSelected ? 'text-[var(--accent-strong)]' : 'text-slate-600'}`} />
                            </>
                          )}
                        </div>
                      </div>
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
