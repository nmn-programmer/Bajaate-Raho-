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
          onClick={onAiAutoEnrich}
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
          onClick={handleSave}
          className="flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-bold text-slate-200 transition-colors"
        >
          <Save className="h-4 w-4" />
          <span>Save Locally</span>
        </button>

        <button
          onClick={onWriteBackToRemote}
          disabled={isAiProcessing}
          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 px-5 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 active:scale-95 transition-all disabled:opacity-50"
        >
          <UploadCloud className="h-4 w-4" />
          <span>Write Back to Remote Storage</span>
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

  // When user opens/switches to the batch tagging tab while a song is playing, select currently playing song
  if (activeTab !== prevTab) {
    setPrevTab(activeTab);
    if (activeTab === 'tagging' && currentTrack) {
      setSelectedTrackId(currentTrack.id);
    }
  }

  // When currently playing track changes, sync active editing track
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

  const handleSelectTrack = (track: Track) => {
    setSelectedTrackId(track.id);
  };

  const handleSaveLocal = (data: {
    title: string;
    artist: string;
    album: string;
    year: number;
    genre: string;
    bpm: number;
    musicalKey: string;
  }) => {
    if (!activeTrack) return;
    actions.updateTrackMetadataLocally(activeTrack.id, data);
    notify.success('Metadata saved locally', data.title);
  };

  const handleAiAutoEnrich = async () => {
    if (!activeTrack) return;
    try {
      await actions.runAiFingerprint(activeTrack);
      notify.success('AI enrichment applied', activeTrack.title);
    } catch {
      notify.error('Failed to auto-enrich track tags');
    }
  };

  const handleWriteBackToRemote = async () => {
    if (!activeTrack) return;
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
          <h2 className="text-xl font-black text-white flex items-center gap-2">
            <Tag className="h-5 w-5 text-orange-400" />
            Batch Metadata & Tagging Studio
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Edit ID3 tags, detect musical key/BPM with AI, and write changes directly back to your cloud drives.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 font-bold text-amber-400">
            <AlertCircle className="h-4 w-4" />
            <span>{dirtyTracks.length} Unsaved Changes</span>
          </div>
        </div>
      </div>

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
              return (
                <div
                  key={track.id}
                  onClick={() => handleSelectTrack(track)}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-2.5 transition-all ${
                    isSelected
                      ? 'border-orange-500/60 bg-orange-500/10'
                      : 'border-slate-800/80 bg-slate-900/30 hover:border-slate-700 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={track.coverArt}
                      alt={track.title}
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
