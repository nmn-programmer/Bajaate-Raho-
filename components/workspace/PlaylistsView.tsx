'use client';

import React, { useState, useMemo, useDeferredValue } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Playlist, Track } from '@/types/audio';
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
  ArrowUp,
  ArrowDown,
  X,
  Search,
} from 'lucide-react';

export function PlaylistsView() {
  const [{ playlists, tracks, currentTrack, isPlaying }, actions] = usePlayerStore((s) => ({
    playlists: s.playlists,
    tracks: s.tracks,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
  }));

  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAddTrackModal, setShowAddTrackModal] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [trackSearchQuery, setTrackSearchQuery] = useState('');
  const deferredTrackSearch = useDeferredValue(trackSearchQuery);
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);

  const selectedPlaylist = useMemo(
    () => playlists.find((p) => p.id === selectedPlaylistId),
    [playlists, selectedPlaylistId]
  );

  const selectedPlaylistTracks = useMemo(() => {
    if (!selectedPlaylist) return [];
    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    return selectedPlaylist.trackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
  }, [selectedPlaylist, tracks]);

  const handleCreate = async () => {
    if (!newPlaylistName.trim()) return;
    await actions.createPlaylist(newPlaylistName, newPlaylistDesc);
    notify.success('Playlist created', newPlaylistName);
    setNewPlaylistName('');
    setNewPlaylistDesc('');
    setShowCreateModal(false);
  };

  const handlePlayPlaylist = (playlist: Playlist, shuffle = false) => {
    const tracksToPlay = tracks.filter((t) => playlist.trackIds.includes(t.id));
    if (tracksToPlay.length > 0) {
      if (shuffle) {
        const shuffled = [...tracksToPlay].sort(() => Math.random() - 0.5);
        actions.playTrack(shuffled[0], shuffled);
        notify.success('Shuffling playlist', playlist.name);
      } else {
        actions.playTrack(tracksToPlay[0], tracksToPlay);
        notify.success('Playing playlist', playlist.name);
      }
    } else {
      notify.info('Playlist is empty', 'Add songs to start listening');
    }
  };

  const handleAddTrackToPlaylist = async (trackId: string) => {
    if (!selectedPlaylist) return;
    if (selectedPlaylist.trackIds.includes(trackId)) return;
    const updatedTrackIds = [...selectedPlaylist.trackIds, trackId];
    await actions.updatePlaylistTracks(selectedPlaylist.id, updatedTrackIds);
    notify.success('Added track to playlist');
  };

  const handleRemoveTrackFromPlaylist = async (trackId: string) => {
    if (!selectedPlaylist) return;
    const updatedTrackIds = selectedPlaylist.trackIds.filter((id) => id !== trackId);
    await actions.updatePlaylistTracks(selectedPlaylist.id, updatedTrackIds);
    notify.info('Removed track from playlist');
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

  // Export Playlist to M3U File
  const handleExportM3u = () => {
    if (!selectedPlaylist) return;
    let m3uContent = '#EXTM3U\n';
    m3uContent += `#PLAYLIST:${selectedPlaylist.name}\n\n`;

    selectedPlaylistTracks.forEach((t) => {
      m3uContent += `#EXTINF:${Math.round(t.duration)},${t.artist} - ${t.title}\n`;
      m3uContent += `${t.remotePath || t.url}\n\n`;
    });

    const blob = new Blob([m3uContent], { type: 'audio/x-mpegurl' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedPlaylist.name.toLowerCase().replace(/\s+/g, '-')}.m3u`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify.success('Exported M3U playlist file');
  };

  // AI Smart Vibe Preset Generator
  const handleGenerateAiVibeMix = async (vibeName: string, filterFn: (t: Track) => boolean) => {
    setIsGeneratingAi(true);
    try {
      const matching = tracks.filter(filterFn);
      const chosenTracks = matching.length > 0 ? matching : tracks.slice(0, 5);
      const playlistName = `AI ${vibeName} Mix`;
      const desc = `Smart AI-curated playlist generated for ${vibeName} mood.`;

      const newPl = await actions.createPlaylist(playlistName, desc);
      await actions.updatePlaylistTracks(
        newPl.id,
        chosenTracks.map((t) => t.id)
      );
      setSelectedPlaylistId(newPl.id);
      notify.success('Generated AI vibe mix', playlistName);
    } catch {
      notify.error('Failed to generate AI vibe mix');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const totalPlaylistDurationSecs = selectedPlaylistTracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  const totalPlaylistMins = Math.round(totalPlaylistDurationSecs / 60);

  // Filtered tracks for Add Track modal
  const addModalTracks = useMemo(() => {
    const q = deferredTrackSearch.toLowerCase().trim();
    if (!q) return tracks;
    return tracks.filter(
      (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
    );
  }, [tracks, deferredTrackSearch]);

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <h1 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
            <ListMusic className="h-5 w-5 text-orange-400" />
            <span>Playlists & Smart Mixes</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Organize local & cloud files into custom crates and auto-curated AI sets
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-orange-500/20 active:scale-95 transition-all"
        >
          <Plus className="h-4 w-4" />
          <span>New Playlist</span>
        </button>
      </div>

      {/* AI Smart Curation Presets */}
      <div className="rounded-2xl border border-slate-800/80 bg-gradient-to-r from-orange-500/10 via-purple-500/10 to-slate-900/40 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-orange-400">
          <Sparkles className="h-4 w-4" />
          <span>Instant AI Curated Playlists</span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() =>
              handleGenerateAiVibeMix('Focus & Study', (t) => (t.bpm || 120) <= 100 || (t.energy || 0.5) <= 0.6)
            }
            disabled={isGeneratingAi}
            className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 hover:border-orange-500/40 px-3 py-1.5 text-xs text-slate-300 hover:text-white transition-all disabled:opacity-50"
          >
            <span>☕ Deep Focus (Lo-Fi / Ambient)</span>
          </button>

          <button
            onClick={() =>
              handleGenerateAiVibeMix('Workout Energy', (t) => (t.bpm || 120) >= 125 || (t.energy || 0.5) >= 0.75)
            }
            disabled={isGeneratingAi}
            className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 hover:border-orange-500/40 px-3 py-1.5 text-xs text-slate-300 hover:text-white transition-all disabled:opacity-50"
          >
            <span>⚡ High BPM Workout</span>
          </button>

          <button
            onClick={() => handleGenerateAiVibeMix('Chill Evening', (t) => (t.energy || 0.5) < 0.65)}
            disabled={isGeneratingAi}
            className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 hover:border-orange-500/40 px-3 py-1.5 text-xs text-slate-300 hover:text-white transition-all disabled:opacity-50"
          >
            <span>🌙 Late Night Chill</span>
          </button>
        </div>
      </div>

      {/* Playlist Content View */}
      {selectedPlaylist ? (
        <div className="space-y-4">
          {/* Header of selected playlist */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setSelectedPlaylistId(null)}
                className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-400 hover:text-white"
              >
                ← Back
              </button>
              <img
                src={selectedPlaylist.coverArt}
                alt={selectedPlaylist.name}
                loading="lazy"
                decoding="async"
                className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl object-cover border border-slate-700 shadow-xl"
              />
              <div>
                <h2 className="text-lg sm:text-xl font-black text-white">{selectedPlaylist.name}</h2>
                <p className="text-xs text-slate-400 mt-0.5">{selectedPlaylist.description}</p>
                <div className="flex items-center gap-3 text-xs text-slate-500 font-mono mt-1.5">
                  <span>{selectedPlaylistTracks.length} Tracks</span>
                  <span>•</span>
                  <span>~{totalPlaylistMins} Minutes</span>
                </div>
              </div>
            </div>

            {/* Actions Bar */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <button
                onClick={() => handlePlayPlaylist(selectedPlaylist, false)}
                disabled={selectedPlaylistTracks.length === 0}
                className="flex items-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-orange-500/20 active:scale-95 transition-all disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play All</span>
              </button>

              <button
                onClick={() => handlePlayPlaylist(selectedPlaylist, true)}
                disabled={selectedPlaylistTracks.length === 0}
                className="flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-bold text-white transition-all disabled:opacity-50"
              >
                <Shuffle className="h-4 w-4 text-orange-400" />
                <span>Shuffle</span>
              </button>

              <button
                onClick={() => setShowAddTrackModal(true)}
                className="flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-bold text-slate-200 transition-all"
              >
                <Plus className="h-4 w-4 text-emerald-400" />
                <span>Add Songs</span>
              </button>

              <button
                onClick={handleExportM3u}
                className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 hover:bg-slate-800 px-4 py-2 text-xs font-bold text-slate-300 transition-all"
              >
                <Download className="h-4 w-4 text-orange-400" />
                <span className="hidden sm:inline">Export .M3U</span>
              </button>
            </div>
          </div>

          {/* Playlist Track Table */}
          <div className="space-y-1.5">
            {selectedPlaylistTracks.length === 0 ? (
              <div className="p-8 text-center bg-slate-950/40 rounded-2xl border border-slate-800/80">
                <Music className="mx-auto h-8 w-8 text-slate-600 mb-2" />
                <p className="text-sm font-bold text-slate-300">Playlist is empty</p>
                <p className="text-xs text-slate-500 mt-1">Click &quot;Add Songs&quot; to pick tracks from your library.</p>
              </div>
            ) : (
              selectedPlaylistTracks.map((tr, idx) => (
                <div
                  key={tr.id}
                  className="flex items-center justify-between p-2.5 sm:p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 transition-all group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono font-bold text-slate-500 w-6 text-center">
                      {idx + 1}
                    </span>
                    <img
                      src={tr.coverArt}
                      alt={tr.title}
                      loading="lazy"
                      decoding="async"
                      className="h-10 w-10 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{tr.title}</p>
                      <p className="text-[11px] text-slate-400 truncate">{tr.artist} • {tr.album}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono text-slate-500 mr-2">
                      {formatDuration(tr.duration)}
                    </span>

                    <button
                      onClick={() => handleMoveTrackOrder(idx, 'up')}
                      disabled={idx === 0}
                      className="p-1 text-slate-500 hover:text-white disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>

                    <button
                      onClick={() => handleMoveTrackOrder(idx, 'down')}
                      disabled={idx === selectedPlaylistTracks.length - 1}
                      className="p-1 text-slate-500 hover:text-white disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>

                    <button
                      onClick={() => handleRemoveTrackFromPlaylist(tr.id)}
                      className="p-1 text-slate-500 hover:text-rose-400"
                      title="Remove from playlist"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        /* Playlist Grid Overview */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {playlists.map((pl) => {
            const count = pl.trackIds.length;

            return (
              <div
                key={pl.id}
                onClick={() => setSelectedPlaylistId(pl.id)}
                className="group cursor-pointer rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3 hover:border-orange-500/40 hover:bg-slate-900 transition-all"
              >
                <div className="relative aspect-video overflow-hidden rounded-xl">
                  <img
                    src={pl.coverArt}
                    alt={pl.name}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors" />

                  <div className="absolute bottom-2 right-2 flex h-10 w-10 items-center justify-center rounded-full bg-orange-500 text-slate-950 shadow-lg shadow-orange-500/40 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Play className="h-5 w-5 fill-current ml-0.5" />
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-white group-hover:text-orange-400 transition-colors">
                    {pl.name}
                  </h3>
                  <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">{pl.description}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs text-slate-500">
                  <span className="font-mono">{count} Tracks</span>
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => {
                        actions.deletePlaylist(pl.id);
                        notify.info('Playlist deleted');
                      }}
                      className="p-1 text-slate-500 hover:text-rose-400 rounded transition-colors"
                      title="Delete playlist"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Playlist Modal */}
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
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-xs text-white placeholder-slate-600 focus:border-orange-500 outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  placeholder="What vibe is this collection for?"
                  value={newPlaylistDesc}
                  onChange={(e) => setNewPlaylistDesc(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-xs text-white placeholder-slate-600 focus:border-orange-500 outline-none resize-none"
                />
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
                className="rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 px-4 py-2 text-xs font-bold text-slate-950"
              >
                Create Playlist
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Tracks Picker Modal */}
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
                <p className="text-xs text-slate-400">Search and tap to toggle tracks in this playlist</p>
              </div>
              <button
                onClick={() => setShowAddTrackModal(false)}
                className="p-1 text-slate-400 hover:text-white rounded-full"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input
                type="text"
                placeholder="Search by song name or artist..."
                value={trackSearchQuery}
                onChange={(e) => setTrackSearchQuery(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:border-orange-500 outline-none"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 divide-y divide-slate-800/40">
              {addModalTracks.map((tr) => {
                const isAdded = selectedPlaylist.trackIds.includes(tr.id);
                return (
                  <div
                    key={tr.id}
                    className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-950 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={tr.coverArt}
                        alt={tr.title}
                        loading="lazy"
                        decoding="async"
                        className="h-9 w-9 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{tr.title}</p>
                        <p className="text-[11px] text-slate-400 truncate">{tr.artist}</p>
                      </div>
                    </div>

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
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
