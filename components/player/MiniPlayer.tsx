'use client';

import React from 'react';
import { motion } from 'motion/react';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';
import { usePlayerStore, useCurrentTime } from '@/lib/store/playerStore';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Shuffle,
  Repeat,
  Repeat1,
  Maximize2,
  Mic2,
  Heart,
  ChevronUp,
  ListMusic,
} from 'lucide-react';

export function MiniPlayer() {
  const physics = useMotionPhysics();
  const [
    {
      currentTrack: track,
      duration,
      isPlaying,
      shuffle,
      repeatMode,
      volume,
      isMuted,
      isLyricsOpen,
      isRightPanelOpen,
      rightPanelTab,
      dynamicColors,
    },
    actions,
  ] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    duration: s.duration,
    isPlaying: s.isPlaying,
    shuffle: s.shuffle,
    repeatMode: s.repeatMode,
    volume: s.volume,
    isMuted: s.isMuted,
    isLyricsOpen: s.isLyricsOpen,
    isRightPanelOpen: s.isRightPanelOpen,
    rightPanelTab: s.rightPanelTab,
    dynamicColors: s.dynamicColors,
  }));

  const currentTime = useCurrentTime();

  const [isScrubbing, setIsScrubbing] = React.useState(false);
  const [scrubTime, setScrubTime] = React.useState<number | null>(null);

  if (!track) return null;

  const displayTime = scrubTime !== null ? scrubTime : currentTime;
  const progressPercent = duration > 0 ? (displayTime / duration) * 100 : 0;

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    const target = ratio * duration;
    setScrubTime(target);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    const target = ratio * duration;
    setScrubTime(target);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isScrubbing) {
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const ratio = Math.max(0, Math.min(1, clickX / rect.width));
      const target = ratio * duration;
      actions.seekTo(target);
      setIsScrubbing(false);
      setScrubTime(null);
    }
  };

  return (
    <div
      id="mini-audio-player"
      role="region"
      aria-label="Audio playback controls"
      className="fixed bottom-12 md:bottom-0 left-0 right-0 z-25 border-t border-slate-800/90 bg-slate-950/95 backdrop-blur-2xl transition-all shadow-[0_-10px_30px_rgba(0,0,0,0.5)]"
      style={{
        boxShadow: `0 -6px 24px ${dynamicColors.glow}`,
      }}
    >
      {/* Precision Progress Seek Bar with Drag & Touch Scrubbing */}
      <div
        id="player-progress-bar"
        role="slider"
        tabIndex={0}
        aria-label="Seek track position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(displayTime)}
        aria-valuetext={`${formatTime(displayTime)} of ${formatTime(duration)}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            actions.seekTo(Math.min(duration, currentTime + 5));
          } else if (e.key === 'ArrowLeft') {
            actions.seekTo(Math.max(0, currentTime - 5));
          }
        }}
        className="group relative h-2 w-full cursor-pointer bg-slate-800/80 hover:h-3 transition-all select-none touch-none focus:outline-none focus:ring-2 focus:ring-orange-500"
      >
        <div
          className="h-full bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 group-hover:brightness-125 transition-all relative"
          style={{ width: `${progressPercent}%` }}
        >
          <span className="absolute right-0 top-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full bg-white shadow-md transition-opacity" />
        </div>
      </div>

      <div className="mx-auto flex max-w-7xl items-center justify-between px-3 py-2 sm:px-6">
        {/* Left: Track Info & Artwork */}
        <div
          onClick={() => actions.toggleFullPlayer(true)}
          className="flex cursor-pointer items-center gap-3 min-w-0 max-w-[45%] md:max-w-[30%] group"
        >
          <motion.div
            animate={
              physics.artworkMotionMode === 'breathing_pulse' && isPlaying && !physics.isReducedMotion
                ? { scale: [1, 1.05, 1] }
                : physics.artworkMotionMode === 'vinyl_spin' && isPlaying && !physics.isReducedMotion
                ? { rotate: 360 }
                : { scale: 1, rotate: 0 }
            }
            transition={
              physics.artworkMotionMode === 'breathing_pulse'
                ? { repeat: Infinity, duration: 2.4 / physics.speed, ease: 'easeInOut' }
                : physics.artworkMotionMode === 'vinyl_spin'
                ? { repeat: Infinity, duration: 10 / physics.speed, ease: 'linear' }
                : physics.spring
            }
            className={`relative h-11 w-11 shrink-0 overflow-hidden border border-slate-800 shadow-md ${
              physics.artworkMotionMode === 'vinyl_spin' ? 'rounded-full ring-1 ring-white/10' : 'rounded-xl'
            }`}
          >
            <img
              src={track.coverArt}
              alt={`${track.title} by ${track.artist}`}
              width={44}
              height={44}
              loading="eager"
              decoding="async"
              className="h-full w-full object-cover"
            />
            {physics.artworkMotionMode === 'vinyl_spin' && (
              <span className="absolute inset-0 m-auto h-2.5 w-2.5 rounded-full bg-slate-950 border border-white/30" />
            )}
            <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-colors" />
          </motion.div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h4 className="truncate text-xs sm:text-sm font-bold text-white group-hover:text-orange-400 transition-colors">
                {track.title}
              </h4>
              {track.tagsDirty && (
                <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-400">
                  EDITED
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-slate-400">{track.artist}</p>
          </div>

          {/* Quick Favorite on Desktop */}
          <motion.button
            type="button"
            {...physics.iconButtonSpring}
            onClick={(e) => {
              e.stopPropagation();
              actions.toggleFavorite(track.id);
            }}
            aria-label={track.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            aria-pressed={Boolean(track.isFavorite)}
            className="hidden sm:block p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
          >
            <Heart
              className={`h-4 w-4 ${track.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`}
              aria-hidden="true"
            />
          </motion.button>
        </div>

        {/* Center: Main Transport Playback Controls */}
        <div className="flex flex-col items-center gap-1">
          <div className="flex items-center gap-2 sm:gap-4">
            {/* Shuffle */}
            <motion.button
              type="button"
              {...physics.iconButtonSpring}
              onClick={() => actions.toggleShuffle()}
              aria-label="Toggle shuffle queue"
              aria-pressed={Boolean(shuffle)}
              title="Shuffle Queue"
              className={`hidden sm:block p-1.5 transition-colors cursor-pointer ${
                shuffle ? 'text-orange-400 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Shuffle className="h-4 w-4" aria-hidden="true" />
            </motion.button>

            {/* Previous */}
            <motion.button
              type="button"
              {...physics.iconButtonSpring}
              onClick={() => actions.prevTrack()}
              aria-label="Previous track"
              title="Previous Track"
              className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
            >
              <SkipBack className="h-5 w-5" aria-hidden="true" />
            </motion.button>

            {/* Play / Pause Primary Button with Physics Bounce */}
            <motion.button
              type="button"
              id="btn-main-play-pause"
              {...physics.playButtonSpring}
              onClick={() => actions.togglePlayPause()}
              aria-label={isPlaying ? 'Pause playback' : 'Start playback'}
              aria-pressed={isPlaying}
              title={isPlaying ? 'Pause' : 'Play'}
              className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-lg shadow-orange-500/30 cursor-pointer"
            >
              {isPlaying ? <Pause className="h-5 w-5 fill-current" aria-hidden="true" /> : <Play className="h-5 w-5 fill-current ml-0.5" aria-hidden="true" />}
            </motion.button>

            {/* Next */}
            <motion.button
              type="button"
              {...physics.iconButtonSpring}
              onClick={() => actions.nextTrack()}
              aria-label="Next track"
              title="Next Track"
              className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
            >
              <SkipForward className="h-5 w-5" aria-hidden="true" />
            </motion.button>

            {/* Repeat */}
            <motion.button
              type="button"
              {...physics.iconButtonSpring}
              onClick={() => actions.cycleRepeatMode()}
              aria-label={`Cycle repeat mode, current: ${repeatMode}`}
              aria-pressed={repeatMode !== 'off'}
              title={`Repeat: ${repeatMode}`}
              className={`hidden sm:block p-1.5 transition-colors cursor-pointer ${
                repeatMode !== 'off' ? 'text-orange-400 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              {repeatMode === 'one' ? <Repeat1 className="h-4 w-4" aria-hidden="true" /> : <Repeat className="h-4 w-4" aria-hidden="true" />}
            </motion.button>
          </div>

          {/* Time indicator */}
          <div className="hidden md:flex items-center gap-2 text-[10px] font-mono text-slate-400" aria-label="Playback time">
            <span>{formatTime(currentTime)}</span>
            <span aria-hidden="true">/</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        {/* Right: Extra Controls, Volume & Expand */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Quick Lyrics toggle */}
          <motion.button
            type="button"
            {...physics.buttonSpring}
            onClick={() => actions.toggleLyrics()}
            aria-label="Toggle synced karaoke lyrics"
            aria-pressed={Boolean(isLyricsOpen)}
            title="Toggle Synced Karaoke Lyrics"
            className={`hidden md:flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors cursor-pointer ${
              isLyricsOpen
                ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Mic2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="text-[11px]">Lyrics</span>
          </motion.button>

          {/* Quick Queue toggle */}
          <motion.button
            type="button"
            {...physics.buttonSpring}
            onClick={() => actions.setRightPanelTab('queue')}
            aria-label="Toggle up next queue"
            aria-pressed={isRightPanelOpen && rightPanelTab === 'queue'}
            title="Toggle Up Next Queue"
            className={`hidden md:flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors cursor-pointer ${
              isRightPanelOpen && rightPanelTab === 'queue'
                ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ListMusic className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="text-[11px]">Queue</span>
          </motion.button>

          {/* Volume Control */}
          <div className="hidden lg:flex items-center gap-2">
            <motion.button
              type="button"
              {...physics.iconButtonSpring}
              onClick={() => actions.toggleMute()}
              aria-label={isMuted || volume === 0 ? 'Unmute volume' : 'Mute volume'}
              aria-pressed={Boolean(isMuted || volume === 0)}
              className="text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-rose-400" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </motion.button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              aria-label="Volume"
              value={isMuted ? 0 : volume}
              onChange={(e) => actions.setVolume(parseFloat(e.target.value))}
              className="h-1.5 w-20 cursor-pointer accent-orange-500 bg-slate-800 rounded-lg"
            />
          </div>

          {/* Mobile Swipe Up / Expand Full Player Button */}
          <motion.button
            type="button"
            id="btn-expand-fullplayer"
            {...physics.buttonSpring}
            onClick={() => actions.toggleFullPlayer(true)}
            aria-label="Expand full screen player and visualizer"
            className="flex items-center gap-1 rounded-xl bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
            title="Expand Full Screen Player & Visualizer"
          >
            <ChevronUp className="h-4 w-4 md:hidden text-orange-400" aria-hidden="true" />
            <Maximize2 className="h-3.5 w-3.5 hidden md:block" aria-hidden="true" />
            <span className="hidden sm:inline">Expand</span>
          </motion.button>
        </div>
      </div>
    </div>
  );
}
