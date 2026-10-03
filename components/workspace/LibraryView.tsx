'use client';

import React, { useState, useRef, useMemo, useDeferredValue, useEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import { notify } from '@/lib/toast';
import { downloadTrackWithCoverArt } from '@/lib/audio/tagParser';
import { getSortedTracks } from '@/lib/store/libraryIndex';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
import { BatchSelectionDock } from '@/components/ui/BatchSelectionDock';
import { Button } from '@/components/ui/Button';
import { SongListSkeleton, SongGridSkeleton } from '@/components/ui/GranularSkeleton';
import { useResponsiveColumns } from '@/lib/hooks/useResponsiveColumns';
import { uiTokens } from '@/lib/ui/tokens';
import { usePressToSelect } from '@/lib/hooks/usePressToSelect';
import { playerStoreActions } from '@/lib/store/playerStore';
import {
  Play,
  Shuffle,
  Sparkles,
  Heart,
  Download,
  CheckCircle,
  MoreVertical,
  Sliders,
  Tag,
  Music,
  HardDrive,
  Clock,
  Layers,
  ArrowUpDown,
  LayoutGrid,
  List,
  FolderPlus,
  FolderOpen,
  Info,
  User,
  ListPlus,
  X,
  Trash2,
  Check,
  CornerDownRight,
  ListMusic,
  Flame,
  Coffee,
  CloudCheck,
  Search,
  ExternalLink,
  Zap,
  Plus,
} from 'lucide-react';
import { animIndex, ANIM_CAP } from '@/lib/motion/stagger';

type SmartShelf = 'all' | 'favorites' | 'high-energy' | 'chill' | 'offline' | 'unsaved';

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

interface LibraryTrackRowItemProps {
  track: Track;
  idx: number;
  virtualRow: { index: number; start: number };
  measureElement: (element: HTMLElement | null) => void;
  isCurrent: boolean;
  isPlaying: boolean;
  orderedIds: string[];
  sortedTracks: Track[];
  selectedTrackIds: string[];
  actions: typeof playerStoreActions;
  onOpenMenu: (track: Track) => void;
}

function LibraryTrackRowItem({
  track,
  idx,
  virtualRow,
  measureElement,
  isCurrent,
  isPlaying,
  orderedIds,
  sortedTracks,
  selectedTrackIds,
  actions,
  onOpenMenu,
}: LibraryTrackRowItemProps) {
  const {
    isSelected,
    isSelectionActive,
    isPressing,
    bindProps,
  } = usePressToSelect({
    scope: 'library',
    id: track.id,
    index: idx,
    orderedIds,
    onClickDefault: () => actions.playTrack(track, sortedTracks),
  });

  const isStaggered = virtualRow.index < ANIM_CAP;

  return (
    <div
      ref={measureElement}
      data-index={virtualRow.index}
      data-anim={isStaggered ? 'row' : undefined}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        transform: `translateY(${virtualRow.start}px)`,
        ...animIndex(virtualRow.index),
      }}
      data-context-type="track"
      data-track-id={track.id}
      draggable={!isSelectionActive}
      {...bindProps}
      onDragStart={(e) => {
        const idsToDrag = isSelected && selectedTrackIds.length > 1 ? selectedTrackIds : [track.id];
        e.dataTransfer.setData('application/json', JSON.stringify({ trackIds: idsToDrag }));
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onContextMenu={(e) => {
        bindProps.onContextMenu?.(e);
        let batch: Track[] | undefined = undefined;
        if (isSelected && selectedTrackIds.length > 1) {
          batch = sortedTracks.filter((t) => selectedTrackIds.includes(t.id));
        }
        openContextMenuGlobal(e, {
          type: 'track',
          track,
          selectedTracks: batch,
        });
      }}
      className={`flex items-center px-3 py-2.5 cursor-pointer transition-colors group select-none content-visibility-auto ${
        isSelected
          ? 'bg-orange-500/20 text-white font-semibold'
          : isPressing
          ? 'bg-orange-500/10 text-white scale-[0.995]'
          : isCurrent
          ? 'bg-orange-500/10 text-white font-semibold'
          : 'hover:bg-slate-900/60 text-slate-300'
      }`}
    >
      {/* Checkbox */}
      {isSelectionActive && (
        <div
          className="w-8 text-center shrink-0"
          onClick={(e) => {
            e.stopPropagation();
            actions.selectionToggle('library', track.id, idx);
          }}
        >
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => {}}
            className="cursor-pointer accent-orange-500 rounded"
          />
        </div>
      )}

      {/* Index / Play Indicator */}
      <div className="w-8 text-center shrink-0 font-mono text-xs text-slate-500">
        {isCurrent && isPlaying ? (
          <div className="flex items-end justify-center gap-0.5 h-4">
            <span className="w-1 bg-orange-400 animate-wave-1 rounded-full" />
            <span className="w-1 bg-orange-400 animate-wave-2 rounded-full" />
            <span className="w-1 bg-orange-400 animate-wave-3 rounded-full" />
          </div>
        ) : (
          <span className="group-hover:hidden">{idx + 1}</span>
        )}
        <Play className="h-4 w-4 text-orange-400 hidden group-hover:block mx-auto fill-current" />
      </div>

      {/* Title & Artist with Cover Art */}
      <div className="flex-1 min-w-0 flex items-center gap-3 pl-2">
        <img
          src={track.coverArt}
          alt={track.title}
          loading="lazy"
          decoding="async"
          className="h-10 w-10 shrink-0 rounded-lg object-cover border border-slate-800 shadow"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className={`truncate font-bold text-xs sm:text-sm ${isCurrent ? 'text-orange-400' : 'text-slate-100'}`}>
              {track.title}
            </p>
            {track.aiIdentified && (
              <span title="AI Fingerprint Verified" className="inline-flex">
                <Sparkles className="h-3 w-3 text-orange-400 shrink-0" />
              </span>
            )}
            {track.tagsDirty && (
              <span className="rounded bg-amber-500/20 px-1 text-2xs font-bold text-amber-400">
                UNSAVED
              </span>
            )}
          </div>
          <p className="truncate text-xs text-slate-400">{track.artist}</p>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="w-12 text-right pr-2 flex items-center justify-end" role="group" aria-label="Track options" onClick={(e) => e.stopPropagation()}>
        <button
          onClick={() => onOpenMenu(track)}
          aria-label={`More options for ${track.title}`}
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800/50 hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
          title="More Options"
        >
          <MoreVertical className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

interface LibraryGridCardItemProps {
  track: Track;
  idx: number;
  isCurrent: boolean;
  orderedIds: string[];
  sortedTracks: Track[];
  selectedTrackIds: string[];
  actions: typeof playerStoreActions;
  onOpenMenu: (track: Track) => void;
}

function LibraryGridCardItem({
  track,
  idx,
  isCurrent,
  orderedIds,
  sortedTracks,
  selectedTrackIds,
  actions,
  onOpenMenu,
}: LibraryGridCardItemProps) {
  const {
    isSelected,
    isSelectionActive,
    isPressing,
    bindProps,
  } = usePressToSelect({
    scope: 'library',
    id: track.id,
    index: idx,
    orderedIds,
    onClickDefault: () => actions.playTrack(track, sortedTracks),
  });

  return (
    <div
      data-context-type="track"
      data-track-id={track.id}
      draggable={!isSelectionActive}
      {...bindProps}
      onDragStart={(e) => {
        const idsToDrag = isSelected && selectedTrackIds.length > 1 ? selectedTrackIds : [track.id];
        e.dataTransfer.setData('application/json', JSON.stringify({ trackIds: idsToDrag }));
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onContextMenu={(e) => {
        bindProps.onContextMenu?.(e);
        let batch: Track[] | undefined = undefined;
        if (isSelected && selectedTrackIds.length > 1) {
          batch = sortedTracks.filter((t) => selectedTrackIds.includes(t.id));
        }
        openContextMenuGlobal(e, {
          type: 'track',
          track,
          selectedTracks: batch,
        });
      }}
      className={`group cursor-pointer rounded-2xl border p-3 transition-all content-visibility-grid ${
        isSelected
          ? 'border-orange-500 bg-orange-500/20 shadow-lg shadow-orange-500/20'
          : isPressing
          ? 'border-orange-500/40 bg-orange-500/10 scale-[0.99]'
          : isCurrent
          ? 'border-orange-500/50 bg-gradient-to-b from-orange-500/15 to-slate-900 shadow-lg shadow-orange-500/10'
          : 'border-slate-800/80 bg-slate-900/40 hover:border-slate-700 hover:bg-slate-900/80'
      }`}
    >
      <div className="relative aspect-square overflow-hidden rounded-xl mb-2.5 shadow-md">
        <img
          src={track.coverArt}
          alt={track.title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform group-hover:scale-105"
        />

        {isSelectionActive && (
          <div
            className="absolute top-2 left-2 z-10"
            onClick={(e) => {
              e.stopPropagation();
              actions.selectionToggle('library', track.id, idx);
            }}
          >
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => {}}
              className="cursor-pointer accent-orange-500 rounded h-4 w-4"
            />
          </div>
        )}

        <button
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(track);
          }}
          className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-lg bg-black/80 text-white hover:bg-black cursor-pointer"
        >
          <MoreVertical className="h-4 w-4" />
        </button>

        <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-500 text-white shadow-lg">
            <Play className="h-5 w-5 fill-current ml-0.5" />
          </div>
        </div>
      </div>

      <h4 className="truncate text-xs sm:text-sm font-bold text-white group-hover:text-orange-400 transition-colors">
        {track.title}
      </h4>
      <p className="truncate text-[11px] text-slate-400">{track.artist}</p>

      <div className="mt-2 flex items-center justify-between text-2xs text-slate-500 font-mono">
        <span>{track.bpm ? `${track.bpm} BPM` : track.album}</span>
        <span>{formatDuration(track.duration)}</span>
      </div>
    </div>
  );
}

export function LibraryView() {
  // Selector: avoids re-rendering on currentTime / duration ticks
  const [
    {
      tracks,
      currentTrack,
      isPlaying,
      searchQuery,
      selectedTaggingTrackIds,
      cachedOfflineTrackIds,
      playlists,
      isAiProcessing,
      aiStatusMessage,
      isStorageLoaded,
      libraryViewState,
    },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    searchQuery: s.searchQuery,
    selectedTaggingTrackIds: s.selectedTaggingTrackIds,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    playlists: s.playlists,
    isAiProcessing: s.isAiProcessing,
    aiStatusMessage: s.aiStatusMessage,
    isStorageLoaded: s.isStorageLoaded,
    libraryViewState: s.libraryViewState,
  }));

  const viewMode = libraryViewState.viewMode;
  const sortBy = libraryViewState.sortBy;
  const activeShelf = libraryViewState.activeShelf;

  const setViewMode = (mode: 'list' | 'grid') => actions.setLibraryViewState({ viewMode: mode });
  const setSortBy = (sort: 'title' | 'artist' | 'bpm' | 'energy' | 'duration') => actions.setLibraryViewState({ sortBy: sort });
  const setActiveShelf = (shelf: SmartShelf) => actions.setLibraryViewState({ activeShelf: shelf });

  // Track Action Modal State (3-dots modal)
  const [activeMenuTrack, setActiveMenuTrack] = useState<Track | null>(null);
  const [showPlaylistSubmenu, setShowPlaylistSubmenu] = useState(false);
  const [submenuNewPlaylistName, setSubmenuNewPlaylistName] = useState('');
  const [showSubmenuNewPlaylistInput, setShowSubmenuNewPlaylistInput] = useState(false);
  const [showTrackInfoModal, setShowTrackInfoModal] = useState<Track | null>(null);
  const [showBatchPlaylistModal, setShowBatchPlaylistModal] = useState(false);
  const [showBatchDeleteConfirm, setShowBatchDeleteConfirm] = useState(false);

  // Prevent frame-drops during tab sliding/mounting animation transitions
  const [isTransitionPending, setIsTransitionPending] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsTransitionPending(false);
    }, 280);
    return () => clearTimeout(timer);
  }, []);

  const frequentPlaylist = actions.getFrequentlyAddedPlaylist();

  const handleBatchDeleteConfirmed = async () => {
    const count = selectedTaggingTrackIds.length;
    if (count === 0) return;
    try {
      await actions.deleteBatchTracks(selectedTaggingTrackIds);
      setShowBatchDeleteConfirm(false);
      notify.success(`Deleted ${count} selected track${count > 1 ? 's' : ''} from library`);
    } catch (err: any) {
      notify.error('Failed to delete selected tracks', err.message);
    }
  };

  // Direct Folder/File Import Input Ref
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Long-press timer ref for batch selection
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPressTriggeredRef = useRef<boolean>(false);

  // Search Debounce using React 19 / 18 useDeferredValue
  const deferredSearch = useDeferredValue(searchQuery);

  // Filter & Memoize Derived Tracks
  const isUnfiltered = !deferredSearch.trim() && activeShelf === 'all';

  const sortedTracks = useMemo(() => {
    if (isUnfiltered) {
      return getSortedTracks(tracks, sortBy);
    }

    const query = deferredSearch.trim().toLowerCase();
    const filtered = tracks.filter((t) => {
      // Smart Shelf Filtering
      if (activeShelf === 'favorites' && !t.isFavorite) return false;
      if (activeShelf === 'high-energy' && (t.energy || 0) < 0.7) return false;
      if (
        activeShelf === 'chill' &&
        (t.bpm || 120) > 100 &&
        !t.mood?.some((m) => ['chill', 'ambient', 'calm', 'relax', 'peaceful'].includes(m.toLowerCase()))
      ) {
        return false;
      }
      if (activeShelf === 'offline' && !cachedOfflineTrackIds.includes(t.id)) return false;
      if (activeShelf === 'unsaved' && !t.tagsDirty) return false;

      // Search Query Matching
      if (!query) return true;
      return (
        t.title.toLowerCase().includes(query) ||
        t.artist.toLowerCase().includes(query) ||
        t.album.toLowerCase().includes(query) ||
        (t.genre && t.genre.toLowerCase().includes(query)) ||
        (t.mood && t.mood.some((m) => m.toLowerCase().includes(query)))
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'artist') return a.artist.localeCompare(b.artist);
      if (sortBy === 'bpm') return (b.bpm || 0) - (a.bpm || 0);
      if (sortBy === 'energy') return (b.energy || 0) - (a.energy || 0);
      if (sortBy === 'duration') return b.duration - a.duration;
      return 0;
    });
  }, [tracks, deferredSearch, activeShelf, cachedOfflineTrackIds, sortBy, isUnfiltered]);

  // List Virtualizer Hook (renders only 10-15 visible nodes in viewport with overscan 10)
  const listParentRef = useRef<HTMLDivElement>(null);
  const gridParentRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const rowVirtualizer = useVirtualizer({
    count: sortedTracks.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: () => 64,
    overscan: 10,
  });

  // Responsive Grid Virtualizer Hook (renders only visible rows of cards for 120 FPS performance)
  const gridCols = useResponsiveColumns({ default: 2, sm: 3, md: 4, xl: 5 });
  const gridTrackRows = useMemo(() => {
    const rows: Track[][] = [];
    for (let i = 0; i < sortedTracks.length; i += gridCols) {
      rows.push(sortedTracks.slice(i, i + gridCols));
    }
    return rows;
  }, [sortedTracks, gridCols]);

  const gridVirtualizer = useVirtualizer({
    count: gridTrackRows.length,
    getScrollElement: () => gridParentRef.current,
    estimateSize: () => 290,
    overscan: 3,
  });

  // Preserve & restore virtualized scroll position across tab switching
  useEffect(() => {
    const el = listParentRef.current;
    if (el && libraryViewState.scrollOffset > 0) {
      requestAnimationFrame(() => {
        if (el) el.scrollTop = libraryViewState.scrollOffset;
      });
    }
    let scrollDebounceTimer: any = null;
    const handleScroll = () => {
      if (el) {
        clearTimeout(scrollDebounceTimer);
        scrollDebounceTimer = setTimeout(() => {
          actionsRef.current.setLibraryViewState({ scrollOffset: el.scrollTop });
        }, 150);
      }
    };
    el?.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      clearTimeout(scrollDebounceTimer);
      if (el) {
        actionsRef.current.setLibraryViewState({ scrollOffset: el.scrollTop });
      }
      el?.removeEventListener('scroll', handleScroll);
    };
  }, [libraryViewState.scrollOffset]);

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // Multi-select track states and Range selection ref
  const lastSelectedIndexRef = useRef<number | null>(null);

  const handleSelectAll = () => {
    if (selectedTaggingTrackIds.length === sortedTracks.length) {
      actions.setSelectedTaggingTracks([]);
    } else {
      actions.setSelectedTaggingTracks(sortedTracks.map((t) => t.id));
    }
  };

  const handleToggleSelect = (id: string, idx?: number, isRange?: boolean, isToggle?: boolean) => {
    if (isRange && lastSelectedIndexRef.current !== null && idx !== undefined && sortedTracks) {
      const start = Math.min(lastSelectedIndexRef.current, idx);
      const end = Math.max(lastSelectedIndexRef.current, idx);
      const rangeIds = sortedTracks.slice(start, end + 1).map((t) => t.id);
      actions.setSelectedTaggingTracks(Array.from(new Set([...selectedTaggingTrackIds, ...rangeIds])));
    } else {
      if (selectedTaggingTrackIds.includes(id)) {
        actions.setSelectedTaggingTracks(selectedTaggingTrackIds.filter((i) => i !== id));
      } else {
        actions.setSelectedTaggingTracks([...selectedTaggingTrackIds, id]);
      }
      if (idx !== undefined) {
        lastSelectedIndexRef.current = idx;
      }
    }
  };

  // Long press handler for touch / mouse selection
  const handleTouchStart = (trackId: string, idx?: number) => {
    isLongPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      isLongPressTriggeredRef.current = true;
      handleToggleSelect(trackId, idx, false);
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(50);
      }
    }, 550);
  };

  const handleTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Download audio file to device (always as clean tagged mp3 with cover art)
  const handleDownloadTrack = async (track: Track) => {
    try {
      notify.info('Exporting MP3 with ID3 metadata & cover art...', track.title);
      await downloadTrackWithCoverArt(track);
      notify.success('Download complete (.mp3)', track.title);
    } catch (err) {
      console.warn('Download error:', err);
      notify.error('Failed to export track MP3');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const count = e.target.files.length;
      actions.addUploadedLocalFiles(e.target.files);
      notify.success(`Importing ${count} audio file${count > 1 ? 's' : ''}`);
    }
  };

  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const count = e.dataTransfer.files.length;
      actions.addUploadedLocalFiles(e.dataTransfer.files);
      notify.success(`Importing ${count} file${count > 1 ? 's' : ''}`);
    }
  };

  // Bulk Operations
  const handleShufflePlayAll = () => {
    if (sortedTracks.length === 0) return;
    const shuffled = [...sortedTracks].sort(() => Math.random() - 0.5);
    actions.playTrack(shuffled[0], shuffled);
    notify.success(`Shuffled & Playing ${shuffled.length} tracks`);
  };

  const handleBulkPlay = () => {
    const selected = sortedTracks.filter((t) => selectedTaggingTrackIds.includes(t.id));
    if (selected.length > 0) {
      actions.playTrack(selected[0], selected);
      notify.success(`Playing ${selected.length} selected tracks`);
    }
  };

  const handleBulkAddToQueue = () => {
    const selected = sortedTracks.filter((t) => selectedTaggingTrackIds.includes(t.id));
    selected.forEach((t) => actions.addToQueue(t));
    notify.success(`Added ${selected.length} tracks to queue`);
  };

  const handleBulkCacheOffline = () => {
    const selected = sortedTracks.filter((t) => selectedTaggingTrackIds.includes(t.id));
    selected.forEach((t) => actions.cacheTrackOffline(t.id));
    notify.success(`Caching ${selected.length} tracks for offline playback`);
  };

  const handleOpenFolderSelect = async () => {
    try {
      const res = await actions.importDeviceMusicFolder();
      if (!res) {
        folderInputRef.current?.click();
      }
    } catch {
      folderInputRef.current?.click();
    }
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`flex flex-col h-full space-y-4 relative transition-colors ${
        isDragOver ? 'ring-2 ring-orange-500 ring-inset bg-orange-500/5 rounded-2xl' : ''
      }`}
    >
      {/* Drag & Drop Full Overlay Indicator */}
      {isDragOver && (
        <div className="absolute inset-0 z-50 bg-slate-950/90 backdrop-blur-md rounded-2xl border-2 border-dashed border-orange-500 flex flex-col items-center justify-center text-center p-6 space-y-3 pointer-events-none">
          <FolderPlus className="h-12 w-12 text-orange-400 animate-bounce" />
          <h3 className="text-base font-extrabold text-white">Drop Complete Music Folder or Files Here</h3>
          <p className="text-xs text-slate-300 max-w-sm">
            Batch process 200+ MP3, FLAC, WAV, M4A, OGG files in a single go with fast multi-threaded ID3 parsing.
          </p>
        </div>
      )}

      {/* Hidden file & folder inputs for direct device import */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="audio/*,.mp3,.flac,.wav,.m4a,.ogg,.aac"
        onChange={handleFileUpload}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as any)}
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* Top Controls Bar (Compact, Modern, Glassmorphic) */}
      <div
        data-anim="bar"
        className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-800/80 bg-gradient-to-r from-slate-900/90 via-slate-900/60 to-slate-900/90 p-2.5 sm:px-4 sm:py-3 shadow-lg shadow-black/20 backdrop-blur-md"
      >
        {/* Left Action Indicator & Quick Drives Link */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-slate-800/90 bg-slate-950/70 px-3 py-1.5 text-xs font-semibold text-slate-300 shadow-sm">
            <Music className="h-3.5 w-3.5 text-orange-400 animate-pulse" />
            <span className="font-bold text-white">{sortedTracks.length}</span>
            <span className="text-[11px] text-slate-400 hidden sm:inline">Tracks</span>
          </div>

          <button
            onClick={() => fileInputRef.current?.click()}
            title="Import audio files from your device"
            className="flex items-center gap-1.5 rounded-xl border border-orange-500/40 bg-orange-500/10 hover:bg-orange-500/20 px-3 py-1.5 text-xs font-bold text-orange-300 transition-all active:scale-95 shadow-sm"
          >
            <FolderPlus className="h-3.5 w-3.5 text-orange-400" />
            <span className="hidden sm:inline">Add Files</span>
            <span className="sm:hidden">Add</span>
          </button>

          <button
            onClick={handleOpenFolderSelect}
            title="Connect local folder directly from your hard drive with zero browser memory usage"
            className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-300 transition-all active:scale-95 shadow-sm cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Add Folder</span>
            <span className="sm:hidden">Folder</span>
          </button>

          <button
            onClick={handleShufflePlayAll}
            disabled={sortedTracks.length === 0}
            title="Shuffle & Play all tracks in current view"
            className="flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-gradient-to-r from-purple-500/20 to-indigo-500/20 hover:from-purple-500/30 hover:to-indigo-500/30 px-3 py-1.5 text-xs font-bold text-purple-200 hover:text-white transition-all active:scale-95 shadow-md shadow-purple-500/10 disabled:opacity-50"
          >
            <Shuffle className="h-3.5 w-3.5 text-purple-400" />
            <span>Shuffle & Play</span>
          </button>

          <button
            onClick={() => actions.setActiveTab('drives')}
            title="Go to Drives & Storage to connect remote drives or local folders"
            className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 hover:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition-all active:scale-95 hidden md:flex"
          >
            <HardDrive className="h-3.5 w-3.5 text-slate-400" />
            <span>Drives & Cloud</span>
          </button>
        </div>

        {/* Right Sort & View Controls */}
        <div className="flex items-center gap-2">
          {/* Quick Select All Toggle */}
          <button
            onClick={handleSelectAll}
            title={selectedTaggingTrackIds.length === sortedTracks.length ? 'Deselect All' : 'Select All Tracks'}
            className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-all ${
              selectedTaggingTrackIds.length > 0
                ? 'border-orange-500/50 bg-orange-500/15 text-orange-300'
                : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white'
            }`}
          >
            <CheckCircle className={`h-3.5 w-3.5 ${selectedTaggingTrackIds.length > 0 ? 'text-orange-400' : 'text-slate-500'}`} />
            <span className="hidden sm:inline">{selectedTaggingTrackIds.length > 0 ? `${selectedTaggingTrackIds.length} Selected` : 'Select'}</span>
          </button>

          {/* Sort Dropdown */}
          <div className="flex items-center gap-1 bg-slate-950/70 border border-slate-800/90 rounded-xl px-2.5 py-1.5 text-xs text-slate-300 shadow-sm">
            <ArrowUpDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-transparent text-xs font-medium text-slate-200 outline-none cursor-pointer pr-1"
            >
              <option value="title" className="bg-slate-900">Title</option>
              <option value="artist" className="bg-slate-900">Artist</option>
              <option value="bpm" className="bg-slate-900">BPM (Tempo)</option>
              <option value="energy" className="bg-slate-900">Energy</option>
              <option value="duration" className="bg-slate-900">Duration</option>
            </select>
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center border border-slate-800/90 rounded-xl bg-slate-950/70 p-0.5 shadow-sm">
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'list' ? 'bg-slate-800 text-orange-400 shadow-sm' : 'text-slate-500 hover:text-white'
              }`}
              title="List View"
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'grid' ? 'bg-slate-800 text-orange-400 shadow-sm' : 'text-slate-500 hover:text-white'
              }`}
              title="Grid View"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Smart Shelves Pills Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
        <button
          onClick={() => setActiveShelf('all')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold whitespace-nowrap transition-all ${
            activeShelf === 'all'
              ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20'
              : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <span>All Tracks</span>
          <span className="text-2xs opacity-75 font-mono">({tracks.length})</span>
        </button>

        <button
          onClick={() => setActiveShelf('favorites')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold whitespace-nowrap transition-all ${
            activeShelf === 'favorites'
              ? 'bg-rose-500 text-white shadow-md shadow-rose-500/20'
              : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Heart className="h-3.5 w-3.5 fill-current text-rose-400" />
          <span>Favorites</span>
          <span className="text-2xs opacity-75 font-mono">
            ({tracks.filter((t) => t.isFavorite).length})
          </span>
        </button>

        <button
          onClick={() => setActiveShelf('high-energy')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold whitespace-nowrap transition-all ${
            activeShelf === 'high-energy'
              ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
              : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Flame className="h-3.5 w-3.5 text-amber-400" />
          <span>High Energy</span>
          <span className="text-2xs opacity-75 font-mono">
            ({tracks.filter((t) => (t.energy || 0) >= 0.7).length})
          </span>
        </button>

        <button
          onClick={() => setActiveShelf('chill')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold whitespace-nowrap transition-all ${
            activeShelf === 'chill'
              ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
              : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Coffee className="h-3.5 w-3.5 text-cyan-400" />
          <span>Chill & Ambient</span>
        </button>

        <button
          onClick={() => setActiveShelf('offline')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold whitespace-nowrap transition-all ${
            activeShelf === 'offline'
              ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
              : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Download className="h-3.5 w-3.5 text-emerald-400" />
          <span>Offline Vault</span>
          <span className="text-2xs opacity-75 font-mono">({cachedOfflineTrackIds.length})</span>
        </button>

        <button
          onClick={() => setActiveShelf('unsaved')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold whitespace-nowrap transition-all ${
            activeShelf === 'unsaved'
              ? 'bg-purple-500 text-white shadow-md shadow-purple-500/20'
              : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Tag className="h-3.5 w-3.5 text-purple-400" />
          <span>Needs Tagging</span>
          <span className="text-2xs opacity-75 font-mono">
            ({tracks.filter((t) => t.tagsDirty).length})
          </span>
        </button>
      </div>

      {/* Floating Batch Action Dock */}
      <BatchSelectionDock
        selectedCount={selectedTaggingTrackIds.length}
        totalCount={sortedTracks.length}
        isAllSelected={sortedTracks.length > 0 && selectedTaggingTrackIds.length === sortedTracks.length}
        onToggleSelectAll={handleSelectAll}
        onAddToPlaylist={() => actions.openAddToPlaylistModal(selectedTaggingTrackIds)}
        onEnqueue={handleBulkAddToQueue}
        onSaveOffline={handleBulkCacheOffline}
        onDelete={() => setShowBatchDeleteConfirm(true)}
        onTag={() => actions.setActiveTab('tagging')}
        onClearSelection={() => actions.setSelectedTaggingTracks([])}
        customActions={[
          {
            label: `Play (${selectedTaggingTrackIds.length})`,
            icon: <Play className="h-3.5 w-3.5 fill-current" />,
            onClick: handleBulkPlay,
            variant: 'primary',
          },
        ]}
      />

      {/* Skeletons on Loading / Hydration or Transition Pending */}
      {(isTransitionPending || !isStorageLoaded || (tracks.length === 0 && isAiProcessing)) && (
        <div className="space-y-4">
          {viewMode === 'list' ? (
            <SongListSkeleton count={10} />
          ) : (
            <SongGridSkeleton count={10} />
          )}
        </div>
      )}

      {/* Empty State */}
      {isStorageLoaded && sortedTracks.length === 0 && (!isAiProcessing || tracks.length > 0) && (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-800 bg-slate-900/30 p-10 sm:p-14 text-center space-y-5">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-orange-500/10 border border-orange-500/20 text-orange-400 shadow-xl shadow-orange-500/10">
            {tracks.length === 0 ? <Music className="h-8 w-8" /> : <Search className="h-8 w-8" />}
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black text-white">
              {tracks.length === 0 ? 'No songs added yet' : 'No Tracks Matched Your Filters'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-md mx-auto leading-relaxed">
              {tracks.length === 0
                ? 'Your music library is clean and ready. Add your audio tracks, scan local music folders, or stream from your cloud drives.'
                : `No results found for filter "${activeShelf}" or query "${searchQuery}".`}
            </p>
          </div>
          {tracks.length === 0 ? (
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-orange-500/20 active:scale-95 transition-all cursor-pointer"
              >
                <FolderPlus className="h-4 w-4" />
                <span>Import Audio Files</span>
              </button>
              <button
                type="button"
                onClick={handleOpenFolderSelect}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-4 py-2.5 text-xs font-bold text-emerald-300 active:scale-95 transition-all cursor-pointer"
              >
                <FolderOpen className="h-4 w-4" />
                <span>Scan Music Folder</span>
              </button>
              <button
                type="button"
                onClick={() => actions.toggleYouTubeImportModal(true)}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 px-4 py-2.5 text-xs font-bold text-rose-300 active:scale-95 transition-all cursor-pointer"
              >
                <Zap className="h-4 w-4" />
                <span>Add Stream / YouTube</span>
              </button>
              <button
                type="button"
                onClick={() => actions.setActiveTab('drives')}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 active:scale-95 transition-all cursor-pointer"
              >
                <HardDrive className="h-4 w-4 text-slate-400" />
                <span>Connect Drive</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                actions.setSearchQuery('');
                setActiveShelf('all');
              }}
              className="rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-bold text-orange-400 cursor-pointer"
            >
              Reset Filters & Search
            </button>
          )}
        </div>
      )}

      {/* Main Track List or Grid */}
      {!isTransitionPending && isStorageLoaded && sortedTracks.length > 0 && viewMode === 'list' && (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/30 overflow-hidden flex flex-col">
          {/* Header Row */}
          <div className="flex items-center border-b border-slate-800 bg-slate-950/70 px-3 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 select-none">
            {selectedTaggingTrackIds.length > 0 && (
              <div className="w-8 text-center shrink-0">
                <input
                  type="checkbox"
                  checked={
                    sortedTracks.length > 0 &&
                    selectedTaggingTrackIds.length === sortedTracks.length
                  }
                  onChange={handleSelectAll}
                  className="cursor-pointer accent-orange-500 rounded"
                />
              </div>
            )}
            <div className="w-8 text-center shrink-0">#</div>
            <div className="flex-1 min-w-0 pl-2">Track & Artist</div>
            <div className="w-12 text-right pr-2">Options</div>
          </div>

          {/* Virtualized Scroll Container */}
          <div
            ref={listParentRef}
            className="max-h-[calc(100vh-280px)] overflow-y-auto divide-y divide-slate-800/40 relative overscroll-contain pb-28 sm:pb-20"
          >
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                width: '100%',
                position: 'relative',
              }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const track = sortedTracks[virtualRow.index];
                const idx = virtualRow.index;
                const isCurrent = currentTrack?.id === track.id;
                const isSelected = selectedTaggingTrackIds.includes(track.id);

                return (
                  <div
                    key={track.id}
                    data-index={virtualRow.index}
                    ref={rowVirtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    data-context-type="track"
                    data-track-id={track.id}
                    draggable={true}
                    onDragStart={(e) => {
                      const idsToDrag = selectedTaggingTrackIds.includes(track.id)
                        ? selectedTaggingTrackIds
                        : [track.id];
                      e.dataTransfer.setData('application/json', JSON.stringify({ trackIds: idsToDrag }));
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onContextMenu={(e) => {
                      let batch: Track[] | undefined = undefined;
                      if (selectedTaggingTrackIds.includes(track.id) && selectedTaggingTrackIds.length > 1) {
                        batch = sortedTracks.filter((t) => selectedTaggingTrackIds.includes(t.id));
                      }
                      openContextMenuGlobal(e, {
                        type: 'track',
                        track,
                        selectedTracks: batch,
                      });
                    }}
                    onMouseDown={() => handleTouchStart(track.id, idx)}
                    onMouseUp={handleTouchEnd}
                    onTouchStart={() => handleTouchStart(track.id, idx)}
                    onTouchEnd={handleTouchEnd}
                    onClick={(e) => {
                      if (isLongPressTriggeredRef.current) return;
                      const isRange = e.shiftKey;
                      const isToggle = e.ctrlKey || e.metaKey;
                      if (isRange || isToggle) {
                        e.preventDefault();
                        handleToggleSelect(track.id, idx, isRange, isToggle);
                      } else if (selectedTaggingTrackIds.length > 0) {
                        handleToggleSelect(track.id, idx, false, false);
                      } else {
                        actions.playTrack(track, sortedTracks);
                      }
                    }}
                    className={`flex items-center px-3 py-2.5 cursor-pointer transition-colors group select-none content-visibility-auto ${
                      isSelected
                        ? 'bg-orange-500/20 text-white font-semibold'
                        : isCurrent
                        ? 'bg-orange-500/10 text-white font-semibold'
                        : 'hover:bg-slate-900/60 text-slate-300'
                    }`}
                  >
                    {/* Checkbox */}
                    {selectedTaggingTrackIds.length > 0 && (
                      <div
                        className="w-8 text-center shrink-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleSelect(track.id, idx, (e.nativeEvent as any).altKey);
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="cursor-pointer accent-orange-500 rounded"
                        />
                      </div>
                    )}

                    {/* Index / Play Indicator */}
                    <div className="w-8 text-center shrink-0 font-mono text-xs text-slate-500">
                      {isCurrent && isPlaying ? (
                        <div className="flex items-end justify-center gap-0.5 h-4">
                          <span className="w-1 bg-orange-400 animate-wave-1 rounded-full" />
                          <span className="w-1 bg-orange-400 animate-wave-2 rounded-full" />
                          <span className="w-1 bg-orange-400 animate-wave-3 rounded-full" />
                        </div>
                      ) : (
                        <span className="group-hover:hidden">{idx + 1}</span>
                      )}
                      <Play className="h-4 w-4 text-orange-400 hidden group-hover:block mx-auto fill-current" />
                    </div>

                    {/* Title & Artist with Lazy Cover Art */}
                    <div className="flex-1 min-w-0 flex items-center gap-3 pl-2">
                      <img
                        src={track.coverArt}
                        alt={track.title}
                        loading="lazy"
                        decoding="async"
                        className="h-10 w-10 shrink-0 rounded-lg object-cover border border-slate-800 shadow"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className={`truncate font-bold text-xs sm:text-sm ${isCurrent ? 'text-orange-400' : 'text-slate-100'}`}>
                            {track.title}
                          </p>
                          {track.aiIdentified && (
                            <span title="AI Fingerprint Verified" className="inline-flex">
                              <Sparkles className="h-3 w-3 text-orange-400 shrink-0" />
                            </span>
                          )}
                          {track.tagsDirty && (
                            <span className="rounded bg-amber-500/20 px-1 text-2xs font-bold text-amber-400">
                              UNSAVED
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-400">{track.artist}</p>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="w-12 text-right pr-2 flex items-center justify-end" role="group" aria-label="Track options" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => {
                          setActiveMenuTrack(track);
                          setShowPlaylistSubmenu(false);
                        }}
                        aria-label={`More options for ${track.title}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800/50 hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                        title="More Options"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Virtualized Grid Mode */}
      {!isTransitionPending && isStorageLoaded && sortedTracks.length > 0 && viewMode === 'grid' && (
        <div
          ref={gridParentRef}
          className="max-h-[calc(100vh-280px)] overflow-y-auto relative overscroll-contain pb-28 sm:pb-20"
        >
          <div
            style={{
              height: `${gridVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {gridVirtualizer.getVirtualItems().map((virtualRow) => {
              const rowTracks = gridTrackRows[virtualRow.index];
              if (!rowTracks) return null;

              return (
                <div
                  key={virtualRow.index}
                  ref={gridVirtualizer.measureElement}
                  data-index={virtualRow.index}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-4 pb-3.5 sm:pb-4"
                >
                  {rowTracks.map((track, colIdx) => {
                    const itemIdx = virtualRow.index * gridCols + colIdx;
                    const isStaggered = itemIdx < ANIM_CAP;
                    const isCurrent = currentTrack?.id === track.id;
                    return (
                      <div
                        key={track.id}
                        data-context-type="track"
                        data-track-id={track.id}
                        data-anim={isStaggered ? 'card' : undefined}
                        style={animIndex(itemIdx)}
                        draggable={true}
                        onDragStart={(e) => {
                          const idsToDrag = selectedTaggingTrackIds.includes(track.id)
                            ? selectedTaggingTrackIds
                            : [track.id];
                          e.dataTransfer.setData('application/json', JSON.stringify({ trackIds: idsToDrag }));
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onContextMenu={(e) => {
                          let batch: Track[] | undefined = undefined;
                          if (selectedTaggingTrackIds.includes(track.id) && selectedTaggingTrackIds.length > 1) {
                            batch = sortedTracks.filter((t) => selectedTaggingTrackIds.includes(t.id));
                          }
                          openContextMenuGlobal(e, {
                            type: 'track',
                            track,
                            selectedTracks: batch,
                          });
                        }}
                        onClick={(e) => {
                          const isRange = e.shiftKey;
                          const isToggle = e.ctrlKey || e.metaKey;
                          if (isRange || isToggle) {
                            e.preventDefault();
                            handleToggleSelect(track.id, undefined, isRange, isToggle);
                          } else {
                            actions.playTrack(track, sortedTracks);
                          }
                        }}
                        className={`group cursor-pointer rounded-2xl border p-3 transition-all content-visibility-grid ${
                          isCurrent
                            ? 'border-orange-500/50 bg-gradient-to-b from-orange-500/15 to-slate-900 shadow-lg shadow-orange-500/10'
                            : 'border-slate-800/80 bg-slate-900/40 hover:border-slate-700 hover:bg-slate-900/80'
                        }`}
                      >
                        <div className="relative aspect-square overflow-hidden rounded-xl mb-2.5 shadow-md">
                          <img
                            src={track.coverArt}
                            alt={track.title}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          />
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMenuTrack(track);
                              setShowPlaylistSubmenu(false);
                            }}
                            className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-lg bg-black/80 text-white hover:bg-black"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                          <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-500 text-white shadow-lg">
                              <Play className="h-5 w-5 fill-current ml-0.5" />
                            </div>
                          </div>
                        </div>

                        <h4 className="truncate text-xs sm:text-sm font-bold text-white group-hover:text-orange-400 transition-colors">
                          {track.title}
                        </h4>
                        <p className="truncate text-[11px] text-slate-400">{track.artist}</p>

                        <div className="mt-2 flex items-center justify-between text-2xs text-slate-500 font-mono">
                          <span>{track.bpm ? `${track.bpm} BPM` : track.album}</span>
                          <span>{formatDuration(track.duration)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Vertical Three-Dots (⋮) Song Action Modal Sheet */}
      {activeMenuTrack && (
        <div
          className="fixed inset-0 z-60 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
          onClick={() => setActiveMenuTrack(null)}
        >
          <div
            className="w-full sm:max-w-md bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl animate-slideUp"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header info */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={activeMenuTrack.coverArt}
                  alt={activeMenuTrack.title}
                  loading="lazy"
                  decoding="async"
                  className="h-12 w-12 rounded-xl object-cover border border-slate-700 shadow-md shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white truncate">{activeMenuTrack.title}</h3>
                  <p className="text-xs text-slate-400 truncate">{activeMenuTrack.artist}</p>
                </div>
              </div>
              <button
                onClick={() => setActiveMenuTrack(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Main Action Items List */}
            {!showPlaylistSubmenu ? (
              <div className="space-y-1 text-xs font-semibold text-slate-200">
                {/* Play Next action */}
                <button
                  onClick={() => {
                    actions.playNext(activeMenuTrack);
                    notify.success('Set as Play Next', activeMenuTrack.title);
                    setActiveMenuTrack(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 text-amber-300 transition-colors"
                >
                  <CornerDownRight className="h-4 w-4" />
                  <span>Play Next (Directly after current)</span>
                </button>

                {/* Add to Queue action */}
                <button
                  onClick={() => {
                    actions.addToQueue(activeMenuTrack);
                    notify.success('Added to Queue', activeMenuTrack.title);
                    setActiveMenuTrack(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 transition-colors"
                >
                  <ListMusic className="h-4 w-4 text-orange-400" />
                  <span>Add to Queue</span>
                </button>

                {/* Frequent Playlist Quick Add (Active under 5 min) */}
                {frequentPlaylist && (
                  <button
                    onClick={() => {
                      const alreadyIn = frequentPlaylist.trackIds.includes(activeMenuTrack.id);
                      if (alreadyIn) {
                        actions.removeTrackFromPlaylist(frequentPlaylist.id, activeMenuTrack.id);
                        notify.info(`Removed from ${frequentPlaylist.name}`);
                      } else {
                        actions.addTrackToPlaylist(frequentPlaylist.id, activeMenuTrack.id);
                        notify.success(`Added to ${frequentPlaylist.name}`, activeMenuTrack.title);
                      }
                      setActiveMenuTrack(null);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20 text-amber-300 font-bold transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Zap className="h-4 w-4 text-amber-400 shrink-0 group-hover:scale-110 transition-transform" />
                      <span className="truncate">Quick Add: {frequentPlaylist.name}</span>
                    </div>
                    <span className="text-2xs bg-amber-500/20 text-amber-200 px-1.5 py-0.5 rounded font-mono shrink-0">
                      {frequentPlaylist.trackIds.includes(activeMenuTrack.id) ? 'Added' : 'Frequent'}
                    </span>
                  </button>
                )}

                {/* Add to Playlist Submenu Trigger */}
                <button
                  onClick={() => {
                    actions.openAddToPlaylistModal(activeMenuTrack);
                    setActiveMenuTrack(null);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 hover:bg-slate-800 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <ListPlus className="h-4 w-4 text-orange-400" />
                    <span>Add to Playlist</span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-normal">Select ›</span>
                </button>

                {/* Favorite / Like */}
                <button
                  onClick={() => {
                    actions.toggleFavorite(activeMenuTrack.id);
                    notify.success(
                      activeMenuTrack.isFavorite ? 'Removed from favorites' : 'Saved to favorites',
                      activeMenuTrack.title
                    );
                    setActiveMenuTrack(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 transition-colors"
                >
                  <Heart
                    className={`h-4 w-4 ${
                      activeMenuTrack.isFavorite ? 'fill-rose-500 text-rose-500' : 'text-slate-400'
                    }`}
                  />
                  <span>{activeMenuTrack.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}</span>
                </button>

                {/* Download audio file to device */}
                <button
                  onClick={() => {
                    handleDownloadTrack(activeMenuTrack);
                    setActiveMenuTrack(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 transition-colors"
                >
                  <Download className="h-4 w-4 text-emerald-400" />
                  <span>Download Audio File</span>
                </button>

                {/* Unified Smart Identifier */}
                <button
                  onClick={() => {
                    actions.openSongAssistant(activeMenuTrack);
                    setActiveMenuTrack(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-orange-500/10 text-orange-400 hover:text-orange-300 transition-colors font-semibold"
                >
                  <Sparkles className="h-4 w-4 text-orange-400" />
                  <span>✨ Smart Identifier...</span>
                </button>

                {/* Smart Identification (Spotube Engine) */}
                <button
                  onClick={() => {
                    actions.setActiveTab('tagging');
                    setActiveMenuTrack(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 text-orange-400 font-semibold transition-colors"
                >
                  <Sparkles className="h-4 w-4 text-orange-400" />
                  <span>Smart Identification (5-Stage Pipeline)</span>
                </button>

                {/* Go to Artist Discography */}
                <button
                  onClick={() => {
                    actions.openArtist(activeMenuTrack.artist);
                    setActiveMenuTrack(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-orange-500/10 text-slate-200 hover:text-white transition-colors"
                >
                  <User className="h-4 w-4 text-orange-400" />
                  <span className="truncate">Go to Artist ({activeMenuTrack.artist})</span>
                </button>

                {/* View Song Information Details */}
                <button
                  onClick={() => {
                    setShowTrackInfoModal(activeMenuTrack);
                    setActiveMenuTrack(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 transition-colors"
                >
                  <Info className="h-4 w-4 text-cyan-400" />
                  <span>View Track Metadata & Specs</span>
                </button>

                {/* Delete Song from Library */}
                <button
                  onClick={() => {
                    actions.deleteTrack(activeMenuTrack.id);
                    notify.success('Track removed from library', activeMenuTrack.title);
                    setActiveMenuTrack(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-rose-500/10 text-rose-400 transition-colors border-t border-slate-800/80 pt-2 mt-1"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete Song from Library</span>
                </button>
              </div>
            ) : (
              /* Playlist Selection Submenu */
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs">
                  <button
                    onClick={() => {
                      setShowPlaylistSubmenu(false);
                      setShowSubmenuNewPlaylistInput(false);
                    }}
                    className="text-orange-400 font-bold hover:underline"
                  >
                    ‹ Back to Options
                  </button>
                  <span className="font-bold text-white">Choose Playlist</span>
                </div>

                {/* Frequently Added Suggestion Card */}
                {frequentPlaylist && (
                  <div className="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold text-amber-300">
                      <span className="flex items-center gap-1">
                        <Zap className="h-3 w-3 text-amber-400" />
                        Frequently Added (Last 5m)
                      </span>
                      <span className="text-2xs bg-amber-500/20 text-amber-200 px-1 py-0.2 rounded font-mono">
                        Suggested
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">{frequentPlaylist.name}</span>
                      <button
                        onClick={() => {
                          const alreadyIn = frequentPlaylist.trackIds.includes(activeMenuTrack.id);
                          if (alreadyIn) {
                            actions.removeTrackFromPlaylist(frequentPlaylist.id, activeMenuTrack.id);
                            notify.info(`Removed from ${frequentPlaylist.name}`);
                          } else {
                            actions.addTrackToPlaylist(frequentPlaylist.id, activeMenuTrack.id);
                            notify.success(`Added to ${frequentPlaylist.name}`);
                          }
                          setActiveMenuTrack(null);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all active:scale-95 ${
                          frequentPlaylist.trackIds.includes(activeMenuTrack.id)
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500 text-slate-950 font-black hover:bg-amber-400'
                        }`}
                      >
                        {frequentPlaylist.trackIds.includes(activeMenuTrack.id) ? 'Added' : '+ Quick Add'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Create New Playlist */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2 space-y-1.5">
                  {!showSubmenuNewPlaylistInput ? (
                    <button
                      onClick={() => setShowSubmenuNewPlaylistInput(true)}
                      className="flex w-full items-center justify-between text-xs font-bold text-orange-400 hover:text-orange-300 transition-colors"
                    >
                      <span className="flex items-center gap-1.5">
                        <Plus className="h-3.5 w-3.5" />
                        Create New Playlist
                      </span>
                      <span className="text-2xs text-slate-500 font-normal">New ›</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={submenuNewPlaylistName}
                        onChange={(e) => setSubmenuNewPlaylistName(e.target.value)}
                        placeholder="New playlist name..."
                        className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1 text-xs text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                        onKeyDown={async (e) => {
                          if (e.key === 'Enter' && submenuNewPlaylistName.trim()) {
                            const newPl = await actions.createPlaylist(submenuNewPlaylistName.trim(), '', [activeMenuTrack.id]);
                            notify.success(`Created "${newPl.name}" and added track`);
                            setSubmenuNewPlaylistName('');
                            setShowSubmenuNewPlaylistInput(false);
                            setActiveMenuTrack(null);
                          }
                        }}
                      />
                      <button
                        onClick={async () => {
                          if (!submenuNewPlaylistName.trim()) return;
                          const newPl = await actions.createPlaylist(submenuNewPlaylistName.trim(), '', [activeMenuTrack.id]);
                          notify.success(`Created "${newPl.name}" and added track`);
                          setSubmenuNewPlaylistName('');
                          setShowSubmenuNewPlaylistInput(false);
                          setActiveMenuTrack(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-orange-500 text-slate-950 font-bold text-xs hover:bg-orange-400 active:scale-95"
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>

                {/* Existing Playlists */}
                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {playlists.map((pl) => {
                    const alreadyIn = pl.trackIds.includes(activeMenuTrack.id);
                    return (
                      <button
                        key={pl.id}
                        onClick={() => {
                          if (alreadyIn) {
                            actions.removeTrackFromPlaylist(pl.id, activeMenuTrack.id);
                            notify.info(`Removed from ${pl.name}`);
                          } else {
                            actions.addTrackToPlaylist(pl.id, activeMenuTrack.id);
                            notify.success(`Added to ${pl.name}`);
                          }
                          setActiveMenuTrack(null);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs transition-colors ${
                          alreadyIn
                            ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-300'
                            : 'hover:bg-slate-800 text-slate-200'
                        }`}
                      >
                        <span className="font-semibold truncate">{pl.name}</span>
                        {alreadyIn && <Check className="h-4 w-4 text-emerald-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Batch Add to Playlist Modal */}
      {showBatchPlaylistModal && (
        <div
          className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShowBatchPlaylistModal(false)}
        >
          <div
            className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white">Add Selected to Playlist</h3>
              <button
                onClick={() => setShowBatchPlaylistModal(false)}
                className="p-1 text-slate-400 hover:text-white rounded-full"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1 max-h-56 overflow-y-auto">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  onClick={() => {
                    actions.addTrackToPlaylist(pl.id, selectedTaggingTrackIds);
                    notify.success(`Added ${selectedTaggingTrackIds.length} tracks to ${pl.name}`);
                    setShowBatchPlaylistModal(false);
                    actions.setSelectedTaggingTracks([]);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs hover:bg-slate-800 text-slate-200 font-semibold transition-colors"
                >
                  <span>{pl.name}</span>
                  <span className="text-2xs text-slate-500 font-mono">({pl.trackIds.length})</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Track Info Modal Details */}
      {showTrackInfoModal && (
        <div
          className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShowTrackInfoModal(null)}
        >
          <div
            className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Info className="h-4 w-4 text-orange-400" />
                Track Information & AI Specs
              </h3>
              <button
                onClick={() => setShowTrackInfoModal(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                <span className="text-slate-500 font-bold block text-2xs uppercase">Title</span>
                <span className="text-white font-semibold truncate block">{showTrackInfoModal.title}</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                <span className="text-slate-500 font-bold block text-2xs uppercase">Artist</span>
                <span className="text-white font-semibold truncate block">{showTrackInfoModal.artist}</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                <span className="text-slate-500 font-bold block text-2xs uppercase">Album</span>
                <span className="text-white font-semibold truncate block">{showTrackInfoModal.album}</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                <span className="text-slate-500 font-bold block text-2xs uppercase">Tempo & BPM</span>
                <span className="text-orange-400 font-mono font-bold">{showTrackInfoModal.bpm || 128} BPM</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                <span className="text-slate-500 font-bold block text-2xs uppercase">Energy Level</span>
                <span className="text-pink-400 font-mono font-bold">{showTrackInfoModal.energy || 85}%</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                <span className="text-slate-500 font-bold block text-2xs uppercase">Musical Key</span>
                <span className="text-rose-400 font-semibold">{showTrackInfoModal.musicalKey || 'G Minor'}</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80 col-span-2">
                <span className="text-slate-500 font-bold block text-2xs uppercase">Audio Storage Source</span>
                <span className="font-mono text-slate-300 text-[11px] truncate block">{showTrackInfoModal.url}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Batch Track Deletion Confirmation Modal */}
      {showBatchDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 animate-fadeIn">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-rose-400">
                <Trash2 className="h-5 w-5" />
                <h3 className="text-sm font-extrabold text-white">
                  Delete {selectedTaggingTrackIds.length} Selected Track{selectedTaggingTrackIds.length > 1 ? 's' : ''}?
                </h3>
              </div>
              <button
                onClick={() => setShowBatchDeleteConfirm(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to permanently delete these <span className="font-bold text-rose-400">{selectedTaggingTrackIds.length}</span> selected tracks?
              This action will purge them from:
            </p>

            <ul className="text-xs text-slate-400 space-y-1.5 list-disc list-inside bg-slate-950/70 p-3 rounded-xl border border-slate-800 font-mono">
              <li>Your persistent local library & IndexedDB storage</li>
              <li>All custom, smart, & AI-generated playlists</li>
              <li>Your offline cached audio vault</li>
              <li>The active playback queue & history</li>
            </ul>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setShowBatchDeleteConfirm(false)}
                className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={handleBatchDeleteConfirmed}
                className="rounded-xl border border-rose-500/50 bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-rose-600/30"
              >
                Permanently Delete All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
