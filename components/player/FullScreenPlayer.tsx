'use client';

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence, Reorder } from 'motion/react';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';
import { usePlayerStore, useCurrentTime } from '@/lib/store/playerStore';
import { notify } from '@/lib/toast';
import { Dialog } from '@/components/ui/Dialog';
import { AudioVisualizer } from '@/components/visualizer/AudioVisualizer';
import { SyncedLyricsPanel } from '@/components/lyrics/SyncedLyricsPanel';
import { EqualizerView } from '@/components/workspace/EqualizerView';
import { downloadTrackWithCoverArt } from '@/lib/audio/tagParser';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ChevronDown,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  Sparkles,
  Sliders,
  Mic2,
  Download,
  CheckCircle,
  Activity,
  Zap,
  Moon,
  Gauge,
  X,
  ListMusic,
  Trash2,
  GripVertical,
  ArrowUp,
  ArrowDown,
  CornerDownRight,
  AlertTriangle,
  RefreshCw,
  Plus,
  FolderPlus,
  Volume2,
  VolumeX,
  Check,
  MoreVertical,
  Clock,
  Disc,
  Radio,
  Share2,
  Info,
  Maximize2,
  Music2,
  Flame,
  AudioWaveform,
  Menu,
} from 'lucide-react';

export function FullScreenPlayer() {
  const [isFullPlayerOpen] = usePlayerStore((s) => s.isFullPlayerOpen);
  return (
    <AnimatePresence>
      {isFullPlayerOpen && <FullScreenPlayerModal key="fullscreen-player-modal" />}
    </AnimatePresence>
  );
}

