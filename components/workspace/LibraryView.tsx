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
import { IconButton } from '@/components/ui/IconButton';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Checkbox } from '@/components/ui/Checkbox';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageShell } from '@/components/ui/PageShell';
import { PageHeader } from '@/components/ui/PageHeader';
import { Dialog } from '@/components/ui/Dialog';
import { Sheet } from '@/components/ui/Sheet';
import { ArtworkImage } from '@/components/ui/ArtworkImage';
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
          className="w-8 flex items-center justify-center shrink-0"
          onClick={(e) => {
            e.stopPropagation();
            actions.selectionToggle('library', track.id, idx);
          }}
        >
          <Checkbox
            checked={isSelected}
            onCheckedChange={() => {}}
            aria-label={`Select ${track.title}`}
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
        <ArtworkImage
          src={track.coverArt}
          coverKey={track.coverKey}
          alt={track.title}
          width={40}
          height={40}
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
        <IconButton
          size="xs"
          variant="ghost"
          onClick={() => onOpenMenu(track)}
          aria-label={`More options for ${track.title}`}
          title="More Options"
        >
          <MoreVertical className="h-4 w-4" />
        </IconButton>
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
      <div className="relative aspect-square overflow-hidden rounded-xl mb-2.5 shadow-md bg-slate-950">
        <ArtworkImage
          src={track.coverArt}
          coverKey={track.coverKey}
          alt={track.title}
          fill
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
            <Checkbox
              checked={isSelected}
              onCheckedChange={() => {}}
              aria-label={`Select ${track.title}`}
            />
          </div>
        )}

        <IconButton
          size="xs"
          variant="solid"
          aria-label={`More options for ${track.title}`}
          title="More Options"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(track);
          }}
          className="absolute top-2 right-2 bg-black/80 hover:bg-black"
        >
          <MoreVertical className="h-4 w-4" />
        </IconButton>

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
      playlists,
      cachedOfflineTrackIds,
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
    playlists: s.playlists,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    isAiProcessing: s.isAiProcessing,
    aiStatusMessage: s.aiStatusMessage,
    isStorageLoaded: s.isStorageLoaded,
    libraryViewState: s.libraryViewState,
  }));

  const viewMode = libraryViewState.viewMode;
  const sortBy = libraryViewState.sortBy;
  const activeShelf = libraryViewState.activeShelf === 'offline' ? 'all' : libraryViewState.activeShelf;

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

  // Instant track rendering (no artificial transition delay)
  const [isTransitionPending] = useState(false);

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
  }, [tracks, deferredSearch, activeShelf, sortBy, isUnfiltered]);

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

  const selectedLibraryTracks = useMemo(
    () => sortedTracks.filter((t) => selectedTaggingTrackIds.includes(t.id)),
    [sortedTracks, selectedTaggingTrackIds]
  );

  const isAllSelectedFavorites = useMemo(
    () => selectedLibraryTracks.length > 0 && selectedLibraryTracks.every((t) => Boolean(t.isFavorite)),
    [selectedLibraryTracks]
  );

  const selectedOfflineCachedCount = useMemo(
    () =>
      selectedLibraryTracks.filter(
        (t) => Boolean(t.isOfflineCached) || cachedOfflineTrackIds.includes(t.id)
      ).length,
    [selectedLibraryTracks, cachedOfflineTrackIds]
  );

  const handleBulkPlay = () => {
    if (selectedLibraryTracks.length > 0) {
      actions.playTrack(selectedLibraryTracks[0], selectedLibraryTracks);
      notify.success(`Playing ${selectedLibraryTracks.length} selected tracks`);
    }
  };

  const handleBulkPlayNext = () => {
    if (selectedLibraryTracks.length === 0) return;
    for (let i = selectedLibraryTracks.length - 1; i >= 0; i--) {
      actions.playNext(selectedLibraryTracks[i]);
    }
    notify.success(
      'Playing Next',
      `${selectedLibraryTracks.length} track${selectedLibraryTracks.length > 1 ? 's' : ''} queued next`
    );
  };

  const handleBulkAddToQueue = () => {
    selectedLibraryTracks.forEach((t) => actions.addToQueue(t));
    notify.success(`Added ${selectedLibraryTracks.length} tracks to queue`);
  };

  const handleBulkToggleFavorite = async () => {
    if (selectedTaggingTrackIds.length === 0) return;
    await actions.batchToggleFavorites(selectedTaggingTrackIds, !isAllSelectedFavorites);
  };

  const handleBulkRemoveOffline = async () => {
    if (selectedTaggingTrackIds.length === 0) return;
    await actions.removeBatchTracksOffline(selectedTaggingTrackIds);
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
    <PageShell
      fullHeight
      bottomClearance={false}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`transition-colors ${
        isDragOver ? 'ring-2 ring-orange-500 ring-inset bg-orange-500/5 rounded-2xl' : ''
      }`}
    >
      {/* Drag & Drop Full Overlay Indicator */}
      {isDragOver && (
        <div className="absolute inset-0 z-50 bg-slate-950/95 rounded-2xl border-2 border-dashed border-orange-500 flex flex-col items-center justify-center text-center p-6 space-y-3 pointer-events-none">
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

      {/* Canonical PageHeader */}
      <PageHeader
        icon={<Music className="h-5 w-5" />}
        title="Audio Library"
        subtitle="Browse, filter, tag, and organize your local and cloud music collection."
        badge={
          <span className="rounded-full bg-orange-500/15 border border-orange-500/30 px-2.5 py-0.5 text-2xs font-bold text-orange-300">
            {sortedTracks.length} Tracks
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="soft"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              title="Import audio files from your device"
              leftIcon={<FolderPlus className="h-3.5 w-3.5 text-orange-400" />}
            >
              <span className="hidden sm:inline">Add Files</span>
              <span className="sm:hidden">Add</span>
            </Button>

            <Button
              variant="success"
              size="sm"
              onClick={handleOpenFolderSelect}
              title="Connect local folder directly from your hard drive with zero browser memory usage"
              leftIcon={<FolderOpen className="h-3.5 w-3.5 text-emerald-400" />}
            >
              <span className="hidden sm:inline">Add Folder</span>
              <span className="sm:hidden">Folder</span>
            </Button>

            <Button
              variant="purple"
              size="sm"
              onClick={handleShufflePlayAll}
              disabled={sortedTracks.length === 0}
              title="Shuffle & Play all tracks in current view"
              leftIcon={<Shuffle className="h-3.5 w-3.5 text-purple-300" />}
            >
              <span>Shuffle & Play</span>
            </Button>
          </div>
        }
      />

      {/* Top Controls Bar (Compact, Modern, Glassmorphic) */}
      <div
        data-anim="bar"
        className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-800/80 bg-gradient-to-r from-slate-900/96 via-slate-900/92 to-slate-900/96 p-2.5 sm:px-4 sm:py-3 shadow-lg shadow-black/20"
      >
        {/* Left Action Indicator & Quick Drives Link */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-slate-800/90 bg-slate-950/70 px-3 py-1.5 text-xs font-semibold text-slate-300 shadow-sm">
            <Music className="h-3.5 w-3.5 text-orange-400 animate-pulse" />
            <span className="font-bold text-white">{sortedTracks.length}</span>
            <span className="text-[11px] text-slate-400 hidden sm:inline">Tracks</span>
          </div>

          <Button
            variant="soft"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            title="Import audio files from your device"
            leftIcon={<FolderPlus className="h-3.5 w-3.5 text-orange-400" />}
          >
            <span className="hidden sm:inline">Add Files</span>
            <span className="sm:hidden">Add</span>
          </Button>

          <Button
            variant="success"
            size="sm"
            onClick={handleOpenFolderSelect}
            title="Connect local folder directly from your hard drive with zero browser memory usage"
            leftIcon={<FolderOpen className="h-3.5 w-3.5 text-emerald-400" />}
          >
            <span className="hidden sm:inline">Add Folder</span>
            <span className="sm:hidden">Folder</span>
          </Button>

          <Button
            variant="purple"
            size="sm"
            onClick={handleShufflePlayAll}
            disabled={sortedTracks.length === 0}
            title="Shuffle & Play all tracks in current view"
            leftIcon={<Shuffle className="h-3.5 w-3.5 text-purple-300" />}
          >
            <span>Shuffle & Play</span>
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => actions.setActiveTab('drives')}
            title="Go to Drives & Storage to connect remote drives or local folders"
            leftIcon={<HardDrive className="h-3.5 w-3.5 text-slate-400" />}
            className="hidden md:inline-flex"
          >
            <span>Drives & Cloud</span>
          </Button>
        </div>

        {/* Right Sort & View Controls */}
        <div className="flex items-center gap-2">
          {/* Quick Select All Toggle */}
          <Button
            variant={selectedTaggingTrackIds.length > 0 ? 'soft' : 'secondary'}
            size="sm"
            onClick={handleSelectAll}
            title={selectedTaggingTrackIds.length === sortedTracks.length ? 'Deselect All' : 'Select All Tracks'}
            leftIcon={<CheckCircle className={`h-3.5 w-3.5 ${selectedTaggingTrackIds.length > 0 ? 'text-orange-400' : 'text-slate-500'}`} />}
          >
            <span className="hidden sm:inline">{selectedTaggingTrackIds.length > 0 ? `${selectedTaggingTrackIds.length} Selected` : 'Select'}</span>
          </Button>

          {/* Sort Dropdown */}
          <div className="w-36">
            <Select
              size="sm"
              aria-label="Sort tracks by"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
            >
              <option value="title">Title</option>
              <option value="artist">Artist</option>
              <option value="bpm">BPM (Tempo)</option>
              <option value="energy">Energy</option>
              <option value="duration">Duration</option>
            </Select>
          </div>

          {/* View Mode Toggle */}
          <SegmentedControl
            size="sm"
            aria-label="View Mode"
            value={viewMode}
            onChange={(val) => setViewMode(val)}
            options={[
              { value: 'list', label: 'List', icon: <List className="h-3.5 w-3.5" /> },
              { value: 'grid', label: 'Grid', icon: <LayoutGrid className="h-3.5 w-3.5" /> },
            ]}
          />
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

      {/* Floating Batch Action Dock (portals directly to #app-shell above bottom player) */}
      <BatchSelectionDock
        confirmDelete={false}
        selectedCount={selectedTaggingTrackIds.length}
        totalCount={sortedTracks.length}
        isAllSelected={sortedTracks.length > 0 && selectedTaggingTrackIds.length === sortedTracks.length}
        onToggleSelectAll={handleSelectAll}
        onPlay={handleBulkPlay}
        onPlayNext={handleBulkPlayNext}
        onEnqueue={handleBulkAddToQueue}
        onAddToPlaylist={() => actions.openAddToPlaylistModal(selectedTaggingTrackIds)}
        onRemoveFromPlaylist={() => actions.openRemoveFromPlaylistsModal(selectedTaggingTrackIds)}
        onToggleFavorite={handleBulkToggleFavorite}
        isAllFavorited={isAllSelectedFavorites}
        onTag={() => actions.setActiveTab('tagging')}
        onRemoveOffline={handleBulkRemoveOffline}
        offlineCachedCount={selectedOfflineCachedCount}
        onDelete={() => setShowBatchDeleteConfirm(true)}
        onClearSelection={() => actions.setSelectedTaggingTracks([])}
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
        <EmptyState
          icon={tracks.length === 0 ? <Music className="h-6 w-6" /> : <Search className="h-6 w-6" />}
          title={tracks.length === 0 ? 'No songs added yet' : 'No Tracks Matched Your Filters'}
          description={
            tracks.length === 0
              ? 'Your music library is clean and ready. Add your audio tracks, scan local music folders, or stream from your cloud drives.'
              : `No results found for filter "${activeShelf}" or query "${searchQuery}".`
          }
          action={
            tracks.length === 0 ? (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Button
                  variant="primary"
                  size="md"
                  leftIcon={<FolderPlus className="h-4 w-4" />}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Import Audio Files
                </Button>
                <Button
                  variant="success"
                  size="md"
                  leftIcon={<FolderOpen className="h-4 w-4" />}
                  onClick={handleOpenFolderSelect}
                >
                  Scan Music Folder
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  leftIcon={<Zap className="h-4 w-4" />}
                  onClick={() => actions.toggleYouTubeImportModal(true)}
                >
                  Add Stream / YouTube
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  leftIcon={<HardDrive className="h-4 w-4 text-slate-400" />}
                  onClick={() => actions.setActiveTab('drives')}
                >
                  Connect Drive
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  actions.setSearchQuery('');
                  setActiveShelf('all');
                }}
              >
                Reset Filters & Search
              </Button>
            )
          }
        />
      )}

      {/* Main Track List or Grid */}
      {!isTransitionPending && isStorageLoaded && sortedTracks.length > 0 && viewMode === 'list' && (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/30 overflow-hidden flex flex-col">
          {/* Header Row */}
          <div className="flex items-center border-b border-slate-800 bg-slate-950/70 px-3 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 select-none">
            {selectedTaggingTrackIds.length > 0 && (
              <div className="w-8 flex items-center justify-center shrink-0">
                <Checkbox
                  checked={
                    sortedTracks.length > 0 &&
                    selectedTaggingTrackIds.length === sortedTracks.length
                  }
                  onCheckedChange={() => handleSelectAll()}
                  aria-label="Select all tracks"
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
                        className="w-8 flex items-center justify-center shrink-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleSelect(track.id, idx, (e.nativeEvent as any).altKey);
                        }}
                      >
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => {}}
                          aria-label={`Select ${track.title}`}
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
                      <ArtworkImage
                        src={track.coverArt}
                        coverKey={track.coverKey}
                        alt={track.title}
                        width={40}
                        height={40}
                        containerClassName="rounded-lg border border-slate-800 shadow"
                        className="rounded-lg"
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
                      <IconButton
                        size="xs"
                        variant="ghost"
                        onClick={() => {
                          setActiveMenuTrack(track);
                          setShowPlaylistSubmenu(false);
                        }}
                        aria-label={`More options for ${track.title}`}
                        title="More Options"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </IconButton>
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
                          <ArtworkImage
                            src={track.coverArt}
                            coverKey={track.coverKey}
                            alt={track.title}
                            fill
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          />
                          <IconButton
                            size="xs"
                            variant="solid"
                            aria-label={`More options for ${track.title}`}
                            title="More Options"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMenuTrack(track);
                              setShowPlaylistSubmenu(false);
                            }}
                            className="absolute top-2 right-2 bg-black/80 hover:bg-black"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </IconButton>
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
      <Sheet
        isOpen={Boolean(activeMenuTrack)}
        onClose={() => setActiveMenuTrack(null)}
        size="sm"
        showCloseButton={false}
        showHandle={true}
      >
        {activeMenuTrack && (
          <div className="space-y-4">
            {/* Header info */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <ArtworkImage
                  src={activeMenuTrack.coverArt}
                  coverKey={activeMenuTrack.coverKey}
                  alt={activeMenuTrack.title}
                  width={48}
                  height={48}
                  className="h-12 w-12 rounded-xl object-cover border border-slate-700 shadow-md shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white truncate">{activeMenuTrack.title}</h3>
                  <p className="text-xs text-slate-400 truncate">{activeMenuTrack.artist}</p>
                </div>
              </div>
              <IconButton
                variant="ghost"
                size="xs"
                onClick={() => setActiveMenuTrack(null)}
                aria-label="Close track menu"
                tooltip="Close"
                icon={<X className="h-4 w-4" />}
              />
            </div>

            {/* Main Action Items List */}
            {!showPlaylistSubmenu ? (
              <div className="space-y-1 text-xs font-semibold text-slate-200">
                {/* Play Next action */}
                <button
                  type="button"
                  onClick={() => {
                    actions.playNext(activeMenuTrack);
                    notify.success('Set as Play Next', activeMenuTrack.title);
                    setActiveMenuTrack(null);
                  }}
                  className="focus-ring hit-44 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 text-amber-300 transition-colors cursor-pointer"
                >
                  <CornerDownRight className="h-4 w-4" />
                  <span>Play Next (Directly after current)</span>
                </button>

                {/* Add to Queue action */}
                <button
                  type="button"
                  onClick={() => {
                    actions.addToQueue(activeMenuTrack);
                    notify.success('Added to Queue', activeMenuTrack.title);
                    setActiveMenuTrack(null);
                  }}
                  className="focus-ring hit-44 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <ListMusic className="h-4 w-4 text-orange-400" />
                  <span>Add to Queue</span>
                </button>

                {/* Frequent Playlist Quick Add (Active under 5 min) */}
                {frequentPlaylist && (
                  <button
                    type="button"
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
                    className="focus-ring hit-44 flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20 text-amber-300 font-bold transition-colors group cursor-pointer"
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
                  type="button"
                  onClick={() => {
                    actions.openAddToPlaylistModal(activeMenuTrack);
                    setActiveMenuTrack(null);
                  }}
                  className="focus-ring hit-44 flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <ListPlus className="h-4 w-4 text-orange-400" />
                    <span>Add to Playlist</span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-normal">Select ›</span>
                </button>

                {/* Favorite / Like */}
                <button
                  type="button"
                  onClick={() => {
                    actions.toggleFavorite(activeMenuTrack.id);
                    notify.success(
                      activeMenuTrack.isFavorite ? 'Removed from favorites' : 'Saved to favorites',
                      activeMenuTrack.title
                    );
                    setActiveMenuTrack(null);
                  }}
                  className="focus-ring hit-44 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 transition-colors cursor-pointer"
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
                  type="button"
                  onClick={() => {
                    handleDownloadTrack(activeMenuTrack);
                    setActiveMenuTrack(null);
                  }}
                  className="focus-ring hit-44 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Download className="h-4 w-4 text-emerald-400" />
                  <span>Download Audio File</span>
                </button>

                {/* Unified Smart Identifier */}
                <button
                  type="button"
                  onClick={() => {
                    actions.openSongAssistant(activeMenuTrack);
                    setActiveMenuTrack(null);
                  }}
                  className="focus-ring hit-44 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-orange-500/10 text-orange-400 hover:text-orange-300 transition-colors font-semibold cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-orange-400" />
                  <span>✨ Smart Identifier...</span>
                </button>

                {/* Smart Identification (Spotube Engine) */}
                <button
                  type="button"
                  onClick={() => {
                    actions.setActiveTab('tagging');
                    setActiveMenuTrack(null);
                  }}
                  className="focus-ring hit-44 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 text-orange-400 font-semibold transition-colors cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-orange-400" />
                  <span>Smart Identification (5-Stage Pipeline)</span>
                </button>

                {/* Go to Artist Discography */}
                <button
                  type="button"
                  onClick={() => {
                    actions.openArtist(activeMenuTrack.artist);
                    setActiveMenuTrack(null);
                  }}
                  className="focus-ring hit-44 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-orange-500/10 text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  <User className="h-4 w-4 text-orange-400" />
                  <span className="truncate">Go to Artist ({activeMenuTrack.artist})</span>
                </button>

                {/* View Song Information Details */}
                <button
                  type="button"
                  onClick={() => {
                    setShowTrackInfoModal(activeMenuTrack);
                    setActiveMenuTrack(null);
                  }}
                  className="focus-ring hit-44 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Info className="h-4 w-4 text-cyan-400" />
                  <span>View Track Metadata & Specs</span>
                </button>

                {/* Delete Song from Library */}
                <button
                  type="button"
                  onClick={() => {
                    actions.deleteTrack(activeMenuTrack.id);
                    notify.success('Track removed from library', activeMenuTrack.title);
                    setActiveMenuTrack(null);
                  }}
                  className="focus-ring hit-44 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-rose-500/10 text-rose-400 transition-colors border-t border-slate-800/80 pt-2 mt-1 cursor-pointer"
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
                    type="button"
                    onClick={() => {
                      setShowPlaylistSubmenu(false);
                      setShowSubmenuNewPlaylistInput(false);
                    }}
                    className="focus-ring hit-44 text-orange-400 font-bold hover:underline cursor-pointer"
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
                        type="button"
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
                        className={`hit-44 focus-ring px-2.5 py-1 rounded-lg text-xs font-bold transition-all active:scale-95 cursor-pointer ${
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
                      type="button"
                      onClick={() => setShowSubmenuNewPlaylistInput(true)}
                      className="focus-ring hit-44 flex w-full items-center justify-between text-xs font-bold text-orange-400 hover:text-orange-300 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Plus className="h-3.5 w-3.5" />
                        Create New Playlist
                      </span>
                      <span className="text-2xs text-slate-500 font-normal">New ›</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1">
                        <Input
                          size="sm"
                          type="text"
                          value={submenuNewPlaylistName}
                          onChange={(e) => setSubmenuNewPlaylistName(e.target.value)}
                          placeholder="New playlist name..."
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
                      </div>
                      <Button
                        variant="primary"
                        size="xs"
                        onClick={async () => {
                          if (!submenuNewPlaylistName.trim()) return;
                          const newPl = await actions.createPlaylist(submenuNewPlaylistName.trim(), '', [activeMenuTrack.id]);
                          notify.success(`Created "${newPl.name}" and added track`);
                          setSubmenuNewPlaylistName('');
                          setShowSubmenuNewPlaylistInput(false);
                          setActiveMenuTrack(null);
                        }}
                      >
                        Add
                      </Button>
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
                        type="button"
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
                        className={`focus-ring hit-44 flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs transition-colors cursor-pointer ${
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
        )}
      </Sheet>

      {/* Batch Add to Playlist Modal */}
      <Dialog
        isOpen={showBatchPlaylistModal}
        onClose={() => setShowBatchPlaylistModal(false)}
        title="Add Selected to Playlist"
        description={`Add ${selectedTaggingTrackIds.length} selected tracks to a playlist`}
        size="sm"
      >
        <div className="space-y-1 max-h-56 overflow-y-auto">
          {playlists.map((pl) => (
            <button
              key={pl.id}
              type="button"
              onClick={() => {
                actions.addTrackToPlaylist(pl.id, selectedTaggingTrackIds);
                notify.success(`Added ${selectedTaggingTrackIds.length} tracks to ${pl.name}`);
                setShowBatchPlaylistModal(false);
                actions.setSelectedTaggingTracks([]);
              }}
              className="focus-ring hit-44 flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs hover:bg-slate-800 text-slate-200 font-semibold transition-colors cursor-pointer"
            >
              <span>{pl.name}</span>
              <span className="text-2xs text-slate-500 font-mono">({pl.trackIds.length})</span>
            </button>
          ))}
        </div>
      </Dialog>

      {/* Track Info Modal Details */}
      <Dialog
        isOpen={Boolean(showTrackInfoModal)}
        onClose={() => setShowTrackInfoModal(null)}
        title="Track Information & AI Specs"
        description="Detailed audio metadata and DSP attributes"
        size="md"
      >
        {showTrackInfoModal && (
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
        )}
      </Dialog>

      {/* Batch Track Deletion Confirmation Modal */}
      <Dialog
        isOpen={showBatchDeleteConfirm}
        onClose={() => setShowBatchDeleteConfirm(false)}
        title={`Delete ${selectedTaggingTrackIds.length} Selected Track${selectedTaggingTrackIds.length > 1 ? 's' : ''}?`}
        description="This action cannot be undone"
        size="md"
      >
        <div className="space-y-4">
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
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowBatchDeleteConfirm(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleBatchDeleteConfirmed}
            >
              Permanently Delete All
            </Button>
          </div>
        </div>
      </Dialog>
    </PageShell>
  );
}
