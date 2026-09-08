'use client';

import React, { useState, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import { notify } from '@/lib/toast';
import {
  Tag,
  Sparkles,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Save,
  Search,
  CheckSquare,
  Square,
  Music2,
  Layers,
  Check,
  X,
  RefreshCw,
  FolderSync,
} from 'lucide-react';

interface MetadataFormProps {
  activeTrack: Track;
  isAiProcessing: boolean;
  onSaveLocal: (data: {
    title: string;
    artist: string;
    album: string;
    year: number;
    genre: string;
    bpm: number;
    musicalKey: string;
  }) => void;
  onAiAutoEnrich: () => Promise<void>;
  onWriteBackToRemote: () => Promise<void>;
}

function MetadataForm({
  activeTrack,
  isAiProcessing,
  onSaveLocal,
  onAiAutoEnrich,
  onWriteBackToRemote,
}: MetadataFormProps) {
  const [formData, setFormData] = useState({
    title: activeTrack.title || '',
    artist: activeTrack.artist || '',
    album: activeTrack.album || '',
    year: activeTrack.year || 2024,
    genre: activeTrack.genre || '',
    bpm: activeTrack.bpm || 120,
    musicalKey: activeTrack.musicalKey || '',
  });

  const handleSave = () => {
    onSaveLocal({
      title: formData.title,
      artist: formData.artist,
      album: formData.album,
      year: Number(formData.year),
      genre: formData.genre,
      bpm: Number(formData.bpm),
      musicalKey: formData.musicalKey,
    });
  };

  return (
    <div className="lg:col-span-7 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-5">
      {/* Active Track Header */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={activeTrack.coverArt}
            alt={activeTrack.title}
            width={48}
            height={48}
            loading="eager"
            decoding="async"
            className="h-12 w-12 rounded-xl object-cover border border-slate-800 shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white truncate">{activeTrack.title}</h3>
              {activeTrack.tagsDirty && (
                <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-400">
                  UNSAVED
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>{activeTrack.source.toUpperCase()}</span>
              <span>•</span>
              <span className="truncate max-w-[200px]">{activeTrack.remotePath || activeTrack.album}</span>
            </div>
          </div>
        </div>

        {/* Smart Song Assistant Button */}
        <button
          onClick={onAiAutoEnrich}
          className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 hover:from-orange-600 hover:to-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-orange-500/20 active:scale-95 transition-all shrink-0"
        >
          <Sparkles className="h-4 w-4" />
          <span>✨ Smart Assistant...</span>
        </button>
      </div>

      {/* Editable Input Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-400 mb-1">Track Title</label>
          <input
            type="text"
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-400 mb-1">Artist Name</label>
          <input
            type="text"
            value={formData.artist}
            onChange={(e) => setFormData({ ...formData, artist: e.target.value })}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-400 mb-1">Album Name</label>
          <input
            type="text"
            value={formData.album}
            onChange={(e) => setFormData({ ...formData, album: e.target.value })}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-400 mb-1">Genre</label>
          <input
            type="text"
            value={formData.genre}
            onChange={(e) => setFormData({ ...formData, genre: e.target.value })}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-400 mb-1">Year</label>
          <input
            type="number"
            value={formData.year}
            onChange={(e) => setFormData({ ...formData, year: Number(e.target.value) })}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-400 mb-1">BPM (Tempo)</label>
          <input
            type="number"
            value={formData.bpm}
            onChange={(e) => setFormData({ ...formData, bpm: Number(e.target.value) })}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-400 mb-1">Musical Key</label>
          <input
            type="text"
            value={formData.musicalKey}
            placeholder="e.g. F Minor, 4A"
            onChange={(e) => setFormData({ ...formData, musicalKey: e.target.value })}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-slate-800">
        <button
          onClick={handleSave}
          className="flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-bold text-slate-200 transition-colors"
        >
          <Save className="h-4 w-4" />
          <span>Save & Embed ID3</span>
        </button>

        <button
          onClick={onWriteBackToRemote}
          disabled={isAiProcessing}
          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 px-5 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 active:scale-95 transition-all disabled:opacity-50"
        >
          <UploadCloud className="h-4 w-4" />
          <span>Sync to Storage / Cloud</span>
        </button>
      </div>
    </div>
  );
}

export function TaggingQueueView() {
  const [{ tracks, currentTrack, isAiProcessing, activeTab }, actions] = usePlayerStore((s) => ({
    tracks: s.tracks,
    currentTrack: s.currentTrack,
    isAiProcessing: s.isAiProcessing,
    activeTab: s.activeTab,
  }));

  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [prevTab, setPrevTab] = useState(activeTab);
  const [prevPlayingTrackId, setPrevPlayingTrackId] = useState(currentTrack?.id);

  const [filterDirtyOnly, setFilterDirtyOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Multi-select state for true Batch Tagging
  const [checkedTrackIds, setCheckedTrackIds] = useState<Set<string>>(new Set());

  // Batch Form State
  const [batchArtist, setBatchArtist] = useState('');
  const [batchAlbum, setBatchAlbum] = useState('');
  const [batchGenre, setBatchGenre] = useState('');
  const [batchYear, setBatchYear] = useState('');
  const [isApplyingBatch, setIsApplyingBatch] = useState(false);
  const [isBatchAiRunning, setIsBatchAiRunning] = useState(false);
  const [isBatchSyncing, setIsBatchSyncing] = useState(false);

  // Sync active track on tab switch or playback change
  if (activeTab !== prevTab) {
    setPrevTab(activeTab);
    if (activeTab === 'tagging' && currentTrack) {
      setSelectedTrackId(currentTrack.id);
    }
  }

  if (currentTrack?.id !== prevPlayingTrackId) {
    setPrevPlayingTrackId(currentTrack?.id);
    if (currentTrack) {
      setSelectedTrackId(currentTrack.id);
    }
  }

  const effectiveTrackId = selectedTrackId || currentTrack?.id || tracks[0]?.id || '';
  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === effectiveTrackId) || currentTrack || tracks[0],
    [tracks, effectiveTrackId, currentTrack]
  );

  const dirtyTracks = useMemo(() => tracks.filter((t) => t.tagsDirty), [tracks]);

  const displayedTracks = useMemo(() => {
    let list = tracks;
    if (filterDirtyOnly) {
      list = list.filter((t) => t.tagsDirty);
    }
    const q = searchQuery.toLowerCase().trim();
    if (q) {
      list = list.filter((t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q));
    }
    return list;
  }, [tracks, filterDirtyOnly, searchQuery]);

  const handleSelectTrack = (track: Track) => {
    setSelectedTrackId(track.id);
  };

  const toggleCheckTrack = (trackId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCheckedTrackIds((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) {
        next.delete(trackId);
      } else {
        next.add(trackId);
      }
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    const allVisible = new Set(displayedTracks.map((t) => t.id));
    setCheckedTrackIds(allVisible);
  };

  const handleSelectAllUnsaved = () => {
    const allDirty = new Set(dirtyTracks.map((t) => t.id));
    setCheckedTrackIds(allDirty);
  };

  const handleClearSelection = () => {
    setCheckedTrackIds(new Set());
  };

  const handleSaveLocal = async (data: {
    title: string;
    artist: string;
    album: string;
    year: number;
    genre: string;
    bpm: number;
    musicalKey: string;
  }) => {
    if (!activeTrack) return;
    await actions.saveTrackMetadataLocally(activeTrack.id, data);
  };

  const handleAiAutoEnrich = async () => {
    if (!activeTrack) return;
    actions.openSongAssistant(activeTrack);
  };

  const handleWriteBackToRemote = async () => {
    if (!activeTrack) return;
    try {
      await actions.writeBackTagsToRemote(activeTrack.id);
      notify.success('Tags Synced Successfully', activeTrack.title);
    } catch (e: any) {
      notify.error('Sync Error', e?.message || 'Failed to sync tags');
    }
  };

  const handleSaveAllUnsaved = async () => {
    await actions.saveAllDirtyTracks();
  };

  const handleApplyBatchTags = async () => {
    const ids = Array.from(checkedTrackIds);
    if (!ids.length) {
      notify.warning('No tracks selected', 'Please check at least one track to update.');
      return;
    }

    const updates: any = {};
    if (batchArtist.trim()) updates.artist = batchArtist.trim();
    if (batchAlbum.trim()) updates.album = batchAlbum.trim();
    if (batchGenre.trim()) updates.genre = batchGenre.trim();
    if (batchYear.trim()) updates.year = Number(batchYear);

    if (Object.keys(updates).length === 0) {
      notify.info('No fields filled', 'Fill in at least one field (Artist, Album, Genre, or Year) to apply.');
      return;
    }

    setIsApplyingBatch(true);
    try {
      await actions.batchUpdateTrackTags(ids, updates, false);
      notify.success('Batch Tags Applied', `Updated metadata across ${ids.length} selected tracks.`);
      setBatchArtist('');
      setBatchAlbum('');
      setBatchGenre('');
      setBatchYear('');
    } catch (err: any) {
      notify.error('Batch update failed', err?.message);
    } finally {
      setIsApplyingBatch(false);
    }
  };

  const handleBatchSaveId3 = async () => {
    const ids = Array.from(checkedTrackIds);
    if (!ids.length) return;
    const selectedTracks = tracks.filter((t) => ids.includes(t.id));
    setIsApplyingBatch(true);
    try {
      let savedCount = 0;
      for (const tr of selectedTracks) {
        await actions.saveTrackMetadataLocally(tr.id, {
          title: tr.title,
          artist: tr.artist,
          album: tr.album,
          year: tr.year || 2024,
          genre: tr.genre || '',
          bpm: tr.bpm || 120,
          musicalKey: tr.musicalKey || '',
        });
        savedCount++;
      }
      notify.success('Batch ID3 Saved', `Embedded ID3v2 tags into ${savedCount} selected tracks.`);
    } catch (err: any) {
      notify.error('Batch Save Failed', err?.message);
    } finally {
      setIsApplyingBatch(false);
    }
  };

  const handleBatchRemoteSync = async () => {
    const ids = Array.from(checkedTrackIds);
    const remoteTracks = tracks.filter((t) => ids.includes(t.id) && (t.remotePath || t.sourceDriveId));
    if (!remoteTracks.length) {
      notify.info('No Remote Tracks', 'None of the selected tracks belong to a connected cloud/remote drive.');
      return;
    }

    setIsBatchSyncing(true);
    try {
      const results = await Promise.allSettled(
        remoteTracks.map((tr) => actions.writeBackTagsToRemote(tr.id))
      );
      const succeeded = results.filter((r) => r.status === 'fulfilled').length;
      notify.success('Remote Write-Back Complete', `Synced ${succeeded} of ${remoteTracks.length} tracks to remote storage.`);
    } catch (err: any) {
      notify.error('Remote Sync Failed', err?.message);
    } finally {
      setIsBatchSyncing(false);
    }
  };

  const handleBatchAiAutoTag = async () => {
    const ids = Array.from(checkedTrackIds);
    if (!ids.length) return;
    const selectedTracks = tracks.filter((t) => ids.includes(t.id));

    setIsBatchAiRunning(true);
    notify.info('Batch AI Auto-Tag Started', `Processing ${selectedTracks.length} tracks with rate-limit backoff...`);

    let successCount = 0;
    try {
      for (let i = 0; i < selectedTracks.length; i++) {
        const tr = selectedTracks[i];
        try {
          const res = await fetch('/api/ai/song-assistant', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              trackId: tr.id,
              currentTitle: tr.title,
              currentArtist: tr.artist,
              currentAlbum: tr.album,
              duration: tr.duration,
              options: {
                extractMetadata: true,
                extractArtwork: true,
                extractLyrics: false,
                extractAcoustics: false,
              },
            }),
          });

          if (res.ok) {
            const data = await res.json();
            if (data.success && data.metadata) {
              const updates: any = {};
              if (data.metadata.title) updates.title = data.metadata.title;
              if (data.metadata.artist) updates.artist = data.metadata.artist;
              if (data.metadata.album) updates.album = data.metadata.album;
              if (data.metadata.genre) updates.genre = data.metadata.genre;
              if (data.metadata.year) updates.year = data.metadata.year;
              if (data.metadata.bpm) updates.bpm = data.metadata.bpm;
              if (data.artwork?.url) updates.coverArt = data.artwork.url;

              await actions.batchUpdateTrackTags([tr.id], updates, false);
              successCount++;
            }
          }
        } catch (e) {
          console.warn(`AI auto-tag skipped for ${tr.title}:`, e);
        }

        // 600ms rate-limit backoff pause between tracks
        if (i < selectedTracks.length - 1) {
          await new Promise((r) => setTimeout(r, 600));
        }
      }

      notify.success('Batch AI Tagging Complete', `Enriched ${successCount} of ${selectedTracks.length} tracks.`);
    } finally {
      setIsBatchAiRunning(false);
    }
  };

  const hasSelection = checkedTrackIds.size > 0;
  const selectedRemoteCount = useMemo(
    () => tracks.filter((t) => checkedTrackIds.has(t.id) && (t.remotePath || t.sourceDriveId)).length,
    [tracks, checkedTrackIds]
  );
  const selectedDirtyCount = useMemo(
    () => tracks.filter((t) => checkedTrackIds.has(t.id) && t.tagsDirty).length,
    [tracks, checkedTrackIds]
  );

  return (
    <div className="space-y-6">
      {/* Prominent Unsaved Songs Banner */}
      {dirtyTracks.length > 0 && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-transparent p-4 shadow-lg shadow-amber-950/20">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <AlertCircle className="h-5 w-5 animate-pulse" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-amber-300 flex items-center gap-2">
                <span>{dirtyTracks.length} Unsaved Song{dirtyTracks.length > 1 ? 's' : ''}</span>
                <span className="rounded bg-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-200 uppercase tracking-wider">
                  Pending Commit
                </span>
              </h4>
              <p className="text-xs text-slate-300 mt-0.5">
                Local metadata updates have not yet been written to ID3v2 tags. Commit now to persist tags into audio files and sync across connected drives.
              </p>
            </div>
          </div>
          <button
            onClick={handleSaveAllUnsaved}
            disabled={isAiProcessing || isBatchAiRunning || isBatchSyncing}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-md active:scale-95 transition-all shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>Save All Changes ({dirtyTracks.length})</span>
          </button>
        </div>
      )}

      {/* Header Info */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <h2 className="text-xl font-black text-white flex items-center gap-2">
            <Tag className="h-5 w-5 text-orange-400" />
            Batch Metadata & Tagging Studio
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Multi-select tracks for batch genre/artist tagging, ID3 embedding, and instant sync to local storage & cloud drives.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {dirtyTracks.length > 0 && (
            <button
              onClick={handleSaveAllUnsaved}
              disabled={isAiProcessing}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 px-3.5 py-1.5 font-bold text-white shadow-md active:scale-95 transition-all"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save All Unsaved ({dirtyTracks.length})</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-1.5 font-bold text-slate-400">
            <span>{tracks.length} Total Tracks</span>
          </div>
        </div>
      </div>

      {/* Multi-Select Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/70 border border-slate-800/80 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-300">
            Selection: <strong className="text-orange-400">{checkedTrackIds.size}</strong> of {displayedTracks.length}
          </span>
          <button
            onClick={handleSelectAllVisible}
            className="rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 py-1 text-slate-300 transition-colors"
          >
            Select All
          </button>
          {dirtyTracks.length > 0 && (
            <button
              onClick={handleSelectAllUnsaved}
              className="rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 px-2.5 py-1 transition-colors"
            >
              Select Unsaved ({dirtyTracks.length})
            </button>
          )}
          {hasSelection && (
            <button
              onClick={handleClearSelection}
              className="rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 py-1 text-slate-400 hover:text-white transition-colors"
            >
              Clear
            </button>
          )}
        </div>

        {hasSelection && (
          <div className="flex items-center gap-2">
            <span className="text-emerald-400 text-xs font-semibold flex items-center gap-1">
              <Check className="h-3.5 w-3.5" /> Ready for Batch Actions
            </span>
          </div>
        )}
      </div>

      {/* Batch Application Drawer when 2+ tracks are selected */}
      {hasSelection && (
        <div className="rounded-2xl border border-orange-500/40 bg-orange-950/10 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-orange-400 flex items-center gap-2">
              <Layers className="h-4 w-4" />
              Batch Edit {checkedTrackIds.size} Selected Tracks
            </h3>
            <span className="text-[11px] text-slate-400">Leave blank any field you don&apos;t want to change</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">Shared Artist</label>
              <input
                type="text"
                placeholder="e.g. A.R. Rahman"
                value={batchArtist}
                onChange={(e) => setBatchArtist(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2 text-xs text-white focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">Shared Album</label>
              <input
                type="text"
                placeholder="e.g. Greatest Hits"
                value={batchAlbum}
                onChange={(e) => setBatchAlbum(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2 text-xs text-white focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">Shared Genre</label>
              <input
                type="text"
                placeholder="e.g. Bollywood, Indie"
                value={batchGenre}
                onChange={(e) => setBatchGenre(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2 text-xs text-white focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">Shared Year</label>
              <input
                type="number"
                placeholder="e.g. 2024"
                value={batchYear}
                onChange={(e) => setBatchYear(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2 text-xs text-white focus:border-orange-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-orange-500/20">
            <div className="flex flex-wrap items-center gap-2">
              {/* Batch AI Auto-Tag */}
              <button
                onClick={handleBatchAiAutoTag}
                disabled={isBatchAiRunning || isApplyingBatch}
                className="flex items-center gap-1.5 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 px-3 py-2 text-xs font-bold text-purple-300 transition-all disabled:opacity-50"
                title="Automatically analyze, fetch high-res artwork, and auto-tag selected tracks"
              >
                {isBatchAiRunning ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-purple-400" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                )}
                <span>{isBatchAiRunning ? 'AI Auto-Tagging...' : `AI Auto-Tag (${checkedTrackIds.size})`}</span>
              </button>

              {/* Batch Save ID3 */}
              <button
                onClick={handleBatchSaveId3}
                disabled={isApplyingBatch || isBatchAiRunning}
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 transition-all disabled:opacity-50"
                title="Embed ID3v2 tags directly into audio buffers for selected tracks"
              >
                <Save className="h-3.5 w-3.5 text-slate-400" />
                <span>Save ID3 Tags ({checkedTrackIds.size})</span>
              </button>

              {/* Parallel Remote Sync */}
              {selectedRemoteCount > 0 && (
                <button
                  onClick={handleBatchRemoteSync}
                  disabled={isBatchSyncing || isApplyingBatch}
                  className="flex items-center gap-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 px-3 py-2 text-xs font-bold text-cyan-300 transition-all disabled:opacity-50"
                  title="Parallel write-back to WebDAV, S3, SFTP, or SMB drives"
                >
                  {isBatchSyncing ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-cyan-400" />
                  ) : (
                    <UploadCloud className="h-3.5 w-3.5 text-cyan-400" />
                  )}
                  <span>{isBatchSyncing ? 'Syncing...' : `Sync to Cloud (${selectedRemoteCount})`}</span>
                </button>
              )}
            </div>

            <button
              onClick={handleApplyBatchTags}
              disabled={isApplyingBatch || isBatchAiRunning}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 px-4 py-2 text-xs font-bold text-white shadow-md active:scale-95 transition-all disabled:opacity-50"
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>Apply Shared Tags ({checkedTrackIds.size})</span>
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Track List & Search */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                placeholder="Search tracks to tag..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl bg-slate-900/80 border border-slate-800 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>
            <button
              onClick={() => setFilterDirtyOnly(!filterDirtyOnly)}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold border transition-all ${
                filterDirtyOnly
                  ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                  : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
              }`}
            >
              {filterDirtyOnly ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
              <span>Unsaved Only</span>
            </button>
          </div>

          {/* Track List */}
          <div className="max-h-[600px] overflow-y-auto space-y-1.5 pr-1">
            {displayedTracks.map((track) => {
              const isSelected = activeTrack?.id === track.id;
              const isChecked = checkedTrackIds.has(track.id);
              return (
                <div
                  key={track.id}
                  onClick={() => handleSelectTrack(track)}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-2.5 transition-all ${
                    isSelected
                      ? 'border-orange-500/60 bg-orange-500/10'
                      : isChecked
                      ? 'border-orange-500/30 bg-slate-900/70'
                      : 'border-slate-800/80 bg-slate-900/30 hover:border-slate-700 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      onClick={(e) => toggleCheckTrack(track.id, e)}
                      className="p-1 text-slate-400 hover:text-orange-400 transition-colors"
                      title={isChecked ? 'Unselect' : 'Select for batch action'}
                    >
                      {isChecked ? (
                        <CheckSquare className="h-4 w-4 text-orange-400" />
                      ) : (
                        <Square className="h-4 w-4 text-slate-600" />
                      )}
                    </button>
                    <img
                      src={track.coverArt}
                      alt={track.title}
                      width={40}
                      height={40}
                      loading="lazy"
                      decoding="async"
                      className="h-10 w-10 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0">
                      <p className={`truncate text-xs font-bold ${isSelected ? 'text-orange-400' : 'text-white'}`}>
                        {track.title}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">{track.artist}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-2">
                    {track.tagsDirty ? (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-400">
                        DIRTY
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-400">
                        SYNCED
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Metadata Fields Form & AI Actions */}
        {activeTrack ? (
          <MetadataForm
            key={activeTrack.id}
            activeTrack={activeTrack}
            isAiProcessing={isAiProcessing}
            onSaveLocal={handleSaveLocal}
            onAiAutoEnrich={handleAiAutoEnrich}
            onWriteBackToRemote={handleWriteBackToRemote}
          />
        ) : null}
      </div>
    </div>
  );
}
