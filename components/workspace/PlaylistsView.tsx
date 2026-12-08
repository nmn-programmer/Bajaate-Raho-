'use client';

import React, { useState, useMemo, useDeferredValue, useRef } from 'react';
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
  Search,
  Copy,
  Edit3,
  HardDrive,
  CheckCircle,
  Filter,
  Check,
  Grid2X2,
  Image as ImageIcon,
  Flame,
  Radio,
  Sliders,
  Share2,
  Heart,
  Lock,
  Pin,
  PinOff,
  GripVertical,
  FolderOpen,
  RefreshCw,
  FolderCheck,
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
import { PlaylistCover } from '@/components/ui/PlaylistCover';
import { getTrackMap } from '@/lib/store/libraryIndex';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
import { evaluatePlaylistRules, SMART_PLAYLIST_PRESETS } from '@/lib/audio/smartPlaylists';
import { usePressToSelect } from '@/lib/hooks/usePressToSelect';
import { playerStoreActions } from '@/lib/store/playerStore';

interface PlaylistTrackRowItemProps {
  tr: Track;
  idx: number;
  isPlayingThis: boolean;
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
      className={`group flex items-center justify-between p-3 rounded-2xl border transition-all select-none content-visibility-auto ${
        isPlayingThis
          ? 'bg-orange-500/15 border-orange-500/40'
          : isSelected
          ? 'bg-orange-500/20 border-orange-500/40 shadow-sm'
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
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              navigator.vibrate(15);
            }
          }}
          className="cursor-grab active:cursor-grabbing flex items-center justify-center min-w-[44px] min-h-[44px] -ml-2 text-slate-500 hover:text-orange-400 touch-none shrink-0 transition-colors"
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

        <span className="text-xs font-mono font-bold text-slate-500 w-5 text-center shrink-0">
          {idx + 1}
        </span>

        <img
          src={tr.coverArt}
          alt={tr.title}
          width={40}
          height={40}
          loading="lazy"
          decoding="async"
          className="h-10 w-10 rounded-xl object-cover shrink-0 border border-slate-800"
        />

        <div className="min-w-0">
          <p className={`text-xs font-bold truncate ${isPlayingThis ? 'text-orange-400' : 'text-white'}`}>
            {tr.title}
          </p>
          <p className="text-[11px] text-slate-400 truncate">
            {tr.artist} • {tr.album}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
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

        <span className="text-xs font-mono text-slate-500 mr-1">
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
  const [{ playlists, tracks, currentTrack, isAiProcessing, aiStatusMessage, remoteDrives, cachedOfflineTrackIds, selection, selectedPlaylistId }, actions] =
    usePlayerStore((s) => ({
      playlists: s.playlists,
      tracks: s.tracks,
      currentTrack: s.currentTrack,
      isAiProcessing: s.isAiProcessing,
      aiStatusMessage: s.aiStatusMessage,
      remoteDrives: s.remoteDrives,
      cachedOfflineTrackIds: s.cachedOfflineTrackIds,
      selection: s.selection,
      selectedPlaylistId: s.selectedPlaylistId,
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

  // Form states
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [editCoverUrl, setEditCoverUrl] = useState('');
  const [editCoverMode, setEditCoverMode] = useState<'custom' | 'collated'>('custom');

  // Track search & multi-select
  const [trackSearchQuery, setTrackSearchQuery] = useState('');
  const deferredTrackSearch = useDeferredValue(trackSearchQuery);
  const selectedTrackIds = useMemo(
    () => (selection.scope === 'playlist' ? selection.ids : []),
    [selection]
  );

  // AI Prompt Natural Language Creator State
  const [aiPrompt, setAiPrompt] = useState('');
  const [selectedSourcePlaylistIds, setSelectedSourcePlaylistIds] = useState<string[]>([]);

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
    const trackIds = selectedPlaylist.isSmart && selectedPlaylist.smartRules && selectedPlaylist.smartRules.length > 0
      ? evaluatePlaylistRules(selectedPlaylist, tracks)
      : selectedPlaylist.trackIds;
    return trackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
  }, [selectedPlaylist, trackMap, tracks]);

  // Collated 4-quadrant album art helper with O(1) lookups and zero allocation overhead
  const getCollatedCoverArt = (trackIds: string[]) => {
    const covers: string[] = [];
    for (let i = 0; i < trackIds.length; i++) {
      const tr = trackMap.get(trackIds[i]);
      if (tr && tr.coverArt && !covers.includes(tr.coverArt)) {
        covers.push(tr.coverArt);
        if (covers.length >= 4) break;
      }
    }
    return covers;
  };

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
    const tracksToPlay = tracks.filter((t) => playlist.trackIds.includes(t.id));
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
    if (selectedTrackIds.length === selectedPlaylist.trackIds.length) {
      actions.selectionClear();
    } else {
      actions.selectionSelectAll('playlist', selectedPlaylist.trackIds);
    }
  };

  const selectedTracksList = useMemo(
    () => selectedPlaylistTracks.filter((t) => selectedTrackIds.includes(t.id)),
    [selectedPlaylistTracks, selectedTrackIds]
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

  // AI Prompt Generation
  const handleGenerateAiPromptPlaylist = async () => {
    if (!aiPrompt.trim()) return;
    try {
      const newPl = await actions.generateAiSmartPlaylist(aiPrompt, selectedSourcePlaylistIds);
      setSelectedPlaylistId(newPl.id);
      setActiveTab('all');
      setAiPrompt('');
    } catch {
      // handled by store toast
    }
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
        else if (rule.field === 'energy') val = t.energy ? Math.round(t.energy * 100) : 0;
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
                leftIcon={<Upload className="h-4 w-4 text-orange-400" />}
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
            className={`focus-ring hit-44 flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'all' && !selectedPlaylistId
                ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20'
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
            className={`focus-ring hit-44 flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'ai_prompt'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow-md shadow-emerald-500/20'
                : 'bg-slate-900/60 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <span>AI Sharded Auto-Playlist</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('rules');
              setSelectedPlaylistId(null);
            }}
            className={`focus-ring hit-44 flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'rules'
                ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
                : 'bg-slate-900/60 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Filter className="h-4 w-4 text-purple-400" />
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
                  className="focus-ring hit-44 rounded-2xl border border-purple-500/20 bg-slate-900/60 hover:bg-purple-900/20 hover:border-purple-500/50 p-3 text-left transition-all group cursor-pointer"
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
          initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }}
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
                  className="focus-ring absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs font-bold transition-opacity"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
              </div>

