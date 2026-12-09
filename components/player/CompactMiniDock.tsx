'use client';

/*
 * Render the Compact Mini Dock interface in the music playback area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/store/playerStore.ts`, `components/ui/index.ts`.
 */

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { IconButton, Kbd } from '@/components/ui';
import { SeekBar } from './SeekBar';
import { VolumeSlider } from './VolumeSlider';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 animate-fadeIn">
      {/* Draggable / Centered Floating Hi-Fi Dock */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 15 }}
        transition={{ type: 'spring', damping: 24, stiffness: 300 }}
        className="relative w-full max-w-[420px] rounded-3xl border border-slate-700/80 bg-slate-900/98 p-3.5 shadow-2xl overflow-hidden select-none"
        style={{
          boxShadow: '0 20px 50px -10px var(--track-accent-glow, rgba(249, 115, 22, 0.45)), 0 0 0 1px rgba(255,255,255,0.08)',
        }}
      >
        {/* Subtle Accent Radial Glow */}
        <div
          className="pointer-events-none absolute -top-12 -left-12 h-40 w-40 rounded-full opacity-25 transition-opacity duration-500"
          style={{ background: 'radial-gradient(circle, var(--track-accent-color, var(--accent, #f97316)) 0%, transparent 70%)' }}
        />

        {/* Top Header Row: Status, Hi-Fi Badge & Window Controls */}
        <div className="relative z-10 flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-1.5">
            <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-2xs font-mono font-bold uppercase tracking-wider text-slate-400">
              Compact Mini-Dock
            </span>
            <span className="rounded-full bg-orange-500/15 border border-orange-500/30 px-1.5 py-0.2 text-2xs font-mono font-bold text-orange-400">
              {audioFmtBadge}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {/* Expand to Full-Screen Stage */}
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Expand to Full Stage"
              onClick={() => {
                actions.toggleCompactMode(false);
                actions.toggleFullPlayer(true);
              }}
              title="Expand to Full Stage (F)"
            >
              <Disc className="h-3.5 w-3.5" />
            </IconButton>

            {/* Restore Full 3-Pane Workspace */}
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Restore Full Workspace"
              onClick={() => actions.toggleCompactMode(false)}
              title="Restore Full Workspace (P)"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </IconButton>

            {/* Exit Compact Mode */}
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Close Mini-Dock"
              onClick={() => actions.toggleCompactMode(false)}
              title="Close Mini-Dock"
            >
              <X className="h-3.5 w-3.5" />
            </IconButton>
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
          <IconButton
            type="button"
            size="sm"
            variant="ghost"
            aria-label={track.isFavorite ? 'Remove Favorite' : 'Add to Favorites'}
            onClick={() => actions.toggleFavorite(track.id)}
            className="shrink-0"
            title={track.isFavorite ? 'Remove Favorite' : 'Add to Favorites'}
          >
            <Heart className={`h-4 w-4 ${track.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
          </IconButton>
        </div>

        {/* 48-bar Micro Waveform Scrubber */}
        <div className="relative z-10 my-2">
          <SeekBar duration={duration} variant="compact" />
        </div>

        {/* Bottom Transport Controls Bar */}
        <div className="relative z-10 flex items-center justify-between pt-1">
          {/* Left: Volume Popover */}
          <div className="relative flex items-center">
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              onClick={() => actions.toggleMute()}
              onMouseEnter={() => setShowVolumeSlider(true)}
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-rose-400" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </IconButton>

            {/* Mini Volume Popover Slider */}
            <AnimatePresence>
              {showVolumeSlider && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9, x: -4 }}
                  animate={{ opacity: 1, scale: 1, x: 0 }}
                  exit={{ opacity: 0, scale: 0.9, x: -4 }}
                  onMouseLeave={() => setShowVolumeSlider(false)}
                  className="absolute left-8 bottom-0 z-30 flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/98 px-3 py-1.5 shadow-xl"
                >
                  <VolumeSlider size="sm" sliderClassName="w-20" showPercentage />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Center: Main Playback Controls */}
          <div className="flex items-center gap-2">
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Previous Track"
              onClick={() => actions.prevTrack()}
              title="Previous Track"
            >
              <SkipBack className="h-4 w-4" />
            </IconButton>

            <IconButton
              type="button"
              size="sm"
              variant="primary"
              aria-label={isPlaying ? 'Pause' : 'Play'}
              onClick={() => actions.togglePlayPause()}
              className="rounded-full"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </IconButton>

            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Next Track"
              onClick={() => actions.nextTrack()}
              title="Next Track"
            >
              <SkipForward className="h-4 w-4" />
            </IconButton>
          </div>

          {/* Right: Keyboard Hint & Smart Assistant */}
          <div className="flex items-center gap-1.5">
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Song AI Assistant"
              onClick={() => actions.openSongAssistant(track)}
              title="Song AI Assistant"
            >
              <Sparkles className="h-3.5 w-3.5" />
            </IconButton>
            <Kbd className="hidden sm:inline-flex">P</Kbd>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
