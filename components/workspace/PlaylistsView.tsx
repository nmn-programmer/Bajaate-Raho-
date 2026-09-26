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
} from 'lucide-react';
import { motion, Reorder } from 'motion/react';

import { DeletePlaylistModal } from '@/components/modals/DeletePlaylistModal';
import { ParallelShardedPlaylistGenerator } from '@/components/ai/ParallelShardedPlaylistGenerator';
import { VirtualizedTrackList } from '@/components/ui';
import { PlaylistCover } from '@/components/ui/PlaylistCover';
import { getTrackMap } from '@/lib/store/libraryIndex';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
import { evaluatePlaylistRules, SMART_PLAYLIST_PRESETS } from '@/lib/audio/smartPlaylists';

export function PlaylistsView() {
  const [{ playlists, tracks, currentTrack, isAiProcessing, aiStatusMessage, remoteDrives }, actions] =
    usePlayerStore((s) => ({
      playlists: s.playlists,
      tracks: s.tracks,
      currentTrack: s.currentTrack,
      isAiProcessing: s.isAiProcessing,
      aiStatusMessage: s.aiStatusMessage,
      remoteDrives: s.remoteDrives,
    }));

  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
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
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);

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
    await (actions as any).reorderPlaylistTracks(selectedPlaylist.id, newTrackIds);
  };

  // Multi-select track states and Range selection ref
  const [showBatchAddToOtherModal, setShowBatchAddToOtherModal] = useState(false);
  const lastSelectedIndexRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPressTriggeredRef = useRef<boolean>(false);

  // Multi-select track actions
  const toggleTrackSelect = (id: string, idx?: number, isRange?: boolean, isToggle?: boolean) => {
    if (isRange && lastSelectedIndexRef.current !== null && idx !== undefined && selectedPlaylistTracks) {
      const start = Math.min(lastSelectedIndexRef.current, idx);
      const end = Math.max(lastSelectedIndexRef.current, idx);
      const rangeIds = selectedPlaylistTracks.slice(start, end + 1).map((t) => t.id);
      setSelectedTrackIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
    } else {
      setSelectedTrackIds((prev) =>
        prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
      );
      if (idx !== undefined) {
        lastSelectedIndexRef.current = idx;
      }
    }
  };

  const handleTouchStart = (trackId: string, idx: number) => {
    isLongPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      isLongPressTriggeredRef.current = true;
      toggleTrackSelect(trackId, idx, false);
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

  const selectAllTracks = () => {
    if (!selectedPlaylist) return;
    if (selectedTrackIds.length === selectedPlaylist.trackIds.length) {
      setSelectedTrackIds([]);
    } else {
      setSelectedTrackIds([...selectedPlaylist.trackIds]);
    }
  };

  const handleCreatePlaylistFromSelection = async () => {
    if (selectedTrackIds.length === 0) return;
    const name = `New Playlist (${selectedTrackIds.length} tracks)`;
    const newPl = await actions.createPlaylist(name, `Created from selected tracks`, selectedTrackIds);
    notify.success(`Created playlist "${name}"`);
    setSelectedTrackIds([]);
  };

  const handleAddSelectedToQueue = () => {
    if (selectedTrackIds.length === 0) return;
    const selectedTracks = selectedPlaylistTracks.filter((t) => selectedTrackIds.includes(t.id));
    selectedTracks.forEach((t) => actions.addToQueue(t));
    notify.success(`Added ${selectedTracks.length} tracks to Queue`);
    setSelectedTrackIds([]);
  };

  const handleBatchAddToTargetPlaylist = async (targetPlaylistId: string) => {
    if (selectedTrackIds.length === 0) return;
    await actions.addTrackToPlaylist(targetPlaylistId, selectedTrackIds);
    const targetPl = playlists.find((p) => p.id === targetPlaylistId);
    notify.success(`Added ${selectedTrackIds.length} tracks to "${targetPl?.name || 'playlist'}"`);
    setShowBatchAddToOtherModal(false);
    setSelectedTrackIds([]);
  };

  const handleRemoveSelected = async () => {
    if (!selectedPlaylist || selectedTrackIds.length === 0) return;
    await actions.removeTrackFromPlaylist(selectedPlaylist.id, selectedTrackIds);
    notify.info(`Removed ${selectedTrackIds.length} tracks from playlist`);
    setSelectedTrackIds([]);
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
    <div className="space-y-6">
      {/* Top Header Bar (Hidden when playlist is open for maximum focus) */}
      {!selectedPlaylist && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 shadow-lg animate-in fade-in">
          <div>
            <h1 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <ListMusic className="h-5 w-5 text-orange-400" />
              <span>Playlists</span>
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Custom mixes, natural language AI curation, dynamic smart rules & import-export
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".m3u,.m3u8,.pls,.json"
              multiple
              className="hidden"
            />

            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 hover:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 transition-all cursor-pointer"
              title="Import .M3U, .PLS, or .JSON playlist"
            >
              <Upload className="h-4 w-4 text-orange-400" />
              <span>Import File</span>
            </button>

            <button
              onClick={() => {
                setNewPlaylistName('');
                setNewPlaylistDesc('');
                setEditCoverUrl('');
                setShowCreateModal(true);
              }}
              className="flex items-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-orange-500/20 active:scale-95 transition-all cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>New Playlist</span>
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs (Hidden when playlist is open) */}
      {!selectedPlaylist && (
        <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3 overflow-x-auto scrollbar-none">
          <button
            onClick={() => {
              setActiveTab('all');
              setSelectedPlaylistId(null);
            }}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'all' && !selectedPlaylistId
                ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20'
                : 'bg-slate-900/60 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <ListMusic className="h-4 w-4" />
            <span>My Playlists ({playlists.length})</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('ai_prompt');
              setSelectedPlaylistId(null);
            }}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'ai_prompt'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow-md shadow-emerald-500/20'
                : 'bg-slate-900/60 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <span>AI Sharded Auto-Playlist</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('rules');
              setSelectedPlaylistId(null);
            }}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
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
            onPlaylistCreated={(playlistId) => {
              setSelectedPlaylistId(playlistId);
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

            <div className="flex items-center gap-1 rounded-xl bg-slate-950 border border-slate-800 p-1">
              <button
                onClick={() => setRuleMatchMode('all')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-all ${
                  ruleMatchMode === 'all'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Match ALL (AND)
              </button>
              <button
                onClick={() => setRuleMatchMode('any')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-all ${
                  ruleMatchMode === 'any'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Match ANY (OR)
              </button>
            </div>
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
                  className="rounded-2xl border border-purple-500/20 bg-slate-900/60 hover:bg-purple-900/20 hover:border-purple-500/50 p-3 text-left transition-all group cursor-pointer"
                >
                  <p className="text-xs font-bold text-white group-hover:text-purple-300 transition-colors">
                    {preset.name}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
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
                <select
                  value={rule.field}
                  onChange={(e) => updateRule(rule.id, { field: e.target.value as any })}
                  className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-white outline-none"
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
                </select>

                <select
                  value={rule.operator}
                  onChange={(e) => updateRule(rule.id, { operator: e.target.value as any })}
                  className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="contains">contains</option>
                  <option value="equals">equals</option>
                  <option value="notEquals">does not equal</option>
                  <option value="greaterThan">&gt;= (greater or equal)</option>
                  <option value="lessThan">&lt;= (less or equal)</option>
                </select>

                <input
                  type="text"
                  placeholder="Filter value..."
                  value={String(rule.value)}
                  onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                  className="flex-1 min-w-[120px] rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-600 outline-none"
                />

                {smartRules.length > 1 && (
                  <button
                    onClick={() => removeRule(rule.id)}
                    className="p-2 text-slate-500 hover:text-rose-400 rounded-lg hover:bg-slate-900"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                onClick={addRule}
                className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 hover:bg-slate-800 px-3 py-2 text-xs font-bold text-purple-400"
              >
                <Plus className="h-4 w-4" />
                <span>Add Rule Condition</span>
              </button>

              <button
                onClick={handleCreateRulePlaylist}
                className="flex items-center gap-2 rounded-2xl bg-purple-600 hover:bg-purple-500 px-6 py-2.5 text-xs font-bold text-white shadow-xl shadow-purple-600/30 active:scale-95 transition-all"
              >
                <Filter className="h-4 w-4" />
                <span>Build Smart Rule Playlist</span>
              </button>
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
              <button
                onClick={() => setSelectedPlaylistId(null)}
                className="rounded-2xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-xs font-bold text-slate-300 hover:text-white transition-colors"
              >
                ← Back
              </button>

              {/* Cover Art (Custom or Songs Thumbnail Grid View) */}
              <div className="relative h-20 w-20 sm:h-24 sm:w-24 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl shrink-0 group">
                <PlaylistCover
                  playlist={selectedPlaylist}
                  tracks={tracks}
                  className="h-full w-full object-cover"
                />
                <button
                  onClick={handleOpenEditModal}
                  className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs font-bold transition-opacity"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg sm:text-2xl font-black text-white">{selectedPlaylist.name}</h2>
                  {(selectedPlaylist.isSystem || selectedPlaylist.isFavorites || selectedPlaylist.id === 'pl-favorites') && (
                    <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[10px] font-extrabold text-rose-400 uppercase tracking-wider flex items-center gap-1">
                      <Heart className="h-3 w-3 fill-current" />
                      Protected Favorites
                    </span>
                  )}
                  {selectedPlaylist.isSmart && !(selectedPlaylist.isSystem || selectedPlaylist.isFavorites || selectedPlaylist.id === 'pl-favorites') && (
                    <span className="rounded-full bg-purple-500/20 border border-purple-500/40 px-2 py-0.5 text-[10px] font-extrabold text-purple-400 uppercase tracking-wider flex items-center gap-1">
                      <Sparkles className="h-3 w-3" />
                      Smart AI
                    </span>
                  )}
                  {selectedPlaylist.isOfflineAvailable && (
                    <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-extrabold text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                      <CheckCircle className="h-3 w-3" />
                      Offline Cached
                    </span>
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
              <button
                onClick={() => handlePlayPlaylist(selectedPlaylist, false)}
                disabled={selectedPlaylistTracks.length === 0}
                className="flex items-center gap-2 rounded-2xl bg-orange-500 hover:bg-orange-600 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-orange-500/20 active:scale-95 transition-all disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play All</span>
              </button>

              <button
                onClick={() => handlePlayPlaylist(selectedPlaylist, true)}
                disabled={selectedPlaylistTracks.length === 0}
                className="flex items-center gap-2 rounded-2xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-white transition-all disabled:opacity-50"
              >
                <Shuffle className="h-4 w-4 text-orange-400" />
                <span>Shuffle</span>
              </button>

              <button
                onClick={() => setShowAddTrackModal(true)}
                className="flex items-center gap-2 rounded-2xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 transition-all"
              >
                <Plus className="h-4 w-4 text-emerald-400" />
                <span>Add Songs</span>
              </button>

              <button
                onClick={() => {
                  if (selectedTrackIds.length === selectedPlaylistTracks.length) {
                    setSelectedTrackIds([]);
                  } else {
                    setSelectedTrackIds(selectedPlaylistTracks.map((t) => t.id));
                  }
                }}
                className={`flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold transition-all ${
                  selectedTrackIds.length > 0
                    ? 'border-orange-500 bg-orange-500/20 text-orange-300'
                    : 'border-slate-800 bg-slate-950 hover:bg-slate-800 text-slate-300'
                }`}
              >
                <CheckCircle className="h-4 w-4 text-orange-400" />
                <span>{selectedTrackIds.length > 0 ? `${selectedTrackIds.length} Selected` : 'Select'}</span>
              </button>

              <button
                onClick={() => actions.togglePlaylistOffline(selectedPlaylist.id)}
                className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition-all ${
                  selectedPlaylist.isOfflineAvailable
                    ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-400'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
                title="Cache all tracks in IndexedDB for offline play"
              >
                <CheckCircle className="h-4 w-4" />
                <span className="hidden sm:inline">Offline Vault</span>
              </button>

              <button
                onClick={() => setShowExportModal(true)}
                className="flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-950 hover:bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-300 transition-all"
              >
                <Download className="h-4 w-4 text-orange-400" />
                <span>Export</span>
              </button>

              {remoteDrives.length > 0 && (
                <button
                  onClick={() => actions.syncPlaylistToRemote(selectedPlaylist.id)}
                  className="flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-950 hover:bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-300 transition-all"
                  title="Sync playlist JSON definition to remote storage"
                >
                  <HardDrive className="h-4 w-4 text-cyan-400" />
                  <span className="hidden sm:inline">Remote Sync</span>
                </button>
              )}

              {!(selectedPlaylist.isSystem || selectedPlaylist.isFavorites || selectedPlaylist.id === 'pl-favorites') && (
                <button
                  onClick={() => setPlaylistToDelete(selectedPlaylist)}
                  className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-4 py-2.5 text-xs font-bold text-rose-400 transition-all"
                  title="Delete playlist"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>

          {/* Multi-Select Toolbar if tracks selected */}
          {selectedTrackIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-500/40 bg-slate-900/90 p-3 text-xs shadow-xl animate-slideDown">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-orange-400">
                  {selectedTrackIds.length} / {selectedPlaylistTracks.length} selected
                </span>
                <button
                  onClick={selectAllTracks}
                  className="text-[11px] font-bold text-slate-400 hover:text-white underline"
                >
                  {selectedTrackIds.length === selectedPlaylistTracks.length ? 'Deselect All' : 'Select All'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleCreatePlaylistFromSelection}
                  className="flex items-center gap-1.5 rounded-xl bg-purple-600/30 border border-purple-500/50 hover:bg-purple-600/50 px-3 py-1.5 font-bold text-purple-200 transition-all"
                  title="Create new playlist from selected songs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create Playlist</span>
                </button>

                <button
                  onClick={handleAddSelectedToQueue}
                  className="flex items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 hover:bg-amber-500/30 px-3 py-1.5 font-bold text-amber-300 transition-all"
                  title="Add selected tracks to queue"
                >
                  <ListMusic className="h-3.5 w-3.5" />
                  <span>Add to Queue</span>
                </button>

                <button
                  onClick={() => actions.openAddToPlaylistModal(selectedTrackIds)}
                  className="flex items-center gap-1.5 rounded-xl bg-cyan-500/20 border border-cyan-500/40 hover:bg-cyan-500/30 px-3 py-1.5 font-bold text-cyan-300 transition-all"
                  title="Add selected tracks to another playlist"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Add to Playlist</span>
                </button>

                <button
                  onClick={handleRemoveSelected}
                  className="flex items-center gap-1.5 rounded-xl bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/30 px-3 py-1.5 font-bold text-rose-300 transition-all"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove Selected</span>
                </button>

                <button
                  onClick={() => setSelectedTrackIds([])}
                  className="rounded-xl bg-slate-800 border border-slate-700 px-3 py-1.5 font-bold text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Playlist Track Table Header with Select All */}
          {selectedPlaylistTracks.length > 0 && (
            <div className="flex items-center justify-between px-3 py-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={selectedTrackIds.length === selectedPlaylistTracks.length && selectedPlaylistTracks.length > 0}
                  onChange={selectAllTracks}
                  className="rounded border-slate-700 bg-slate-900 text-orange-500 focus:ring-0 cursor-pointer"
                  title="Select All Tracks"
                />
                <span>Select All ({selectedPlaylistTracks.length})</span>
              </div>
              <span className="hidden sm:inline">Alt + Click for Range Selection</span>
            </div>
          )}

          {/* Playlist Track Table */}
          {selectedPlaylistTracks.length === 0 ? (
            <div className="p-12 text-center bg-slate-950/40 rounded-3xl border border-slate-800/80">
              <Music className="mx-auto h-10 w-10 text-slate-600 mb-3" />
              <p className="text-base font-bold text-slate-300">Playlist is empty</p>
              <p className="text-xs text-slate-500 mt-1">Tap &quot;Add Songs&quot; to pick tracks from your library.</p>
            </div>
          ) : (
            <Reorder.Group
              axis="y"
              values={selectedPlaylistTracks}
              onReorder={handleReorderPlaylistTracks}
              className="space-y-1.5"
            >
              {selectedPlaylistTracks.map((tr, idx) => {
                const isSelected = selectedTrackIds.includes(tr.id);
                const isPlayingThis = currentTrack?.id === tr.id;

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
                        ? 'bg-slate-800/80 border-slate-700'
                        : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div
                      onMouseDown={() => handleTouchStart(tr.id, idx)}
                      onMouseUp={handleTouchEnd}
                      onTouchStart={() => handleTouchStart(tr.id, idx)}
                      onTouchEnd={handleTouchEnd}
                      onClick={(e) => {
                        if (isLongPressTriggeredRef.current) return;
                        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;
                        const isRange = e.shiftKey;
                        const isToggle = e.ctrlKey || e.metaKey;
                        if (isRange || isToggle) {
                          e.preventDefault();
                          toggleTrackSelect(tr.id, idx, isRange, isToggle);
                        } else if (selectedTrackIds.length > 0) {
                          toggleTrackSelect(tr.id, idx, false, false);
                        } else {
                          actions.playTrack(tr, selectedPlaylistTracks);
                        }
                      }}
                      className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1"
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

                      {selectedTrackIds.length > 0 && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            e.stopPropagation();
                            toggleTrackSelect(tr.id, idx, (e.nativeEvent as any).altKey);
                          }}
                          className="rounded border-slate-700 bg-slate-900 text-orange-500 focus:ring-0 cursor-pointer shrink-0"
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

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => actions.generateSimilarVibePlaylist(tr)}
                        className="hidden sm:flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[10px] font-bold text-amber-400 hover:text-white"
                        title="Auto-generate AI playlist of similar vibe from this song"
                      >
                        <Radio className="h-3 w-3" />
                        <span>Vibe Radio</span>
                      </button>

                      <span className="text-xs font-mono text-slate-500 mr-1">
                        {formatDuration(tr.duration)}
                      </span>

                      <button
                        onClick={() => handleMoveTrackOrder(idx, 'up')}
                        disabled={idx === 0}
                        className="hidden sm:block p-1.5 text-slate-500 hover:text-white disabled:opacity-30 rounded hover:bg-slate-900"
                        title="Move up"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>

                      <button
                        onClick={() => handleMoveTrackOrder(idx, 'down')}
                        disabled={idx === selectedPlaylistTracks.length - 1}
                        className="hidden sm:block p-1.5 text-slate-500 hover:text-white disabled:opacity-30 rounded hover:bg-slate-900"
                        title="Move down"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>

                      <button
                        onClick={() => handleRemoveTrackFromPlaylist(tr.id)}
                        className="p-1.5 text-slate-500 hover:text-rose-400 rounded hover:bg-slate-900"
                        title="Remove from playlist"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </Reorder.Item>
                );
              })}
            </Reorder.Group>
          )}
        </motion.div>
      ) : (
        /* Playlist Grid Overview */
        <div className="space-y-4">
          {playlists.length <= 1 && playlists.every((p) => p.trackIds.length === 0) && (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-800 bg-slate-900/30 p-10 sm:p-14 text-center space-y-5">
              <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-purple-500/10 border border-purple-500/20 text-purple-400 shadow-xl shadow-purple-500/10">
                <ListMusic className="h-8 w-8" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black text-white">No playlists created yet</h3>
                <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-md mx-auto leading-relaxed">
                  Craft your custom track collections, build dynamic BPM rule mixes, or generate instant vibe playlists with AI.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-orange-500/20 active:scale-95 transition-all cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Create Playlist</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('ai_prompt')}
                  className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-4 py-2.5 text-xs font-bold text-emerald-300 active:scale-95 transition-all cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>AI Smart Playlist</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('rules')}
                  className="flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 px-4 py-2.5 text-xs font-bold text-purple-300 active:scale-95 transition-all cursor-pointer"
                >
                  <Filter className="h-4 w-4" />
                  <span>Dynamic Rule Mix</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 active:scale-95 transition-all cursor-pointer"
                >
                  <Upload className="h-4 w-4 text-slate-400" />
                  <span>Import .M3U</span>
                </button>
              </div>
            </div>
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
                    <div className="absolute top-2.5 left-2.5 rounded-full bg-rose-600/90 backdrop-blur-md px-2.5 py-1 text-[10px] font-extrabold text-white flex items-center gap-1 shadow-md">
                      <Heart className="h-3 w-3 fill-current" />
                      Favorites
                    </div>
                  )}

                  {pl.isSmart && !(pl.isSystem || pl.isFavorites || pl.id === 'pl-favorites') && (
                    <div className="absolute top-2.5 left-2.5 rounded-full bg-purple-600/90 backdrop-blur-md px-2.5 py-1 text-[10px] font-extrabold text-white flex items-center gap-1 shadow-md">
                      <Sparkles className="h-3 w-3" />
                      AI Smart
                    </div>
                  )}

                  {pl.isPinned && (
                    <div className="absolute top-2.5 right-2.5 rounded-full bg-orange-500/90 backdrop-blur-md px-2 py-0.5 text-[10px] font-extrabold text-slate-950 flex items-center gap-1 shadow-md">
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

                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => actions.togglePinPlaylist(pl.id)}
                      className={`p-1.5 rounded-lg transition-colors ${
                        pl.isPinned
                          ? 'text-orange-400 bg-orange-500/10 hover:bg-orange-500/20'
                          : 'text-slate-500 hover:text-white hover:bg-slate-800'
                      }`}
                      title={pl.isPinned ? 'Unpin from Home' : 'Pin to Home'}
                    >
                      {pl.isPinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                    </button>

                    <button
                      onClick={() => actions.duplicatePlaylist(pl.id)}
                      className="p-1.5 text-slate-500 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
                      title="Duplicate playlist"
                    >
                      <Copy className="h-4 w-4" />
                    </button>

                    <button
                      onClick={() => actions.exportPlaylistFile(pl.id, 'm3u')}
                      className="p-1.5 text-slate-500 hover:text-orange-400 rounded-lg hover:bg-slate-800 transition-colors"
                      title="Export .M3U"
                    >
                      <Download className="h-4 w-4" />
                    </button>

                    {!(pl.isSystem || pl.isFavorites || pl.id === 'pl-favorites') ? (
                      <button
                        onClick={() => setPlaylistToDelete(pl)}
                        className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg hover:bg-slate-800 transition-colors"
                        title="Delete playlist"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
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

      {/* MODAL 1: Create Playlist */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-60 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-2xl animate-slideUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Plus className="h-4 w-4 text-orange-400" />
                Create New Playlist
              </h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-slate-400 hover:text-white rounded-full"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Playlist Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Summer Roadtrip 2026"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  className="w-full rounded-2xl bg-slate-950 border border-slate-800 px-4 py-2.5 text-xs text-white placeholder-slate-600 focus:border-orange-500 outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="What vibe is this collection for?"
                  value={newPlaylistDesc}
                  onChange={(e) => setNewPlaylistDesc(e.target.value)}
                  className="w-full rounded-2xl bg-slate-950 border border-slate-800 px-4 py-2.5 text-xs text-white placeholder-slate-600 focus:border-orange-500 outline-none resize-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Cover Art Style
                </label>
                <div className="flex items-center gap-2 mb-2">
                  <button
                    onClick={() => setEditCoverMode('custom')}
                    className={`flex-1 rounded-xl p-2 border text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                      editCoverMode === 'custom'
                        ? 'bg-orange-500/20 border-orange-500 text-orange-400'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>Custom Image URL</span>
                  </button>

                  <button
                    onClick={() => setEditCoverMode('collated')}
                    className={`flex-1 rounded-xl p-2 border text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                      editCoverMode === 'collated'
                        ? 'bg-orange-500/20 border-orange-500 text-orange-400'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <Grid2X2 className="h-3.5 w-3.5" />
                    <span>4-Quadrant Art Grid</span>
                  </button>
                </div>

                {editCoverMode === 'custom' && (
                  <input
                    type="url"
                    placeholder="https://images.unsplash.com/..."
                    value={editCoverUrl}
                    onChange={(e) => setEditCoverUrl(e.target.value)}
                    className="w-full rounded-2xl bg-slate-950 border border-slate-800 px-4 py-2.5 text-xs text-white placeholder-slate-600 focus:border-orange-500 outline-none"
                  />
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                onClick={() => setShowCreateModal(false)}
                className="rounded-xl px-4 py-2 text-xs font-bold text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={!newPlaylistName.trim()}
                className="rounded-2xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 px-5 py-2.5 text-xs font-bold text-slate-950"
              >
                Create Playlist
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Edit Playlist Details */}
      {showEditModal && selectedPlaylist && (
        <div
          className="fixed inset-0 z-60 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShowEditModal(false)}
        >
          <div
            className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-2xl animate-slideUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Edit3 className="h-4 w-4 text-orange-400" />
                Edit Playlist Details
              </h3>
              <button
                onClick={() => setShowEditModal(false)}
                className="p-1 text-slate-400 hover:text-white rounded-full"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Name
                </label>
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  className="w-full rounded-2xl bg-slate-950 border border-slate-800 px-4 py-2.5 text-xs text-white outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={newPlaylistDesc}
                  onChange={(e) => setNewPlaylistDesc(e.target.value)}
                  className="w-full rounded-2xl bg-slate-950 border border-slate-800 px-4 py-2.5 text-xs text-white outline-none resize-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Cover Art Mode
                </label>
                <div className="flex items-center gap-2 mb-2">
                  <button
                    onClick={() => setEditCoverMode('custom')}
                    className={`flex-1 rounded-xl p-2 border text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                      editCoverMode === 'custom'
                        ? 'bg-orange-500/20 border-orange-500 text-orange-400'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>Custom Image</span>
                  </button>

                  <button
                    onClick={() => setEditCoverMode('collated')}
                    className={`flex-1 rounded-xl p-2 border text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                      editCoverMode === 'collated'
                        ? 'bg-orange-500/20 border-orange-500 text-orange-400'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <Grid2X2 className="h-3.5 w-3.5" />
                    <span>Collated Grid</span>
                  </button>
                </div>

                {editCoverMode === 'custom' && (
                  <input
                    type="url"
                    value={editCoverUrl}
                    onChange={(e) => setEditCoverUrl(e.target.value)}
                    className="w-full rounded-2xl bg-slate-950 border border-slate-800 px-4 py-2.5 text-xs text-white outline-none focus:border-orange-500"
                  />
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                onClick={() => setShowEditModal(false)}
                className="rounded-xl px-4 py-2 text-xs font-bold text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                className="rounded-2xl bg-orange-500 hover:bg-orange-600 px-5 py-2.5 text-xs font-bold text-slate-950"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Export Modal */}
      {showExportModal && selectedPlaylist && (
        <div
          className="fixed inset-0 z-60 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShowExportModal(false)}
        >
          <div
            className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-2xl animate-slideUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Download className="h-4 w-4 text-orange-400" />
                Export Playlist &quot;{selectedPlaylist.name}&quot;
              </h3>
              <button
                onClick={() => setShowExportModal(false)}
                className="p-1 text-slate-400 hover:text-white rounded-full"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  actions.exportPlaylistFile(selectedPlaylist.id, 'm3u');
                  setShowExportModal(false);
                }}
                className="rounded-2xl border border-slate-800 bg-slate-950 hover:border-orange-500/40 p-3 text-center space-y-1 transition-all group"
              >
                <p className="text-xs font-extrabold text-white group-hover:text-orange-400">.M3U Standard</p>
                <p className="text-[10px] text-slate-500">Universal audio playlist</p>
              </button>

              <button
                onClick={() => {
                  actions.exportPlaylistFile(selectedPlaylist.id, 'm3u8');
                  setShowExportModal(false);
                }}
                className="rounded-2xl border border-slate-800 bg-slate-950 hover:border-orange-500/40 p-3 text-center space-y-1 transition-all group"
              >
                <p className="text-xs font-extrabold text-white group-hover:text-orange-400">.M3U8 UTF-8</p>
                <p className="text-[10px] text-slate-500">Unicode metadata support</p>
              </button>

              <button
                onClick={() => {
                  actions.exportPlaylistFile(selectedPlaylist.id, 'pls');
                  setShowExportModal(false);
                }}
                className="rounded-2xl border border-slate-800 bg-slate-950 hover:border-orange-500/40 p-3 text-center space-y-1 transition-all group"
              >
                <p className="text-xs font-extrabold text-white group-hover:text-orange-400">.PLS Shoutcast</p>
                <p className="text-[10px] text-slate-500">PLS format specification</p>
              </button>

              <button
                onClick={() => {
                  actions.exportPlaylistFile(selectedPlaylist.id, 'json');
                  setShowExportModal(false);
                }}
                className="rounded-2xl border border-slate-800 bg-slate-950 hover:border-orange-500/40 p-3 text-center space-y-1 transition-all group"
              >
                <p className="text-xs font-extrabold text-white group-hover:text-orange-400">.JSON Crate</p>
                <p className="text-[10px] text-slate-500">Structured AI rules</p>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Add Tracks Picker Modal */}
      {showAddTrackModal && selectedPlaylist && (
        <div
          className="fixed inset-0 z-60 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShowAddTrackModal(false)}
        >
          <div
            className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-2xl animate-slideUp max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-white">Add Songs to &quot;{selectedPlaylist.name}&quot;</h3>
                <p className="text-xs text-slate-400">Search and tap to toggle tracks</p>
              </div>
              <button
                onClick={() => setShowAddTrackModal(false)}
                className="p-1 text-slate-400 hover:text-white rounded-full"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input
                type="text"
                placeholder="Search by song name or artist..."
                value={trackSearchQuery}
                onChange={(e) => setTrackSearchQuery(e.target.value)}
                className="w-full rounded-2xl bg-slate-950 border border-slate-800 pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:border-orange-500 outline-none"
              />
            </div>

            <div className="flex-1 overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-950/40">
              <VirtualizedTrackList
                tracks={addModalTracks}
                maxHeight="50vh"
                itemHeight={52}
                emptyMessage="No songs matched search"
                rightAction={(tr) => {
                  const isAdded = selectedPlaylist.trackIds.includes(tr.id);
                  return (
                    <button
                      onClick={() =>
                        isAdded
                          ? handleRemoveTrackFromPlaylist(tr.id)
                          : handleAddTrackToPlaylist(tr.id)
                      }
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                        isAdded
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                          : 'bg-orange-500 hover:bg-orange-600 text-slate-950'
                      }`}
                    >
                      {isAdded ? 'Added ✓' : 'Add +'}
                    </button>
                  );
                }}
              />
            </div>
          </div>
        </div>
      )}
      {/* MODAL 5: Batch Add To Other Playlist Modal */}
      {showBatchAddToOtherModal && (
        <div
          className="fixed inset-0 z-60 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShowBatchAddToOtherModal(false)}
        >
          <div
            className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-2xl animate-slideUp max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-white">Add {selectedTrackIds.length} Tracks to Playlist</h3>
                <p className="text-xs text-slate-400">Select destination playlist</p>
              </div>
              <button
                onClick={() => setShowBatchAddToOtherModal(false)}
                className="p-1 text-slate-400 hover:text-white rounded-full"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {playlists
                .filter((p) => p.id !== selectedPlaylistId && !p.isSmart)
                .map((pl) => (
                  <button
                    key={pl.id}
                    onClick={() => handleBatchAddToTargetPlaylist(pl.id)}
                    className="w-full flex items-center justify-between p-3 rounded-2xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 transition-all text-left group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 group-hover:scale-105 transition-transform">
                        <ListMusic className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white group-hover:text-purple-300">{pl.name}</p>
                        <p className="text-[10px] text-slate-500">{pl.trackIds.length} existing tracks</p>
                      </div>
                    </div>
                    <Plus className="h-4 w-4 text-slate-500 group-hover:text-purple-400" />
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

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
    </div>
  );
}
