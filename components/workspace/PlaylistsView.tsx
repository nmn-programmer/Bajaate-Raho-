'use client';

/*
 * Render the Playlists View interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by `lib/nav/viewLoaders.ts`; imports `lib/store/playerStore.ts`, `types/audio.ts`.
 */

import React, { useState, useMemo, useDeferredValue, useRef, useEffect, useLayoutEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Playlist, Track, SmartPlaylistRule } from '@/types/audio';
import { notify } from '@/lib/toast';
import {
  ListMusic,
  Plus,
  Play,
  Shuffle,
  Trash2,
  Sparkles,
  Music,
  Download,
  Upload,
  ArrowUp,
  ArrowDown,
  X,
  Copy,
  Edit3,
  HardDrive,
  CheckCircle,
  Filter,
  Grid2X2,
  Image as ImageIcon,
  Radio,
  Heart,
  Lock,
  Pin,
  PinOff,
  GripVertical,
  FolderOpen,
  RefreshCw,
  Save,
  ArrowUpDown,
  MoreHorizontal,
} from 'lucide-react';
import { motion, Reorder } from 'motion/react';

import { DeletePlaylistModal } from '@/components/modals/DeletePlaylistModal';
import { ParallelShardedPlaylistGenerator } from '@/components/ai/ParallelShardedPlaylistGenerator';
import {
  VirtualizedTrackList,
  BatchSelectionDock,
  Button,
  IconButton,
  Input,
  SearchInput,
  Select,
  SegmentedControl,
  Field,
  Dialog,
  EmptyState,
  PageShell,
  PageHeader,
  Checkbox,
} from '@/components/ui';
import { ArtworkImage } from '@/components/ui/ArtworkImage';
import { PlaylistCover } from '@/components/ui/PlaylistCover';
import { getTrackMap } from '@/lib/store/libraryIndex';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
import { evaluatePlaylistRules, SMART_PLAYLIST_PRESETS } from '@/lib/audio/smartPlaylists';
import { getTrackEnergyPercent } from '@/lib/audio/energy';
import {
  PlaylistSortField,
  SortDirection,
  PLAYLIST_SORT_OPTIONS,
  getDefaultSortDirection,
  getSortOptionMeta,
  sortTracks,
} from '@/lib/library/trackSort';
import { usePressToSelect } from '@/lib/hooks/usePressToSelect';
import { playerStoreActions } from '@/lib/store/playerStore';

interface PlaylistTrackRowItemProps {
  tr: Track;
  idx: number;
  isPlayingThis: boolean;
  compactDensity: boolean;
  hapticFeedback: boolean;
  selectedTrackIds: string[];
  selectedPlaylistTracks: Track[];
  selectedPlaylistTrackIds: string[];
  actions: typeof playerStoreActions;
  formatDuration: (sec: number) => string;
  handleMoveTrackOrder: (idx: number, dir: 'up' | 'down') => void;
  handleRemoveTrackFromPlaylist: (id: string) => void;
}

function PlaylistTrackRowItem({
  tr,
  idx,
  isPlayingThis,
  compactDensity,
  hapticFeedback,
  selectedTrackIds,
  selectedPlaylistTracks,
  selectedPlaylistTrackIds,
  actions,
  formatDuration,
  handleMoveTrackOrder,
  handleRemoveTrackFromPlaylist,
}: PlaylistTrackRowItemProps) {
  const {
    isSelected,
    isSelectionActive,
    isPressing,
    bindProps,
  } = usePressToSelect({
    scope: 'playlist',
    id: tr.id,
    index: idx,
    orderedIds: selectedPlaylistTrackIds,
    onClickDefault: () => actions.playTrack(tr, selectedPlaylistTracks),
  });

  const artSize = compactDensity ? 36 : 40;

  return (
    <Reorder.Item
      key={tr.id}
      value={tr}
      data-context-type="track"
      data-track-id={tr.id}
      onContextMenu={(e) => {
        let batch: Track[] | undefined = undefined;
        if (selectedTrackIds.includes(tr.id) && selectedTrackIds.length > 1) {
          batch = selectedPlaylistTracks.filter((t) => selectedTrackIds.includes(t.id));
        }
        openContextMenuGlobal(e, {
          type: 'track',
          track: tr,
          selectedTracks: batch,
        });
      }}
      className={`group flex items-center justify-between rounded-2xl border transition-[background-color,border-color,box-shadow] select-none content-visibility-auto ${
        compactDensity ? 'px-3 py-1.5 min-h-[44px]' : 'px-3 py-2.5 min-h-[56px]'
      } ${
        isPlayingThis
          ? 'bg-[var(--accent-surface)] border-[var(--accent-border)]'
          : isSelected
          ? 'bg-[var(--accent-surface)] border-[var(--accent-border)] shadow-sm'
          : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700'
      }`}
    >
      <div
        {...bindProps}
        className={`flex items-center gap-2.5 min-w-0 cursor-pointer flex-1 transition-transform ${
          isPressing ? 'scale-[0.995]' : ''
        }`}
      >
        {/* Hold & Drag Handle with 44x44px Touch Ergonomics & Haptics */}
        <div
          onPointerDown={(e) => {
            e.stopPropagation();
            if (hapticFeedback && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              navigator.vibrate(15);
            }
          }}
          className="cursor-grab active:cursor-grabbing flex items-center justify-center min-w-[44px] min-h-[44px] -ml-2 text-slate-500 hover:text-[var(--accent-strong)] touch-none shrink-0 transition-colors"
          title="Hold and drag to reorder"
        >
          <GripVertical className="h-4 w-4 pointer-events-none" />
        </div>

        {isSelectionActive && (
          <Checkbox
            checked={isSelected}
            aria-label={`Select ${tr.title}`}
            onCheckedChange={() => actions.selectionToggle('playlist', tr.id, idx)}
          />
        )}

        <span className="text-xs font-mono font-bold text-slate-500 w-5 text-center shrink-0 tabular-nums">
          {idx + 1}
        </span>

        <ArtworkImage
          src={tr.coverArt}
          coverKey={tr.coverKey}
          alt={tr.title}
          width={artSize}
          height={artSize}
          containerClassName={`${compactDensity ? 'h-9 w-9' : 'h-10 w-10'} rounded-xl shrink-0 border border-slate-800`}
          className="rounded-xl"
        />

        <div className="min-w-0">
          <p className={`text-xs font-bold truncate ${isPlayingThis ? 'text-[var(--accent-strong)]' : 'text-white'}`}>
            {tr.title}
          </p>
          <p className="text-[11px] text-slate-400 truncate">
            {tr.artist} • {tr.album}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-xs font-mono text-slate-500 mr-1 tabular-nums">
          {formatDuration(tr.duration)}
        </span>

        <IconButton
          size="xs"
          variant="ghost"
          aria-label="Move up"
          title="Move up"
          onClick={() => handleMoveTrackOrder(idx, 'up')}
          disabled={idx === 0}
          className="hidden sm:inline-flex"
        >
          <ArrowUp className="h-4 w-4" />
        </IconButton>

        <IconButton
          size="xs"
          variant="ghost"
          aria-label="Move down"
          title="Move down"
          onClick={() => handleMoveTrackOrder(idx, 'down')}
          disabled={idx === selectedPlaylistTracks.length - 1}
          className="hidden sm:inline-flex"
        >
          <ArrowDown className="h-4 w-4" />
        </IconButton>

        <IconButton
          size="xs"
          variant="ghost"
          aria-label="Remove from playlist"
          title="Remove from playlist"
          onClick={() => handleRemoveTrackFromPlaylist(tr.id)}
          className="hover:text-rose-400"
        >
          <Trash2 className="h-4 w-4" />
        </IconButton>
      </div>
    </Reorder.Item>
  );
}