function FullScreenPlayerModal() {
  const [
    {
      currentTrack: track,
      cachedOfflineTrackIds,
      duration,
      queue,
      dynamicColors,
      isPlaying,
      audioSettings,
      playbackError,
      shuffle,
      repeatMode,
      isAiProcessing,
      tracks,
      playlists,
      volume,
      isMuted,
      customization,
      isBackgroundMode,
    },
    actions,
  ] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    duration: s.duration,
    queue: s.queue,
    dynamicColors: s.dynamicColors,
    isPlaying: s.isPlaying,
    audioSettings: s.audioSettings,
    playbackError: s.playbackError,
    shuffle: s.shuffle,
    repeatMode: s.repeatMode,
    isAiProcessing: s.isAiProcessing,
    tracks: s.tracks,
    playlists: s.playlists,
    volume: s.volume,
    isMuted: s.isMuted,
    customization: s.customization,
    isBackgroundMode: s.isBackgroundMode,
  }));

  const physics = useMotionPhysics();
  const currentTime = useCurrentTime();

  // Master Stage Mode: 'art' (Artwork & Specs) | 'visualizer' (Full Screen Spectrum) | 'lyrics' (Karaoke Synced Lyrics)
  const [stageMode, setStageMode] = useState<'art' | 'visualizer' | 'lyrics'>('art');

  // Sheets and Drawer Controls
  const [showUtilityDropdown, setShowUtilityDropdown] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [draggedQueueIdx, setDraggedQueueIdx] = useState<number | null>(null);
  const [dragOverQueueIdx, setDragOverQueueIdx] = useState<number | null>(null);
  const [showEqModal, setShowEqModal] = useState(false);
  const [showPlaylistModal, setShowPlaylistModal] = useState(false);
  const [showSpecModal, setShowSpecModal] = useState(false);
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);

  // Download & Playlist state
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [playlistSearchQuery, setPlaylistSearchQuery] = useState('');

  // Scrubbing & Hover Preview State
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverXRatio, setHoverXRatio] = useState<number>(0);
  const scrubBarRef = useRef<HTMLDivElement>(null);

  // Gesture Double-Tap Detection
  const lastTapRef = useRef<number>(0);

  // Recent Playlist Helper
  const [recentPlaylist, setRecentPlaylist] = useState<{ id: string; name: string } | null>(() => {
    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('bajaate_recent_playlist');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (new Date().getTime() - parsed.timestamp < 5 * 60 * 1000) {
            return { id: parsed.id, name: parsed.name };
          }
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  // Lock Body Scroll when full-screen modal is open
  useEffect(() => {
    const originalStyle = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalStyle;
    };
  }, []);

  // Keyboard Navigation Shortcuts for Stage
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing inside input
      const target = e.target as HTMLElement;
      if (target && (['INPUT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable)) return;

      if (e.key === 'Escape') {
        if (showMobileMenu) setShowMobileMenu(false);
        else if (showQueueDrawer) setShowQueueDrawer(false);
        else if (showEqModal) setShowEqModal(false);
        else if (showPlaylistModal) setShowPlaylistModal(false);
        else if (showUtilityDropdown) setShowUtilityDropdown(false);
        else if (showSpecModal) setShowSpecModal(false);
        else actions.toggleFullPlayer(false);
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        if (document.activeElement && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        actions.togglePlayPause();
      } else if (e.key === 'ArrowRight') {
        actions.nextTrack();
      } else if (e.key === 'ArrowLeft') {
        actions.prevTrack();
      } else if (e.key === 'l' || e.key === 'L') {
        setStageMode((prev) => (prev === 'lyrics' ? 'art' : 'lyrics'));
      } else if (e.key === 'v' || e.key === 'V') {
        setStageMode((prev) => (prev === 'visualizer' ? 'art' : 'visualizer'));
      } else if (e.key === 'q' || e.key === 'Q') {
        setShowQueueDrawer((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [showQueueDrawer, showEqModal, showPlaylistModal, showUtilityDropdown, showSpecModal, showMobileMenu, actions]);

  // Audio Format & Quality Calculation
  const audioFormatInfo = useMemo(() => {
    if (!track) return { label: 'MP3 320kbps', color: 'text-amber-400 bg-amber-500/15 border-amber-500/30' };
    const fmt = track.format?.toUpperCase() || 'MP3';
    if (fmt === 'FLAC' || fmt === 'WAV') {
      return { label: `${fmt} 24-bit • Hi-Res`, color: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/30' };
    }
    if (track.source === 'youtube') {
      return { label: 'YouTube Audio • 256k', color: 'text-red-400 bg-red-500/15 border-red-500/30' };
    }
    return { label: `${fmt} • 320 kbps Studio`, color: 'text-orange-400 bg-orange-500/15 border-orange-500/30' };
  }, [track]);

  // Scrubbing & Seeking Mechanics
  const activeDisplayTime = isScrubbing && scrubTime !== null ? scrubTime : currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (activeDisplayTime / duration) * 100)) : 0;

  const handleScrubMove = (clientX: number) => {
    if (!scrubBarRef.current || duration <= 0) return;
    const rect = scrubBarRef.current.getBoundingClientRect();
    const clickX = clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    const targetSec = ratio * duration;
    setScrubTime(targetSec);
    setHoverTime(targetSec);
    setHoverXRatio(ratio);
  };

  const handleScrubStart = (e: React.MouseEvent | React.TouchEvent) => {
    setIsScrubbing(true);
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    handleScrubMove(clientX);

    const handleMove = (ev: MouseEvent | TouchEvent) => {
      const cx = 'touches' in ev ? ev.touches[0].clientX : (ev as MouseEvent).clientX;
      handleScrubMove(cx);
    };

    const handleEnd = () => {
      setIsScrubbing((wasScrubbing) => {
        if (wasScrubbing && scrubTime !== null) {
          actions.seekTo(scrubTime);
        }
        return false;
      });
      setScrubTime(null);
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleEnd);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleEnd);
    window.addEventListener('touchmove', handleMove);
    window.addEventListener('touchend', handleEnd);
  };

  const handleBarMouseMove = (e: React.MouseEvent) => {
    if (!scrubBarRef.current || duration <= 0) return;
    const rect = scrubBarRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    setHoverTime(ratio * duration);
    setHoverXRatio(ratio);
  };

  // Download Handler
  const handleDownload = async () => {
    if (!track || isDownloading) return;
    setIsDownloading(true);
    try {
      await downloadTrackWithCoverArt(track);
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 3000);
    } catch (err) {
      console.error('Download error:', err);
    } finally {
      setIsDownloading(false);
    }
  };

  // Playlist Add Handler
  const handleAddToPlaylist = useCallback((playlistId: string) => {
    if (!track) return;
    actions.addTrackToPlaylist(playlistId, track.id);
    const pl = playlists.find((p) => p.id === playlistId);
    if (pl) {
      try {
        localStorage.setItem(
          'bajaate_recent_playlist',
          JSON.stringify({ id: pl.id, name: pl.name, timestamp: Date.now() })
        );
        setRecentPlaylist({ id: pl.id, name: pl.name });
      } catch (e) {
        // ignore
      }
    }
  }, [track, actions, playlists]);

  const handleCreateAndAddPlaylist = useCallback(() => {
    if (!newPlaylistName.trim() || !track) return;
    const newId = `pl_${Date.now()}`;
    actions.createPlaylist(newPlaylistName.trim(), `Created from stage • ${track.title}`);
    setTimeout(() => {
      actions.addTrackToPlaylist(newId, track.id);
      try {
        localStorage.setItem(
          'bajaate_recent_playlist',
          JSON.stringify({ id: newId, name: newPlaylistName.trim(), timestamp: Date.now() })
        );
        setRecentPlaylist({ id: newId, name: newPlaylistName.trim() });
      } catch (e) {
        // ignore
      }
      setNewPlaylistName('');
    }, 100);
  }, [newPlaylistName, track, actions]);

  // Double-tap Gesture on Artwork to toggle visualizer
  const handleArtworkTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 350) {
      setStageMode((prev) => (prev === 'visualizer' ? 'art' : 'visualizer'));
    }
    lastTapRef.current = now;
  };

  // Drag and drop sensors for Queue Drawer
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } })
  );

  if (!track) return null;

  // OLED MINIMAL & EXTREME BATTERY SAVER MODE VIEW
  if (isBackgroundMode) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Background mode minimal player"
        className="fixed inset-0 z-50 flex flex-col justify-between p-6 sm:p-12 select-none text-white font-sans"
        style={{ backgroundColor: '#000000' }}
      >
        {/* Top Header: Status & Exit Button */}
        <header className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-3 w-3 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400">
                  Background Mode Active
                </span>
                <span className="text-[10px] rounded px-1.5 py-0.5 bg-white/10 text-white/70 font-mono">
                  OLED Pure Black
                </span>
              </div>
              <p className="text-[10px] text-white/40">
                Visualizers suspended • Throttled to 1Hz • Zero GPU shaders
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => actions.toggleBackgroundMode(false)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-white/20 bg-white/5 hover:bg-white/10 text-xs font-bold text-white transition-colors cursor-pointer"
            >
              <Maximize2 className="h-4 w-4 text-emerald-400" />
              <span>Exit Background Mode</span>
            </button>
            <button
              type="button"
              onClick={() => {
                actions.toggleBackgroundMode(false);
                actions.toggleFullPlayer(false);
              }}
              className="p-2 rounded-xl border border-white/10 text-white/60 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
              title="Close Fullscreen Player"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Center: Minimalist Typography & Track Presentation */}
        <div className="my-auto flex flex-col items-center text-center max-w-xl mx-auto space-y-4 px-4 w-full">
          <div className="flex items-center justify-center h-16 w-16 rounded-full border border-white/20 bg-white/5 mb-2">
            <Moon className="h-8 w-8 text-emerald-400" />
          </div>
          
          <div className="space-y-1.5 w-full">
            <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-white truncate">
              {track.title}
            </h2>
            <p className="text-sm sm:text-base font-medium text-white/60 truncate">
              {track.artist}
              {track.album && <span className="text-white/30"> • {track.album}</span>}
            </p>
          </div>

          {/* Minimal Seek Trackbar */}
          <div className="w-full space-y-2 pt-6">
            <div
              ref={scrubBarRef}
              onMouseDown={handleScrubStart}
              onTouchStart={handleScrubStart}
              className="relative h-1.5 w-full cursor-pointer rounded-full bg-white/15 overflow-hidden"
            >
              <div
                className="h-full bg-emerald-400"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-xs font-mono text-white/40">
              <span>{formatTime(activeDisplayTime)}</span>
              <span>-{formatTime(Math.max(0, duration - activeDisplayTime))}</span>
            </div>
          </div>

          {/* Minimal Transport Controls */}
          <div className="flex items-center justify-center gap-6 pt-4">
            <button
              type="button"
              onClick={() => actions.toggleShuffle()}
              className={`p-2 transition-colors cursor-pointer ${
                shuffle ? 'text-emerald-400' : 'text-white/30 hover:text-white'
              }`}
              title="Shuffle"
            >
              <Shuffle className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => actions.prevTrack()}
              className="p-3 text-white/80 hover:text-white transition-colors cursor-pointer active:scale-95"
              title="Previous Track"
            >
              <SkipBack className="h-7 w-7" />
            </button>

            <button
              type="button"
              onClick={() => actions.togglePlayPause()}
              className="flex h-16 w-16 items-center justify-center rounded-full border border-emerald-400 bg-emerald-500 text-black shadow-none hover:bg-emerald-400 transition-transform active:scale-95 cursor-pointer"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="h-7 w-7 fill-black" />
              ) : (
                <Play className="h-7 w-7 fill-black ml-1" />
              )}
            </button>

            <button
              type="button"
              onClick={() => actions.nextTrack()}
              className="p-3 text-white/80 hover:text-white transition-colors cursor-pointer active:scale-95"
              title="Next Track"
            >
              <SkipForward className="h-7 w-7" />
            </button>

            <button
              type="button"
              onClick={() => actions.cycleRepeat()}
              className={`p-2 transition-colors cursor-pointer ${
                repeatMode !== 'off' ? 'text-emerald-400' : 'text-white/30 hover:text-white'
              }`}
              title="Repeat"
            >
              {repeatMode === 'one' ? <Repeat1 className="h-5 w-5" /> : <Repeat className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Bottom Status Bar */}
        <footer className="border-t border-white/10 pt-4 flex flex-wrap items-center justify-between text-xs font-mono text-white/40 gap-2">
          <span>OLED DISPLAY PROTOCOL • BATTERY CONSERVATION LEVEL: MAX</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => actions.toggleMute()}
              className="flex items-center gap-1 hover:text-white transition-colors"
            >
              {isMuted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span>{isMuted ? 'Muted' : `${Math.round(volume * 100)}%`}</span>
            </button>
            <span>{audioFormatInfo.label}</span>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Full-screen audio player"
      {...physics.modalPhysics}
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden select-none bg-slate-950 text-slate-100 font-sans"
    >
      {/* 1. DYNAMIC ATMOSPHERIC MESH CANOPY BACKDROP */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        {/* Primary Radial Glow */}
        <div
          className="absolute -top-32 left-1/2 -translate-x-1/2 w-[120vw] h-[120vw] max-w-[1200px] max-h-[1200px] rounded-full blur-[140px] opacity-45 transition-all duration-1000 ease-out"
          style={{
            background: dynamicColors.bgGradient || `radial-gradient(circle, ${dynamicColors.primary} 0%, rgba(15,23,42,0.95) 75%)`,
          }}
        />
        {/* Secondary Flare Accent */}
        <div
          className="absolute bottom-0 right-0 w-[80vw] h-[80vw] max-w-[800px] max-h-[800px] rounded-full blur-[160px] opacity-30 transition-all duration-1000 ease-out"
          style={{
            backgroundColor: dynamicColors.secondary || '#f43f5e',
          }}
        />
        {/* Deep Dark Frosted Overlay to guarantee contrast in ANY theme mode */}
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/70 via-slate-950/85 to-slate-950/98 backdrop-blur-2xl" />
      </div>

      {/* 2. MASTER STAGE HEADER BAR */}
      <header className="relative z-20 flex items-center justify-between px-3 sm:px-8 py-3.5 border-b border-slate-800/60 bg-slate-950/40 backdrop-blur-md">
        {/* Top Left: Minimize Button */}
        <motion.button
          type="button"
          {...physics.buttonSpring}
          onClick={() => actions.toggleFullPlayer(false)}
          className="flex items-center gap-2 rounded-full border border-slate-700/60 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white hover:bg-slate-800 hover:border-slate-500 transition-colors shadow-md group shrink-0 cursor-pointer"
          title="Minimize Stage (Esc)"
        >
          <ChevronDown className="h-4 w-4 text-orange-400 group-hover:translate-y-0.5 transition-transform" />
          <span className="hidden sm:inline">Minimize</span>
        </motion.button>

        {/* Small Screen Center Track Info Marquee */}
        <div className="flex md:hidden flex-col items-center justify-center text-center max-w-[180px] sm:max-w-[260px] truncate px-2">
          <span className="text-xs font-bold text-white truncate w-full">{track?.title || 'No Track Loaded'}</span>
          <span className="text-[10px] text-slate-400 truncate w-full">{track?.artist || 'Unknown Artist'}</span>
        </div>

        {/* Desktop View Mode Selector Pills with Physics Sliding Pill */}
        <div className="hidden md:flex items-center gap-1 rounded-full border border-slate-800/80 bg-slate-900/90 p-1 shadow-sm relative">
          {[
            { id: 'art' as const, label: 'Art & Specs', icon: Disc },
            { id: 'visualizer' as const, label: 'Visualizer', icon: AudioWaveform },
            { id: 'lyrics' as const, label: 'Karaoke', icon: Mic2 },
          ].map((mode) => {
            const Icon = mode.icon;
            const isActive = stageMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setStageMode(mode.id)}
                className={`relative flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer select-none ${
                  isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="fullscreen-stage-pill"
                    transition={physics.tabIndicatorTransition}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-orange-500 to-rose-500 shadow-md"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" />
                  <span>{mode.label}</span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Mobile Hamburger Button (md:hidden) */}
        <div className="flex md:hidden items-center gap-2">
          <button
            onClick={() => setShowMobileMenu((prev) => !prev)}
            className={`flex h-9 w-9 items-center justify-center rounded-full border shadow-md transition-all active:scale-95 ${
              showMobileMenu
                ? 'border-orange-500 bg-orange-500/20 text-orange-400'
                : 'border-slate-700/60 bg-slate-900/90 text-slate-200 hover:bg-slate-800'
            }`}
            title="Open Mobile Controls Hamburger"
          >
            {showMobileMenu ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {/* Desktop Utility Header Controls (Hidden on Mobile) */}
        <div className="hidden md:flex relative items-center gap-2">
          {/* Audio Spec Info Pill */}
          <button
            onClick={() => setShowSpecModal(true)}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold shadow-sm transition-all hover:scale-105 ${audioFormatInfo.color}`}
            title="Inspect Audio Engineering Specs"
          >
            <Info className="h-3 w-3" />
            <span>{audioFormatInfo.label}</span>
          </button>

          {/* Run in Background (OLED Minimal & Extreme Battery Saver) */}
          <button
            onClick={() => actions.toggleBackgroundMode(true)}
            className="flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/60 transition-all shadow-md active:scale-95 cursor-pointer"
            title="Run in Background (OLED Minimal & Extreme Battery Saver)"
          >
            <Moon className="h-3.5 w-3.5" />
            <span>Background</span>
          </button>

          {/* Smart Song Assistant */}
          <button
            onClick={() => actions.openSongAssistant(track)}
            className="flex items-center gap-1.5 rounded-full border border-orange-500/40 bg-orange-500/10 px-3 py-1.5 text-xs font-bold text-orange-400 hover:bg-orange-500/20 hover:border-orange-500/60 transition-all shadow-md active:scale-95"
            title="Open Smart Song Assistant (Diff & Karaoke Preview)"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Smart Assistant</span>
          </button>

          {/* Queue Drawer Button */}
          <button
            onClick={() => setShowQueueDrawer((prev) => !prev)}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all shadow-md active:scale-95 ${
              showQueueDrawer
                ? 'border-orange-500 bg-orange-500/20 text-orange-400 shadow-orange-500/10'
                : 'border-slate-700/60 bg-slate-900/80 text-slate-300 hover:text-white hover:border-slate-600'
            }`}
            title="Toggle Queue Drawer (Q)"
          >
            <ListMusic className="h-4 w-4" />
            <span>Queue</span>
            <span className="rounded-full bg-slate-800 px-1.5 py-0.2 text-[10px] font-mono text-orange-400">
              {queue.length}
            </span>
          </button>

          {/* Hamburger Utility Dropdown Toggle */}
          <div className="relative">
            <button
              onClick={() => setShowUtilityDropdown((prev) => !prev)}
              className={`flex h-8 w-8 items-center justify-center rounded-full border transition-all active:scale-95 ${
                showUtilityDropdown
                  ? 'border-orange-500 bg-orange-500/20 text-orange-400'
                  : 'border-slate-700/60 bg-slate-900/80 text-slate-300 hover:text-white hover:border-slate-500'
              }`}
              title="Utility Menu"
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            {/* Utility Dropdown Panel */}
            <AnimatePresence>
              {showUtilityDropdown && (
                <motion.div
                  initial={{ opacity: 0, y: -10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-11 z-50 w-64 rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3 text-xs shadow-2xl backdrop-blur-2xl space-y-2 text-slate-200"
                >
                  <div className="px-2 py-1 border-b border-slate-800/80 flex items-center justify-between">
                    <span className="font-bold uppercase tracking-wider text-[10px] text-slate-400">
                      Studio Utilities
                    </span>
                    <button
                      onClick={() => setShowUtilityDropdown(false)}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Run in Background Action */}
                  <button
                    onClick={() => {
                      actions.toggleBackgroundMode(true);
                      setShowUtilityDropdown(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-emerald-300 hover:bg-emerald-500/20 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <Moon className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Run in Background</span>
                    </div>
                    <span className="text-[10px] uppercase font-mono text-emerald-400 font-bold">
                      OLED Saver
                    </span>
                  </button>

                  {/* Sleep Timer Options */}
                  <div className="space-y-1">
                    <span className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                      <Clock className="h-3 w-3 text-orange-400" /> Sleep Timer
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {[null, 15, 30, 60].map((mins) => (
                        <button
                          key={mins ?? 'off'}
                          onClick={() => {
                            actions.setAudioSettings({
                              sleepTimerDuration: mins,
                              sleepTimerEndAt: mins ? Date.now() + mins * 60 * 1000 : null,
                            });
                          }}
                          className={`rounded-lg py-1 text-[10px] font-bold transition-all ${
                            audioSettings.sleepTimerDuration === mins
                              ? 'bg-orange-500 text-slate-950 font-extrabold'
                              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {mins ? `${mins}m` : 'Off'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Playback Pitch Speed Options */}
                  <div className="space-y-1 pt-1 border-t border-slate-800/80">
                    <span className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                      <Gauge className="h-3 w-3 text-purple-400" /> Pitch Speed
                    </span>
                    <div className="grid grid-cols-5 gap-1">
                      {[0.5, 0.8, 1.0, 1.25, 1.5].map((spd) => (
                        <button
                          key={spd}
                          onClick={() => actions.setPlaybackSpeed(spd)}
                          className={`rounded-lg py-1 text-[10px] font-bold transition-all ${
                            audioSettings.playbackSpeed === spd
                              ? 'bg-purple-500 text-white font-extrabold'
                              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Smart Identifier Action */}
                  <button
                    onClick={() => {
                      actions.openSongAssistant(track);
                      setShowUtilityDropdown(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl bg-orange-500/10 border border-orange-500/30 px-3 py-2 text-orange-300 hover:bg-orange-500/20 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-orange-400" />
                      <span>Smart Identifier...</span>
                    </div>
                    <span className="text-[10px] uppercase font-mono text-orange-400 font-bold">
                      Diff & Preview
                    </span>
                  </button>

                  {/* Add to Playlist Action */}
                  <button
                    onClick={() => {
                      actions.openAddToPlaylistModal(track);
                      setShowUtilityDropdown(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl bg-slate-800/80 px-3 py-2 text-slate-200 hover:bg-slate-700 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <FolderPlus className="h-3.5 w-3.5 text-orange-400" />
                      <span>Add to Playlist...</span>
                    </div>
                    <span className="text-[10px] uppercase font-mono text-slate-400">
                      Unified
                    </span>
                  </button>

                  {/* Equalizer Quick Launcher */}
                  <button
                    onClick={() => {
                      setShowEqModal(true);
                      setShowUtilityDropdown(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl bg-slate-800/80 px-3 py-2 text-slate-200 hover:bg-slate-700 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <Sliders className="h-3.5 w-3.5 text-orange-400" />
                      <span>10-Band Equalizer</span>
                    </div>
                    <span className="text-[10px] uppercase font-mono text-orange-400 font-bold">
                      {audioSettings.equalizerPreset}
                    </span>
                  </button>

                  {/* Download ID3 MP3 */}
                  <button
                    onClick={() => {
                      handleDownload();
                      setShowUtilityDropdown(false);
                    }}
                    disabled={isDownloading}
                    className="flex w-full items-center justify-between rounded-xl bg-slate-800/80 px-3 py-2 text-slate-200 hover:bg-slate-700 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <Download className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Export ID3 Tagged Audio</span>
                    </div>
                    {isDownloading ? (
                      <RefreshCw className="h-3.5 w-3.5 text-cyan-400 animate-spin" />
                    ) : (
                      <span className="text-[10px] uppercase font-mono text-slate-400">MP3</span>
                    )}
                  </button>

                  {/* Inspect Audio Spec Sheet */}
                  <button
                    onClick={() => {
                      setShowSpecModal(true);
                      setShowUtilityDropdown(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl bg-slate-800/80 px-3 py-2 text-slate-200 hover:bg-slate-700 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <Info className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Audio Spec Inspector</span>
                    </div>
                    <span className="text-[10px] text-slate-400">{track.format || 'MP3'}</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Mobile Hamburger Drawer Sheet (Small Screen Viewport Controls) */}
      <AnimatePresence>
        {showMobileMenu && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-30 md:hidden border-b border-slate-800/80 bg-slate-950/95 backdrop-blur-2xl overflow-hidden shadow-2xl px-4 py-4 space-y-3.5 text-slate-200 shrink-0"
          >
            {/* Header / Dismiss */}
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
              <span className="text-xs font-black uppercase tracking-wider text-orange-400 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" /> Stage Controls
              </span>
              <button
                onClick={() => setShowMobileMenu(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg bg-slate-900 border border-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Stage View Selector Tabs */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">View Mode</span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => { setStageMode('art'); setShowMobileMenu(false); }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition-all border ${
                    stageMode === 'art'
                      ? 'border-orange-500 bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-lg shadow-orange-500/20'
                      : 'border-slate-800 bg-slate-900/90 text-slate-300'
                  }`}
                >
                  <Disc className="h-3.5 w-3.5" /> Art
                </button>
                <button
                  onClick={() => { setStageMode('visualizer'); setShowMobileMenu(false); }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition-all border ${
                    stageMode === 'visualizer'
                      ? 'border-orange-500 bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-lg shadow-orange-500/20'
                      : 'border-slate-800 bg-slate-900/90 text-slate-300'
                  }`}
                >
                  <AudioWaveform className="h-3.5 w-3.5" /> Spectrum
                </button>
                <button
                  onClick={() => { setStageMode('lyrics'); setShowMobileMenu(false); }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition-all border ${
                    stageMode === 'lyrics'
                      ? 'border-orange-500 bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-lg shadow-orange-500/20'
                      : 'border-slate-800 bg-slate-900/90 text-slate-300'
                  }`}
                >
                  <Mic2 className="h-3.5 w-3.5" /> Karaoke
                </button>
              </div>
            </div>

            {/* Quick Actions Row */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => { setShowQueueDrawer(true); setShowMobileMenu(false); }}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2.5 text-xs font-bold text-slate-200"
              >
                <span className="flex items-center gap-2">
                  <ListMusic className="h-4 w-4 text-orange-400" /> Queue
                </span>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-orange-400">
                  {queue.length}
                </span>
              </button>

              <button
                onClick={() => { setShowEqModal(true); setShowMobileMenu(false); }}
                className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2.5 text-xs font-bold text-slate-200"
              >
                <Sliders className="h-4 w-4 text-purple-400" /> 10-Band EQ
              </button>

              {/* Mobile Smart Assistant Button */}
              <button
                onClick={() => {
                  actions.openSongAssistant(track);
                  setShowMobileMenu(false);
                }}
                className="flex items-center justify-between col-span-2 rounded-xl border border-orange-500/40 bg-orange-500/10 px-3 py-2.5 text-xs font-bold text-orange-300 hover:bg-orange-500/20"
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-orange-400" /> ✨ Smart Song Assistant
                </span>
                <span className="text-[10px] font-mono text-orange-400">DIFF & PREVIEW</span>
              </button>

              {/* Mobile Run in Background Action */}
              <button
                onClick={() => {
                  actions.toggleBackgroundMode(true);
                  setShowMobileMenu(false);
                }}
                className="flex items-center justify-between col-span-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
              >
                <span className="flex items-center gap-2">
                  <Moon className="h-4 w-4 text-emerald-400" /> Run in Background (OLED Minimal)
                </span>
                <span className="text-[10px] font-mono text-emerald-400 font-bold">BATTERY SAVER</span>
              </button>
            </div>

            {/* Sleep Timer Options */}
            <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Clock className="h-3 w-3 text-orange-400" /> Sleep Timer
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {[null, 15, 30, 60].map((mins) => (
                  <button
                    key={mins ?? 'off'}
                    onClick={() => {
                      actions.setAudioSettings({
                        sleepTimerDuration: mins,
                        sleepTimerEndAt: mins ? Date.now() + mins * 60 * 1000 : null,
                      });
                    }}
                    className={`rounded-xl py-2 text-xs font-bold transition-all ${
                      audioSettings.sleepTimerDuration === mins
                        ? 'bg-orange-500 text-slate-950 font-extrabold'
                        : 'bg-slate-900 border border-slate-800 text-slate-300'
                    }`}
                  >
                    {mins ? `${mins}m` : 'Off'}
                  </button>
                ))}
              </div>
            </div>

            {/* Pitch Speed Selector */}
            <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Gauge className="h-3 w-3 text-purple-400" /> Pitch & Speed
              </span>
              <div className="grid grid-cols-5 gap-1.5">
                {[0.5, 0.8, 1.0, 1.25, 1.5].map((spd) => (
                  <button
                    key={spd}
                    onClick={() => actions.setPlaybackSpeed(spd)}
                    className={`rounded-xl py-2 text-xs font-bold transition-all ${
                      audioSettings.playbackSpeed === spd
                        ? 'bg-purple-500 text-white font-extrabold shadow-md shadow-purple-500/20'
                        : 'bg-slate-900 border border-slate-800 text-slate-300'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>

            {/* Audio Specs Button & Download */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80">
              <button
                onClick={() => { setShowSpecModal(true); setShowMobileMenu(false); }}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${audioFormatInfo.color}`}
              >
                <Info className="h-3.5 w-3.5" />
                <span>{audioFormatInfo.label}</span>
              </button>

              {track && (
                <button
                  onClick={async () => {
                    if (isDownloading) return;
                    setIsDownloading(true);
                    try {
                      await downloadTrackWithCoverArt(track);
                      setDownloadSuccess(true);
                      setTimeout(() => setDownloadSuccess(false), 2500);
                    } catch (e) {
                      console.error('Download error:', e);
                    } finally {
                      setIsDownloading(false);
                    }
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-400"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{downloadSuccess ? 'Exported!' : 'Export MP3'}</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. HERO CENTER STAGE (3 MODES) */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-8 overflow-hidden">
        {/* MODE 1: ARTWORK & ACOUSTIC SPECS STAGE */}
        {stageMode === 'art' && (
          <div className="w-full max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-12 items-center">
            {/* Left Column: Artwork Card & Aura Ring with Physics Kinetics */}
            <div className="md:col-span-5 flex flex-col items-center justify-center">
              <motion.div
                onClick={handleArtworkTap}
                animate={
                  physics.artworkMotionMode === 'breathing_pulse' && isPlaying && !physics.isReducedMotion
                    ? { scale: [1, 1.04, 1] }
                    : physics.artworkMotionMode === 'vinyl_spin' && isPlaying && !physics.isReducedMotion
                    ? { rotate: 360 }
                    : { scale: 1, rotate: 0 }
                }
                transition={
                  physics.artworkMotionMode === 'breathing_pulse'
                    ? { repeat: Infinity, duration: 2.6 / physics.speed, ease: 'easeInOut' }
                    : physics.artworkMotionMode === 'vinyl_spin'
                    ? {
                        repeat: Infinity,
                        duration: 12 / physics.speed,
                        ease: isPlaying ? 'linear' : [0, 0, 0.2, 1],
                      }
                    : physics.spring
                }
                whileHover={
                  physics.artworkMotionMode === '3d_tilt' && !physics.isReducedMotion
                    ? { rotateX: 6, rotateY: -8, scale: 1.04, transition: physics.spring }
                    : { scale: 1.02, transition: physics.spring }
                }
                style={
                  physics.artworkMotionMode === '3d_tilt'
                    ? { perspective: 800, transformStyle: 'preserve-3d' }
                    : undefined
                }
                className={`group relative cursor-pointer flex items-center justify-center w-64 h-64 sm:w-72 sm:h-72 lg:w-80 lg:h-80 overflow-hidden border border-slate-700/60 bg-slate-900 shadow-2xl transition-all select-none ${
                  physics.artworkMotionMode === 'vinyl_spin'
                    ? 'rounded-full ring-2 ring-white/10 ring-offset-4 ring-offset-slate-950'
                    : 'rounded-3xl'
                }`}
              >
                {/* Intense Ambient Backlight Glow Ring */}
                <div
                  className={`absolute inset-0 opacity-60 blur-2xl group-hover:opacity-80 transition-opacity duration-500 pointer-events-none ${
                    physics.artworkMotionMode === 'vinyl_spin' ? 'rounded-full' : 'rounded-3xl'
                  }`}
                  style={{
                    boxShadow: `0 0 80px ${dynamicColors.glowIntense || 'rgba(249,115,22,0.8)'}`,
                    backgroundColor: dynamicColors.primary || '#f97316',
                  }}
                />

                {/* Album Cover Art */}
                {track.coverArt ? (
                  <img
                    src={track.coverArt}
                    alt={track.title}
                    className={`relative z-10 w-full h-full object-cover shadow-lg ${
                      physics.artworkMotionMode === 'vinyl_spin' ? 'rounded-full' : 'rounded-3xl'
                    }`}
                  />
                ) : (
                  <div className={`relative z-10 flex flex-col items-center justify-center w-full h-full bg-slate-900 text-slate-500 ${
                    physics.artworkMotionMode === 'vinyl_spin' ? 'rounded-full' : 'rounded-3xl'
                  }`}>
                    <Music2 className="h-20 w-20 text-orange-400/60 mb-2 animate-pulse" />
                    <span className="text-xs font-bold uppercase tracking-wider">No Cover Art</span>
                  </div>
                )}

                {/* Vinyl Record Center Spindle Hole & Grooves (when in vinyl_spin mode) */}
                {physics.artworkMotionMode === 'vinyl_spin' && (
                  <>
                    <div className="absolute inset-4 rounded-full border border-white/10 pointer-events-none z-15" />
                    <div className="absolute inset-10 rounded-full border border-white/5 pointer-events-none z-15" />
                    <div className="absolute inset-16 rounded-full border border-white/10 pointer-events-none z-15" />
                    <div className="absolute inset-0 m-auto h-8 w-8 rounded-full bg-slate-950 border-2 border-white/40 shadow-inner z-25 flex items-center justify-center">
                      <div className="h-2 w-2 rounded-full bg-slate-800" />
                    </div>
                  </>
                )}

                {/* Top Corner Format Badge */}
                {physics.artworkMotionMode !== 'vinyl_spin' && (
                  <div className="absolute top-3 right-3 z-20">
                    <span className="rounded-full bg-slate-950/80 backdrop-blur-md px-2.5 py-1 text-[10px] font-mono font-extrabold text-orange-400 border border-slate-700/80 shadow-md">
                      {track.format?.toUpperCase() || 'MP3'}
                    </span>
                  </div>
                )}

                {/* Double-tap AI Hint Overlay */}
                <div className={`absolute inset-0 z-20 flex items-center justify-center bg-slate-950/40 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition-opacity ${
                  physics.artworkMotionMode === 'vinyl_spin' ? 'rounded-full' : 'rounded-3xl'
                }`}>
                  <div className="flex items-center gap-1.5 rounded-full bg-slate-900/90 border border-orange-500/50 px-3 py-1.5 text-xs font-bold text-orange-400 shadow-lg">
                    <Sparkles className="h-3.5 w-3.5 animate-spin" />
                    <span>Double-Tap for AI Vibe</span>
                  </div>
                </div>

                {/* Integrated Mini Waveform Bar at Bottom of Artwork (only in non-vinyl mode) */}
                {physics.artworkMotionMode !== 'vinyl_spin' && (
                  <div className="absolute bottom-0 inset-x-0 z-20 p-2 bg-gradient-to-t from-slate-950/90 to-transparent">
                    <AudioVisualizer height={28} mode="bars" className="w-full" />
                  </div>
                )}
              </motion.div>
            </div>

            {/* Right Column: Track Info, Metadata Badges & Vibe Tags */}
            <div className="md:col-span-7 flex flex-col items-center md:items-start text-center md:text-left space-y-4">
              {/* Source Context Header */}
              <div className="flex items-center gap-2">
                <span className="flex h-2 w-2 rounded-full bg-orange-500 animate-ping" />
                <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                  Playing from {track.source?.toUpperCase() || 'LOCAL_DIR'}
                </span>
              </div>

              {/* Title & Favorite Toggle */}
              <div className="flex items-start gap-4 justify-between w-full">
                <div className="space-y-1 max-w-lg">
                  <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-white leading-tight line-clamp-2">
                    {track.title}
                  </h1>
                  <p className="text-sm sm:text-base font-semibold text-slate-300 line-clamp-1">
                    {track.artist} {track.album && <span className="text-slate-500">• {track.album}</span>}
                  </p>
                </div>

                <button
                  onClick={() => actions.toggleFavorite(track.id)}
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border transition-all active:scale-90 shadow-md ${
                    track.isFavorite
                      ? 'border-rose-500/80 bg-rose-500/20 text-rose-400 shadow-rose-500/20'
                      : 'border-slate-700/60 bg-slate-900/80 text-slate-400 hover:text-white hover:border-slate-500'
                  }`}
                  title="Favorite Track"
                >
                  <Heart className={`h-6 w-6 ${track.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                </button>
              </div>

              {/* Acoustic Metadata Vibe Badges */}
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 pt-1">
                {track.bpm && (
                  <span className="flex items-center gap-1 rounded-full border border-orange-500/30 bg-orange-500/10 px-3 py-1 text-xs font-bold text-orange-400">
                    <Activity className="h-3.5 w-3.5" /> {track.bpm} BPM
                  </span>
                )}
                {track.musicalKey && (
                  <span className="flex items-center gap-1 rounded-full border border-purple-500/30 bg-purple-500/10 px-3 py-1 text-xs font-bold text-purple-400">
                    <Zap className="h-3.5 w-3.5" /> Key: {track.musicalKey}
                  </span>
                )}
                {track.genre && (
                  <span className="flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-bold text-cyan-400">
                    <Sparkles className="h-3.5 w-3.5" /> {track.genre}
                  </span>
                )}
                <span className="flex items-center gap-1 rounded-full border border-slate-700/60 bg-slate-800/80 px-3 py-1 text-xs font-semibold text-slate-300">
                  {audioFormatInfo.label}
                </span>
              </div>

              {/* Up Next Preview Card */}
              {queue.length > 1 && (() => {
                const currentIdx = queue.findIndex((q) => q.id === track.id);
                const nextTrackObj = queue[(currentIdx + 1) % queue.length];
                if (!nextTrackObj || nextTrackObj.id === track.id) return null;

                return (
                  <div className="w-full max-w-md mt-2 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-3 backdrop-blur-md flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 overflow-hidden">
                      <CornerDownRight className="h-4 w-4 text-orange-400 shrink-0" />
                      <div className="truncate">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Up Next
                        </span>
                        <p className="text-xs font-bold text-slate-200 truncate">
                          {nextTrackObj.title} <span className="text-slate-400 font-normal">• {nextTrackObj.artist}</span>
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        actions.removeFromQueue(nextTrackObj.id);
                        notify.info(`Skipped upcoming track: ${nextTrackObj.title}`);
                      }}
                      className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:text-white hover:bg-rose-500/20 transition-all shrink-0"
                      title="Skip this upcoming song from queue"
                    >
                      Skip Up Next
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* MODE 2: LIVE SPECTRUM VISUALIZER STAGE */}
        {stageMode === 'visualizer' && (
          <div className="w-full h-full flex flex-col items-center justify-center space-y-6">
            <div className="w-full max-w-4xl h-80 sm:h-96 rounded-3xl border border-slate-800/80 bg-slate-950/80 p-6 backdrop-blur-2xl shadow-2xl flex flex-col items-center justify-center relative overflow-hidden">
              <AudioVisualizer height={260} mode="bars" className="w-full h-full" />
              <div className="absolute bottom-4 left-6 z-20 text-left">
                <h3 className="text-lg font-bold text-white">{track.title}</h3>
                <p className="text-xs text-slate-400">{track.artist}</p>
              </div>
            </div>
          </div>
        )}

        {/* MODE 3: KARAOKE SYNCED LYRICS STAGE */}
        {stageMode === 'lyrics' && (
          <div className="w-full max-w-3xl h-full max-h-[500px] rounded-3xl border border-slate-800/80 bg-slate-950/80 p-4 backdrop-blur-2xl shadow-2xl overflow-hidden">
            <SyncedLyricsPanel compact={false} />
          </div>
        )}
      </main>

      {/* 4. MASTER DECK CONTROLS & PRECISION SEEKBAR */}
      <footer className="relative z-20 flex flex-col space-y-3 px-4 sm:px-8 py-4 border-t border-slate-800/60 bg-slate-950/80 backdrop-blur-xl">
        {/* Playback Error Warning Banner */}
        {playbackError && (
          <div className="flex items-center justify-between rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-bold text-red-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-400" />
              <span>{playbackError.message}</span>
            </div>
            <button
              onClick={() => actions.playTrack(track)}
              className="rounded-lg bg-red-500/20 px-2 py-0.5 text-red-200 hover:bg-red-500/40"
            >
              Retry
            </button>
          </div>
        )}

        {/* Precision Interactive Seek Scrub Bar */}
        <div className="w-full max-w-4xl mx-auto space-y-1.5">
          <div
            ref={scrubBarRef}
            onMouseDown={handleScrubStart}
            onTouchStart={handleScrubStart}
            onMouseMove={handleBarMouseMove}
            onMouseLeave={() => setHoverTime(null)}
            className="group relative h-3 w-full cursor-pointer flex items-center rounded-full bg-slate-800/80 p-0.5 transition-all hover:h-4"
          >
            {/* Dynamic Track Progress Fill */}
            <div
              className="h-full rounded-full bg-gradient-to-r from-orange-500 via-rose-500 to-amber-400 shadow-[0_0_12px_var(--track-accent-glow)] transition-all duration-75"
              style={{ width: `${progressPercent}%` }}
            />

            {/* Glowing Touch Handle */}
            <div
              className="absolute top-1/2 -translate-y-1/2 h-4 w-4 rounded-full border-2 border-white bg-orange-500 shadow-lg transition-transform group-hover:scale-125 pointer-events-none"
              style={{ left: `calc(${progressPercent}% - 8px)` }}
            />

            {/* Hover Tooltip Timestamp Preview */}
            {hoverTime !== null && (
              <div
                className="absolute -top-8 -translate-x-1/2 rounded-md bg-slate-900 border border-slate-700 px-2 py-0.5 text-[10px] font-mono font-bold text-orange-400 shadow-md pointer-events-none"
                style={{ left: `${hoverXRatio * 100}%` }}
              >
                {formatTime(hoverTime)}
              </div>
            )}
          </div>

          {/* Time Labels */}
          <div className="flex items-center justify-between text-[11px] font-mono font-bold text-slate-400 px-1">
            <span>{formatTime(activeDisplayTime)}</span>
            <span>-{formatTime(Math.max(0, duration - activeDisplayTime))}</span>
          </div>
        </div>

        {/* Tactile Master Deck Playback Controls */}
        <div className="flex items-center justify-between w-full max-w-4xl mx-auto pt-1">
          {/* Left Actions: Volume Toggle */}
          <div className="flex items-center gap-2 relative">
            <button
              onClick={() => setShowVolumeSlider((prev) => !prev)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-700/60 bg-slate-900/80 text-slate-300 hover:text-white hover:border-slate-500 transition-all active:scale-95"
              title="Volume Control"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-red-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-orange-400" />
              )}
            </button>

            {/* Popout Volume Slider */}
            {showVolumeSlider && (
              <div className="absolute left-12 bottom-0 z-30 flex items-center gap-2 rounded-2xl border border-slate-700/80 bg-slate-900/95 p-2 shadow-xl backdrop-blur-xl">
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={isMuted ? 0 : volume}
                  onChange={(e) => {
                    actions.setVolume(parseFloat(e.target.value));
                    if (isMuted) actions.toggleMute();
                  }}
                  className="w-24 accent-orange-500 cursor-pointer"
                />
                <span className="text-[10px] font-mono font-bold text-slate-300 w-8">
                  {Math.round((isMuted ? 0 : volume) * 100)}%
                </span>
              </div>
            )}
          </div>

          {/* Center Main Controls: Shuffle, Prev, Master Play, Next, Repeat with Spring Physics */}
          <div className="flex items-center gap-4 sm:gap-6">
            {/* Shuffle */}
            <motion.button
              type="button"
              {...physics.iconButtonSpring}
              onClick={() => actions.toggleShuffle()}
              className={`relative flex h-10 w-10 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                shuffle
                  ? 'border-orange-500 bg-orange-500/20 text-orange-400 shadow-md shadow-orange-500/20'
                  : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
              title="Toggle Shuffle"
            >
              <Shuffle className="h-4 w-4" />
              {shuffle && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-orange-400" />}
            </motion.button>

            {/* Previous */}
            <motion.button
              type="button"
              {...physics.iconButtonSpring}
              onClick={() => actions.prevTrack()}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-700/60 bg-slate-900/90 text-slate-200 hover:text-white transition-colors shadow-md cursor-pointer"
              title="Previous Track"
            >
              <SkipBack className="h-5 w-5 fill-current" />
            </motion.button>

            {/* Master Giant Play/Pause Ring with Elastic Physics */}
            <motion.button
              type="button"
              {...physics.playButtonSpring}
              onClick={() => actions.togglePlayPause()}
              className="group relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-orange-500 via-rose-500 to-amber-400 text-slate-950 font-black shadow-[0_0_50px_var(--track-accent-glow-intense,#f97316)] cursor-pointer"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="h-7 w-7 fill-slate-950" />
              ) : (
                <Play className="h-7 w-7 fill-slate-950 translate-x-0.5" />
              )}
            </motion.button>

            {/* Next */}
            <motion.button
              type="button"
              {...physics.iconButtonSpring}
              onClick={() => actions.nextTrack()}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-700/60 bg-slate-900/90 text-slate-200 hover:text-white transition-colors shadow-md cursor-pointer"
              title="Next Track"
            >
              <SkipForward className="h-5 w-5 fill-current" />
            </motion.button>

            {/* Repeat */}
            <motion.button
              type="button"
              {...physics.iconButtonSpring}
              onClick={() => actions.cycleRepeatMode()}
              className={`relative flex h-10 w-10 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                repeatMode !== 'off'
                  ? 'border-orange-500 bg-orange-500/20 text-orange-400 shadow-md shadow-orange-500/20'
                  : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
              title={`Repeat: ${repeatMode}`}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="h-4 w-4" />
              ) : (
                <Repeat className="h-4 w-4" />
              )}
              {repeatMode !== 'off' && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-orange-400" />}
            </motion.button>
          </div>

          {/* Right Actions: Add to Playlist */}
          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              {...physics.buttonSpring}
              onClick={() => {
                if (track) actions.openAddToPlaylistModal(track);
              }}
              className="flex items-center gap-1.5 rounded-full border border-slate-700/60 bg-slate-900/80 px-3 py-2 text-xs font-bold text-slate-200 hover:text-white hover:border-slate-500 transition-colors shadow-md cursor-pointer"
              title="Add to Playlist"
            >
              <FolderPlus className="h-4 w-4 text-orange-400" />
              <span className="hidden sm:inline">Add to Playlist</span>
            </motion.button>
          </div>
        </div>
      </footer>

      {/* 5. SLIDE-OVER QUEUE DRAWER */}
      <AnimatePresence>
        {showQueueDrawer && (
          <motion.div
            initial={{ opacity: 0, x: '100%' }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed inset-y-0 right-0 z-50 w-full sm:w-96 border-l border-slate-800/80 bg-slate-950/95 p-4 sm:p-6 backdrop-blur-2xl shadow-2xl flex flex-col justify-between"
          >
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
              <div className="flex items-center gap-2">
                <ListMusic className="h-5 w-5 text-orange-400" />
                <h2 className="text-base font-extrabold text-white">Up Next Queue</h2>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-mono font-bold text-orange-400">
                  {queue.length}
                </span>
              </div>
              <button
                onClick={() => setShowQueueDrawer(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Queue Track List with Motion Hold and Drag Reordering */}
            <Reorder.Group
              axis="y"
              values={queue}
              onReorder={(newQueue) => actions.reorderQueue(newQueue)}
              className="flex-1 overflow-y-auto py-4 space-y-2 scrollbar-spotify"
            >
              {queue.map((qTrack, idx) => {
                const isCurrent = qTrack.id === track.id;

                const handleMoveQueueItem = (fromIdx: number, toIdx: number) => {
                  if (toIdx < 0 || toIdx >= queue.length) return;
                  const newQueue = [...queue];
                  const [moved] = newQueue.splice(fromIdx, 1);
                  newQueue.splice(toIdx, 0, moved);
                  actions.reorderQueue(newQueue);
                };

                return (
                  <Reorder.Item
                    key={qTrack.id}
                    value={qTrack}
                    className={`group flex items-center justify-between rounded-2xl p-2.5 border transition-all select-none ${
                      isCurrent
                        ? 'border-orange-500/80 bg-orange-500/15 text-white shadow-md'
                        : 'border-slate-800/60 bg-slate-900/60 text-slate-300 hover:bg-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div
                      onClick={() => actions.playTrack(qTrack)}
                      className="flex items-center gap-2.5 overflow-hidden flex-1 cursor-pointer"
                    >
                      {/* Touch & pointer drag grip handle */}
                      <div
                        className="text-slate-500 hover:text-orange-400 transition-colors p-1 cursor-grab active:cursor-grabbing touch-none shrink-0"
                        title="Hold and drag to reorder"
                      >
                        <GripVertical className="h-4 w-4" />
                      </div>

                      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-800 overflow-hidden">
                        {qTrack.coverArt ? (
                          <img
                            src={qTrack.coverArt}
                            alt={qTrack.title}
                            width={40}
                            height={40}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Music2 className="h-5 w-5 text-slate-500" />
                        )}
                        {isCurrent && isPlaying && (
                          <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center">
                            <span className="flex h-2 w-2 rounded-full bg-orange-500 animate-ping" />
                          </div>
                        )}
                      </div>

                      <div className="truncate min-w-0">
                        <p className={`text-xs font-bold truncate ${isCurrent ? 'text-orange-400' : 'text-slate-200'}`}>
                          {qTrack.title}
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">{qTrack.artist}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 ml-2">
                      {/* Move Up/Down Quick Controls */}
                      <div className="hidden group-hover:flex items-center gap-0.5">
                        {idx > 0 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveQueueItem(idx, idx - 1);
                            }}
                            className="p-1 text-slate-400 hover:text-orange-400 rounded-md hover:bg-slate-800 transition-colors"
                            title="Move Up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {idx < queue.length - 1 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveQueueItem(idx, idx + 1);
                            }}
                            className="p-1 text-slate-400 hover:text-orange-400 rounded-md hover:bg-slate-800 transition-colors"
                            title="Move Down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          actions.removeFromQueue(qTrack.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1.5 text-slate-400 hover:text-red-400 transition-opacity"
                        title="Remove from queue"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </Reorder.Item>
                );
              })}
            </Reorder.Group>

            <div className="border-t border-slate-800/80 pt-3 flex items-center justify-between">
              <button
                onClick={() => actions.clearQueue()}
                className="text-xs font-semibold text-slate-400 hover:text-red-400"
              >
                Clear Queue
              </button>
              <button
                onClick={() => actions.toggleShuffle()}
                className="flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                <Shuffle className="h-3.5 w-3.5 text-orange-400" /> Shuffle Queue
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 6. EQUALIZER MODAL SHEET */}
      <Dialog
        isOpen={showEqModal}
        onClose={() => setShowEqModal(false)}
        title="Studio 10-Band Equalizer"
        ariaLabel="Studio 10-Band Equalizer"
        className="w-full max-w-2xl rounded-3xl border border-slate-700/80 bg-slate-900/95 p-6 shadow-2xl backdrop-blur-2xl space-y-4"
      >
        <EqualizerView />
      </Dialog>

      {/* 8. AUDIO SPEC INSPECTOR MODAL */}
      <Dialog
        isOpen={showSpecModal}
        onClose={() => setShowSpecModal(false)}
        title="Audio Spec Inspector"
        ariaLabel="Audio Spec Inspector"
        className="w-full max-w-sm rounded-3xl border border-slate-700/80 bg-slate-900/95 p-6 shadow-2xl backdrop-blur-2xl space-y-4 text-slate-200"
      >
        <div className="space-y-2 text-xs font-mono">
          <div className="flex justify-between py-1 border-b border-slate-800">
            <span className="text-slate-400">Codec / Format</span>
            <span className="text-emerald-400 font-bold">{track.format?.toUpperCase() || 'MP3'}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-slate-800">
            <span className="text-slate-400">Bitrate Spec</span>
            <span className="text-slate-200 font-bold">{audioFormatInfo.label}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-slate-800">
            <span className="text-slate-400">Audio Source</span>
            <span className="text-slate-200 font-bold">{track.source || 'Local / Web'}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-slate-800">
            <span className="text-slate-400">BPM Cadence</span>
            <span className="text-orange-400 font-bold">{track.bpm ? `${track.bpm} BPM` : 'Analyzed'}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-slate-800">
            <span className="text-slate-400">Harmonic Key</span>
            <span className="text-purple-400 font-bold">{track.musicalKey || 'C Major'}</span>
          </div>
        </div>
      </Dialog>
    </motion.div>
  );
}

// Utility: Format seconds to MM:SS
function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}