              <div>
                <div className="flex items-center gap-2">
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
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="rounded-full bg-sky-500/20 border border-sky-500/40 px-2 py-0.5 text-2xs font-extrabold text-sky-400 uppercase tracking-wider flex items-center gap-1">
                        <FolderOpen className="h-3 w-3" />
                        Folder Synced
                      </span>
                      <button
                        type="button"
                        onClick={() => actions.syncFolderPlaylistNow(selectedPlaylist.id)}
                        className="text-2xs font-bold text-sky-300 hover:text-white bg-sky-950/40 border border-sky-500/30 px-2.5 py-0.5 rounded-full flex items-center gap-1 transition-colors cursor-pointer"
                        title="Sync now with folder on disk"
                      >
                        <RefreshCw className="h-2.5 w-2.5 text-sky-400" />
                        <span>Sync Now</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => actions.toggleFolderPlaylistSync(selectedPlaylist.id)}
                        className="text-2xs font-bold text-slate-400 hover:text-slate-200 bg-slate-900 border border-slate-700 px-2 py-0.5 rounded-full transition-colors cursor-pointer"
                      >
                        {selectedPlaylist.sourceFolderSync !== false ? 'Pause Auto-Sync' : 'Resume Auto-Sync'}
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-1 max-w-xl">{selectedPlaylist.description}</p>
                <div className="flex items-center gap-3 text-xs text-slate-500 font-mono mt-2">
                  <span>{selectedPlaylistTracks.length} Tracks</span>
                  <span>•</span>
                  <span>~{totalPlaylistMins} Mins</span>
                </div>
              </div>
            </div>

            {/* Actions Bar */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <Button
                variant="primary"
                size="sm"
                onClick={() => handlePlayPlaylist(selectedPlaylist, false)}
                disabled={selectedPlaylistTracks.length === 0}
                leftIcon={<Play className="h-4 w-4 fill-current" />}
              >
                <span>Play All</span>
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => handlePlayPlaylist(selectedPlaylist, true)}
                disabled={selectedPlaylistTracks.length === 0}
                leftIcon={<Shuffle className="h-4 w-4 text-orange-400" />}
              >
                <span>Shuffle</span>
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowAddTrackModal(true)}
                leftIcon={<Plus className="h-4 w-4 text-emerald-400" />}
              >
                <span>Add Songs</span>
              </Button>

              <Button
                variant={selectedTrackIds.length > 0 ? 'soft' : 'secondary'}
                size="sm"
                onClick={() => {
                  if (selectedTrackIds.length === selectedPlaylistTracks.length) {
                    actions.selectionClear();
                  } else {
                    actions.selectionSelectAll('playlist', selectedPlaylistTracks.map((t) => t.id));
                  }
                }}
                leftIcon={<CheckCircle className="h-4 w-4 text-orange-400" />}
              >
                <span>{selectedTrackIds.length > 0 ? `${selectedTrackIds.length} Selected` : 'Select'}</span>
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowExportModal(true)}
                leftIcon={<Download className="h-4 w-4 text-orange-400" />}
              >
                <span>Export</span>
              </Button>

              {remoteDrives.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => actions.syncPlaylistToRemote(selectedPlaylist.id)}
                  title="Sync playlist JSON definition to remote storage"
                  leftIcon={<HardDrive className="h-4 w-4 text-cyan-400" />}
                >
                  <span className="hidden sm:inline">Remote Sync</span>
                </Button>
              )}

              {!(selectedPlaylist.isSystem || selectedPlaylist.isFavorites || selectedPlaylist.id === 'pl-favorites') && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setPlaylistToDelete(selectedPlaylist)}
                  title="Delete playlist"
                  leftIcon={<Trash2 className="h-4 w-4" />}
                >
                  <span>Delete</span>
                </Button>
              )}
            </div>
          </div>

          {/* Universal Floating Batch Action Dock */}
          <BatchSelectionDock
            selectedCount={selectedTrackIds.length}
            totalCount={selectedPlaylistTracks.length}
            isAllSelected={selectedTrackIds.length === selectedPlaylistTracks.length && selectedPlaylistTracks.length > 0}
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
          {selectedPlaylistTracks.length > 0 && (
            <div className="flex items-center justify-between px-3 py-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={selectedTrackIds.length === selectedPlaylistTracks.length && selectedPlaylistTracks.length > 0}
                  onCheckedChange={() => selectAllTracks()}
                  aria-label="Select all tracks"
                />
                <span>Select All ({selectedPlaylistTracks.length})</span>
              </div>
              <span className="hidden sm:inline">Shift + Click for Range Selection</span>
            </div>
          )}

          {/* Playlist Track Table */}
          {selectedPlaylistTracks.length === 0 ? (
            <EmptyState
              compact
              icon={<Music className="h-6 w-6" />}
              title="Playlist is empty"
              description='Tap "Add Songs" to pick tracks from your library.'
            />
          ) : (
            <Reorder.Group
              axis="y"
              values={selectedPlaylistTracks}
              onReorder={handleReorderPlaylistTracks}
              className="space-y-1.5"
            >
              {selectedPlaylistTracks.map((tr, idx) => (
                <PlaylistTrackRowItem
                  key={tr.id}
                  tr={tr}
                  idx={idx}
                  isPlayingThis={currentTrack?.id === tr.id}
                  selectedTrackIds={selectedTrackIds}
                  selectedPlaylistTracks={selectedPlaylistTracks}
                  selectedPlaylistTrackIds={selectedPlaylist.trackIds}
                  actions={actions}
                  formatDuration={formatDuration}
                  handleMoveTrackOrder={handleMoveTrackOrder}
                  handleRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
                />
              ))}
            </Reorder.Group>
          )}
        </motion.div>
      ) : (
        /* Playlist Grid Overview */
        <div className="space-y-4">
          {playlists.length <= 1 && playlists.every((p) => p.trackIds.length === 0) && (
            <EmptyState
              icon={<ListMusic className="h-6 w-6" />}
              title="No playlists created yet"
              description="Craft your custom track collections, build dynamic BPM rule mixes, or generate instant vibe playlists with AI."
              action={
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <Button
                    variant="primary"
                    size="md"
                    leftIcon={<Plus className="h-4 w-4" />}
                    onClick={() => setShowCreateModal(true)}
                  >
                    Create Playlist
                  </Button>
                  <Button
                    variant="success"
                    size="md"
                    leftIcon={<Sparkles className="h-4 w-4" />}
                    onClick={() => setActiveTab('ai_prompt')}
                  >
                    AI Smart Playlist
                  </Button>
                  <Button
                    variant="purple"
                    size="md"
                    leftIcon={<Filter className="h-4 w-4" />}
                    onClick={() => setActiveTab('rules')}
                  >
                    Dynamic Rule Mix
                  </Button>
                  <Button
                    variant="secondary"
                    size="md"
                    leftIcon={<Upload className="h-4 w-4 text-slate-400" />}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Import .M3U
                  </Button>
                </div>
              }
            />
          )}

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
                className="group cursor-pointer rounded-3xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3 hover:border-orange-500/40 hover:bg-slate-900/80 transition-all shadow-lg"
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
                    <div className="absolute top-2.5 left-2.5 rounded-full bg-rose-600/95 px-2.5 py-1 text-2xs font-extrabold text-white flex items-center gap-1 shadow-md">
                      <Heart className="h-3 w-3 fill-current" />
                      Favorites
                    </div>
                  )}

                  {pl.isSmart && !(pl.isSystem || pl.isFavorites || pl.id === 'pl-favorites') && (
                    <div className="absolute top-2.5 left-2.5 rounded-full bg-purple-600/95 px-2.5 py-1 text-2xs font-extrabold text-white flex items-center gap-1 shadow-md">
                      <Sparkles className="h-3 w-3" />
                      AI Smart
                    </div>
                  )}

                  {pl.sourceFolderId && !(pl.isSystem || pl.isFavorites || pl.id === 'pl-favorites' || pl.isSmart) && (
                    <div className="absolute top-2.5 left-2.5 rounded-full bg-sky-600/95 px-2.5 py-1 text-2xs font-extrabold text-white flex items-center gap-1 shadow-md">
                      <FolderOpen className="h-3 w-3" />
                      Folder
                    </div>
                  )}

                  {pl.isPinned && (
                    <div className="absolute top-2.5 right-2.5 rounded-full bg-orange-500/95 px-2 py-0.5 text-2xs font-extrabold text-slate-950 flex items-center gap-1 shadow-md">
                      <Pin className="h-3 w-3 fill-current" />
                      Pinned
                    </div>
                  )}

                  <div className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-orange-500 text-slate-950 shadow-xl shadow-orange-500/40 opacity-0 group-hover:opacity-100 transition-opacity transform group-hover:scale-105">
                    <Play className="h-5 w-5 fill-current ml-0.5" />
                  </div>
                </div>

                <div>
                  <h3 className="text-base font-extrabold text-white group-hover:text-orange-400 transition-colors">
                    {pl.name}
                  </h3>
                  <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">{pl.description}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs text-slate-500">
                  <span className="font-mono">{count} Tracks</span>

                  <div className="flex items-center gap-1" role="group" aria-label="Playlist quick actions" onClick={(e) => e.stopPropagation()}>
                    <IconButton
                      size="xs"
                      variant={pl.isPinned ? 'soft' : 'ghost'}
                      onClick={() => actions.togglePinPlaylist(pl.id)}
                      aria-label={pl.isPinned ? `Unpin ${pl.name} from Home` : `Pin ${pl.name} to Home`}
                      title={pl.isPinned ? 'Unpin from Home' : 'Pin to Home'}
                    >
                      {pl.isPinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                    </IconButton>

                    <IconButton
                      size="xs"
                      variant="ghost"
                      onClick={() => actions.duplicatePlaylist(pl.id)}
                      aria-label={`Duplicate ${pl.name}`}
                      title="Duplicate playlist"
                    >
                      <Copy className="h-4 w-4" />
                    </IconButton>

                    <IconButton
                      size="xs"
                      variant="ghost"
                      onClick={() => actions.exportPlaylistFile(pl.id, 'm3u')}
                      aria-label={`Export ${pl.name} as .M3U`}
                      title="Export .M3U"
                      className="hover:text-orange-400"
                    >
                      <Download className="h-4 w-4" />
                    </IconButton>

                    {!(pl.isSystem || pl.isFavorites || pl.id === 'pl-favorites') ? (
                      <IconButton
                        size="xs"
                        variant="ghost"
                        onClick={() => setPlaylistToDelete(pl)}
                        aria-label={`Delete ${pl.name}`}
                        title="Delete playlist"
                        className="hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </IconButton>
                    ) : (
                      <span
                        className="p-1.5 text-slate-600 rounded-lg cursor-not-allowed opacity-60"
                        title="Protected System Playlist"
                      >
                        <Lock className="h-4 w-4" />
                      </span>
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
              className="focus-ring w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-orange-500 outline-none resize-none"
            />
          </Field>

          <div className="space-y-2">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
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
              className="focus-ring w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-xs text-white outline-none resize-none focus:border-orange-500"
            />
          </Field>

          <div className="space-y-2">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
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
            className="focus-ring hit-44 rounded-2xl border border-slate-800 bg-slate-950 hover:border-orange-500/40 p-3 text-center space-y-1 transition-all group cursor-pointer"
          >
            <p className="text-xs font-extrabold text-white group-hover:text-orange-400">.M3U Standard</p>
            <p className="text-2xs text-slate-500">Universal audio playlist</p>
          </button>

          <button
            type="button"
            onClick={() => {
              if (selectedPlaylist) actions.exportPlaylistFile(selectedPlaylist.id, 'm3u8');
              setShowExportModal(false);
            }}
            className="focus-ring hit-44 rounded-2xl border border-slate-800 bg-slate-950 hover:border-orange-500/40 p-3 text-center space-y-1 transition-all group cursor-pointer"
          >
            <p className="text-xs font-extrabold text-white group-hover:text-orange-400">.M3U8 UTF-8</p>
            <p className="text-2xs text-slate-500">Unicode metadata support</p>
          </button>

          <button
            type="button"
            onClick={() => {
              if (selectedPlaylist) actions.exportPlaylistFile(selectedPlaylist.id, 'pls');
              setShowExportModal(false);
            }}
            className="focus-ring hit-44 rounded-2xl border border-slate-800 bg-slate-950 hover:border-orange-500/40 p-3 text-center space-y-1 transition-all group cursor-pointer"
          >
            <p className="text-xs font-extrabold text-white group-hover:text-orange-400">.PLS Shoutcast</p>
            <p className="text-2xs text-slate-500">PLS format specification</p>
          </button>

          <button
            type="button"
            onClick={() => {
              if (selectedPlaylist) actions.exportPlaylistFile(selectedPlaylist.id, 'json');
              setShowExportModal(false);
            }}
            className="focus-ring hit-44 rounded-2xl border border-slate-800 bg-slate-950 hover:border-orange-500/40 p-3 text-center space-y-1 transition-all group cursor-pointer"
          >
            <p className="text-xs font-extrabold text-white group-hover:text-orange-400">.JSON Crate</p>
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
                className="focus-ring hit-44 w-full flex items-center justify-between p-3 rounded-2xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 transition-all text-left group cursor-pointer"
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
