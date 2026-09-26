'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { WaveformScrubber } from './WaveformScrubber';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Heart,
  Volume2,
  VolumeX,
  Maximize2,
  Disc,
  X,
  Radio,
  Sparkles,
} from 'lucide-react';

export function CompactMiniDock() {
  const [
    {
      currentTrack: track,
      duration,
      isPlaying,
      volume,
      isMuted,
      isCompactMode,
    },
    actions,
  ] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    duration: s.duration,
    isPlaying: s.isPlaying,
    volume: s.volume,
    isMuted: s.isMuted,
    isCompactMode: s.isCompactMode,
  }));

  const [showVolumeSlider, setShowVolumeSlider] = useState(false);

  if (!isCompactMode || !track) {
    return null;
  }

  const audioFmtBadge = track.format?.toUpperCase() === 'FLAC' || track.format?.toUpperCase() === 'WAV'
    ? 'FLAC 24-bit'
    : track.source === 'youtube'
    ? '256k Stream'
    : `${track.format?.toUpperCase() || 'MP3'} 320k`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-fadeIn">
      {/* Draggable / Centered Floating Hi-Fi Dock */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 15 }}
        transition={{ type: 'spring', damping: 24, stiffness: 300 }}
        className="relative w-full max-w-[420px] rounded-3xl border border-slate-700/80 bg-slate-900/95 p-3.5 shadow-2xl backdrop-blur-2xl overflow-hidden select-none"
        style={{
          boxShadow: '0 20px 50px -10px var(--track-accent-glow, rgba(249, 115, 22, 0.45)), 0 0 0 1px rgba(255,255,255,0.08)',
        }}
      >
        {/* Subtle Accent Glow Ring */}
        <div
          className="pointer-events-none absolute -top-12 -left-12 h-36 w-36 rounded-full opacity-35 blur-2xl transition-all duration-700"
          style={{ backgroundColor: 'var(--track-accent-color, #f97316)' }}
        />

        {/* Top Header Row: Status, Hi-Fi Badge & Window Controls */}
        <div className="relative z-10 flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-1.5">
            <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              Compact Mini-Dock
            </span>
            <span className="rounded-full bg-orange-500/15 border border-orange-500/30 px-1.5 py-0.2 text-[9px] font-mono font-bold text-orange-400">
              {audioFmtBadge}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {/* Expand to Full-Screen Stage */}
            <button
              type="button"
              onClick={() => {
                actions.toggleCompactMode(false);
                actions.toggleFullPlayer(true);
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Expand to Full Stage (F)"
            >
              <Disc className="h-3.5 w-3.5" />
            </button>

            {/* Restore Full 3-Pane Workspace */}
            <button
              type="button"
              onClick={() => actions.toggleCompactMode(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Restore Full Workspace (P)"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>

            {/* Exit Compact Mode */}
            <button
              type="button"
              onClick={() => actions.toggleCompactMode(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
              title="Close Mini-Dock"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Middle Row: Artwork, Song Info & Primary Controls */}
        <div className="relative z-10 flex items-center gap-3">
          {/* Album Cover Art */}
          <div
            onClick={() => actions.togglePlayPause()}
            className="group relative h-13 w-13 shrink-0 overflow-hidden rounded-2xl bg-slate-950 border border-white/10 shadow-lg cursor-pointer"
          >
            <img
              src={track.coverArt}
              alt={track.title}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-white text-white" />
              ) : (
                <Play className="h-5 w-5 fill-white text-white ml-0.5" />
              )}
            </div>
          </div>

          {/* Title & Artist with Marquee */}
          <div className="min-w-0 flex-1">
            <h4 className="truncate text-xs sm:text-sm font-extrabold text-white">
              {track.title}
            </h4>
            <p className="truncate text-[11px] font-medium text-slate-400">
              {track.artist}
            </p>
          </div>

          {/* Quick Favorite */}
          <button
            type="button"
            onClick={() => actions.toggleFavorite(track.id)}
            className="p-1.5 rounded-xl text-slate-400 hover:text-rose-400 transition-colors shrink-0"
            title={track.isFavorite ? 'Remove Favorite' : 'Add to Favorites'}
          >
            <Heart className={`h-4 w-4 ${track.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
          </button>
        </div>

        {/* 48-bar Micro Waveform Scrubber */}
        <div className="relative z-10 my-2">
          <WaveformScrubber
            track={track}
            duration={duration}
            height={20}
            barCount={48}
            interactive={true}
            showTimeTooltip={true}
          />
        </div>

        {/* Bottom Transport Controls Bar */}
        <div className="relative z-10 flex items-center justify-between pt-1">
          {/* Left: Volume Popover */}
          <div className="relative flex items-center">
            <button
              type="button"
              onClick={() => actions.toggleMute()}
              onMouseEnter={() => setShowVolumeSlider(true)}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-rose-400" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>

            {/* Mini Volume Popover Slider */}
            <AnimatePresence>
              {showVolumeSlider && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9, x: -4 }}
                  animate={{ opacity: 1, scale: 1, x: 0 }}
                  exit={{ opacity: 0, scale: 0.9, x: -4 }}
                  onMouseLeave={() => setShowVolumeSlider(false)}
                  className="absolute left-8 bottom-0 z-30 flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/95 px-3 py-1.5 shadow-xl backdrop-blur-md"
                >
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => actions.setVolume(parseFloat(e.target.value))}
                    className="h-1.5 w-20 cursor-pointer accent-orange-500"
                  />
                  <span className="text-[10px] font-mono text-slate-300 w-6">
                    {Math.round((isMuted ? 0 : volume) * 100)}%
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Center: Main Playback Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => actions.prevTrack()}
              className="p-1.5 text-slate-300 hover:text-white transition-colors"
              title="Previous Track"
            >
              <SkipBack className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => actions.togglePlayPause()}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-md shadow-orange-500/30 hover:scale-105 active:scale-95 transition-all"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => actions.nextTrack()}
              className="p-1.5 text-slate-300 hover:text-white transition-colors"
              title="Next Track"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>

          {/* Right: Keyboard Hint & Smart Assistant */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => actions.openSongAssistant(track)}
              className="p-1.5 text-slate-400 hover:text-orange-400 transition-colors"
              title="Song AI Assistant"
            >
              <Sparkles className="h-3.5 w-3.5" />
            </button>
            <span className="hidden sm:inline rounded bg-slate-800/80 px-1.5 py-0.5 text-[9px] font-mono font-bold text-slate-400">
              P
            </span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
