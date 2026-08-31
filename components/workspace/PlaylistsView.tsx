'use client';

import React, { useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Playlist, Track } from '@/types/audio';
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
  Check,
  Search,
  Disc,
} from 'lucide-react';

export function PlaylistsView() {
  const [state, actions] = usePlayerStore();
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAddTrackModal, setShowAddTrackModal] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [trackSearchQuery, setTrackSearchQuery] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);

  const selectedPlaylist = state.playlists.find((p) => p.id === selectedPlaylistId);
  const selectedPlaylistTracks = selectedPlaylist
    ? state.tracks.filter((t) => selectedPlaylist.trackIds.includes(t.id))
    : [];

  const handleCreate = async () => {
    if (!newPlaylistName.trim()) return;
    await actions.createPlaylist(newPlaylistName, newPlaylistDesc);
    setNewPlaylistName('');
    setNewPlaylistDesc('');
    setShowCreateModal(false);
  };

  const handlePlayPlaylist = (playlist: Playlist, shuffle = false) => {
    const tracksToPlay = state.tracks.filter((t) => playlist.trackIds.includes(t.id));
    if (tracksToPlay.length > 0) {
      if (shuffle) {
        const shuffled = [...tracksToPlay].sort(() => Math.random() - 0.5);
        actions.playTrack(shuffled[0], shuffled);
      } else {
        actions.playTrack(tracksToPlay[0], tracksToPlay);
      }
    }
  };

  const handleAddTrackToPlaylist = async (trackId: string) => {
    if (!selectedPlaylist) return;
    if (selectedPlaylist.trackIds.includes(trackId)) return;
    const updatedTrackIds = [...selectedPlaylist.trackIds, trackId];
    await actions.updatePlaylistTracks(selectedPlaylist.id, updatedTrackIds);
  };

  const handleRemoveTrackFromPlaylist = async (trackId: string) => {
    if (!selectedPlaylist) return;
    const updatedTrackIds = selectedPlaylist.trackIds.filter((id) => id !== trackId);
    await actions.updatePlaylistTracks(selectedPlaylist.id, updatedTrackIds);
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
  };

  // AI Smart Vibe Preset Generator
  const handleGenerateAiVibeMix = async (vibeName: string, filterFn: (t: Track) => boolean) => {
    setIsGeneratingAi(true);
    try {
      const matching = state.tracks.filter(filterFn);
      const chosenTracks = matching.length > 0 ? matching : state.tracks.slice(0, 5);
      const playlistName = `AI ${vibeName} Mix`;
      const desc = `Smart AI-curated playlist generated for ${vibeName} mood.`;
      
      const newPl = await actions.createPlaylist(playlistName, desc);
      await actions.updatePlaylistTracks(
        newPl.id,
        chosenTracks.map((t) => t.id)
      );
      setSelectedPlaylistId(newPl.id);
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

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <div className="flex items-center gap-2">
            <ListMusic className="h-5 w-5 text-orange-400" />
            <h2 className="text-base font-bold text-white">Smart & Custom Playlists Studio</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Build custom track orders, export M3U files, generate AI vibe mixes, and manage collections.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2 text-xs font-bold text-slate-950 shadow-md active:scale-95 transition-all"
          >
            <Plus className="h-4 w-4" />
            <span>New Playlist</span>
          </button>
        </div>
      </div>

      {/* AI Smart Vibe Generator Chips */}
      <div className="rounded-2xl border border-orange-500/20 bg-slate-900/40 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-wider text-orange-400 flex items-center gap-1.5">
            <Sparkles className="h-4 w-4" />
            Instant AI Smart Vibe Generator
          </p>
          <span className="text-[11px] text-slate-500">Auto-curate based on audio fingerprints</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            {
              name: 'High Energy Workout',
              filter: (t: Track) => Boolean((t.bpm || 120) >= 125 || (t.energy || 80) >= 80),
            },
            {
              name: 'Chill Lofi Night',
              filter: (t: Track) => Boolean((t.bpm || 120) <= 110 || t.genre?.toLowerCase().includes('lofi')),
            },
            {
              name: 'Bass-Heavy Party',
              filter: (t: Track) => Boolean(t.genre?.toLowerCase().includes('electronic') || t.genre?.toLowerCase().includes('hip')),
            },
            {
              name: 'Favorite Classics',
              filter: (t: Track) => Boolean(t.isFavorite),
            },
          ].map((preset) => (
            <button
              key={preset.name}
              disabled={isGeneratingAi}
              onClick={() => handleGenerateAiVibeMix(preset.name, preset.filter)}
              className="flex items-center gap-1.5 rounded-xl bg-slate-950/80 border border-slate-800 hover:border-orange-500/50 hover:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-all disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-orange-400" />
              <span>{preset.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Split Layout: Playlists Grid OR Selected Playlist Detail View */}
      {selectedPlaylist ? (
        /* Playlist Studio Detail View */
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 space-y-6 animate-fadeIn">
          {/* Top Detail Header */}
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setSelectedPlaylistId(null)}
                className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-400 hover:text-white"
              >
                ← Back to All
              </button>
              <img
                src={selectedPlaylist.coverArt}
                alt={selectedPlaylist.name}
                className="h-20 w-20 rounded-2xl object-cover border border-slate-700 shadow-xl"
              />
              <div>
                <h2 className="text-xl font-black text-white">{selectedPlaylist.name}</h2>
                <p className="text-xs text-slate-400 mt-1">{selectedPlaylist.description}</p>
                <div className="flex items-center gap-3 text-xs text-slate-500 font-mono mt-2">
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
                className="flex items-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-orange-500/20 active:scale-95 transition-all disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play All</span>
              </button>

              <button
                onClick={() => handlePlayPlaylist(selectedPlaylist, true)}
                disabled={selectedPlaylistTracks.length === 0}
                className="flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-white transition-all disabled:opacity-50"
              >
                <Shuffle className="h-4 w-4 text-orange-400" />
                <span>Shuffle</span>
              </button>

              <button
                onClick={() => setShowAddTrackModal(true)}
                className="flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 transition-all"
              >
                <Plus className="h-4 w-4 text-emerald-400" />
                <span>Add Songs</span>
              </button>

              <button
                onClick={handleExportM3u}
                className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 hover:bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-300 transition-all"
              >
                <Download className="h-4 w-4 text-orange-400" />
                <span>Export .M3U</span>
              </button>
            </div>
          </div>

          {/* Playlist Track Table */}
          <div className="space-y-2">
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
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 transition-all group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono font-bold text-slate-500 w-6 text-center">
                      {idx + 1}
                    </span>
                    <img
                      src={tr.coverArt}
                      alt={tr.title}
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
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>

                    <button
                      onClick={() => handleMoveTrackOrder(idx, 'down')}
                      disabled={idx === selectedPlaylistTracks.length - 1}
                      className="p-1 text-slate-500 hover:text-white disabled:opacity-30"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>

                    <button
                      onClick={() => handleRemoveTrackFromPlaylist(tr.id)}
                      className="p-1 text-slate-500 hover:text-rose-400"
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
          {state.playlists.map((pl) => {
            const playlistTracks = state.tracks.filter((t) => pl.trackIds.includes(t.id));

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
                  <span>{playlistTracks.length} Tracks</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      actions.deletePlaylist(pl.id);
                    }}
                    className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">Create New Custom Playlist</h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">Playlist Name</label>
                <input
                  type="text"
                  placeholder="e.g. Late Night Synth Drive"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">Description</label>
                <input
                  type="text"
                  placeholder="e.g. Hand-picked bass heavy synthwave gems"
                  value={newPlaylistDesc}
                  onChange={(e) => setNewPlaylistDesc(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => setShowCreateModal(false)}
                className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={!newPlaylistName.trim()}
                className="rounded-xl bg-orange-500 hover:bg-orange-600 px-5 py-2 text-xs font-bold text-slate-950 disabled:opacity-50"
              >
                Create Playlist
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Songs Picker Modal */}
      {showAddTrackModal && selectedPlaylist && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-lg max-h-[80vh] flex flex-col justify-between rounded-2xl border border-slate-700 bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">Add Songs to {selectedPlaylist.name}</h3>
              <button
                onClick={() => setShowAddTrackModal(false)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                placeholder="Search tracks by title, artist, or album..."
                value={trackSearchQuery}
                onChange={(e) => setTrackSearchQuery(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 pl-9 pr-3 py-2 text-xs text-white focus:border-orange-500 focus:outline-none"
              />
            </div>

            {/* Song Pick List */}
            <div className="flex-1 overflow-y-auto space-y-2 py-2 divide-y divide-slate-800/60 scrollbar-thin">
              {state.tracks
                .filter(
                  (t) =>
                    t.title.toLowerCase().includes(trackSearchQuery.toLowerCase()) ||
                    t.artist.toLowerCase().includes(trackSearchQuery.toLowerCase())
                )
                .map((tr) => {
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
                            : 'bg-orange-500 text-slate-950 hover:bg-orange-600'
                        }`}
                      >
                        {isAdded ? 'Added ✓' : '+ Add'}
                      </button>
                    </div>
                  );
                })}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                onClick={() => setShowAddTrackModal(false)}
                className="rounded-xl bg-orange-500 text-slate-950 px-5 py-2 text-xs font-bold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