export function PlaylistsView() {
  const [
    {
      playlists,
      tracks,
      currentTrack,
      remoteDrives,
      cachedOfflineTrackIds,
      selection,
      selectedPlaylistId,
      playlistViewSorts,
      compactDensity,
      hapticFeedback,
    },
    actions,
  ] = usePlayerStore((s) => ({
    playlists: s.playlists,
    tracks: s.tracks,
    currentTrack: s.currentTrack,
    remoteDrives: s.remoteDrives,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    selection: s.selection,
    selectedPlaylistId: s.selectedPlaylistId,
    playlistViewSorts: s.playlistViewSorts,
    compactDensity: Boolean(s.customization?.compactDensity),
    hapticFeedback: s.customization?.hapticFeedback !== false,
  }));

  const setSelectedPlaylistId = (id: string | null) => {
    actions.setSelectedPlaylistId(id);
  };
  const [activeTab, setActiveTab] = useState<'all' | 'ai_prompt' | 'rules' | 'import'>('all');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAddTrackModal, setShowAddTrackModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [playlistToDelete, setPlaylistToDelete] = useState<Playlist | null>(null);
  const [showHeaderMoreMenu, setShowHeaderMoreMenu] = useState(false);
  const [cardMoreMenuId, setCardMoreMenuId] = useState<string | null>(null);

  useEffect(() => {
    if (!showHeaderMoreMenu && !cardMoreMenuId) return;
    const closeMenus = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-playlist-more-menu="true"]')) return;
      setShowHeaderMoreMenu(false);
      setCardMoreMenuId(null);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowHeaderMoreMenu(false);
        setCardMoreMenuId(null);
      }
    };
    window.addEventListener('pointerdown', closeMenus);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointerdown', closeMenus);
      window.removeEventListener('keydown', handleKey);
    };
  }, [showHeaderMoreMenu, cardMoreMenuId]);

  // Form states
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [editCoverUrl, setEditCoverUrl] = useState('');
  const [editCoverMode, setEditCoverMode] = useState<'custom' | 'collated'>('custom');

  // Track search (Add picker + inline playlist filter) & multi-select
  const [trackSearchQuery, setTrackSearchQuery] = useState('');
  const deferredTrackSearch = useDeferredValue(trackSearchQuery);
  const [playlistTrackFilter, setPlaylistTrackFilter] = useState('');
  const deferredPlaylistFilter = useDeferredValue(playlistTrackFilter);
  const [isReorderMode, setIsReorderMode] = useState(false);

  const selectedTrackIds = useMemo(
    () => (selection.scope === 'playlist' ? selection.ids : []),
    [selection]
  );

  // Dynamic Rule Builder State
  const [ruleMatchMode, setRuleMatchMode] = useState<'all' | 'any'>('all');
  const [smartRules, setSmartRules] = useState<SmartPlaylistRule[]>([
    { id: 'rule-1', field: 'genre', operator: 'contains', value: 'Synthwave' },
  ]);

  // File Import Dropzone
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedPlaylist = useMemo(
    () => playlists.find((p) => p.id === selectedPlaylistId),
    [playlists, selectedPlaylistId]
  );

  const trackMap = useMemo(() => getTrackMap(tracks), [tracks]);

  const selectedPlaylistTracks = useMemo(() => {
    if (!selectedPlaylist) return [];
    const trackIds =
      selectedPlaylist.isSmart && selectedPlaylist.smartRules && selectedPlaylist.smartRules.length > 0
        ? evaluatePlaylistRules(selectedPlaylist, tracks)
        : selectedPlaylist.trackIds;
    return trackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
  }, [selectedPlaylist, trackMap, tracks]);

  const activePlaylistSort = useMemo(() => {
    if (!selectedPlaylist) {
      return { sortBy: 'custom' as PlaylistSortField, sortDirection: 'asc' as SortDirection };
    }
    const saved = playlistViewSorts?.[selectedPlaylist.id];
    return saved ?? { sortBy: 'custom' as PlaylistSortField, sortDirection: 'asc' as SortDirection };
  }, [selectedPlaylist, playlistViewSorts]);

  const playlistSortMeta = useMemo(
    () => getSortOptionMeta(activePlaylistSort.sortBy, true),
    [activePlaylistSort.sortBy]
  );

  const selectedPlaylistSortedTracks = useMemo(
    () => sortTracks(selectedPlaylistTracks, activePlaylistSort.sortBy, activePlaylistSort.sortDirection),
    [selectedPlaylistTracks, activePlaylistSort.sortBy, activePlaylistSort.sortDirection]
  );

  const selectedPlaylistDisplayTracks = useMemo(() => {
    const q = deferredPlaylistFilter.trim().toLowerCase();
    if (!q) return selectedPlaylistSortedTracks;
    return selectedPlaylistSortedTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        (t.genre && t.genre.toLowerCase().includes(q))
    );
  }, [selectedPlaylistSortedTracks, deferredPlaylistFilter]);

  const hasUnsavedSortOrder = Boolean(
    selectedPlaylist &&
      !selectedPlaylist.isSmart &&
      (activePlaylistSort.sortBy !== 'custom' || activePlaylistSort.sortDirection !== 'asc')
  );

  useEffect(() => {
    setIsReorderMode(false);
    setPlaylistTrackFilter('');
  }, [selectedPlaylistId]);

  useEffect(() => {
    if (
      isReorderMode &&
      (activePlaylistSort.sortBy !== 'custom' ||
        activePlaylistSort.sortDirection !== 'asc' ||
        deferredPlaylistFilter.trim().length > 0)
    ) {
      setIsReorderMode(false);
    }
  }, [isReorderMode, activePlaylistSort.sortBy, activePlaylistSort.sortDirection, deferredPlaylistFilter]);

  // Virtualizer for default playlist track view (high-FPS, zero <Reorder.Group> overhead unless explicitly reordering)
  const playlistListParentRef = useRef<HTMLDivElement>(null);
  const playlistRowVirtualizer = useVirtualizer({
    count: selectedPlaylistDisplayTracks.length,
    getScrollElement: () => playlistListParentRef.current,
    estimateSize: () => (compactDensity ? 44 : 56),
    overscan: 10,
  });

  useLayoutEffect(() => {
    if (!selectedPlaylistId) return;

    const workspaceScroll = document.getElementById('center-workspace-scroll');
    if (workspaceScroll) workspaceScroll.scrollTop = 0;

    const playlistScroll = playlistListParentRef.current;
    if (playlistScroll) {
      playlistScroll.scrollTop = 0;
      playlistRowVirtualizer.scrollToOffset(0, { align: 'start' });
    }
  }, [selectedPlaylistId, playlistRowVirtualizer]);

  useEffect(() => {
    playlistRowVirtualizer.measure();
  }, [compactDensity, playlistRowVirtualizer]);

  const handleCreate = async () => {
    if (!newPlaylistName.trim()) return;
    const newPl = await actions.createPlaylist(newPlaylistName, newPlaylistDesc, [], {
      coverArt: editCoverUrl.trim() || undefined,
      coverArtMode: editCoverMode,
    });
    notify.success('Playlist Created', newPlaylistName);
    setNewPlaylistName('');
    setNewPlaylistDesc('');
    setEditCoverUrl('');
    setShowCreateModal(false);
    setSelectedPlaylistId(newPl.id);
  };

  const handleOpenEditModal = () => {
    if (!selectedPlaylist) return;
    setNewPlaylistName(selectedPlaylist.name);
    setNewPlaylistDesc(selectedPlaylist.description || '');
    setEditCoverUrl(selectedPlaylist.coverArt || '');
    setEditCoverMode(selectedPlaylist.coverArtMode || 'custom');
    setShowEditModal(true);
  };

  const handleSaveEdit = async () => {
    if (!selectedPlaylist || !newPlaylistName.trim()) return;
    await actions.updatePlaylistDetails(selectedPlaylist.id, {
      name: newPlaylistName.trim(),
      description: newPlaylistDesc.trim(),
      coverArt: editCoverUrl.trim() || selectedPlaylist.coverArt,
      coverArtMode: editCoverMode,
    });
    notify.success('Updated Playlist Details');
    setShowEditModal(false);
  };

  const handlePlayPlaylist = (playlist: Playlist, shuffle = false) => {
    let tracksToPlay: Track[];
    if (selectedPlaylist && playlist.id === selectedPlaylist.id) {
      tracksToPlay = selectedPlaylistDisplayTracks;
    } else {
      const rawIds =
        playlist.isSmart && playlist.smartRules && playlist.smartRules.length > 0
          ? evaluatePlaylistRules(playlist, tracks)
          : playlist.trackIds;
      const ordered = rawIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t));
      const savedSort = playlistViewSorts?.[playlist.id];
      tracksToPlay = savedSort
        ? sortTracks(ordered, savedSort.sortBy, savedSort.sortDirection)
        : ordered;
    }

    if (tracksToPlay.length > 0) {
      if (shuffle) {
        const shuffled = [...tracksToPlay].sort(() => Math.random() - 0.5);
        actions.playTrack(shuffled[0], shuffled);
        notify.success('Shuffling Playlist', playlist.name);
      } else {
        actions.playTrack(tracksToPlay[0], tracksToPlay);
        notify.success('Playing Playlist', playlist.name);
      }
    } else {
      notify.info('Playlist Empty', 'Add songs to start listening');
    }
  };

  const handleChangePlaylistSort = (field: PlaylistSortField) => {
    if (!selectedPlaylist) return;
    actions.setPlaylistViewSort(selectedPlaylist.id, field, getDefaultSortDirection(field));
    if (field !== 'custom') {
      setIsReorderMode(false);
    }
  };

  const handleFlipPlaylistSortDirection = () => {
    if (!selectedPlaylist) return;
    const nextDir: SortDirection = activePlaylistSort.sortDirection === 'asc' ? 'desc' : 'asc';
    actions.setPlaylistViewSort(selectedPlaylist.id, activePlaylistSort.sortBy, nextDir);
    if (activePlaylistSort.sortBy !== 'custom' || nextDir !== 'asc') {
      setIsReorderMode(false);
    }
  };

  const handleSavePlaylistSortOrder = async () => {
    if (!selectedPlaylist || selectedPlaylist.isSmart) return;
    await actions.commitPlaylistSortOrder(
      selectedPlaylist.id,
      selectedPlaylistSortedTracks.map((t) => t.id)
    );
  };

  const handleToggleReorderMode = () => {
    if (!selectedPlaylist || selectedPlaylist.isSmart) return;
    if (!isReorderMode) {
      actions.setPlaylistViewSort(selectedPlaylist.id, 'custom', 'asc');
      setPlaylistTrackFilter('');
      setIsReorderMode(true);
    } else {
      setIsReorderMode(false);
    }
  };

  const handleAddTrackToPlaylist = async (trackId: string) => {
    if (!selectedPlaylist) return;
    await actions.addTrackToPlaylist(selectedPlaylist.id, trackId);
  };

  const handleRemoveTrackFromPlaylist = async (trackId: string) => {
    if (!selectedPlaylist) return;
    await actions.removeTrackFromPlaylist(selectedPlaylist.id, trackId);
  };

  const handleMoveTrackOrder = async (idx: number, direction: 'up' | 'down') => {
    if (!selectedPlaylist) return;
    const list = [...selectedPlaylist.trackIds];
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;

    const temp = list[idx];
    list[idx] = list[targetIdx];
    list[targetIdx] = temp;

    await actions.updatePlaylistTracks(selectedPlaylist.id, list);
  };

  const handleReorderPlaylistTracks = async (newOrder: Track[]) => {
    if (!selectedPlaylist) return;
    const newTrackIds = newOrder.map((t) => t.id);
    await actions.reorderPlaylistTracks(selectedPlaylist.id, newTrackIds);
  };

  // Multi-select track states
  const [showBatchAddToOtherModal, setShowBatchAddToOtherModal] = useState(false);

  const selectAllTracks = () => {
    if (!selectedPlaylist) return;
    const visibleIds = selectedPlaylistDisplayTracks.map((t) => t.id);
    if (visibleIds.length > 0 && selectedTrackIds.length === visibleIds.length) {
      actions.selectionClear();
    } else {
      actions.selectionSelectAll('playlist', visibleIds);
    }
  };

  const selectedTracksList = useMemo(
    () => selectedPlaylistDisplayTracks.filter((t) => selectedTrackIds.includes(t.id)),
    [selectedPlaylistDisplayTracks, selectedTrackIds]
  );

  const isAllSelectedFavorites = useMemo(
    () => selectedTracksList.length > 0 && selectedTracksList.every((t) => Boolean(t.isFavorite)),
    [selectedTracksList]
  );

  const selectedOfflineCachedCount = useMemo(
    () =>
      selectedTracksList.filter(
        (t) => Boolean(t.isOfflineCached) || cachedOfflineTrackIds.includes(t.id)
      ).length,
    [selectedTracksList, cachedOfflineTrackIds]
  );

  const handlePlaySelected = () => {
    if (selectedTracksList.length === 0) return;
    actions.playTrack(selectedTracksList[0], selectedTracksList);
    notify.success(`Playing ${selectedTracksList.length} selected track${selectedTracksList.length > 1 ? 's' : ''}`);
    actions.selectionClear();
  };

  const handlePlayNextSelected = () => {
    if (selectedTracksList.length === 0) return;
    for (let i = selectedTracksList.length - 1; i >= 0; i--) {
      actions.playNext(selectedTracksList[i]);
    }
    notify.success(
      'Playing Next',
      `${selectedTracksList.length} track${selectedTracksList.length > 1 ? 's' : ''} queued next`
    );
    actions.selectionClear();
  };

  const handleCreatePlaylistFromSelection = async () => {
    if (selectedTrackIds.length === 0) return;
    const name = `New Playlist (${selectedTrackIds.length} tracks)`;
    await actions.createPlaylist(name, `Created from selected tracks`, selectedTrackIds);
    notify.success(`Created playlist "${name}"`);
    actions.selectionClear();
  };

  const handleAddSelectedToQueue = () => {
    if (selectedTracksList.length === 0) return;
    selectedTracksList.forEach((t) => actions.addToQueue(t));
    notify.success(`Added ${selectedTracksList.length} tracks to Queue`);
    actions.selectionClear();
  };

  const handleToggleFavoriteSelected = async () => {
    if (selectedTrackIds.length === 0) return;
    await actions.batchToggleFavorites(selectedTrackIds, !isAllSelectedFavorites);
    actions.selectionClear();
  };

  const handleTagSelected = () => {
    if (selectedTrackIds.length === 0) return;
    actions.setSelectedTaggingTracks(selectedTrackIds);
    actions.setActiveTab('tagging');
    actions.selectionClear();
  };

  const handleRemoveOfflineSelected = async () => {
    if (selectedTrackIds.length === 0) return;
    await actions.removeBatchTracksOffline(selectedTrackIds);
    actions.selectionClear();
  };

  const handleBatchAddToTargetPlaylist = async (targetPlaylistId: string) => {
    if (selectedTrackIds.length === 0) return;
    await actions.addTrackToPlaylist(targetPlaylistId, selectedTrackIds);
    const targetPl = playlists.find((p) => p.id === targetPlaylistId);
    notify.success(`Added ${selectedTrackIds.length} tracks to "${targetPl?.name || 'playlist'}"`);
    setShowBatchAddToOtherModal(false);
    actions.selectionClear();
  };

  const handleRemoveSelected = async () => {
    if (!selectedPlaylist || selectedTrackIds.length === 0) return;
    await actions.removeTrackFromPlaylist(selectedPlaylist.id, selectedTrackIds);
    notify.info(`Removed ${selectedTrackIds.length} tracks from playlist`);
    actions.selectionClear();
  };

  // Rule Builder Helpers
  const addRule = () => {
    const newId = `rule-${Date.now()}`;
    setSmartRules((prev) => [...prev, { id: newId, field: 'bpm', operator: 'greaterThan', value: '120' }]);
  };

  const removeRule = (id: string) => {
    setSmartRules((prev) => prev.filter((r) => r.id !== id));
  };

  const updateRule = (id: string, updates: Partial<SmartPlaylistRule>) => {
    setSmartRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...updates } : r)));
  };

  const handleCreateRulePlaylist = async () => {
    // Filter local library tracks matching rules
    const matched = tracks.filter((t) => {
      const matchResults = smartRules.map((rule) => {
        let val: any = '';
        if (rule.field === 'genre') val = t.genre || '';
        else if (rule.field === 'artist') val = t.artist || '';
        else if (rule.field === 'album') val = t.album || '';
        else if (rule.field === 'title') val = t.title || '';
        else if (rule.field === 'year') val = t.year || 0;
        else if (rule.field === 'bpm') val = t.bpm || 0;
        else if (rule.field === 'energy') val = getTrackEnergyPercent(t) ?? 0;
        else if (rule.field === 'isFavorite') val = Boolean(t.isFavorite);
        else if (rule.field === 'hasLyrics') val = Boolean(t.lrcLyrics && t.lrcLyrics.length > 20);
        else if (rule.field === 'format') val = (t.format || '').toLowerCase();
        else if (rule.field === 'playCount') val = t.playCount || 0;

        const targetStr = String(rule.value).toLowerCase();
        const currentStr = String(val).toLowerCase();

        if (rule.operator === 'equals') return currentStr === targetStr;
        if (rule.operator === 'contains') return currentStr.includes(targetStr);
        if (rule.operator === 'notEquals') return currentStr !== targetStr;
        if (rule.operator === 'greaterThan') return Number(val) >= Number(rule.value);
        if (rule.operator === 'lessThan') return Number(val) <= Number(rule.value);
        return false;
      });

      return ruleMatchMode === 'all'
        ? matchResults.every(Boolean)
        : matchResults.some(Boolean);
    });

    const ruleNames = smartRules.map((r) => `${r.field} ${r.operator} ${r.value}`).join(' AND ');
    const newPl = await actions.createPlaylist(
      `Smart Rule Mix (${matched.length} Tracks)`,
      `Rule Filter: ${ruleNames}`,
      matched.map((t) => t.id),
      {
        isSmart: true,
        smartRules,
        ruleMatchMode,
      }
    );

    notify.success('Smart Rule Playlist Created', `${matched.length} tracks matched`);
    setSelectedPlaylistId(newPl.id);
    setActiveTab('all');
  };

  // File Import Dropzone (Supports multiple .m3u, .m3u8, .pls, .json files simultaneously)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const fileArray = Array.from(files);
    let successCount = 0;

    for (const file of fileArray) {
      try {
        const content = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (event) => resolve(event.target?.result as string || '');
          reader.onerror = (error) => reject(error);
          reader.readAsText(file);
        });

        if (content) {
          await actions.importPlaylistFromContent(file.name, content);
          successCount++;
        }
      } catch (err) {
        console.error(`Failed to import ${file.name}:`, err);
      }
    }

    if (successCount > 0) {
      notify.success('Batch Playlist Import', `Successfully imported ${successCount} playlist file(s)`);
      setActiveTab('all');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const totalPlaylistDurationSecs = selectedPlaylistTracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  const totalPlaylistMins = Math.round(totalPlaylistDurationSecs / 60);

  const addModalTracks = useMemo(() => {
    const q = deferredTrackSearch.toLowerCase().trim();
    if (!q) return tracks;
    return tracks.filter(
      (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
    );
  }, [tracks, deferredTrackSearch]);

  return (
    <PageShell>
      {/* Top Header Bar (Hidden when playlist is open for maximum focus) */}
      {!selectedPlaylist && (
        <PageHeader
          icon={<ListMusic className="h-5 w-5" />}
          title="Playlists"
          subtitle="Custom mixes, natural language AI curation, dynamic smart rules & import-export"
          actions={
            <>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                accept=".m3u,.m3u8,.pls,.json"
                multiple
                className="hidden"
              />

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                leftIcon={<Upload className="h-4 w-4 text-[var(--accent-strong)]" />}
                title="Import .M3U, .PLS, or .JSON playlist"
              >
                <span>Import File</span>
              </Button>

              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  setNewPlaylistName('');
                  setNewPlaylistDesc('');
                  setEditCoverUrl('');
                  setShowCreateModal(true);
                }}
                leftIcon={<Plus className="h-4 w-4" />}
              >
                <span>New Playlist</span>
              </Button>
            </>
          }
        />
      )}

      {/* Navigation Tabs (Hidden when playlist is open) */}
      {!selectedPlaylist && (
        <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3 overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={() => {
              setActiveTab('all');
              setSelectedPlaylistId(null);
            }}
            className={`focus-ring hit-44 flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-[background-color,border-color,color] whitespace-nowrap ${
              activeTab === 'all' && !selectedPlaylistId
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-md'
                : 'bg-slate-900/60 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <ListMusic className="h-4 w-4" />
            <span>My Playlists ({playlists.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('ai_prompt');
              setSelectedPlaylistId(null);
            }}
            className={`focus-ring hit-44 flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-[background-color,border-color,color] whitespace-nowrap ${
              activeTab === 'ai_prompt'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 keep-white-text shadow-md shadow-emerald-500/20'
                : 'bg-slate-900/60 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Sparkles className={`h-4 w-4 ${activeTab === 'ai_prompt' ? 'text-current' : 'text-emerald-400'}`} />
            <span>AI Sharded Auto-Playlist</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('rules');
              setSelectedPlaylistId(null);
            }}
            className={`focus-ring hit-44 flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-[background-color,border-color,color] whitespace-nowrap ${
              activeTab === 'rules'
                ? 'bg-purple-600 text-white keep-white-text shadow-md shadow-purple-600/20'
                : 'bg-slate-900/60 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Filter className={`h-4 w-4 ${activeTab === 'rules' ? 'text-white' : 'text-purple-400'}`} />
            <span>Dynamic Rule Engine</span>
          </button>
        </div>
      )}

      {/* TAB 1: AI Parallel Sharded Auto-Playlist Creator */}
      {activeTab === 'ai_prompt' && (
        <div className="rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-slate-900/90 via-slate-950 to-emerald-950/20 p-5 space-y-5 shadow-2xl animate-fadeIn">
          <ParallelShardedPlaylistGenerator
            onPlaylistCreated={(createdPl: Playlist | string) => {
              const plId = typeof createdPl === 'string' ? createdPl : createdPl.id;
              setSelectedPlaylistId(plId);
              setActiveTab('all');
            }}
          />
        </div>
      )}

      {/* TAB 2: Dynamic Rule Engine */}
      {activeTab === 'rules' && (
        <div className="rounded-3xl border border-purple-500/30 bg-gradient-to-br from-slate-900/90 via-slate-950 to-purple-950/20 p-5 space-y-5 shadow-2xl animate-fadeIn">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-purple-400 font-bold text-sm">
                <Filter className="h-5 w-5" />
                <span>Dynamic Rule-Based Smart Playlist Engine</span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Configure deterministic smart filters based on genre, release year, BPM tempo, energy, vocals, and favorites.
              </p>
            </div>

            <SegmentedControl
              size="sm"
              aria-label="Rule Match Mode"
              value={ruleMatchMode}
              onChange={(val) => setRuleMatchMode(val)}
              options={[
                { value: 'all', label: 'Match ALL (AND)' },
                { value: 'any', label: 'Match ANY (OR)' },
              ]}
            />
          </div>

          {/* 1-Click Smart Rule Presets */}
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-purple-300 block mb-2">
              ⚡ 1-Click Smart Presets
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {SMART_PLAYLIST_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setRuleMatchMode(preset.ruleMatchMode);
                    setSmartRules(preset.rules ? [...preset.rules] : []);
                    notify.success(`Loaded Preset: ${preset.name}`);
                  }}
                  className="focus-ring hit-44 rounded-2xl border border-purple-500/20 bg-slate-900/60 hover:bg-purple-900/20 hover:border-purple-500/50 p-3 text-left transition-colors group cursor-pointer"
                >
                  <p className="text-xs font-bold text-white group-hover:text-purple-300 transition-colors">
                    {preset.name}
                  </p>
                  <p className="text-2xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                    {preset.description}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {smartRules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-950 p-3"
              >
                <div className="w-44">
                  <Select
                    size="sm"
                    aria-label="Rule field"
                    value={rule.field}
                    onChange={(e) => updateRule(rule.id, { field: e.target.value as any })}
                  >
                    <option value="genre">Genre</option>
                    <option value="artist">Artist</option>
                    <option value="album">Album</option>
                    <option value="title">Title</option>
                    <option value="year">Release Year</option>
                    <option value="bpm">BPM Tempo</option>
                    <option value="energy">Energy %</option>
                    <option value="format">Audio Format (FLAC/WAV/MP3)</option>
                    <option value="playCount">Play Count</option>
                    <option value="isFavorite">Is Favorite</option>
                    <option value="hasLyrics">Has Synced Lyrics</option>
                  </Select>
                </div>

                <div className="w-40">
                  <Select
                    size="sm"
                    aria-label="Rule operator"
                    value={rule.operator}
                    onChange={(e) => updateRule(rule.id, { operator: e.target.value as any })}
                  >
                    <option value="contains">contains</option>
                    <option value="equals">equals</option>
                    <option value="notEquals">does not equal</option>
                    <option value="greaterThan">&gt;= (greater or equal)</option>
                    <option value="lessThan">&lt;= (less or equal)</option>
                  </Select>
                </div>

                <div className="flex-1 min-w-[140px]">
                  <Input
                    size="sm"
                    type="text"
                    placeholder="Filter value..."
                    value={String(rule.value)}
                    onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                  />
                </div>

                {smartRules.length > 1 && (
                  <IconButton
                    size="sm"
                    variant="ghost"
                    aria-label="Remove rule condition"
                    title="Remove rule condition"
                    onClick={() => removeRule(rule.id)}
                    className="hover:text-rose-400"
                  >
                    <X className="h-4 w-4" />
                  </IconButton>
                )}
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={addRule}
                leftIcon={<Plus className="h-4 w-4 text-purple-400" />}
              >
                <span>Add Rule Condition</span>
              </Button>

              <Button
                type="button"
                variant="purple"
                size="md"
                onClick={handleCreateRulePlaylist}
                leftIcon={<Filter className="h-4 w-4" />}
              >
                <span>Build Smart Rule Playlist</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 0 / MAIN: Selected Playlist View OR Playlist Grid */}
      {selectedPlaylist ? (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.1, 0.9, 0.2, 1] }}
          className="space-y-4"
        >
          {/* Selected Playlist Top Banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-800/80 bg-slate-900/40 p-5 shadow-xl">
            <div className="flex items-center gap-4">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedPlaylistId(null)}
              >
                ← Back
              </Button>

              {/* Cover Art (Custom or Songs Thumbnail Grid View) */}
              <div className="relative h-20 w-20 sm:h-24 sm:w-24 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl shrink-0 group">
                <PlaylistCover
                  playlist={selectedPlaylist}
                  tracks={tracks}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={handleOpenEditModal}
                  aria-label="Edit playlist name, description, and cover art"
                  className="focus-ring absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white keep-white-text text-xs font-bold transition-opacity"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
              </div>

              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg sm:text-2xl font-black text-white">{selectedPlaylist.name}</h2>
                  {(selectedPlaylist.isSystem || selectedPlaylist.isFavorites || selectedPlaylist.id === 'pl-favorites') && (
                    <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-2xs font-extrabold text-rose-400 uppercase tracking-wider flex items-center gap-1">
                      <Heart className="h-3 w-3 fill-current" />
                      Protected Favorites
                    </span>
                  )}
                  {selectedPlaylist.isSmart && !(selectedPlaylist.isSystem || selectedPlaylist.isFavorites || selectedPlaylist.id === 'pl-favorites') && (
                    <span className="rounded-full bg-purple-500/20 border border-purple-500/40 px-2 py-0.5 text-2xs font-extrabold text-purple-400 uppercase tracking-wider flex items-center gap-1">
                      <Sparkles className="h-3 w-3" />
                      Smart AI
                    </span>
                  )}
                  {selectedPlaylist.sourceFolderId && (
                    <span className="rounded-full bg-sky-500/15 border border-sky-500/35 px-2 py-0.5 text-2xs font-extrabold text-sky-400 uppercase tracking-wider flex items-center gap-1">
                      <FolderOpen className="h-3 w-3" />
                      {selectedPlaylist.sourceFolderSync !== false ? 'Folder Synced' : 'Folder Paused'}
                    </span>
                  )}
                </div>
                {selectedPlaylist.description && (
                  <p className="text-xs text-slate-400 mt-1 max-w-xl">{selectedPlaylist.description}</p>
                )}
                <div className="flex items-center gap-3 text-xs text-slate-500 font-mono mt-2 tabular-nums">
                  <span>{selectedPlaylistTracks.length} Tracks</span>
                  <span>•</span>
                  <span>~{totalPlaylistMins} Mins</span>
                </div>
              </div>
            </div>

            {/* Streamlined Actions Bar */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <Button
                variant="primary"
                size="sm"
                onClick={() => handlePlayPlaylist(selectedPlaylist, false)}
                disabled={selectedPlaylistDisplayTracks.length === 0}
                leftIcon={<Play className="h-4 w-4 fill-current" />}
              >
                <span>Play All</span>
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => handlePlayPlaylist(selectedPlaylist, true)}
                disabled={selectedPlaylistDisplayTracks.length === 0}
                leftIcon={<Shuffle className="h-4 w-4 text-[var(--accent-strong)]" />}
              >
                <span>Shuffle</span>
              </Button>

              <div className="relative" data-playlist-more-menu="true">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowHeaderMoreMenu((prev) => !prev)}
                  aria-label="More playlist actions"
                  aria-expanded={showHeaderMoreMenu}
                  leftIcon={<MoreHorizontal className="h-4 w-4" />}
                >
                  <span>More</span>
                </Button>

                {showHeaderMoreMenu && (
                  <div
                    role="menu"
                    aria-label="Playlist actions"
                    className="absolute right-0 top-full mt-2 w-60 rounded-2xl border border-slate-800 bg-slate-950/98 p-1.5 shadow-2xl z-40"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowHeaderMoreMenu(false);
                        setShowAddTrackModal(true);
                      }}
                      className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                    >
                      <Plus className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span>Add Songs</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowHeaderMoreMenu(false);
                        selectAllTracks();
                      }}
                      className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                    >
                      <CheckCircle className="h-4 w-4 text-[var(--accent-strong)] shrink-0" />
                      <span>{selectedTrackIds.length > 0 ? `Selection (${selectedTrackIds.length})` : 'Select Tracks'}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowHeaderMoreMenu(false);
                        handleOpenEditModal();
                      }}
                      className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                    >
                      <Edit3 className="h-4 w-4 text-slate-400 shrink-0" />
                      <span>Edit Details</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowHeaderMoreMenu(false);
                        setShowExportModal(true);
                      }}
                      className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                    >
                      <Download className="h-4 w-4 text-[var(--accent-strong)] shrink-0" />
                      <span>Export Playlist...</span>
                    </button>

                    {selectedPlaylist.sourceFolderId && (
                      <>
                        <div className="my-1 border-t border-slate-800/80" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowHeaderMoreMenu(false);
                            actions.syncFolderPlaylistNow(selectedPlaylist.id);
                          }}
                          className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-sky-300 hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                          <RefreshCw className="h-4 w-4 shrink-0" />
                          <span>Sync Folder Now</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowHeaderMoreMenu(false);
                            actions.toggleFolderPlaylistSync(selectedPlaylist.id);
                          }}
                          className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                          <FolderOpen className="h-4 w-4 text-slate-400 shrink-0" />
                          <span>{selectedPlaylist.sourceFolderSync !== false ? 'Pause Auto-Sync' : 'Resume Auto-Sync'}</span>
                        </button>
                      </>
                    )}

                    {remoteDrives.length > 0 && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowHeaderMoreMenu(false);
                          actions.syncPlaylistToRemote(selectedPlaylist.id);
                        }}
                        className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-cyan-300 hover:bg-slate-800/80 transition-colors cursor-pointer"
                      >
                        <HardDrive className="h-4 w-4 shrink-0" />
                        <span>Remote Sync</span>
                      </button>
                    )}

                    {!(selectedPlaylist.isSystem || selectedPlaylist.isFavorites || selectedPlaylist.id === 'pl-favorites') && (
                      <>
                        <div className="my-1 border-t border-slate-800/80" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowHeaderMoreMenu(false);
                            setPlaylistToDelete(selectedPlaylist);
                          }}
                          className="focus-ring flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4 shrink-0" />
                          <span>Delete Playlist</span>
                        </button>
                      </>
                    )}

                    {selectedPlaylist.importSourceLabel && (
                      <div className="mt-1 border-t border-slate-800/80 px-3 pt-2 pb-1 text-2xs text-slate-500 leading-relaxed">
                        {selectedPlaylist.importSourceLabel}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Playlist Toolbar: Inline Search Filter + 16-Criteria Non-Destructive Sort + Save Order + Explicit Reorder Mode */}
          {selectedPlaylistTracks.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-2.5 sm:px-3.5 shadow-sm">
              <div className="flex-1 min-w-[180px] max-w-sm">
                <SearchInput
                  size="sm"
                  placeholder="Filter tracks in playlist..."
                  value={playlistTrackFilter}
                  onChange={(valOrEvent) =>
                    setPlaylistTrackFilter(
                      typeof valOrEvent === 'string' ? valOrEvent : valOrEvent.target.value
                    )
                  }
                  onClear={() => setPlaylistTrackFilter('')}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <div className="w-44">
                    <Select
                      size="sm"
                      aria-label="Sort playlist tracks by"
                      value={activePlaylistSort.sortBy}
                      onChange={(e) => handleChangePlaylistSort(e.target.value as PlaylistSortField)}
                    >
                      {PLAYLIST_SORT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleFlipPlaylistSortDirection}
                    aria-label={`Playlist sort direction: ${
                      activePlaylistSort.sortDirection === 'asc'
                        ? playlistSortMeta.ascLabel
                        : playlistSortMeta.descLabel
                    }. Click to toggle.`}
                    title={`Direction: ${
                      activePlaylistSort.sortDirection === 'asc'
                        ? playlistSortMeta.ascLabel
                        : playlistSortMeta.descLabel
                    } (click to flip)`}
                    leftIcon={
                      activePlaylistSort.sortDirection === 'asc' ? (
                        <ArrowUp className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
                      )
                    }
                  >
                    <span className="hidden lg:inline">
                      {activePlaylistSort.sortDirection === 'asc'
                        ? playlistSortMeta.ascLabel
                        : playlistSortMeta.descLabel}
                    </span>
                    <span className="lg:hidden">
                      {activePlaylistSort.sortDirection === 'asc' ? 'Asc' : 'Desc'}
                    </span>
                  </Button>
                </div>

                {hasUnsavedSortOrder && (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={handleSavePlaylistSortOrder}
                    leftIcon={<Save className="h-3.5 w-3.5" />}
                    title="Commit this sorted order permanently to the playlist"
                  >
                    <span>Save Order</span>
                  </Button>
                )}

                {!selectedPlaylist.isSmart && (
                  <Button
                    variant={isReorderMode ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={handleToggleReorderMode}
                    leftIcon={<ArrowUpDown className="h-3.5 w-3.5" />}
                    title={
                      isReorderMode
                        ? 'Exit drag reorder mode and return to fast virtualized list'
                        : 'Enable drag-and-drop & up/down reordering'
                    }
                  >
                    <span>{isReorderMode ? 'Done Reordering' : 'Reorder'}</span>
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Universal Floating Batch Action Dock */}
          <BatchSelectionDock
            selectedCount={selectedTrackIds.length}
            totalCount={selectedPlaylistDisplayTracks.length}
            isAllSelected={
              selectedTrackIds.length === selectedPlaylistDisplayTracks.length &&
              selectedPlaylistDisplayTracks.length > 0
            }
            onToggleSelectAll={selectAllTracks}
            onPlay={handlePlaySelected}
            onPlayNext={handlePlayNextSelected}
            onCreatePlaylist={handleCreatePlaylistFromSelection}
            onEnqueue={handleAddSelectedToQueue}
            onAddToPlaylist={() => actions.openAddToPlaylistModal(selectedTrackIds)}
            onRemoveFromPlaylist={handleRemoveSelected}
            removeFromPlaylistLabel="Remove from Playlist"
            onToggleFavorite={handleToggleFavoriteSelected}
            isAllFavorited={isAllSelectedFavorites}
            onTag={handleTagSelected}
            onRemoveOffline={handleRemoveOfflineSelected}
            offlineCachedCount={selectedOfflineCachedCount}
            onClearSelection={() => actions.selectionClear()}
          />

          {/* Playlist Track Table Header with Select All */}
          {selectedPlaylistDisplayTracks.length > 0 && (
            <div className="flex items-center justify-between px-3 py-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={
                    selectedTrackIds.length === selectedPlaylistDisplayTracks.length &&
                    selectedPlaylistDisplayTracks.length > 0
                  }
                  onCheckedChange={() => selectAllTracks()}
                  aria-label="Select all tracks"
                />
                <span className="tabular-nums">
                  {deferredPlaylistFilter.trim()
                    ? `Showing ${selectedPlaylistDisplayTracks.length} of ${selectedPlaylistTracks.length}`
                    : `Select All (${selectedPlaylistDisplayTracks.length})`}
                </span>
              </div>
              <span className="hidden sm:inline">
                {isReorderMode
                  ? 'Drag handle or arrows to reorder custom playlist order'
                  : 'Shift + Click for Range Selection'}
              </span>
            </div>
          )}

          {/* Playlist Track Table (Virtualized by default; Reorder.Group only in explicit Reorder mode) */}
          {selectedPlaylistTracks.length === 0 ? (
            <EmptyState
              compact
              icon={<Music className="h-6 w-6" />}
              title="Playlist is empty"
              description='Tap "Add Songs" to pick tracks from your library.'
            />
          ) : selectedPlaylistDisplayTracks.length === 0 ? (
            <EmptyState
              compact
              icon={<Music className="h-6 w-6" />}
              title="No matching tracks in playlist"
              description={`No songs matched "${playlistTrackFilter}".`}
              action={
                <Button size="sm" variant="secondary" onClick={() => setPlaylistTrackFilter('')}>
                  Clear Filter
                </Button>
              }
            />
          ) : isReorderMode && !selectedPlaylist.isSmart ? (
            <Reorder.Group
              axis="y"
              values={selectedPlaylistSortedTracks}
              onReorder={handleReorderPlaylistTracks}
              className="space-y-1.5"
            >
              {selectedPlaylistSortedTracks.map((tr, idx) => (
                <PlaylistTrackRowItem
                  key={tr.id}
                  tr={tr}
                  idx={idx}
                  isPlayingThis={currentTrack?.id === tr.id}
                  compactDensity={compactDensity}
                  hapticFeedback={hapticFeedback}
                  selectedTrackIds={selectedTrackIds}
                  selectedPlaylistTracks={selectedPlaylistSortedTracks}
                  selectedPlaylistTrackIds={selectedPlaylistSortedTracks.map((t) => t.id)}
                  actions={actions}
                  formatDuration={formatDuration}
                  handleMoveTrackOrder={handleMoveTrackOrder}
                  handleRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
                />
              ))}
            </Reorder.Group>
          ) : (
            <div className="rounded-2xl border border-slate-800/80 bg-slate-900/30 overflow-hidden">
              <div
                ref={playlistListParentRef}
                className="max-h-[calc(100vh-340px)] min-h-[240px] overflow-y-auto divide-y divide-slate-800/40 relative overscroll-contain pb-20 sm:pb-12"
              >
                <div
                  style={{
                    height: `${playlistRowVirtualizer.getTotalSize()}px`,
                    width: '100%',
                    position: 'relative',
                  }}
                >
                  {playlistRowVirtualizer.getVirtualItems().map((virtualRow) => {
                    const tr = selectedPlaylistDisplayTracks[virtualRow.index];
                    if (!tr) return null;
                    const idx = virtualRow.index;
                    const isPlayingThis = currentTrack?.id === tr.id;
                    const isSelected = selectedTrackIds.includes(tr.id);
                    const artSize = compactDensity ? 36 : 40;

                    return (
                      <div
                        key={tr.id}
                        data-index={virtualRow.index}
                        ref={playlistRowVirtualizer.measureElement}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          transform: `translateY(${virtualRow.start}px)`,
                        }}
                        data-context-type="track"
                        data-track-id={tr.id}
                        onContextMenu={(e) => {
                          let batch: Track[] | undefined = undefined;
                          if (selectedTrackIds.includes(tr.id) && selectedTrackIds.length > 1) {
                            batch = selectedPlaylistDisplayTracks.filter((t) =>
                              selectedTrackIds.includes(t.id)
                            );
                          }
                          openContextMenuGlobal(e, {
                            type: 'track',
                            track: tr,
                            selectedTracks: batch,
                          });
                        }}
                        onClick={(e) => {
                          const isRange = e.shiftKey;
                          const isToggle = e.ctrlKey || e.metaKey;
                          if (isRange) {
                            e.preventDefault();
                            actions.selectionRangeTo(
                              'playlist',
                              idx,
                              selectedPlaylistDisplayTracks.map((t) => t.id)
                            );
                          } else if (isToggle || selectedTrackIds.length > 0) {
                            e.preventDefault();
                            actions.selectionToggle('playlist', tr.id, idx);
                          } else {
                            actions.playTrack(tr, selectedPlaylistDisplayTracks);
                          }
                        }}
                        className={`group flex items-center justify-between gap-2 px-3 cursor-pointer transition-colors select-none content-visibility-auto ${
                          compactDensity ? 'py-1.5 min-h-[44px]' : 'py-2.5 min-h-[56px]'
                        } ${
                          isSelected
                            ? 'bg-[var(--accent-surface)] text-white'
                            : isPlayingThis
                            ? 'bg-[var(--accent-surface)] text-white'
                            : 'hover:bg-slate-900/60 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {selectedTrackIds.length > 0 && (
                            <div
                              className="shrink-0 flex items-center justify-center"
                              onClick={(e) => {
                                e.stopPropagation();
                                actions.selectionToggle('playlist', tr.id, idx);
                              }}
                            >
                              <Checkbox
                                checked={isSelected}
                                aria-label={`Select ${tr.title}`}
                                onCheckedChange={() => {}}
                              />
                            </div>
                          )}

                          <span className="text-xs font-mono font-bold text-slate-500 w-6 text-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>

                          <ArtworkImage
                            src={tr.coverArt}
                            coverKey={tr.coverKey}
                            alt={tr.title}
                            width={artSize}
                            height={artSize}
                            containerClassName={`${
                              compactDensity ? 'h-9 w-9' : 'h-10 w-10'
                            } rounded-xl shrink-0 border border-slate-800`}
                            className="rounded-xl"
                          />

                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-xs font-bold truncate ${
                                isPlayingThis ? 'text-[var(--accent-strong)]' : 'text-white'
                              }`}
                            >
                              {tr.title}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {tr.artist} • {tr.album}
                            </p>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => actions.generateSimilarVibePlaylist(tr)}
                            className="hidden sm:inline-flex text-amber-400"
                            leftIcon={<Radio className="h-3 w-3" />}
                            title="Auto-generate AI playlist of similar vibe from this song"
                          >
                            Vibe Radio
                          </Button>

                          <span className="text-xs font-mono text-slate-500 mr-1 tabular-nums">
                            {formatDuration(tr.duration)}
                          </span>

                          <IconButton
                            size="xs"
                            variant="ghost"
                            aria-label="Remove from playlist"
                            title="Remove from playlist"
                            onClick={() => handleRemoveTrackFromPlaylist(tr.id)}
                            className="hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </IconButton>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </motion.div>
      ) : (
        /* Playlist Grid Overview */
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {playlists.map((pl) => {
            const count = pl.trackIds.length;

            return (
              <div
                key={pl.id}
                data-context-type="playlist"
                data-playlist-id={pl.id}
                onContextMenu={(e) => openContextMenuGlobal(e, { type: 'playlist', playlist: pl })}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  try {
                    const raw = e.dataTransfer.getData('application/json');
                    if (raw) {
                      const parsed = JSON.parse(raw);
                      if (parsed && Array.isArray(parsed.trackIds)) {
                        actions.addTrackToPlaylist(pl.id, parsed.trackIds);
                        notify.success(`Added ${parsed.trackIds.length} tracks to ${pl.name}`);
                      }
                    }
                  } catch {
                    // ignore
                  }
                }}
                onClick={() => setSelectedPlaylistId(pl.id)}
                className="group cursor-pointer rounded-3xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3 hover:border-[var(--accent-border)] hover:bg-slate-900/80 transition-[background-color,border-color,box-shadow] shadow-lg"
              >
                {/* Playlist Art Preview */}
                <div className="relative aspect-video overflow-hidden rounded-2xl border border-slate-800">
                  <PlaylistCover
                    playlist={pl}
                    tracks={tracks}
                    className="h-full w-full object-cover transition-transform group-hover:scale-105"
                  />

                  <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors" />

                  {(pl.isSystem || pl.isFavorites || pl.id === 'pl-favorites') && (
                    <div className="absolute top-2.5 left-2.5 rounded-full bg-rose-600/95 px-2.5 py-1 text-2xs font-extrabold text-white keep-white-text flex items-center gap-1 shadow-md">
                      <Heart className="h-3 w-3 fill-current" />
                      Favorites
                    </div>
                  )}

                  {pl.isSmart && !(pl.isSystem || pl.isFavorites || pl.id === 'pl-favorites') && (
                    <div className="absolute top-2.5 left-2.5 rounded-full bg-purple-600/95 px-2.5 py-1 text-2xs font-extrabold text-white keep-white-text flex items-center gap-1 shadow-md">
                      <Sparkles className="h-3 w-3" />
                      AI Smart
                    </div>
                  )}

                  {pl.sourceFolderId && !(pl.isSystem || pl.isFavorites || pl.id === 'pl-favorites' || pl.isSmart) && (
                    <div className="absolute top-2.5 left-2.5 rounded-full bg-sky-600/95 px-2.5 py-1 text-2xs font-extrabold text-white keep-white-text flex items-center gap-1 shadow-md">
                      <FolderOpen className="h-3 w-3" />
                      Folder
                    </div>
                  )}

                  {pl.isPinned && (
                    <div className="absolute top-2.5 right-2.5 rounded-full bg-[var(--accent)] px-2 py-0.5 text-2xs font-extrabold text-[var(--accent-contrast)] flex items-center gap-1 shadow-md">
                      <Pin className="h-3 w-3 fill-current" />
                      Pinned
                    </div>
                  )}

                  <div className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] shadow-xl opacity-0 group-hover:opacity-100 transition-[opacity,transform] transform group-hover:scale-105">
                    <Play className="h-5 w-5 fill-current ml-0.5" />
                  </div>
                </div>

                <div>
                  <h3 className="text-base font-extrabold text-white group-hover:text-[var(--accent-strong)] transition-colors truncate">
                    {pl.name}
                  </h3>
                  {pl.description && (
                    <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">{pl.description}</p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs text-slate-500">
                  <span className="font-mono tabular-nums">{count} Tracks</span>

                  <div
                    className="relative"
                    data-playlist-more-menu="true"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <IconButton
                      size="xs"
                      variant="ghost"
                      onClick={() => setCardMoreMenuId((prev) => (prev === pl.id ? null : pl.id))}
                      aria-label={`More actions for ${pl.name}`}
                      aria-expanded={cardMoreMenuId === pl.id}
                      title="Playlist options"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </IconButton>

                    {cardMoreMenuId === pl.id && (
                      <div
                        role="menu"
                        aria-label={`${pl.name} actions`}
                        className="absolute right-0 bottom-full mb-1.5 w-48 rounded-2xl border border-slate-800 bg-slate-950/98 p-1.5 shadow-2xl z-30"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setCardMoreMenuId(null);
                            actions.togglePinPlaylist(pl.id);
                          }}
                          className="focus-ring flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                          {pl.isPinned ? (
                            <>
                              <PinOff className="h-3.5 w-3.5 text-[var(--accent-strong)] shrink-0" />
                              <span>Unpin from Home</span>
                            </>
                          ) : (
                            <>
                              <Pin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              <span>Pin to Home</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setCardMoreMenuId(null);
                            actions.duplicatePlaylist(pl.id);
                          }}
                          className="focus-ring flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span>Duplicate</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setCardMoreMenuId(null);
                            actions.exportPlaylistFile(pl.id, 'm3u');
                          }}
                          className="focus-ring flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5 text-[var(--accent-strong)] shrink-0" />
                          <span>Export .M3U</span>
                        </button>

                        {!(pl.isSystem || pl.isFavorites || pl.id === 'pl-favorites') ? (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setCardMoreMenuId(null);
                              setPlaylistToDelete(pl);
                            }}
                            className="focus-ring flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Delete</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold text-slate-500 opacity-75">
                            <Lock className="h-3.5 w-3.5 shrink-0" />
                            <span>Protected Playlist</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* MODAL 1: Create Playlist Modal */}
      <Dialog
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create New Playlist"
        description="Organize your tracks into custom collections"
      >
        <div className="space-y-4 pt-1">
          <Field label="Playlist Name">
            <Input
              type="text"
              placeholder="e.g. Summer Roadtrip 2026"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
            />
          </Field>

          <Field label="Description">
            <textarea
              rows={2}
              placeholder="What vibe is this collection for?"
              value={newPlaylistDesc}
              onChange={(e) => setNewPlaylistDesc(e.target.value)}
              className="focus-ring w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-[var(--accent)] outline-none resize-none"
            />
          </Field>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
              Cover Art Style
            </label>
            <SegmentedControl
              size="sm"
              fullWidth
              aria-label="Cover Art Style"
              value={editCoverMode}
              onChange={(val) => setEditCoverMode(val)}
              options={[
                { value: 'custom', label: 'Custom Image URL', icon: <ImageIcon className="h-3.5 w-3.5" /> },
                { value: 'collated', label: '4-Quadrant Art Grid', icon: <Grid2X2 className="h-3.5 w-3.5" /> },
              ]}
            />

            {editCoverMode === 'custom' && (
              <Input
                type="url"
                placeholder="https://images.unsplash.com/..."
                value={editCoverUrl}
                onChange={(e) => setEditCoverUrl(e.target.value)}
              />
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowCreateModal(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreate}
              disabled={!newPlaylistName.trim()}
            >
              Create Playlist
            </Button>
          </div>
        </div>
      </Dialog>

      {/* MODAL 2: Edit Playlist Details & Cover Art */}
      <Dialog
        isOpen={Boolean(showEditModal && selectedPlaylist)}
        onClose={() => setShowEditModal(false)}
        title="Edit Playlist Details"
        description="Update playlist name, description, and high-resolution cover art"
      >
        <div className="space-y-4 pt-1">
          <Field label="Name">
            <Input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
            />
          </Field>

          <Field label="Description">
            <textarea
              rows={2}
              value={newPlaylistDesc}
              onChange={(e) => setNewPlaylistDesc(e.target.value)}
              className="focus-ring w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-xs text-white outline-none resize-none focus:border-[var(--accent)]"
            />
          </Field>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
              Cover Art Mode
            </label>
            <SegmentedControl
              size="sm"
              fullWidth
              aria-label="Cover Art Mode"
              value={editCoverMode}
              onChange={(val) => setEditCoverMode(val)}
              options={[
                { value: 'custom', label: 'Custom Image', icon: <ImageIcon className="h-3.5 w-3.5" /> },
                { value: 'collated', label: 'Collated Grid', icon: <Grid2X2 className="h-3.5 w-3.5" /> },
              ]}
            />

            {editCoverMode === 'custom' && (
              <Input
                type="url"
                placeholder="Image URL (e.g. https://...)"
                value={editCoverUrl}
                onChange={(e) => setEditCoverUrl(e.target.value)}
              />
            )}
          </div>

          {selectedPlaylist?.importSourceLabel && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-400">
              {selectedPlaylist.importSourceLabel}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowEditModal(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleSaveEdit}
              disabled={!newPlaylistName.trim()}
            >
              Save Changes
            </Button>
          </div>
        </div>
      </Dialog>

      {/* MODAL 3: Export Modal */}
      <Dialog
        isOpen={Boolean(showExportModal && selectedPlaylist)}
        onClose={() => setShowExportModal(false)}
        title={`Export Playlist "${selectedPlaylist?.name}"`}
        description="Choose output format"
        className="max-w-sm"
      >
        <div className="grid grid-cols-2 gap-2 pt-2">
          <button
            type="button"
            onClick={() => {
              if (selectedPlaylist) actions.exportPlaylistFile(selectedPlaylist.id, 'm3u');
              setShowExportModal(false);
            }}
            className="focus-ring hit-44 rounded-2xl border border-slate-800 bg-slate-950 hover:border-[var(--accent-border)] p-3 text-center space-y-1 transition-colors group cursor-pointer"
          >
            <p className="text-xs font-extrabold text-white group-hover:text-[var(--accent-strong)]">.M3U Standard</p>
            <p className="text-2xs text-slate-500">Universal audio playlist</p>
          </button>

          <button
            type="button"
            onClick={() => {
              if (selectedPlaylist) actions.exportPlaylistFile(selectedPlaylist.id, 'm3u8');
              setShowExportModal(false);
            }}
            className="focus-ring hit-44 rounded-2xl border border-slate-800 bg-slate-950 hover:border-[var(--accent-border)] p-3 text-center space-y-1 transition-colors group cursor-pointer"
          >
            <p className="text-xs font-extrabold text-white group-hover:text-[var(--accent-strong)]">.M3U8 UTF-8</p>
            <p className="text-2xs text-slate-500">Unicode metadata support</p>
          </button>

          <button
            type="button"
            onClick={() => {
              if (selectedPlaylist) actions.exportPlaylistFile(selectedPlaylist.id, 'pls');
              setShowExportModal(false);
            }}
            className="focus-ring hit-44 rounded-2xl border border-slate-800 bg-slate-950 hover:border-[var(--accent-border)] p-3 text-center space-y-1 transition-colors group cursor-pointer"
          >
            <p className="text-xs font-extrabold text-white group-hover:text-[var(--accent-strong)]">.PLS Shoutcast</p>
            <p className="text-2xs text-slate-500">PLS format specification</p>
          </button>

          <button
            type="button"
            onClick={() => {
              if (selectedPlaylist) actions.exportPlaylistFile(selectedPlaylist.id, 'json');
              setShowExportModal(false);
            }}
            className="focus-ring hit-44 rounded-2xl border border-slate-800 bg-slate-950 hover:border-[var(--accent-border)] p-3 text-center space-y-1 transition-colors group cursor-pointer"
          >
            <p className="text-xs font-extrabold text-white group-hover:text-[var(--accent-strong)]">.JSON Crate</p>
            <p className="text-2xs text-slate-500">Structured AI rules</p>
          </button>
        </div>
      </Dialog>

      {/* MODAL 4: Add Tracks Picker Modal */}
      <Dialog
        isOpen={Boolean(showAddTrackModal && selectedPlaylist)}
        onClose={() => setShowAddTrackModal(false)}
        title={`Add Songs to "${selectedPlaylist?.name}"`}
        description="Search and tap to toggle tracks"
        className="max-w-xl max-h-[85vh] flex flex-col"
      >
        <div className="space-y-4 pt-1 flex-1 min-h-0 flex flex-col">
          <SearchInput
            placeholder="Search by song name or artist..."
            value={trackSearchQuery}
            onChange={(valOrEvent) => setTrackSearchQuery(typeof valOrEvent === 'string' ? valOrEvent : valOrEvent.target.value)}
            onClear={() => setTrackSearchQuery('')}
          />

          <div className="flex-1 overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-950/40">
            <VirtualizedTrackList
              tracks={addModalTracks}
              maxHeight="50vh"
              itemHeight={52}
              emptyMessage="No songs matched search"
              rightAction={(tr) => {
                const isAdded = selectedPlaylist ? selectedPlaylist.trackIds.includes(tr.id) : false;
                return (
                  <Button
                    variant={isAdded ? 'success' : 'primary'}
                    size="xs"
                    onClick={() =>
                      isAdded
                        ? handleRemoveTrackFromPlaylist(tr.id)
                        : handleAddTrackToPlaylist(tr.id)
                    }
                  >
                    {isAdded ? 'Added ✓' : 'Add +'}
                  </Button>
                );
              }}
            />
          </div>
        </div>
      </Dialog>

      {/* MODAL 5: Batch Add To Other Playlist Modal */}
      <Dialog
        isOpen={showBatchAddToOtherModal}
        onClose={() => setShowBatchAddToOtherModal(false)}
        title={`Add ${selectedTrackIds.length} Tracks to Playlist`}
        description="Select destination playlist"
        className="max-w-md max-h-[85vh] flex flex-col"
      >
        <div className="flex-1 overflow-y-auto space-y-2 pr-1 pt-2">
          {playlists
            .filter((p) => p.id !== selectedPlaylistId && !p.isSmart)
            .map((pl) => (
              <button
                type="button"
                key={pl.id}
                onClick={() => handleBatchAddToTargetPlaylist(pl.id)}
                className="focus-ring hit-44 w-full flex items-center justify-between p-3 rounded-2xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 transition-colors text-left group cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 group-hover:scale-105 transition-transform">
                    <ListMusic className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-white group-hover:text-purple-300">{pl.name}</p>
                    <p className="text-2xs text-slate-500">{pl.trackIds.length} existing tracks</p>
                  </div>
                </div>
                <Plus className="h-4 w-4 text-slate-500 group-hover:text-purple-400" />
              </button>
            ))}
        </div>
      </Dialog>

      {/* MODAL: Strict Delete Playlist Confirmation */}
      {playlistToDelete && (
        <DeletePlaylistModal
          isOpen={Boolean(playlistToDelete)}
          playlistName={playlistToDelete.name}
          onClose={() => setPlaylistToDelete(null)}
          onConfirm={() => {
            actions.deletePlaylist(playlistToDelete.id);
            notify.info('Deleted Playlist', playlistToDelete.name);
            if (selectedPlaylistId === playlistToDelete.id) {
              setSelectedPlaylistId(null);
            }
            setPlaylistToDelete(null);
          }}
        />
      )}
    </PageShell>
  );
}
