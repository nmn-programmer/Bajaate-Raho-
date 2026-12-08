'use client';

import { isTauri } from '@/lib/native/desktopBridge';
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useSensors, useSensor, PointerSensor, TouchSensor } from '@dnd-kit/core';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';
import { usePlayerStore } from '@/lib/store/playerStore';
import { FullScreenZenScrubber } from './FullScreenScrubberLeaf';
import { SeekBar } from './SeekBar';
import { VolumeSlider } from './VolumeSlider';
import { DynamicAmbientGlow } from '@/components/ui/DynamicAmbientGlow';
import { notify } from '@/lib/toast';
import { Dialog, Spinner, Button, IconButton, SegmentedControl } from '@/components/ui';
import { SyncedLyricsPanel } from '@/components/lyrics/SyncedLyricsPanel';
import { EqualizerView } from '@/components/workspace/EqualizerView';
import { downloadTrackWithCoverArt } from '@/lib/audio/tagParser';
import { QueueList } from '@/components/queue';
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
  Wrench,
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
  Terminal,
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
      isQueueDrawerOpen,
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
    isQueueDrawerOpen: s.isQueueDrawerOpen,
  }));

  const physics = useMotionPhysics();

  // Master Stage Mode: 'art' (Artwork & Specs) | 'lyrics' (Karaoke Synced Lyrics)
  const [stageMode, setStageMode] = useState<'art' | 'lyrics'>('art');

  // Sheets and Drawer Controls
  const [showUtilityDropdown, setShowUtilityDropdown] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const showQueueDrawer = isQueueDrawerOpen;
  const setShowQueueDrawer = (open: boolean) => actions.toggleQueueDrawer(open);
  const [showEqModal, setShowEqModal] = useState(false);
  const [showPlaylistModal, setShowPlaylistModal] = useState(false);
  const [showSpecModal, setShowSpecModal] = useState(false);
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);

  // Download & Playlist state
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [playlistSearchQuery, setPlaylistSearchQuery] = useState('');

  // Gesture Double-Tap Detection
  const lastTapRef = useRef<number>(0);

  // Recent Playlist Helper
  const [recentPlaylist, setRecentPlaylist] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('bajaate_recent_playlist');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (new Date().getTime() - parsed.timestamp < 5 * 60 * 1000) {
          setRecentPlaylist({ id: parsed.id, name: parsed.name });
        }
      }
    } catch {
      // ignore
    }
  }, []);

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
      // Ignore only when typing inside text fields, selects, contenteditable, or sub-modal dialogs (NOT ordinary buttons)
      const target = e.target as HTMLElement | null;
      const isTextInput =
        Boolean(target) &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target!.tagName) ||
          target!.isContentEditable ||
          Boolean(target!.closest?.('[contenteditable="true"], input, textarea, select')));

      const hasSubModal =
        showEqModal ||
        showPlaylistModal ||
        showUtilityDropdown ||
        showSpecModal ||
        showMobileMenu ||
        Boolean(
          target?.closest?.(
            '[role="dialog"]:not([data-fullscreen-player="true"]), [aria-modal="true"]:not([data-fullscreen-player="true"]), dialog'
          )
        );

      if (isTextInput) {
        if (e.key === 'Escape') {
          target?.blur();
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (showMobileMenu) setShowMobileMenu(false);
        else if (showQueueDrawer) actions.toggleQueueDrawer(false);
        else if (showEqModal) setShowEqModal(false);
        else if (showPlaylistModal) setShowPlaylistModal(false);
        else if (showUtilityDropdown) setShowUtilityDropdown(false);
        else if (showSpecModal) setShowSpecModal(false);
        else if (isBackgroundMode) actions.toggleBackgroundMode(false);
        else actions.toggleFullPlayer(false);
        return;
      }

      if (hasSubModal || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }

      if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        e.stopPropagation();
        actions.toggleBackgroundMode();
        return;
      }

      if (e.key === 'f' || e.key === 'F' || e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        actions.toggleFullPlayer(false);
      } else if (e.key === '[') {
        e.preventDefault();
        actions.toggleLeftSidebar();
      } else if (e.key === ']') {
        e.preventDefault();
        actions.toggleRightPanel();
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        actions.togglePlayPause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        actions.nextTrack();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        actions.prevTrack();
      } else if (e.key === 'k' || e.key === 'K' || e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        e.stopPropagation();
        setStageMode((prev) => (prev === 'lyrics' ? 'art' : 'lyrics'));
      } else if (e.key === 'q' || e.key === 'Q') {
        e.preventDefault();
        actions.toggleQueueDrawer(!showQueueDrawer);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [showQueueDrawer, showEqModal, showPlaylistModal, showUtilityDropdown, showSpecModal, showMobileMenu, isBackgroundMode, actions]);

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

  // Double-tap Gesture on Artwork to toggle lyrics/art
  const handleArtworkTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 350) {
      setStageMode((prev) => (prev === 'lyrics' ? 'art' : 'lyrics'));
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
        data-fullscreen-player="true"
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
                <span className="text-2xs rounded px-1.5 py-0.5 bg-white/10 text-white/70 font-mono">
                  OLED Pure Black
                </span>
              </div>
              <p className="text-2xs text-white/40">
                Visualizers suspended • Throttled to 1Hz • Zero GPU shaders
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => actions.toggleBackgroundMode(false)}
              leftIcon={<Maximize2 className="h-4 w-4 text-emerald-400" />}
            >
              <span>Exit Background Mode</span>
            </Button>
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Close Fullscreen Player"
              onClick={() => {
                actions.toggleBackgroundMode(false);
                actions.toggleFullPlayer(false);
              }}
              title="Close Fullscreen Player"
            >
              <X className="h-4 w-4" />
            </IconButton>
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

          {/* Minimal Seek Trackbar (isolated leaf) */}
          <FullScreenZenScrubber duration={duration} />

          {/* Minimal Transport Controls */}
          <div className="flex items-center justify-center gap-6 pt-4">
            <button
              type="button"
              onClick={() => actions.toggleShuffle()}
              aria-label="Shuffle"
              className={`focus-ring hit-44 p-2 transition-colors cursor-pointer rounded-xl ${
                shuffle ? 'text-emerald-400' : 'text-white/30 hover:text-white'
              }`}
              title="Shuffle"
            >
              <Shuffle className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => actions.prevTrack()}
              aria-label="Previous Track"
              className="focus-ring hit-44 p-3 text-white/80 hover:text-white transition-colors cursor-pointer active:scale-95 rounded-xl"
              title="Previous Track"
            >
              <SkipBack className="h-7 w-7" />
            </button>

            <button
              type="button"
              onClick={() => actions.togglePlayPause()}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="focus-ring hit-44 flex h-16 w-16 items-center justify-center rounded-full border border-emerald-400 bg-emerald-500 text-black shadow-none hover:bg-emerald-400 transition-transform active:scale-95 cursor-pointer"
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
              aria-label="Next Track"
              className="focus-ring hit-44 p-3 text-white/80 hover:text-white transition-colors cursor-pointer active:scale-95 rounded-xl"
              title="Next Track"
            >
              <SkipForward className="h-7 w-7" />
            </button>

            <button
              type="button"
              onClick={() => actions.cycleRepeat()}
              aria-label="Repeat"
              className={`focus-ring hit-44 p-2 transition-colors cursor-pointer rounded-xl ${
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
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => actions.toggleMute()}
              leftIcon={isMuted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            >
              <span>{isMuted ? 'Muted' : `${Math.round(volume * 100)}%`}</span>
            </Button>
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
      data-fullscreen-player="true"
      aria-label="Full-screen audio player"
      {...physics.modalPhysics}
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden select-none bg-slate-950 text-slate-100 font-sans"
    >
      {/* 1. DYNAMIC ATMOSPHERIC CHROMATIC MESH GRADIENT (Dual-Buffered 1.2s smooth cross-fade) */}
      <DynamicAmbientGlow fullscreen intensity="deep" />

      {/* 2. MASTER STAGE HEADER BAR */}
      <header className="relative z-20 flex items-center justify-between px-3 sm:px-8 py-3.5 border-b border-slate-800/80 bg-slate-950/95">
        {/* Top Left: Minimize Button */}
        <motion.button
          type="button"
          {...physics.buttonSpring}
          onClick={() => actions.toggleFullPlayer(false)}
          className="focus-ring hit-44 flex items-center gap-2 rounded-full border border-slate-700/60 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white hover:bg-slate-800 hover:border-slate-500 transition-colors shadow-md group shrink-0 cursor-pointer"
          title="Minimize Stage (Esc)"
          aria-label="Minimize Stage"
        >
          <ChevronDown className="h-4 w-4 text-orange-400 group-hover:translate-y-0.5 transition-transform" />
          <span className="hidden sm:inline">Minimize</span>
        </motion.button>

        {/* Small Screen Center Track Info Marquee */}
        <div className="flex md:hidden flex-col items-center justify-center text-center max-w-[180px] sm:max-w-[260px] truncate px-2">
          <span className="text-xs font-bold text-white truncate w-full">{track?.title || 'No Track Loaded'}</span>
          <span className="text-2xs text-slate-400 truncate w-full">{track?.artist || 'Unknown Artist'}</span>
        </div>

        {/* Desktop View Mode Selector Tabs with Physics Sliding Indicator */}
        <div className="hidden md:flex items-center gap-1 rounded-full border border-slate-800/80 bg-slate-900/90 p-1 shadow-sm relative">
          {[
            { id: 'art' as const, label: 'Art & Specs', icon: Disc, shortcut: 'K' },
            { id: 'lyrics' as const, label: 'Karaoke', icon: Mic2, shortcut: 'K' },
          ].map((mode) => {
            const Icon = mode.icon;
            const isActive = stageMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setStageMode(mode.id)}
                title={`Switch to ${mode.label} (Shortcut: K or L)`}
                className={`focus-ring hit-44 relative flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer select-none whitespace-nowrap ${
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
                  {mode.id === 'lyrics' && (
                    <kbd className={`ml-0.5 rounded px-1 py-0.5 text-2xs font-mono font-bold ${
                      isActive ? 'bg-black/20 text-white' : 'bg-slate-800 text-slate-400'
                    }`}>
                      {mode.shortcut}
                    </kbd>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Mobile Hamburger Button (md:hidden) */}
        <div className="flex md:hidden items-center gap-2">
          <IconButton
            type="button"
            size="sm"
            variant={showMobileMenu ? 'soft' : 'secondary'}
            aria-label="Open Mobile Controls Hamburger"
            onClick={() => setShowMobileMenu((prev) => !prev)}
            className="rounded-full"
            title="Open Mobile Controls Hamburger"
          >
            {showMobileMenu ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </IconButton>
        </div>

        {/* Desktop Utility Header Controls (Hidden on Mobile) */}
        <div className="hidden md:flex relative items-center gap-2">
          {/* Run in Background (OLED Minimal & Extreme Battery Saver) */}
          <Button
            type="button"
            size="xs"
            variant="success"
            onClick={() => actions.toggleBackgroundMode(true)}
            className="rounded-full"
            title="Run in Background (OLED Minimal & Extreme Battery Saver)"
            leftIcon={<Moon className="h-3.5 w-3.5" />}
          >
            <span>Background</span>
          </Button>

          {/* Smart Song Assistant */}
          <Button
            type="button"
            size="xs"
            variant="soft"
            onClick={() => actions.openSongAssistant(track)}
            className="rounded-full"
            title="Open Smart Song Assistant (Diff & Karaoke Preview)"
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
          >
            <span>Smart Assistant</span>
          </Button>

          {/* Queue Drawer Button */}
          <Button
            type="button"
            size="xs"
            variant={showQueueDrawer ? 'soft' : 'secondary'}
            onClick={() => setShowQueueDrawer(!showQueueDrawer)}
            className="rounded-full"
            title="Toggle Queue Drawer (Q)"
            leftIcon={<ListMusic className="h-4 w-4" />}
          >
            <span>Queue</span>
            <span className="rounded-full bg-slate-800 px-1.5 py-0.2 text-2xs font-mono text-orange-400">
              {queue.length}
            </span>
          </Button>

          {/* Hamburger Utility Dropdown Toggle */}
          <div className="relative">
            <IconButton
              type="button"
              size="sm"
              variant={showUtilityDropdown ? 'soft' : 'secondary'}
              aria-label="Utility Menu"
              onClick={() => setShowUtilityDropdown((prev) => !prev)}
              className="rounded-full"
              title="Utility Menu"
            >
              <MoreVertical className="h-4 w-4" />
            </IconButton>

            {/* Utility Dropdown Panel */}
            <AnimatePresence>
              {showUtilityDropdown && (
                <motion.div
                  initial={{ opacity: 0, y: -10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-11 z-50 w-64 rounded-2xl border border-slate-700/80 bg-slate-900 p-3 text-xs shadow-2xl space-y-2 text-slate-200"
                >
                  <div className="px-2 py-1 border-b border-slate-800/80 flex items-center justify-between">
                    <span className="font-bold uppercase tracking-wider text-2xs text-slate-400">
                      Studio Utilities
                    </span>
                    <IconButton
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label="Close Studio Utilities"
                      onClick={() => setShowUtilityDropdown(false)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>

                  {/* Audio Spec Inspector */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowSpecModal(true);
                      setShowUtilityDropdown(false);
                    }}
                    className={`focus-ring hit-44 flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold transition-all ${audioFormatInfo.color} hover:opacity-90`}
                  >
                    <div className="flex items-center gap-2">
                      <Info className="h-3.5 w-3.5" />
                      <span>Audio Specs ({audioFormatInfo.label})</span>
                    </div>
                    <span className="text-2xs font-mono">Inspect</span>
                  </button>

                  {/* Run in Background Action */}
                  <button
                    type="button"
                    onClick={() => {
                      actions.toggleBackgroundMode(true);
                      setShowUtilityDropdown(false);
                    }}
                    className="focus-ring hit-44 flex w-full items-center justify-between rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-emerald-300 hover:bg-emerald-500/20 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <Moon className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Run in Background</span>
                    </div>
                    <span className="text-2xs uppercase font-mono text-emerald-400 font-bold">
                      OLED Saver
                    </span>
                  </button>

                  {/* Sleep Timer Options */}
                  <div className="space-y-1">
                    <span className="text-2xs font-semibold text-slate-400 flex items-center gap-1">
                      <Clock className="h-3 w-3 text-orange-400" /> Sleep Timer
                    </span>
                    <SegmentedControl
                      size="xs"
                      fullWidth
                      aria-label="Sleep Timer"
                      value={String(audioSettings.sleepTimerDuration ?? 'off')}
                      onChange={(val) => {
                        const mins = val === 'off' ? null : Number(val);
                        actions.setAudioSettings({
                          sleepTimerDuration: mins,
                          sleepTimerEndAt: mins ? Date.now() + mins * 60 * 1000 : null,
                        });
                      }}
                      options={[
                        { value: 'off', label: 'Off' },
                        { value: '15', label: '15m' },
                        { value: '30', label: '30m' },
                        { value: '60', label: '60m' },
                      ]}
                    />
                  </div>

                  {/* Playback Pitch Speed Options */}
                  <div className="space-y-1 pt-1 border-t border-slate-800/80">
                    <span className="text-2xs font-semibold text-slate-400 flex items-center gap-1">
                      <Gauge className="h-3 w-3 text-purple-400" /> Pitch Speed
                    </span>
                    <SegmentedControl
                      size="xs"
                      fullWidth
                      aria-label="Pitch Speed"
                      value={String(audioSettings.playbackSpeed)}
                      onChange={(val) => actions.setPlaybackSpeed(Number(val))}
                      options={[0.5, 0.8, 1.0, 1.25, 1.5].map((spd) => ({
                        value: String(spd),
                        label: `${spd}x`,
                      }))}
                    />
                  </div>

                  {/* Smart Identifier Action */}
                  <button
                    type="button"
                    onClick={() => {
                      actions.openSongAssistant(track);
                      setShowUtilityDropdown(false);
                    }}
                    className="focus-ring hit-44 flex w-full items-center justify-between rounded-xl bg-orange-500/10 border border-orange-500/30 px-3 py-2 text-orange-300 hover:bg-orange-500/20 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-orange-400" />
                      <span>Smart Identifier...</span>
                    </div>
                    <span className="text-2xs uppercase font-mono text-orange-400 font-bold">
                      Diff & Preview
                    </span>
                  </button>

                  {/* Add to Playlist Action */}
                  <button
                    type="button"
                    onClick={() => {
                      actions.openAddToPlaylistModal(track);
                      setShowUtilityDropdown(false);
                    }}
                    className="focus-ring hit-44 flex w-full items-center justify-between rounded-xl bg-slate-800/80 px-3 py-2 text-slate-200 hover:bg-slate-700 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <FolderPlus className="h-3.5 w-3.5 text-orange-400" />
                      <span>Add to Playlist...</span>
                    </div>
                    <span className="text-2xs uppercase font-mono text-slate-400">
                      Unified
                    </span>
                  </button>

                  {/* Equalizer Quick Launcher */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowEqModal(true);
                      setShowUtilityDropdown(false);
                    }}
                    className="focus-ring hit-44 flex w-full items-center justify-between rounded-xl bg-slate-800/80 px-3 py-2 text-slate-200 hover:bg-slate-700 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <Sliders className="h-3.5 w-3.5 text-orange-400" />
                      <span>10-Band Equalizer</span>
                    </div>
                    <span className="text-2xs uppercase font-mono text-orange-400 font-bold">
                      {audioSettings.equalizerPreset}
                    </span>
                  </button>

                  {/* Download ID3 MP3 */}
                  <button
                    type="button"
                    onClick={() => {
                      handleDownload();
                      setShowUtilityDropdown(false);
                    }}
                    disabled={isDownloading}
                    className="focus-ring hit-44 flex w-full items-center justify-between rounded-xl bg-slate-800/80 px-3 py-2 text-slate-200 hover:bg-slate-700 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <Download className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Export ID3 Tagged Audio</span>
                    </div>
                    {isDownloading ? (
                      <Spinner size="xs" className="text-cyan-400" />
                    ) : (
                      <span className="text-2xs uppercase font-mono text-slate-400">MP3</span>
                    )}
                  </button>

                  {/* Inspect Audio Spec Sheet */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowSpecModal(true);
                      setShowUtilityDropdown(false);
                    }}
                    className="focus-ring hit-44 flex w-full items-center justify-between rounded-xl bg-slate-800/80 px-3 py-2 text-slate-200 hover:bg-slate-700 transition-all font-semibold"
                  >
                    <div className="flex items-center gap-2">
                      <Info className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Audio Spec Inspector</span>
                    </div>
                    <span className="text-2xs text-slate-400">{track.format || 'MP3'}</span>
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
            className="relative z-30 md:hidden border-b border-slate-800/80 bg-slate-950/98 overflow-hidden shadow-2xl px-4 py-4 space-y-3.5 text-slate-200 shrink-0"
          >
            {/* Header / Dismiss */}
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
              <span className="text-xs font-black uppercase tracking-wider text-orange-400 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" /> Stage Controls
              </span>
              <IconButton
                type="button"
                size="sm"
                variant="secondary"
                aria-label="Close Stage Controls"
                onClick={() => setShowMobileMenu(false)}
              >
                <X className="h-4 w-4" />
              </IconButton>
            </div>

            {/* Stage View Selector Tabs */}
            <div className="space-y-1.5">
              <span className="text-2xs font-bold uppercase tracking-wider text-slate-400">View Mode</span>
              <SegmentedControl
                size="sm"
                fullWidth
                aria-label="View Mode"
                value={stageMode}
                onChange={(val) => {
                  setStageMode(val);
                  setShowMobileMenu(false);
                }}
                options={[
                  { value: 'art', label: 'Art & Specs', icon: <Disc className="h-3.5 w-3.5" /> },
                  { value: 'lyrics', label: 'Karaoke Lyrics', icon: <Mic2 className="h-3.5 w-3.5" /> },
                ]}
              />
            </div>

            {/* Quick Actions Row */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => { setShowQueueDrawer(true); setShowMobileMenu(false); }}
                className="focus-ring hit-44 flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2.5 text-xs font-bold text-slate-200"
              >
                <span className="flex items-center gap-2">
                  <ListMusic className="h-4 w-4 text-orange-400" /> Queue
                </span>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-2xs font-mono text-orange-400">
                  {queue.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => { setShowEqModal(true); setShowMobileMenu(false); }}
                className="focus-ring hit-44 flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2.5 text-xs font-bold text-slate-200"
              >
                <Sliders className="h-4 w-4 text-purple-400" /> 10-Band EQ
              </button>

              {/* Mobile Smart Assistant Button */}
              <button
                type="button"
                onClick={() => {
                  actions.openSongAssistant(track);
                  setShowMobileMenu(false);
                }}
                className="focus-ring hit-44 flex items-center justify-between col-span-2 rounded-xl border border-orange-500/40 bg-orange-500/10 px-3 py-2.5 text-xs font-bold text-orange-300 hover:bg-orange-500/20"
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-orange-400" /> ✨ Smart Song Assistant
                </span>
                <span className="text-2xs font-mono text-orange-400">DIFF & PREVIEW</span>
              </button>

              {/* Mobile Run in Background Action */}
              <button
                type="button"
                onClick={() => {
                  actions.toggleBackgroundMode(true);
                  setShowMobileMenu(false);
                }}
                className="focus-ring hit-44 flex items-center justify-between col-span-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
              >
                <span className="flex items-center gap-2">
                  <Moon className="h-4 w-4 text-emerald-400" /> Run in Background (OLED Minimal)
                </span>
                <span className="text-2xs font-mono text-emerald-400 font-bold">BATTERY SAVER</span>
              </button>
            </div>

            {/* Sleep Timer Options */}
            <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
              <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Clock className="h-3 w-3 text-orange-400" /> Sleep Timer
              </span>
              <SegmentedControl
                size="sm"
                fullWidth
                aria-label="Sleep Timer"
                value={String(audioSettings.sleepTimerDuration ?? 'off')}
                onChange={(val) => {
                  const mins = val === 'off' ? null : Number(val);
                  actions.setAudioSettings({
                    sleepTimerDuration: mins,
                    sleepTimerEndAt: mins ? Date.now() + mins * 60 * 1000 : null,
                  });
                }}
                options={[
                  { value: 'off', label: 'Off' },
                  { value: '15', label: '15m' },
                  { value: '30', label: '30m' },
                  { value: '60', label: '60m' },
                ]}
              />
            </div>

            {/* Pitch Speed Selector */}
            <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
              <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Gauge className="h-3 w-3 text-purple-400" /> Pitch & Speed
              </span>
              <SegmentedControl
                size="sm"
                fullWidth
                aria-label="Pitch & Speed"
                value={String(audioSettings.playbackSpeed)}
                onChange={(val) => actions.setPlaybackSpeed(Number(val))}
                options={[0.5, 0.8, 1.0, 1.25, 1.5].map((spd) => ({
                  value: String(spd),
                  label: `${spd}x`,
                }))}
              />
            </div>

            {/* Audio Specs Button & Download */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80">
              <button
                type="button"
                onClick={() => { setShowSpecModal(true); setShowMobileMenu(false); }}
                className={`focus-ring hit-44 flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${audioFormatInfo.color}`}
              >
                <Info className="h-3.5 w-3.5" />
                <span>{audioFormatInfo.label}</span>
              </button>

              {track && (
                <Button
                  type="button"
                  size="sm"
                  variant="success"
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
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                >
                  <span>{downloadSuccess ? 'Exported!' : 'Export MP3'}</span>
                </Button>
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
                whileHover={
                  physics.artworkMotionMode === '3d_tilt' && !physics.isReducedMotion
                    ? { rotateX: 6, rotateY: -8, scale: 1.04, transition: physics.spring }
                    : !physics.isReducedMotion
                    ? { scale: 1.02, transition: physics.spring }
                    : undefined
                }
                style={
                  physics.artworkMotionMode === '3d_tilt'
                    ? { perspective: 800, transformStyle: 'preserve-3d' }
                    : undefined
                }
                className={`group relative cursor-pointer flex items-center justify-center w-64 h-64 sm:w-72 sm:h-72 lg:w-80 lg:h-80 overflow-hidden border border-slate-700/60 bg-slate-900 shadow-2xl transition-colors select-none ${
                  physics.artworkMotionMode === 'vinyl_spin'
                    ? 'rounded-full ring-2 ring-white/10 ring-offset-4 ring-offset-slate-950'
                    : 'rounded-3xl'
                } ${
                  physics.artworkMotionMode === 'vinyl_spin' && !physics.isReducedMotion
                    ? `animate-spin-slow ${!isPlaying ? 'animate-spin-paused' : ''}`
                    : physics.artworkMotionMode === 'breathing_pulse' && !physics.isReducedMotion
                    ? `animate-artwork-breathe ${!isPlaying ? 'animate-spin-paused' : ''}`
                    : ''
                }`}
              >
                {/* Crisp Ambient Backlight Aura (Zero Blur) */}
                <div
                  className={`absolute inset-0 opacity-45 group-hover:opacity-65 transition-opacity duration-500 pointer-events-none ${
                    physics.artworkMotionMode === 'vinyl_spin' ? 'rounded-full' : 'rounded-3xl'
                  }`}
                  style={{
                    boxShadow: `0 0 64px ${dynamicColors.glow || 'rgba(249,115,22,0.55)'}`,
                    background: `radial-gradient(circle at center, ${dynamicColors.primary || 'var(--accent, #f97316)'}33 0%, transparent 72%)`,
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
                    <span className="rounded-full bg-slate-950/95 px-2.5 py-1 text-2xs font-mono font-extrabold text-orange-400 border border-slate-700/80 shadow-md">
                      {track.format?.toUpperCase() || 'MP3'}
                    </span>
                  </div>
                )}

                {/* Double-tap AI Hint Overlay */}
                <div className={`absolute inset-0 z-20 flex items-center justify-center bg-slate-950/70 opacity-0 group-hover:opacity-100 transition-opacity ${
                  physics.artworkMotionMode === 'vinyl_spin' ? 'rounded-full' : 'rounded-3xl'
                }`}>
                  <div className="flex items-center gap-1.5 rounded-full bg-slate-900/90 border border-orange-500/50 px-3 py-1.5 text-xs font-bold text-orange-400 shadow-lg">
                    <Sparkles className="h-3.5 w-3.5 animate-spin" />
                    <span>Double-Tap for Karaoke</span>
                  </div>
                </div>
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

                <IconButton
                  type="button"
                  size="lg"
                  variant={track.isFavorite ? 'danger' : 'secondary'}
                  aria-label="Favorite Track"
                  onClick={() => actions.toggleFavorite(track.id)}
                  className="shrink-0"
                  title="Favorite Track"
                >
                  <Heart className={`h-6 w-6 ${track.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                </IconButton>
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
                  <div className="w-full max-w-md mt-2 rounded-2xl border border-slate-800/80 bg-slate-900/95 p-3 flex items-center justify-between gap-3 shadow-lg">
                    <div className="flex items-center gap-3 overflow-hidden">
                      <CornerDownRight className="h-4 w-4 text-orange-400 shrink-0" />
                      <div className="truncate">
                        <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 block">
                          Up Next
                        </span>
                        <p className="text-xs font-bold text-slate-200 truncate">
                          {nextTrackObj.title} <span className="text-slate-400 font-normal">• {nextTrackObj.artist}</span>
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      variant="danger"
                      onClick={() => {
                        actions.removeFromQueue(nextTrackObj.id);
                        notify.info(`Skipped upcoming track: ${nextTrackObj.title}`);
                      }}
                      className="shrink-0"
                      title="Skip this upcoming song from queue"
                    >
                      Skip Up Next
                    </Button>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* MODE 2: KARAOKE SYNCED LYRICS STAGE */}
        {stageMode === 'lyrics' && (
          <div className="w-full max-w-4xl h-[75vh] max-h-[700px] rounded-3xl border border-slate-800/80 bg-slate-950/96 p-4 shadow-2xl overflow-hidden">
            <SyncedLyricsPanel compact={false} />
          </div>
        )}
      </main>

      {/* 4. MASTER DECK CONTROLS & PRECISION SEEKBAR */}
      <footer className="relative z-20 flex flex-col space-y-3 px-4 sm:px-8 py-4 border-t border-slate-800/80 bg-slate-950/95">
        {/* Playback Error Warning Banner */}
        {playbackError && (
          <div className="flex flex-wrap items-center justify-between rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-bold text-red-300 gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
              <span>{playbackError.message}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {track?.filePath && isTauri() && (
                <Button size="xs" variant="soft" onClick={async () => {
                  try {
                    const { chooseReplacementAudio } = await import('@/lib/audio/relinkLocalAudio');
                    const updated = await chooseReplacementAudio(track);
                    if (updated) actions.playTrack(updated);
                  } catch (error) {
                    notify.error('Could not link audio', error instanceof Error ? error.message : String(error));
                  }
                }}>Choose replacement audio</Button>
              )}
              {track && !(track.filePath && isTauri()) && (
                <>
                  <label className="rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 px-2.5 py-1 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer" title="Pick the audio file from your device to restore playback">
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>Restore Audio File</span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        notify.info('Restoring Track', `Reading audio payload for "${track.title}"...`);
                        try {
                          const buffer = await file.arrayBuffer();
                          const { detectAudioContainerAndMime } = await import('@/lib/audio/mediaInspector');
                          const bytes = new Uint8Array(buffer.slice(0, 512));
                          const info = detectAudioContainerAndMime(bytes);
                          const verifiedBlob = file.type && file.type.startsWith('audio/')
                            ? file
                            : new Blob([buffer], { type: info.mimeType });
                          const { audioStorage } = await import('@/lib/storage/indexedDb');
                          const { objectUrlRegistry } = await import('@/lib/storage/objectUrlRegistry');
                          await audioStorage.cacheTrackAudio(track.id, verifiedBlob, undefined, true, true);
                          const objectUrl = objectUrlRegistry.create(verifiedBlob, track.id);
                          const updatedTrack = { ...track, url: objectUrl, isOfflineCached: true };
                          await audioStorage.updateTrack(updatedTrack);
                          actions.updateState((prev) => ({
                            tracks: prev.tracks.map((t) => (t.id === track.id ? updatedTrack : t)),
                          }));
                          notify.success('Track Restored & Playing', `"${track.title}" audio restored.`);
                          actions.playTrack(updatedTrack);
                        } catch (err: any) {
                          notify.error('Restore Failed', err?.message || 'Could not restore file');
                        }
                      }}
                    />
                  </label>
                  <Button
                    type="button"
                    size="xs"
                    variant="soft"
                    onClick={async () => {
                      const { autoFixTrackAudio } = await import('@/lib/audio/mediaInspector');
                      notify.info('Auto-Fixing Track', `Repairing audio headers and format for "${track.title}"...`);
                      const res = await autoFixTrackAudio(track);
                      if (res.success && res.repairedTrack) {
                        actions.playTrack(res.repairedTrack);
                      } else {
                        notify.error('Fix Failed', res.message);
                      }
                    }}
                    leftIcon={<Wrench className="w-3.5 h-3.5" />}
                  >
                    Auto-Fix Song
                  </Button>
                </>
              )}
              <Button
                type="button"
                size="xs"
                variant="danger"
                onClick={() => actions.openMediaInspector()}
                leftIcon={<Activity className="w-3.5 h-3.5" />}
              >
                Inspect Health
              </Button>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => {
                  actions.toggleFullPlayer(false);
                  actions.setActiveTab('settings');
                }}
                title="View Full Playback & Demuxer Diagnostics Logs in Settings"
                leftIcon={<Terminal className="w-3.5 h-3.5 text-orange-400" />}
              >
                Diagnostics Logs
              </Button>
            </div>
          </div>
        )}

        {/* Precision Interactive Seek Scrub Bar (isolated leaf) */}
        <SeekBar duration={duration} variant="fullscreen" showTimeLabels />

        {/* Tactile Master Deck Playback Controls */}
        <div className="flex items-center justify-between w-full max-w-4xl mx-auto pt-1">
          {/* Left Actions: Volume Toggle */}
          <div className="flex items-center gap-2 relative">
            <IconButton
              type="button"
              size="md"
              variant="secondary"
              aria-label="Volume Control"
              onClick={() => setShowVolumeSlider((prev) => !prev)}
              className="rounded-full"
              title="Volume Control"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-red-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-orange-400" />
              )}
            </IconButton>

            {/* Popout Volume Slider */}
            {showVolumeSlider && (
              <div className="absolute left-12 bottom-0 z-30 flex items-center gap-2 rounded-2xl border border-slate-700/80 bg-slate-900/98 p-2 shadow-xl">
                <VolumeSlider size="sm" sliderClassName="w-24" showPercentage />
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
              aria-label="Toggle Shuffle"
              className={`focus-ring hit-44 relative flex h-10 w-10 items-center justify-center rounded-full border transition-colors cursor-pointer ${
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
              aria-label="Previous Track"
              className="focus-ring hit-44 flex h-12 w-12 items-center justify-center rounded-full border border-slate-700/60 bg-slate-900/90 text-slate-200 hover:text-white transition-colors shadow-md cursor-pointer"
              title="Previous Track"
            >
              <SkipBack className="h-5 w-5 fill-current" />
            </motion.button>

            {/* Master Giant Play/Pause Ring with Elastic Physics */}
            <motion.button
              type="button"
              {...physics.playButtonSpring}
              onClick={() => actions.togglePlayPause()}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="focus-ring hit-44 group relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-orange-500 via-rose-500 to-amber-400 text-slate-950 font-black shadow-[0_0_50px_var(--track-accent-glow-intense,var(--accent, #f97316))] cursor-pointer"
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
              aria-label="Next Track"
              className="focus-ring hit-44 flex h-12 w-12 items-center justify-center rounded-full border border-slate-700/60 bg-slate-900/90 text-slate-200 hover:text-white transition-colors shadow-md cursor-pointer"
              title="Next Track"
            >
              <SkipForward className="h-5 w-5 fill-current" />
            </motion.button>

            {/* Repeat */}
            <motion.button
              type="button"
              {...physics.iconButtonSpring}
              onClick={() => actions.cycleRepeatMode()}
              aria-label={`Repeat: ${repeatMode}`}
              className={`focus-ring hit-44 relative flex h-10 w-10 items-center justify-center rounded-full border transition-colors cursor-pointer ${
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
              aria-label="Add to Playlist"
              className="focus-ring hit-44 flex items-center gap-1.5 rounded-full border border-slate-700/60 bg-slate-900/80 px-3 py-2 text-xs font-bold text-slate-200 hover:text-white hover:border-slate-500 transition-colors shadow-md cursor-pointer"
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
          <div className="fixed inset-0 z-50 overflow-hidden">
            {/* Click-outside Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setShowQueueDrawer(false)}
              className="absolute inset-0 bg-black/75 cursor-pointer"
              aria-hidden="true"
            />

            {/* Slide-over Drawer Panel */}
            <motion.div
              initial={{ opacity: 0, x: '100%' }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: '100%' }}
              transition={{ duration: 0.22, ease: [0.1, 0.9, 0.2, 1] }}
              className="absolute inset-y-0 right-0 z-50 w-full sm:w-[420px] max-w-full border-l border-slate-800/80 bg-slate-950/98 p-4 sm:p-5 shadow-2xl flex flex-col justify-between"
            >
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-3 shrink-0">
                <div className="flex items-center gap-2">
                  <ListMusic className="h-5 w-5 text-orange-400" />
                  <h2 className="text-base font-extrabold text-white">Up Next Queue</h2>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-mono font-bold text-orange-400">
                    {queue.length}
                  </span>
                </div>
                <IconButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowQueueDrawer(false)}
                  aria-label="Close queue drawer"
                  className="rounded-full"
                >
                  <X className="h-4 w-4" />
                </IconButton>
              </div>

              {/* Polished, accessible unified QueueList */}
              <div className="flex-1 overflow-hidden py-2 min-h-0">
                <QueueList onClose={() => setShowQueueDrawer(false)} />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 6. EQUALIZER MODAL SHEET */}
      <Dialog
        isOpen={showEqModal}
        onClose={() => setShowEqModal(false)}
        title="Studio 10-Band Equalizer"
        ariaLabel="Studio 10-Band Equalizer"
        className="w-full max-w-2xl rounded-3xl border border-slate-700/80 bg-slate-900/98 p-6 shadow-2xl space-y-4"
      >
        <EqualizerView />
      </Dialog>

      {/* 8. AUDIO SPEC INSPECTOR MODAL */}
      <Dialog
        isOpen={showSpecModal}
        onClose={() => setShowSpecModal(false)}
        title="Audio Spec Inspector"
        ariaLabel="Audio Spec Inspector"
        className="w-full max-w-sm rounded-3xl border border-slate-700/80 bg-slate-900/98 p-6 shadow-2xl space-y-4 text-slate-200"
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
