'use client';

import React, { useState, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import { notify } from '@/lib/toast';
import {
  Tag,
  Sparkles,
  Save,
  UploadCloud,
  FileAudio,
  Search,
} from 'lucide-react';

export function TaggingQueueView() {
  const [{ tracks, isAiProcessing }, actions] = usePlayerStore((s) => ({
    tracks: s.tracks,
    isAiProcessing: s.isAiProcessing,
  }));

  const [activeEditingTrackId, setActiveEditingTrackId] = useState<string>(
    tracks[0]?.id || ''
  );
  const [filterDirtyOnly, setFilterDirtyOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeEditingTrackId) || tracks[0],
    [tracks, activeEditingTrackId]
  );

  // Local form state for active track
  const [formData, setFormData] = useState({
    title: activeTrack?.title || '',
    artist: activeTrack?.artist || '',
    album: activeTrack?.album || '',
    year: activeTrack?.year || 2024,
    genre: activeTrack?.genre || '',
    bpm: activeTrack?.bpm || 120,
    musicalKey: activeTrack?.musicalKey || '',
  });

  // Keep form data synced when switching active track
  const handleSelectTrack = (track: Track) => {
    setActiveEditingTrackId(track.id);
    setFormData({
      title: track.title,
      artist: track.artist,
      album: track.album,
      year: track.year || 2024,
      genre: track.genre || '',
      bpm: track.bpm || 120,
      musicalKey: track.musicalKey || '',
    });
  };

  const handleSaveLocal = () => {
    if (!activeTrack) return;
    actions.updateTrackMetadataLocally(activeTrack.id, {
      title: formData.title,
      artist: formData.artist,
      album: formData.album,
      year: Number(formData.year),
      genre: formData.genre,
      bpm: Number(formData.bpm),
      musicalKey: formData.musicalKey,
    });
    notify.success('Metadata saved locally', formData.title);
  };

  const handleAiAutoEnrich = async () => {
    if (!activeTrack) return;
    try {
      await actions.runAiFingerprint(activeTrack);
      const updated = tracks.find((t) => t.id === activeTrack.id);
      if (updated) {
        setFormData({
          title: updated.title,
          artist: updated.artist,
          album: updated.album,
          year: updated.year || 2024,
          genre: updated.genre || '',
          bpm: updated.bpm || 120,
          musicalKey: updated.musicalKey || '',
        });
      }
      notify.success('AI enrichment applied', activeTrack.title);
    } catch {
      notify.error('Failed to auto-enrich track tags');
    }
  };

  const handleWriteBackToRemote = async () => {
    if (!activeTrack) return;
    handleSaveLocal();
    try {
      await actions.writeBackTagsToRemote(activeTrack.id);
      notify.success('Tags synced to remote drive', activeTrack.title);
    } catch {
      notify.error('Failed to write tags to remote');
    }
  };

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

  return (
    <div className="space-y-6">
      {/* Header Info */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <div className="flex items-center gap-2">
            <Tag className="h-5 w-5 text-orange-400" />
            <h2 className="text-base font-bold text-white">ID3v2 & FLAC Tag Editor with Remote Write-Back</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Update metadata tags locally or write ID3v2 frames directly back to remote WebDAV, S3, or Local mounts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setFilterDirtyOnly((prev) => !prev)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
              filterDirtyOnly
                ? 'bg-amber-500 text-slate-950 shadow-md'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            {filterDirtyOnly ? 'Showing Dirty Only' : `Show Dirty (${dirtyTracks.length})`}
          </button>
        </div>
      </div>

      {/* Main 2-Column Split Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Track List Selection */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider">
            <span>Select Track ({displayedTracks.length})</span>
            <span>Status</span>
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              placeholder="Filter tracks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-orange-500 outline-none"
            />
          </div>

          <div className="max-h-[520px] overflow-y-auto space-y-1.5 pr-1 scrollbar-thin">
            {displayedTracks.map((track) => {
              const isSelected = track.id === (activeTrack?.id || activeEditingTrackId);
              return (
                <div
                  key={track.id}
                  onClick={() => handleSelectTrack(track)}
                  className={`flex cursor-pointer items-center justify-between rounded-xl p-2.5 transition-all ${
                    isSelected
                      ? 'border border-orange-500/40 bg-orange-500/15 shadow-md shadow-orange-500/10'
                      : 'border border-slate-800/80 bg-slate-950/60 hover:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={track.coverArt}
                      alt={track.title}
                      loading="lazy"
                      decoding="async"
                      className="h-9 w-9 rounded-lg object-cover"
                    />
                    <div className="min-w-0">
                      <p className={`truncate text-xs font-bold ${isSelected ? 'text-orange-400' : 'text-white'}`}>
                        {track.title}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">{track.artist}</p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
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
          <div className="lg:col-span-7 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-5">
            {/* Active Track Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <img
                  src={activeTrack.coverArt}
                  alt={activeTrack.title}
                  loading="lazy"
                  decoding="async"
                  className="h-12 w-12 rounded-xl object-cover border border-slate-800"
                />
                <div>
                  <h3 className="text-base font-bold text-white">{activeTrack.title}</h3>
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>{activeTrack.source.toUpperCase()}</span>
                    <span>•</span>
                    <span className="truncate max-w-[200px]">{activeTrack.remotePath || activeTrack.album}</span>
                  </div>
                </div>
              </div>

              {/* AI Auto-Enrich Button */}
              <button
                onClick={handleAiAutoEnrich}
                disabled={isAiProcessing}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-orange-500/20 active:scale-95 transition-all disabled:opacity-50"
              >
                <Sparkles className={`h-4 w-4 ${isAiProcessing ? 'animate-spin' : ''}`} />
                <span>AI Auto-Enrich</span>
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
                onClick={handleSaveLocal}
                className="flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-bold text-slate-200 transition-colors"
              >
                <Save className="h-4 w-4" />
                <span>Save Locally</span>
              </button>

              <button
                onClick={handleWriteBackToRemote}
                disabled={isAiProcessing}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 px-5 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 active:scale-95 transition-all disabled:opacity-50"
              >
                <UploadCloud className="h-4 w-4" />
                <span>Write Back to Remote Storage</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
