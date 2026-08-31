'use client';

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { AudioVisualizer } from '@/components/visualizer/AudioVisualizer';
import {
  Heart,
  Download,
  CheckCircle,
  Zap,
  Activity,
  Key,
  HardDrive,
  ListMusic,
  Volume2,
  CornerDownRight,
  X,
  Radio,
  ArrowUp,
  ArrowDown,
  Trash2,
} from 'lucide-react';

export function RightContextPanel() {
  const [
    { currentTrack, cachedOfflineTrackIds, queue, isPlaying, visualizerMode, isLyricsOpen, isEndlessRadioEnabled },
    actions,
  ] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    queue: s.queue,
    isPlaying: s.isPlaying,
    visualizerMode: s.audioSettings.visualizerMode,
    isLyricsOpen: s.isLyricsOpen,
    isEndlessRadioEnabled: s.isEndlessRadioEnabled,
  }));

  const track = currentTrack;

  const panelContent = !track ? (
    <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-500 p-4">
      <ListMusic className="h-10 w-10 mb-2 opacity-30" />
      <p className="text-xs">No active track playing</p>
    </div>
  ) : (
    <>
      {/* Top Track Header & Artwork */}
      <div className="space-y-3.5">
        <div className="relative group overflow-hidden rounded-2xl border border-slate-800/80 shadow-2xl">
          <img
            src={track.coverArt}
            alt={track.title}
            loading="lazy"
            decoding="async"
            className="w-full aspect-square object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent pointer-events-none" />

          {/* Quick Overlay Action Badges */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
            <button
              onClick={() => actions.toggleFavorite(track.id)}
              className={`rounded-full p-2 backdrop-blur-md transition-all ${
                track.isFavorite
                  ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/40'
                  : 'bg-slate-900/80 text-slate-300 hover:text-white'
              }`}
            >
              <Heart className={`h-4 w-4 ${track.isFavorite ? 'fill-current' : ''}`} />
            </button>
            <button
              onClick={() =>
                cachedOfflineTrackIds.includes(track.id)
                  ? actions.removeTrackOffline(track.id)
                  : actions.cacheTrackOffline(track.id)
              }
              title={
                cachedOfflineTrackIds.includes(track.id)
                  ? 'Downloaded for offline play'
                  : 'Cache track in IndexedDB offline vault'
              }
              className={`rounded-full p-2 backdrop-blur-md transition-all ${
                cachedOfflineTrackIds.includes(track.id)
                  ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30 font-bold'
                  : 'bg-slate-900/80 text-slate-300 hover:text-white'
              }`}
            >
              {cachedOfflineTrackIds.includes(track.id) ? (
                <CheckCircle className="h-4 w-4" />
              ) : (
                <Download className="h-4 w-4" />
              )}
            </button>
          </div>

          <div className="absolute bottom-3 left-3 right-3">
            <div className="flex items-center gap-2 mb-1">
              <span className="rounded bg-orange-500/20 border border-orange-500/30 px-1.5 py-0.5 text-[9px] font-bold text-orange-400 uppercase">
                {track.format} {track.bitrate ? `${track.bitrate}k` : 'Hi-Res'}
              </span>
              <span className="text-[10px] text-slate-300 flex items-center gap-1">
                <HardDrive className="h-3 w-3 text-slate-400" />
                {track.source.toUpperCase()}
              </span>
            </div>
            <h2 className="text-base font-black text-white truncate drop-shadow-md">{track.title}</h2>
            <p className="text-xs text-slate-300 truncate">{track.artist}</p>
          </div>
        </div>

        {/* Real-Time Audio Visualizer */}
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/40 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <span>Spectrum Visualizer</span>
            <span className="text-orange-400">{isPlaying ? 'Active Stream' : 'Paused'}</span>
          </div>
          <AudioVisualizer height={48} mode={visualizerMode} />
        </div>

        {/* AI Audio Intelligence Gauges */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-2">
            <div className="flex items-center justify-center gap-1 text-[10px] font-semibold text-slate-400 mb-0.5">
              <Zap className="h-3 w-3 text-orange-400" />
              Energy
            </div>
            <p className="text-sm font-black text-white">{track.energy ? `${Math.round(track.energy * 100)}%` : '85%'}</p>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-2">
            <div className="flex items-center justify-center gap-1 text-[10px] font-semibold text-slate-400 mb-0.5">
              <Activity className="h-3 w-3 text-rose-400" />
              BPM
            </div>
            <p className="text-sm font-black text-white">{track.bpm || 128}</p>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-2">
            <div className="flex items-center justify-center gap-1 text-[10px] font-semibold text-slate-400 mb-0.5">
              <Key className="h-3 w-3 text-pink-400" />
              Key
            </div>
            <p className="text-xs font-black text-white truncate">{track.musicalKey || 'G Min'}</p>
          </div>
        </div>

        {/* Mood Tags */}
        {track.mood && track.mood.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {track.mood.map((m) => (
              <span
                key={m}
                className="rounded-full bg-slate-800/80 border border-slate-700/50 px-2 py-0.5 text-[10px] font-semibold text-slate-300"
              >
                #{m}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Up Next Queue Quick-Preview */}
      <div className="flex-1 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-3 flex flex-col min-h-[200px] space-y-2.5 overflow-hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <ListMusic className="h-4 w-4 text-orange-400" />
            <span>Up Next ({queue.length})</span>
          </div>

          <button
            onClick={() => actions.toggleEndlessRadio()}
            className={`flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-extrabold transition-all ${
              isEndlessRadioEnabled
                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                : 'bg-slate-800 text-slate-400 border border-slate-700'
            }`}
            title="Endless Radio automatically queues acoustically matching tracks when queue ends"
          >
            <Radio className={`h-3 w-3 ${isEndlessRadioEnabled ? 'animate-pulse text-amber-400' : ''}`} />
            <span>{isEndlessRadioEnabled ? 'Endless Radio ON' : 'Endless Radio OFF'}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 scrollbar-thin">
          {queue.slice(0, 15).map((qTrack, idx) => {
            const isPlayingThis = track.id === qTrack.id;
            return (
              <div
                key={`${qTrack.id}-${idx}`}
                onClick={() => actions.playTrack(qTrack)}
                className={`flex items-center gap-2.5 rounded-xl p-2 cursor-pointer transition-all ${
                  isPlayingThis
                    ? 'bg-orange-500/20 border border-orange-500/40'
                    : 'bg-slate-950/40 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-lg">
                  <img
                    src={qTrack.coverArt}
                    alt={qTrack.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                  {isPlayingThis && (
                    <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center text-orange-400">
                      <Volume2 className="h-3.5 w-3.5 animate-pulse" />
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <p className={`text-xs font-bold truncate ${isPlayingThis ? 'text-orange-400' : 'text-slate-200'}`}>
                    {qTrack.title}
                  </p>
                  <p className="text-[10px] text-slate-400 truncate">{qTrack.artist}</p>
                </div>

                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {!isPlayingThis && (
                    <button
                      onClick={() => actions.playNext(qTrack)}
                      className="hover:text-amber-300 p-1 rounded hover:bg-slate-800 text-slate-500 transition-colors"
                      title="Play Next"
                    >
                      <CornerDownRight className="h-3 w-3" />
                    </button>
                  )}
                  <span className="text-[10px] font-mono text-slate-500">
                    {Math.floor(qTrack.duration / 60)}:{(qTrack.duration % 60).toString().padStart(2, '0')}
                  </span>
                  {!isPlayingThis && (
                    <button
                      onClick={() => actions.removeFromQueue(qTrack.id)}
                      className="hover:text-rose-400 p-1 rounded hover:bg-slate-800 text-slate-500 transition-colors"
                      title="Remove from queue"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="w-84 xl:w-92 shrink-0 border-l border-slate-800/80 bg-slate-950/70 p-4 hidden lg:flex flex-col justify-between overflow-y-auto space-y-4">
        {panelContent}
      </aside>

      {/* Mobile / Tablet Accessible Drawer Overlay */}
      {isLyricsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex justify-end lg:hidden animate-fadeIn"
          onClick={() => actions.toggleLyrics(false)}
        >
          <div
            className="w-full max-w-sm h-full bg-slate-950 border-l border-slate-800 p-4 flex flex-col justify-between overflow-y-auto space-y-4 animate-slideLeft shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white">Now Playing Details</h3>
              <button
                onClick={() => actions.toggleLyrics(false)}
                className="p-1.5 rounded-full bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {panelContent}
          </div>
        </div>
      )}
    </>
  );
}
