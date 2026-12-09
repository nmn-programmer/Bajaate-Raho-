'use client';

/*
 * Render the Mini Player interface in the music playback area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/hooks/useMotionPhysics.ts`, `lib/store/playerStore.ts`.
 */

import React from 'react';
import { motion } from 'motion/react';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';
import { usePlayerStore } from '@/lib/store/playerStore';
import { notify } from '@/lib/toast';
import { MiniPlayerTimeLabels } from './MiniPlayerScrubber';
import { SeekBar } from './SeekBar';
import { VolumeSlider } from './VolumeSlider';
import { ArtworkImage } from '@/components/ui';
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
  PictureInPicture2,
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
      tracks,
      isQueueDrawerOpen,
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
    tracks: s.tracks,
    isQueueDrawerOpen: s.isQueueDrawerOpen,
  }));

  if (!track) return null;

  return (
    <div
      id="mini-audio-player"
      role="region"
      aria-label="Audio playback controls"
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          const raw = e.dataTransfer.getData('application/json');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.trackIds)) {
              const tracksToAdd = tracks.filter((t) => parsed.trackIds.includes(t.id));
              tracksToAdd.forEach((t) => actions.addToQueue(t));
              notify.success(`Added ${tracksToAdd.length} tracks to queue`);
            }
          }
        } catch {
          // ignore
        }
      }}
      className="fixed bottom-[calc(3rem+env(safe-area-inset-bottom,0px))] md:bottom-0 left-0 right-0 z-25 border-t border-slate-800/90 bg-slate-950/98 transition-[bottom,background-color,border-color] duration-200 shadow-[0_-10px_30px_rgba(0,0,0,0.5)]"
      style={{
        boxShadow: '0 -6px 24px var(--track-accent-glow, rgba(249, 115, 22, 0.45))',
      }}
    >
      {/* Precision Progress Seek Bar with Isolated Scrubber Leaf */}
      <SeekBar duration={duration} variant="mini" />

      <div className="mx-auto flex max-w-7xl items-center justify-between px-3 py-2 sm:px-6">
        {/* Left: Track Info & Artwork */}
        <div
          data-context-type="track"
          data-track-id={track.id}
          onClick={() => actions.toggleFullPlayer(true)}
          className="flex flex-1 cursor-pointer items-center gap-2.5 sm:gap-3 min-w-0 max-w-[58%] sm:max-w-[44%] md:max-w-[30%] group"
        >
          <div
            className={`relative h-11 w-11 shrink-0 overflow-hidden border border-slate-800 shadow-md transition-transform duration-300 group-hover:scale-105 ${
              physics.artworkMotionMode === 'vinyl_spin' ? 'rounded-full ring-1 ring-white/10' : 'rounded-xl'
            } ${
              physics.artworkMotionMode === 'vinyl_spin' && !physics.isReducedMotion
                ? `animate-spin-slow ${!isPlaying ? 'animate-spin-paused' : ''}`
                : physics.artworkMotionMode === 'breathing_pulse' && !physics.isReducedMotion
                ? `animate-artwork-breathe ${!isPlaying ? 'animate-spin-paused' : ''}`
                : ''
            }`}
          >
            <ArtworkImage
              src={track.coverArt}
              coverKey={track.coverKey}
              alt={`${track.title} by ${track.artist}`}
              width={44}
              height={44}
              priority
              className="h-full w-full object-cover"
            />
            {physics.artworkMotionMode === 'vinyl_spin' && (
              <span className="absolute inset-0 m-auto h-2.5 w-2.5 rounded-full bg-slate-950 border border-white/30" />
            )}
            <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-colors" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h4 className="truncate text-xs sm:text-sm font-bold text-white group-hover:text-[var(--accent-strong)] transition-colors">
                {track.title}
              </h4>
              {track.tagsDirty && (
                <span
                  title="Tag edits not yet written to the audio file"
                  className="rounded bg-amber-500/20 px-1 text-2xs font-bold text-amber-400"
                >
                  UNSAVED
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
                shuffle ? 'text-[var(--accent-strong)] font-bold' : 'text-slate-400 hover:text-white'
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
              className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--accent-secondary)] text-[var(--accent-contrast)] shadow-lg cursor-pointer"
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
                repeatMode !== 'off' ? 'text-[var(--accent-strong)] font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              {repeatMode === 'one' ? <Repeat1 className="h-4 w-4" aria-hidden="true" /> : <Repeat className="h-4 w-4" aria-hidden="true" />}
            </motion.button>
          </div>

          {/* Time indicator (isolated leaf) */}
          <MiniPlayerTimeLabels duration={duration} />
        </div>

        {/* Right: Extra Controls, Volume & Expand */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Quick Lyrics symmetric toggle */}
          <motion.button
            type="button"
            {...physics.buttonSpring}
            onClick={() => actions.toggleRightPanelTab('lyrics')}
            aria-label="Toggle synced karaoke lyrics"
            aria-pressed={Boolean(isRightPanelOpen && rightPanelTab === 'lyrics') || Boolean(isLyricsOpen)}
            title="Toggle Synced Karaoke Lyrics (L)"
            className={`hidden sm:flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors cursor-pointer ${
              (isRightPanelOpen && rightPanelTab === 'lyrics') || isLyricsOpen
                ? 'bg-[var(--accent-surface)] text-[var(--accent-strong)] border border-[var(--accent-border)] font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Mic2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden md:inline text-xs">Lyrics</span>
          </motion.button>

          {/* Quick Queue symmetric toggle across desktop side panel and mobile sheet */}
          <motion.button
            type="button"
            {...physics.buttonSpring}
            onClick={() => actions.toggleRightPanelTab('queue')}
            aria-label="Toggle up next queue"
            aria-pressed={(isRightPanelOpen && rightPanelTab === 'queue') || isQueueDrawerOpen}
            title="Toggle Up Next Queue (Q)"
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors cursor-pointer ${
              (isRightPanelOpen && rightPanelTab === 'queue') || isQueueDrawerOpen
                ? 'bg-[var(--accent-surface)] text-[var(--accent-strong)] border border-[var(--accent-border)] font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ListMusic className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline text-xs">Queue</span>
          </motion.button>

          {/* Volume Control */}
          <div className="hidden lg:flex items-center gap-2">
            <motion.button
              type="button"
              {...physics.iconButtonSpring}
              onClick={() => actions.toggleMute()}
              aria-label={isMuted || volume === 0 ? 'Unmute volume' : 'Mute volume'}
              aria-pressed={Boolean(isMuted || volume === 0)}
              className="text-slate-400 hover:text-white transition-colors cursor-pointer hit-44 focus-ring rounded-lg"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-rose-400" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </motion.button>
            <VolumeSlider size="sm" sliderClassName="w-20" />
          </div>

          {/* Compact Mini-Dock / PiP Mode Toggle */}
          <motion.button
            type="button"
            id="btn-toggle-compact-dock"
            {...physics.buttonSpring}
            onClick={() => actions.toggleCompactMode(true)}
            aria-label="Enter compact mini-dock player"
            className="hidden sm:flex items-center gap-1 rounded-xl bg-slate-900 border border-slate-800 px-2 py-1.5 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
            title="Compact Mini-Dock Mode (P)"
          >
            <PictureInPicture2 className="h-3.5 w-3.5 text-[var(--accent-strong)]" aria-hidden="true" />
            <span className="hidden xl:inline">Mini-Dock</span>
          </motion.button>

          {/* Mobile Swipe Up / Expand Full Player Button */}
          <motion.button
            type="button"
            id="btn-expand-fullplayer"
            {...physics.buttonSpring}
            onClick={() => actions.toggleFullPlayer(true)}
            aria-label="Expand full screen player"
            className="flex items-center gap-1 rounded-xl bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
            title="Expand Full Screen Player"
          >
            <ChevronUp className="h-4 w-4 md:hidden text-[var(--accent-strong)]" aria-hidden="true" />
            <Maximize2 className="h-3.5 w-3.5 hidden md:block" aria-hidden="true" />
            <span className="hidden sm:inline">Expand</span>
          </motion.button>
        </div>
      </div>
    </div>
  );
}
