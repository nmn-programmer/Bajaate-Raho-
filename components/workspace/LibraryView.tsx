'use client';

import React, { useState, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import {
  Play,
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
  Info,
  ListPlus,
  ThumbsDown,
  X,
  Share2,
  Trash2,
  Check,
} from 'lucide-react';

export function LibraryView() {
  const [state, actions] = usePlayerStore();
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [sortBy, setSortBy] = useState<'title' | 'artist' | 'bpm' | 'energy' | 'duration'>('title');

  // Track Action Modal State (3-dots modal)
  const [activeMenuTrack, setActiveMenuTrack] = useState<Track | null>(null);
  const [showPlaylistSubmenu, setShowPlaylistSubmenu] = useState(false);
  const [showTrackInfoModal, setShowTrackInfoModal] = useState<Track | null>(null);

  // Direct Folder/File Import Input Ref
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Long-press timer ref for batch selection
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPressTriggeredRef = useRef<boolean>(false);

  // Filter & Sort
  const filteredTracks = state.tracks.filter((t) => {
    return (
      state.searchQuery.trim() === '' ||
      t.title.toLowerCase().includes(state.searchQuery.toLowerCase()) ||
      t.artist.toLowerCase().includes(state.searchQuery.toLowerCase()) ||
      t.album.toLowerCase().includes(state.searchQuery.toLowerCase()) ||
      (t.genre && t.genre.toLowerCase().includes(state.searchQuery.toLowerCase())) ||
      (t.mood && t.mood.some((m) => m.toLowerCase().includes(state.searchQuery.toLowerCase())))
    );
  });

  const sortedTracks = [...filteredTracks].sort((a, b) => {
    if (sortBy === 'title') return a.title.localeCompare(b.title);
    if (sortBy === 'artist') return a.artist.localeCompare(b.artist);
    if (sortBy === 'bpm') return (b.bpm || 0) - (a.bpm || 0);
    if (sortBy === 'energy') return (b.energy || 0) - (a.energy || 0);
    if (sortBy === 'duration') return b.duration - a.duration;
    return 0;
  });

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const handleSelectAll = () => {
    if (state.selectedTaggingTrackIds.length === sortedTracks.length) {
      actions.setSelectedTaggingTracks([]);
    } else {
      actions.setSelectedTaggingTracks(sortedTracks.map((t) => t.id));
    }
  };

  const handleToggleSelect = (id: string) => {
    const cur = state.selectedTaggingTrackIds;
    if (cur.includes(id)) {
      actions.setSelectedTaggingTracks(cur.filter((i) => i !== id));
    } else {
      actions.setSelectedTaggingTracks([...cur, id]);
    }
  };

  // Long press handler for touch / mouse
  const handleTouchStart = (trackId: string) => {
    isLongPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      isLongPressTriggeredRef.current = true;
      handleToggleSelect(trackId);
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(50);
      }
    }, 600);
  };

  const handleTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Download audio file to device
  const handleDownloadTrack = async (track: Track) => {
    try {
      const response = await fetch(track.url);
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `${track.artist} - ${track.title}.${track.format || 'mp3'}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.warn('Direct fetch download failed, fallback to direct url:', err);
      const link = document.createElement('a');
      link.href = track.url;
      link.download = `${track.artist} - ${track.title}.${track.format || 'mp3'}`;
      link.target = '_blank';
      link.click();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      actions.addUploadedLocalFiles(e.target.files);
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
      actions.addUploadedLocalFiles(e.dataTransfer.files);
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

      {/* Live Progress Bar for 200+ Song Batch Import */}
      {state.isAiProcessing && state.aiStatusMessage && (
        <div className="rounded-2xl border border-orange-500/40 bg-orange-500/10 p-3 flex items-center justify-between gap-3 text-xs font-bold text-orange-300 animate-pulse">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-orange-400 shrink-0" />
            <span>{state.aiStatusMessage}</span>
          </div>
          <span className="text-[10px] font-mono bg-orange-500/20 px-2 py-0.5 rounded-full text-orange-200">
            Batch Concurrent Import
          </span>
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

      {/* Top Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-3 sm:p-4">
        {/* Left Action Buttons: Import Audio / Folders */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-orange-500/20 active:scale-95 transition-all"
          >
            <Music className="h-4 w-4" />
            <span>Import Songs</span>
          </button>

          <button
            onClick={() => folderInputRef.current?.click()}
            title="Select a local folder with up to 200+ songs for instant batch import"
            className="flex items-center gap-1.5 rounded-xl border border-orange-500/30 bg-orange-500/10 hover:bg-orange-500/20 px-3.5 py-2 text-xs font-bold text-orange-300 transition-all active:scale-95"
          >
            <FolderPlus className="h-4 w-4 text-orange-400" />
            <span>Import Folder (200+ Songs)</span>
          </button>
        </div>

        {/* Right Sort & Selection Actions */}
        <div className="flex items-center gap-2">
          {/* Batch Selection Banner */}
          {state.selectedTaggingTrackIds.length > 0 ? (
            <div className="flex items-center gap-1.5 bg-orange-500/10 border border-orange-500/30 rounded-xl px-2.5 py-1">
              <span className="text-xs font-bold text-orange-400">
                {state.selectedTaggingTrackIds.length} Selected
              </span>
              <button
                onClick={() => actions.enrichBatchTracksWithAI(state.selectedTaggingTrackIds)}
                disabled={state.isAiProcessing}
                className="flex items-center gap-1 rounded-lg bg-orange-500 px-2 py-0.5 text-[11px] font-bold text-slate-950 shadow"
              >
                <Sparkles className="h-3 w-3" />
                Enrich
              </button>
              <button
                onClick={() => actions.setActiveTab('tagging')}
                className="flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-200"
              >
                <Tag className="h-3 w-3" />
                Tags
              </button>
              <button
                onClick={() => actions.setSelectedTaggingTracks([])}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              Long-press any song to select
            </span>
          )}

          {/* Sort Dropdown */}
          <div className="flex items-center gap-1 bg-slate-950/80 border border-slate-800 rounded-xl px-2.5 py-1 text-xs text-slate-300">
            <ArrowUpDown className="h-3 w-3 text-slate-400" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-transparent text-xs text-slate-200 outline-none cursor-pointer"
            >
              <option value="title" className="bg-slate-900">Title</option>
              <option value="artist" className="bg-slate-900">Artist</option>
              <option value="bpm" className="bg-slate-900">BPM (Tempo)</option>
              <option value="energy" className="bg-slate-900">Energy Level</option>
              <option value="duration" className="bg-slate-900">Duration</option>
            </select>
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center border border-slate-800 rounded-xl bg-slate-950/80 p-0.5">
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'list' ? 'bg-slate-800 text-orange-400' : 'text-slate-500 hover:text-white'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'grid' ? 'bg-slate-800 text-orange-400' : 'text-slate-500 hover:text-white'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Tracks Container */}
      {viewMode === 'list' ? (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/30 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  {state.selectedTaggingTrackIds.length > 0 && (
                    <th className="p-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={
                          sortedTracks.length > 0 &&
                          state.selectedTaggingTrackIds.length === sortedTracks.length
                        }
                        onChange={handleSelectAll}
                        className="cursor-pointer accent-orange-500 rounded"
                      />
                    </th>
                  )}
                  <th className="p-3 w-12 text-center">#</th>
                  <th className="p-3">Track & Artist</th>
                  <th className="p-3 hidden md:table-cell">Album</th>
                  <th className="p-3 hidden lg:table-cell">Format</th>
                  <th className="p-3 hidden xl:table-cell">Vibe & BPM</th>
                  <th className="p-3 w-16 text-right pr-4">More</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {sortedTracks.map((track, idx) => {
                  const isCurrent = state.currentTrack?.id === track.id;
                  const isSelected = state.selectedTaggingTrackIds.includes(track.id);

                  return (
                    <tr
                      key={track.id}
                      onMouseDown={() => handleTouchStart(track.id)}
                      onMouseUp={handleTouchEnd}
                      onTouchStart={() => handleTouchStart(track.id)}
                      onTouchEnd={handleTouchEnd}
                      onClick={() => {
                        if (isLongPressTriggeredRef.current) return;
                        if (state.selectedTaggingTrackIds.length > 0) {
                          handleToggleSelect(track.id);
                        } else {
                          actions.playTrack(track, sortedTracks);
                        }
                      }}
                      className={`cursor-pointer transition-colors group select-none ${
                        isSelected
                          ? 'bg-orange-500/20 text-white font-semibold'
                          : isCurrent
                          ? 'bg-orange-500/10 text-white font-semibold'
                          : 'hover:bg-slate-900/60'
                      }`}
                    >
                      {/* Checkbox (Visible only when in selection mode) */}
                      {state.selectedTaggingTrackIds.length > 0 && (
                        <td
                          className="p-3 text-center"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleSelect(track.id);
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="cursor-pointer accent-orange-500 rounded"
                          />
                        </td>
                      )}

                      {/* Index / Play Animated Indicator */}
                      <td className="p-3 text-center font-mono text-slate-500">
                        {isCurrent && state.isPlaying ? (
                          <div className="flex items-end justify-center gap-0.5 h-4">
                            <span className="w-1 bg-orange-400 animate-wave-1 rounded-full" />
                            <span className="w-1 bg-orange-400 animate-wave-2 rounded-full" />
                            <span className="w-1 bg-orange-400 animate-wave-3 rounded-full" />
                          </div>
                        ) : (
                          <span className="group-hover:hidden">{idx + 1}</span>
                        )}
                        <Play className="h-4 w-4 text-orange-400 hidden group-hover:block mx-auto fill-current" />
                      </td>

                      {/* Title & Artist */}
                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={track.coverArt}
                            alt={track.title}
                            className="h-10 w-10 shrink-0 rounded-lg object-cover border border-slate-800 shadow"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className={`truncate font-bold ${isCurrent ? 'text-orange-400' : 'text-slate-100'}`}>
                                {track.title}
                              </p>
                              {track.aiIdentified && (
                                <span title="AI Fingerprint Verified" className="inline-flex">
                                  <Sparkles className="h-3 w-3 text-orange-400 shrink-0" />
                                </span>
                              )}
                              {track.tagsDirty && (
                                <span className="rounded bg-amber-500/20 px-1 text-[8px] font-bold text-amber-400">
                                  UNSAVED
                                </span>
                              )}
                            </div>
                            <p className="truncate text-xs text-slate-400">{track.artist}</p>
                          </div>
                        </div>
                      </td>

                      {/* Album */}
                      <td className="p-3 hidden md:table-cell text-slate-400 truncate max-w-[160px]">
                        {track.album}
                      </td>

                      {/* Format Badge */}
                      <td className="p-3 hidden lg:table-cell">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-slate-800 border border-slate-700/50 px-2 py-0.5 text-[10px] font-bold text-orange-300 uppercase">
                            {track.format} {track.bitrate ? `${track.bitrate}k` : ''}
                          </span>
                          <span className="text-[10px] text-slate-500 uppercase">{track.source}</span>
                        </div>
                      </td>

                      {/* Vibe & BPM */}
                      <td className="p-3 hidden xl:table-cell">
                        <div className="flex items-center gap-2">
                          {track.bpm && (
                            <span className="text-[10px] font-mono text-slate-300">
                              {track.bpm} BPM
                            </span>
                          )}
                          {track.mood && track.mood[0] && (
                            <span className="rounded-full bg-slate-800/90 px-2 py-0.5 text-[10px] text-slate-400">
                              {track.mood[0]}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Vertical Three-Dots (⋮) Action Trigger */}
                      <td
                        className="p-3 text-right pr-4"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveMenuTrack(track);
                          setShowPlaylistSubmenu(false);
                        }}
                      >
                        <button
                          className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-800/50 hover:bg-slate-800 text-slate-400 hover:text-white transition-colors ml-auto"
                          title="Song Options"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Grid Mode */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-4">
          {sortedTracks.map((track) => {
            const isCurrent = state.currentTrack?.id === track.id;
            return (
              <div
                key={track.id}
                onClick={() => actions.playTrack(track, sortedTracks)}
                className={`group cursor-pointer rounded-2xl border p-3 transition-all ${
                  isCurrent
                    ? 'border-orange-500/50 bg-gradient-to-b from-orange-500/15 to-slate-900 shadow-lg shadow-orange-500/10'
                    : 'border-slate-800/80 bg-slate-900/40 hover:border-slate-700 hover:bg-slate-900/80'
                }`}
              >
                <div className="relative aspect-square overflow-hidden rounded-xl mb-2.5 shadow-md">
                  <img
                    src={track.coverArt}
                    alt={track.title}
                    className="h-full w-full object-cover transition-transform group-hover:scale-105"
                  />
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveMenuTrack(track);
                    }}
                    className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-lg bg-black/60 backdrop-blur-md text-white hover:bg-black/80"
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

                <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500 font-mono">
                  <span>{track.bpm ? `${track.bpm} BPM` : track.album}</span>
                  <span>{formatDuration(track.duration)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Vertical Three-Dots (⋮) Song Action Modal Sheet */}
      {activeMenuTrack && (
        <div
          className="fixed inset-0 z-60 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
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
                {/* Add to Playlist Submenu Trigger */}
                <button
                  onClick={() => setShowPlaylistSubmenu(true)}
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
                  <span>Download File to Device</span>
                </button>

                {/* AI Identify */}
                <button
                  onClick={() => {
                    actions.identifyTrackWithAI(activeMenuTrack.id);
                    setActiveMenuTrack(null);
                  }}
                  disabled={state.isAiProcessing}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 hover:bg-slate-800 transition-colors"
                >
                  <Sparkles className="h-4 w-4 text-pink-400" />
                  <span>AI Fingerprint & Lyrics Rescan</span>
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
              <div className="space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs">
                  <button
                    onClick={() => setShowPlaylistSubmenu(false)}
                    className="text-orange-400 font-bold hover:underline"
                  >
                    ‹ Back to Options
                  </button>
                  <span className="font-bold text-white">Choose Playlist</span>
                </div>

                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {state.playlists.map((pl) => {
                    const alreadyIn = pl.trackIds.includes(activeMenuTrack.id);
                    return (
                      <button
                        key={pl.id}
                        onClick={() => {
                          if (alreadyIn) {
                            actions.removeTrackFromPlaylist(pl.id, activeMenuTrack.id);
                          } else {
                            actions.addTrackToPlaylist(pl.id, activeMenuTrack.id);
                          }
                          setActiveMenuTrack(null);
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs hover:bg-slate-800 transition-colors text-slate-200"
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

      {/* Track Info Modal Details */}
      {showTrackInfoModal && (
        <div
          className="fixed inset-0 z-60 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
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
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Title</span>
                <span className="text-white font-semibold truncate block">{showTrackInfoModal.title}</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Artist</span>
                <span className="text-white font-semibold truncate block">{showTrackInfoModal.artist}</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Album</span>
                <span className="text-white font-semibold truncate block">{showTrackInfoModal.album}</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Tempo & BPM</span>
                <span className="text-orange-400 font-mono font-bold">{showTrackInfoModal.bpm || 128} BPM</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Energy Level</span>
                <span className="text-pink-400 font-mono font-bold">{showTrackInfoModal.energy || 85}%</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Musical Key</span>
                <span className="text-rose-400 font-semibold">{showTrackInfoModal.musicalKey || 'G Minor'}</span>
              </div>
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80 col-span-2">
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Audio Storage Source</span>
                <span className="font-mono text-slate-300 text-[11px] truncate block">{showTrackInfoModal.url}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
