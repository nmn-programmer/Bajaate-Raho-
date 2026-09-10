'use client';

import React, { useMemo, useState, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import { Play, Shuffle, Heart, Disc, Music, User, ArrowLeft, Clock, Plus, Check, ListMusic, Copy, GripVertical } from 'lucide-react';
import Image from 'next/image';
import { notify } from '@/lib/toast';

interface ArtistDetailViewProps {
  artistName: string;
}

export function ArtistDetailView({ artistName }: ArtistDetailViewProps) {
  const [{ tracks, currentTrack, isPlaying, previousTabForArtist }, actions] = usePlayerStore((s) => ({
    tracks: s.tracks,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    previousTabForArtist: s.previousTabForArtist,
  }));

  const backLabel = previousTabForArtist
    ? `Back to ${previousTabForArtist === 'ai_magic' ? 'AI Magic' : previousTabForArtist.charAt(0).toUpperCase() + previousTabForArtist.slice(1)}`
    : 'Back';

  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const isLongPressTriggeredRef = useRef(false);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);

  const artistTracks = useMemo(() => {
    return tracks.filter((t) => (t.artist || 'Unknown Artist').toLowerCase() === artistName.toLowerCase());
  }, [tracks, artistName]);

  const totalDurationSecs = useMemo(() => {
    return artistTracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  }, [artistTracks]);

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainingSecs = Math.floor(secs % 60);
    return `${mins}:${remainingSecs < 10 ? '0' : ''}${remainingSecs}`;
  };

  const handlePlayAll = (shuffle: boolean = false) => {
    if (artistTracks.length === 0) return;
    const queueList = shuffle ? [...artistTracks].sort(() => Math.random() - 0.5) : artistTracks;
    actions.playTrack(queueList[0], queueList);
    notify.success(shuffle ? `Shuffling ${artistName}` : `Playing ${artistName}`, `${artistTracks.length} tracks loaded.`);
  };

  const toggleSelectTrack = (trackId: string, e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    setSelectedTrackIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  };

  const selectAll = () => {
    if (selectedTrackIds.length === artistTracks.length) {
      setSelectedTrackIds([]);
    } else {
      setSelectedTrackIds(artistTracks.map((t) => t.id));
    }
  };

  const handleTouchStart = (trackId: string) => {
    isLongPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      isLongPressTriggeredRef.current = true;
      setSelectedTrackIds((prev) =>
        prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
      );
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(45);
      }
    }, 500);
  };

  const handleTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const selectedTracksList = useMemo(() => {
    return artistTracks.filter((t) => selectedTrackIds.includes(t.id));
  }, [artistTracks, selectedTrackIds]);

  const handlePlaySelected = (shuffle: boolean = false) => {
    if (selectedTracksList.length === 0) return;
    const list = shuffle ? [...selectedTracksList].sort(() => Math.random() - 0.5) : selectedTracksList;
    actions.playTrack(list[0], list);
    notify.success(shuffle ? `Shuffling ${selectedTracksList.length} tracks` : `Playing ${selectedTracksList.length} tracks`);
  };

  const handleAddSelectedToQueue = () => {
    if (selectedTracksList.length === 0) return;
    actions.addToQueue(selectedTracksList);
    notify.success(`Added ${selectedTracksList.length} tracks to queue`);
  };

  const coverArt = artistTracks[0]?.coverArt || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&auto=format&fit=crop&q=80';

  return (
    <div className="space-y-6 animate-fadeIn pb-16">
      {/* Back Button & Header Bar */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => actions.closeArtist()}
          className="flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 hover:bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:text-white transition-all shadow-md active:scale-95 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{backLabel}</span>
        </button>

        <span className="text-xs font-mono text-slate-400">
          Artist Profile
        </span>
      </div>

      {/* Artist Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900/90 via-slate-950 to-slate-900/80 p-6 sm:p-8 shadow-2xl">
        <div className="absolute inset-0 opacity-15 pointer-events-none bg-cover bg-center blur-2xl" style={{ backgroundImage: `url(${coverArt})` }} />
        
        <div className="relative z-10 flex flex-col md:flex-row items-center md:items-start gap-6">
          <div className="relative h-36 w-36 sm:h-44 sm:w-44 shrink-0 rounded-3xl overflow-hidden shadow-2xl border border-white/10 bg-slate-900">
            <Image
              src={coverArt}
              alt={artistName}
              fill
              referrerPolicy="no-referrer"
              className="object-cover"
            />
          </div>

          <div className="flex-1 text-center md:text-left space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/15 border border-orange-500/30 px-3 py-1 text-[11px] font-bold text-orange-400">
              <User className="h-3.5 w-3.5" />
              <span>Verified Library Artist</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
              {artistName}
            </h1>

            <p className="text-xs sm:text-sm text-slate-400 max-w-xl">
              {artistTracks.length} {artistTracks.length === 1 ? 'track' : 'tracks'} available in your personal Hi-Fi library, totaling {Math.floor(totalDurationSecs / 60)} minutes of studio audio.
            </p>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-2">
              <button
                onClick={() => handlePlayAll(false)}
                disabled={artistTracks.length === 0}
                className="flex items-center gap-2 rounded-2xl bg-orange-500 hover:bg-orange-600 px-6 py-3 text-xs font-bold text-slate-950 shadow-xl shadow-orange-500/25 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play All</span>
              </button>

              <button
                onClick={() => handlePlayAll(true)}
                disabled={artistTracks.length === 0}
                className="flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900/90 hover:bg-slate-800 px-6 py-3 text-xs font-bold text-white shadow-lg active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
              >
                <Shuffle className="h-4 w-4" />
                <span>Shuffle Play</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Selected Tracks Action Toolbar */}
      {selectedTrackIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-500/40 bg-slate-900/95 p-3.5 text-xs shadow-2xl backdrop-blur-md animate-slideDown">
          <div className="flex items-center gap-2.5">
            <span className="font-extrabold text-orange-400">
              {selectedTrackIds.length} / {artistTracks.length} selected
            </span>
            <button
              onClick={selectAll}
              className="text-[11px] font-bold text-slate-400 hover:text-white underline cursor-pointer"
            >
              {selectedTrackIds.length === artistTracks.length ? 'Deselect All' : 'Select All'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handlePlaySelected(false)}
              className="flex items-center gap-1.5 rounded-xl bg-orange-500 text-slate-950 hover:bg-orange-600 px-3.5 py-1.5 font-bold transition-all shadow-md cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Play Selected</span>
            </button>

            <button
              onClick={() => handlePlaySelected(true)}
              className="flex items-center gap-1.5 rounded-xl bg-slate-800 border border-slate-700 hover:bg-slate-700 px-3.5 py-1.5 font-bold text-white transition-all cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span>Shuffle</span>
            </button>

            <button
              onClick={handleAddSelectedToQueue}
              className="flex items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 hover:bg-amber-500/30 px-3.5 py-1.5 font-bold text-amber-300 transition-all cursor-pointer"
            >
              <ListMusic className="h-3.5 w-3.5" />
              <span>Add to Queue</span>
            </button>

            <button
              onClick={() => actions.openAddToPlaylistModal(selectedTrackIds)}
              className="flex items-center gap-1.5 rounded-xl bg-cyan-500/20 border border-cyan-500/40 hover:bg-cyan-500/30 px-3.5 py-1.5 font-bold text-cyan-300 transition-all cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Add to Playlist</span>
            </button>

            <button
              onClick={() => setSelectedTrackIds([])}
              className="rounded-xl bg-slate-800 border border-slate-700 px-3 py-1.5 font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Tracks Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between px-2">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Music className="h-5 w-5 text-orange-400" />
            <span>Discography ({artistTracks.length})</span>
          </h2>

          <button
            onClick={selectAll}
            className="text-xs font-bold text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            {selectedTrackIds.length === artistTracks.length ? 'Deselect All' : 'Select All'}
          </button>
        </div>

        {artistTracks.length === 0 ? (
          <div className="rounded-3xl border border-slate-800 bg-slate-950 p-12 text-center space-y-3">
            <Disc className="h-10 w-10 text-slate-600 mx-auto animate-spin-slow" />
            <p className="text-sm font-bold text-slate-300">No tracks found for this artist</p>
          </div>
        ) : (
          <div className="rounded-3xl border border-slate-800/80 bg-slate-900/40 overflow-hidden shadow-xl backdrop-blur-md">
            <div className="divide-y divide-slate-800/60">
              {artistTracks.map((track, idx) => {
                const isCurrent = currentTrack?.id === track.id;
                const isSelected = selectedTrackIds.includes(track.id);

                return (
                  <div
                    key={track.id}
                    onMouseDown={() => handleTouchStart(track.id)}
                    onMouseUp={handleTouchEnd}
                    onTouchStart={() => handleTouchStart(track.id)}
                    onTouchEnd={handleTouchEnd}
                    onClick={() => {
                      if (isLongPressTriggeredRef.current) return;
                      if (selectedTrackIds.length > 0) {
                        setSelectedTrackIds((prev) =>
                          prev.includes(track.id) ? prev.filter((id) => id !== track.id) : [...prev, track.id]
                        );
                      } else {
                        actions.playTrack(track, artistTracks);
                      }
                    }}
                    className={`group flex items-center gap-3 px-4 py-3.5 transition-colors cursor-pointer ${
                      isCurrent ? 'bg-orange-500/10 border-l-4 border-orange-500' : 'hover:bg-slate-800/50'
                    }`}
                  >
                    {/* Hold & Drag Reorder Handle */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                          navigator.vibrate(15);
                        }
                      }}
                      className="cursor-grab active:cursor-grabbing flex items-center justify-center min-w-[32px] min-h-[32px] text-slate-500 hover:text-orange-400 touch-none shrink-0 transition-colors"
                      title="Hold and drag to reorder"
                    >
                      <GripVertical className="h-4 w-4 pointer-events-none" />
                    </div>

                    <button
                      onClick={(e) => toggleSelectTrack(track.id, e)}
                      className={`h-5 w-5 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                        isSelected ? 'bg-orange-500 border-orange-500 text-slate-950' : 'border-slate-700 bg-slate-900 hover:border-slate-500'
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                    </button>

                    <div className="relative h-12 w-12 shrink-0 rounded-xl overflow-hidden bg-slate-900 border border-white/10 shadow-sm">
                      <Image
                        src={track.coverArt || coverArt}
                        alt={track.title}
                        fill
                        referrerPolicy="no-referrer"
                        className="object-cover group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <Play className="h-5 w-5 text-white fill-current" />
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-bold truncate ${isCurrent ? 'text-orange-400' : 'text-white'}`}>
                        {track.title}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {track.album || artistName} {track.genre ? `• ${track.genre}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          actions.toggleFavorite(track.id);
                        }}
                        className={`p-2 rounded-xl transition-colors cursor-pointer ${
                          track.isFavorite ? 'text-rose-500 bg-rose-500/10' : 'text-slate-500 hover:text-white'
                        }`}
                      >
                        <Heart className={`h-4 w-4 ${track.isFavorite ? 'fill-current' : ''}`} />
                      </button>

                      <span className="text-xs font-mono text-slate-400 w-12 text-right">
                        {formatDuration(track.duration || 180)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
