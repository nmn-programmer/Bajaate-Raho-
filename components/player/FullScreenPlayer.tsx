'use client';

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { AudioVisualizer } from '@/components/visualizer/AudioVisualizer';
import { SyncedLyricsPanel } from '@/components/lyrics/SyncedLyricsPanel';
import { EqualizerView } from '@/components/workspace/EqualizerView';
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
      currentTime,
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
    },
    actions,
  ] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    currentTime: s.currentTime,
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
  }));
  const [showLyricsSheet, setShowLyricsSheet] = useState(false);
  const [showEqModal, setShowEqModal] = useState(false);
  const [showDspSheet, setShowDspSheet] = useState(false);
  const [showQueueSheet, setShowQueueSheet] = useState(false);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [showAddTrackSelect, setShowAddTrackSelect] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const lastTapRef = useRef<number>(0);
  const isDraggingSeekRef = useRef<boolean>(false);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState<number | null>(null);

  // Strict Body Scroll Lock when modal is open (Issue 4)
  useEffect(() => {
    const originalStyle = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalStyle;
    };
  }, []);

  if (!track) return null;

  const isCached = cachedOfflineTrackIds.includes(track.id);
  const displayTime = scrubTime !== null ? scrubTime : currentTime;
  const progressPercent = duration > 0 ? (displayTime / duration) * 100 : 0;

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // Touch Gesture Handling
  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
    setTouchStartY(e.touches[0].clientY);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null || touchStartY === null) return;
    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const diffX = endX - touchStartX;
    const diffY = endY - touchStartY;

    // Horizontal Swipe (Next / Prev track)
    if (Math.abs(diffX) > 60 && Math.abs(diffY) < 40) {
      if (diffX < 0) {
        actions.nextTrack();
      } else {
        actions.prevTrack();
      }
    }

    // Vertical Swipe Down (Collapse Player)
    if (diffY > 80 && Math.abs(diffX) < 50) {
      actions.toggleFullPlayer(false);
    }

    setTouchStartX(null);
    setTouchStartY(null);
  };

  // Double-tap on artwork to trigger Instant AI Recognition
  const handleArtworkTap = () => {
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 320;
    if (now - lastTapRef.current < DOUBLE_TAP_DELAY) {
      actions.identifyTrackWithAI(track.id).catch(console.warn);
    }
    lastTapRef.current = now;
  };

  // Smooth Seek Bar Handler with Pointer Scrubbing & Dragging
  const handleSeekPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    setScrubTime(ratio * duration);
  };

  const handleSeekPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    setScrubTime(ratio * duration);
  };

  const handleSeekPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isScrubbing) {
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const ratio = Math.max(0, Math.min(1, clickX / rect.width));
      const targetTime = ratio * duration;
      actions.seekTo(targetTime);
      setIsScrubbing(false);
      setScrubTime(null);
    }
  };

      {/* Direct download track to device */}
  const handleDownloadTrack = async () => {
    try {
      const response = await fetch(track.url);
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `${track.artist} - ${track.title}.${track.format || 'mp3'}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      const link = document.createElement('a');
      link.href = track.url;
      link.download = `${track.artist} - ${track.title}.${track.format || 'mp3'}`;
      link.target = '_blank';
      link.click();
    }
  };

  const moveQueueItem = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= queue.length) return;
    const nextQueue = [...queue];
    const [removed] = nextQueue.splice(fromIdx, 1);
    nextQueue.splice(toIdx, 0, removed);
    actions.reorderQueue(nextQueue);
  };

  return (
    <motion.div
      id="fullscreen-player-modal"
      initial={{ opacity: 0, scale: 0.96, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: 20 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden p-4 sm:p-8 backdrop-blur-3xl bg-slate-950/90 text-white transition-all"
      style={{
        background: dynamicColors.bgGradient,
      }}
    >
      {/* Top Bar Navigation */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => actions.toggleFullPlayer(false)}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-black/40 backdrop-blur-md text-white hover:bg-black/60 active:scale-95 transition-all"
        >
          <ChevronDown className="h-6 w-6" />
        </button>

        <div className="text-center">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Playing From {track.source.toUpperCase()}
          </span>
          <p className="text-xs font-semibold text-slate-200 truncate max-w-[200px]">
            {track.album || 'Single Track'}
          </p>
        </div>

        {/* EQ & DSP Modal Trigger */}
        <button
          onClick={() => setShowEqModal(true)}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-black/40 backdrop-blur-md text-white hover:bg-black/60 active:scale-95 transition-all"
        >
          <Sliders className="h-5 w-5 text-orange-400" />
        </button>
      </div>

      {/* Main Center Area: Large Glowing Artwork & Visualizer */}
      <div className="my-auto flex flex-col items-center justify-center px-4">
        <div
          onClick={handleArtworkTap}
          className="relative group cursor-pointer max-w-[280px] sm:max-w-[340px] w-full aspect-square rounded-3xl overflow-hidden shadow-2xl border border-white/10"
          style={{
            boxShadow: `0 20px 60px ${dynamicColors.glow}`,
          }}
        >
          <img
            src={track.coverArt}
            alt={track.title}
            loading="lazy"
            decoding="async"
            className={`w-full h-full object-cover select-none transition-transform duration-700 ${
              isPlaying ? 'scale-105' : 'scale-100'
            }`}
          />

          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />

          {/* Double Tap Hint badge */}
          <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-md border border-white/10 rounded-full px-2.5 py-1 text-[10px] font-semibold text-orange-300 flex items-center gap-1 opacity-90">
            <Sparkles className="h-3 w-3 text-orange-400" />
            Double-tap for AI
          </div>

          {/* Source protocol badge */}
          <div className="absolute top-3 right-3 bg-black/60 backdrop-blur-md border border-white/10 rounded-full px-2.5 py-1 text-[10px] font-mono text-slate-300">
            {track.format.toUpperCase()}
          </div>

          {/* Spectrum Overlay at bottom of artwork */}
          <div className="absolute bottom-2 left-4 right-4 opacity-80 pointer-events-none">
            <AudioVisualizer height={32} mode={audioSettings.visualizerMode} />
          </div>
        </div>

        {/* Track Title, Artist, & Badges */}
        <div className="mt-6 w-full max-w-[340px] text-center space-y-1">
          <div className="flex items-center justify-center gap-2">
            <h2 className="text-xl sm:text-2xl font-black text-white truncate drop-shadow-md">
              {track.title}
            </h2>
            <button
              onClick={() => actions.toggleFavorite(track.id)}
              className="text-slate-400 hover:text-rose-400 transition-colors"
            >
              <Heart
                className={`h-5 w-5 ${track.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`}
              />
            </button>
          </div>
          <p className="text-sm font-semibold text-slate-300 truncate">{track.artist}</p>

          {/* Audio Intelligence Pill Badges */}
          <div className="mt-2 flex items-center justify-center gap-2 text-[11px] font-medium text-slate-300">
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 border border-white/10 flex items-center gap-1">
              <Zap className="h-3 w-3 text-orange-400" />
              {track.energy || 85}% Energy
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 border border-white/10 flex items-center gap-1">
              <Activity className="h-3 w-3 text-rose-400" />
              {track.bpm || 128} BPM
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 border border-white/10">
              {track.musicalKey || 'G Minor'}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Controls Area */}
      <div className="w-full max-w-lg mx-auto space-y-4">
        {/* Playback Error Alert Banner (Issue 13) */}
        {playbackError && (
          <div className="p-3 rounded-2xl bg-rose-950/90 border border-rose-500/50 backdrop-blur-xl shadow-xl space-y-2 animate-fadeIn">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                <span className="text-xs font-bold truncate">Stream Failed: {playbackError.trackTitle}</span>
              </div>
              <button
                onClick={() => actions.clearPlaybackError()}
                className="text-slate-400 hover:text-white p-0.5 rounded-full"
                title="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-rose-200/90 leading-tight">
              {playbackError.message}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => actions.retryPlayback()}
                className="flex-1 py-1 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 active:scale-95 text-[11px] font-bold text-white flex items-center justify-center gap-1.5 transition-all shadow-md"
              >
                <RefreshCw className="h-3 w-3" /> Retry Stream
              </button>
              <button
                onClick={() => actions.nextTrack()}
                className="py-1 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200"
              >
                Skip Track
              </button>
            </div>
          </div>
        )}

        {/* Seek Bar with Drag & Touch Scrubbing */}
        <div className="space-y-1.5 select-none">
          <div
            onPointerDown={handleSeekPointerDown}
            onPointerMove={handleSeekPointerMove}
            onPointerUp={handleSeekPointerUp}
            className="group relative h-2.5 w-full cursor-pointer rounded-full bg-white/20 hover:h-3.5 transition-all touch-none"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-orange-400 to-rose-400 relative"
              style={{ width: `${progressPercent}%` }}
            >
              <span className="absolute right-0 top-1/2 -translate-y-1/2 h-4 w-4 rounded-full bg-white shadow-md transition-transform" />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs font-mono text-slate-300">
            <span>{formatTime(displayTime)}</span>
            <span>-{formatTime(Math.max(0, duration - displayTime))}</span>
          </div>
        </div>

        {/* Transport Buttons */}
        <div className="flex items-center justify-between px-2">
          <button
            onClick={() => actions.toggleShuffle()}
            className={`p-2 transition-colors ${
              shuffle ? 'text-orange-400 font-bold' : 'text-slate-400'
            }`}
          >
            <Shuffle className="h-5 w-5" />
          </button>

          <button
            onClick={() => actions.prevTrack()}
            className="p-2 text-white active:scale-90 transition-transform"
          >
            <SkipBack className="h-7 w-7" />
          </button>

          <button
            id="btn-fullscreen-play-pause"
            onClick={() => actions.togglePlayPause()}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-orange-500 via-rose-500 to-pink-500 text-white shadow-xl shadow-orange-500/40 hover:scale-105 active:scale-95 transition-all"
          >
            {isPlaying ? (
              <Pause className="h-7 w-7 fill-current" />
            ) : (
              <Play className="h-7 w-7 fill-current ml-1" />
            )}
          </button>

          <button
            onClick={() => actions.nextTrack()}
            className="p-2 text-white active:scale-90 transition-transform"
          >
            <SkipForward className="h-7 w-7" />
          </button>

          <button
            onClick={() => actions.cycleRepeatMode()}
            className={`p-2 transition-colors ${
              repeatMode !== 'off' ? 'text-orange-400 font-bold' : 'text-slate-400'
            }`}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="h-5 w-5" />
            ) : (
              <Repeat className="h-5 w-5" />
            )}
          </button>
        </div>

        {/* Quick Drawer Toggles */}
        <div className="flex items-center justify-around pt-2 border-t border-white/10">
          <button
            onClick={() => setShowQueueSheet(true)}
            className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-all"
          >
            <ListMusic className="h-3.5 w-3.5 text-amber-400" />
            <span>Queue ({queue.length})</span>
          </button>

          <button
            onClick={() => setShowLyricsSheet(true)}
            className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-all"
          >
            <Mic2 className="h-3.5 w-3.5 text-orange-400" />
            <span>Lyrics</span>
          </button>

          {/* DSP & Speed Quick Sheet Trigger */}
          <button
            onClick={() => setShowDspSheet(true)}
            className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-all"
          >
            <Gauge className="h-3.5 w-3.5 text-pink-400" />
            <span>{audioSettings.playbackSpeed || 1.0}x</span>
          </button>

          <button
            onClick={() => actions.identifyTrackWithAI(track.id)}
            disabled={isAiProcessing}
            className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-orange-500 to-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-orange-500/20 active:scale-95 transition-all"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI Identify</span>
          </button>
        </div>
      </div>

      {/* Up Next Queue Sheet Overlay */}
      {showQueueSheet && (
        <div className="fixed inset-0 z-60 bg-black/80 backdrop-blur-2xl flex flex-col justify-end animate-fadeIn">
          <div className="h-[82vh] w-full rounded-t-3xl bg-slate-900 border-t border-slate-700 p-4 sm:p-5 flex flex-col justify-between overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <ListMusic className="h-5 w-5 text-amber-400" />
                <div>
                  <h3 className="text-base font-bold text-white">Up Next / Playing Queue</h3>
                  <p className="text-xs text-slate-400">{queue.length} Tracks &bull; Drag or use arrows to reorder</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowAddTrackSelect(!showAddTrackSelect)}
                  className={`flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                    showAddTrackSelect
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Track</span>
                </button>
                <button
                  onClick={() => actions.clearQueue()}
                  className="flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-bold text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </button>
                <button
                  onClick={() => setShowQueueSheet(false)}
                  className="rounded-full bg-slate-800 p-1.5 text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Quick Add From Library Drawer */}
            {showAddTrackSelect && (
              <div className="my-2 p-3 rounded-2xl bg-slate-950/80 border border-slate-800 max-h-40 overflow-y-auto space-y-1.5 scrollbar-thin">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Add From Library to Queue
                </p>
                {tracks.map((t) => {
                  const inQueue = queue.some((q) => q.id === t.id);
                  return (
                    <div
                      key={t.id}
                      className="flex items-center justify-between p-1.5 rounded-lg bg-slate-900/60 hover:bg-slate-800 text-xs"
                    >
                      <div className="flex items-center gap-2 truncate min-w-0">
                        <img src={t.coverArt} alt="" loading="lazy" decoding="async" className="h-7 w-7 rounded object-cover shrink-0" />
                        <span className="truncate text-slate-200">{t.title} - {t.artist}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => {
                            actions.playNext(t);
                          }}
                          className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/40 text-amber-300 text-[10px] font-semibold flex items-center gap-0.5"
                          title="Play Next"
                        >
                          <CornerDownRight className="h-3 w-3" /> Play Next
                        </button>
                        <button
                          onClick={() => {
                            actions.addToQueue(t);
                          }}
                          className="px-2 py-0.5 rounded bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-semibold"
                        >
                          {inQueue ? 'Add +' : 'Add'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Queue List with HTML5 Drag-and-Drop & Mobile Arrows */}
            <div className="flex-1 overflow-y-auto py-2 space-y-1.5 divide-y divide-slate-800/40 scrollbar-thin">
              {queue.map((qTrack, idx) => {
                const isCurrent = qTrack.id === track.id;
                return (
                  <div
                    key={`${qTrack.id}-${idx}`}
                    draggable={true}
                    onDragStart={() => setDraggedIdx(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverIdx(idx);
                    }}
                    onDragEnd={() => {
                      setDraggedIdx(null);
                      setDragOverIdx(null);
                    }}
                    onDrop={() => {
                      if (draggedIdx !== null) {
                        moveQueueItem(draggedIdx, idx);
                        setDraggedIdx(null);
                        setDragOverIdx(null);
                      }
                    }}
                    onClick={() => actions.playTrack(qTrack, queue)}
                    className={`group flex items-center justify-between p-2.5 sm:p-3 rounded-xl cursor-pointer transition-all ${
                      isCurrent
                        ? 'bg-amber-500/10 border border-amber-500/40 text-amber-300 font-bold'
                        : dragOverIdx === idx
                        ? 'bg-slate-800 border-2 border-dashed border-orange-400'
                        : 'bg-slate-950/60 hover:bg-slate-800/80 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {/* Drag Handle */}
                      <span
                        className="cursor-grab text-slate-600 hover:text-slate-300 shrink-0"
                        title="Drag to reorder"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <GripVertical className="h-4 w-4" />
                      </span>

                      <span className="text-xs font-mono font-bold text-slate-500 w-4 text-center shrink-0">
                        {isCurrent ? '▶' : idx + 1}
                      </span>
                      <img
                        src={qTrack.coverArt}
                        alt={qTrack.title}
                        loading="lazy"
                        decoding="async"
                        className="h-10 w-10 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className={`text-xs truncate ${isCurrent ? 'font-bold text-amber-400' : 'text-white'}`}>
                          {qTrack.title}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">{qTrack.artist}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      {/* Mobile & Touch Reorder Up / Down */}
                      <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          disabled={idx === 0}
                          onClick={() => moveQueueItem(idx, idx - 1)}
                          className="p-1 rounded text-slate-500 hover:text-slate-200 disabled:opacity-20 hover:bg-slate-800"
                          title="Move up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          disabled={idx === queue.length - 1}
                          onClick={() => moveQueueItem(idx, idx + 1)}
                          className="p-1 rounded text-slate-500 hover:text-slate-200 disabled:opacity-20 hover:bg-slate-800"
                          title="Move down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Play Next action (Issue 2) */}
                      {!isCurrent && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            actions.playNext(qTrack);
                          }}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-amber-300 flex items-center gap-1"
                          title="Play Next after current track"
                        >
                          <CornerDownRight className="h-3 w-3" />
                          <span className="hidden sm:inline">Play Next</span>
                        </button>
                      )}

                      <span className="text-xs font-mono text-slate-500 hidden sm:inline">
                        {formatTime(qTrack.duration)}
                      </span>

                      {!isCurrent && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            actions.removeFromQueue(qTrack.id);
                          }}
                          className="p-1 text-slate-500 hover:text-rose-400"
                          title="Remove from queue"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Synced Lyrics Bottom Sheet Overlay */}
      {showLyricsSheet && (
        <div className="fixed inset-0 z-60 bg-black/80 backdrop-blur-xl flex flex-col justify-end animate-fadeIn">
          <div className="h-[75vh] w-full rounded-t-3xl bg-slate-900 border-t border-slate-700/80 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Mic2 className="h-4 w-4 text-orange-400" />
                <h3 className="text-sm font-bold text-white">Synchronized Karaoke Lyrics</h3>
              </div>
              <button
                onClick={() => setShowLyricsSheet(false)}
                className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="flex-1 overflow-hidden">
              <SyncedLyricsPanel />
            </div>
          </div>
        </div>
      )}

      {/* DSP & Speed Quick Sheet */}
      {showDspSheet && (
        <div
          className="fixed inset-0 z-60 bg-black/80 backdrop-blur-xl flex flex-col justify-end animate-fadeIn"
          onClick={() => setShowDspSheet(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-slate-900 border-t border-slate-700/80 p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Gauge className="h-4 w-4 text-orange-400" />
                Playback Speed & Sleep Timer
              </h3>
              <button
                onClick={() => setShowDspSheet(false)}
                className="rounded-full bg-slate-800 p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Speed Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Playback Speed
              </label>
              <div className="grid grid-cols-5 gap-2">
                {[0.75, 1.0, 1.25, 1.5, 2.0].map((s) => (
                  <button
                    key={s}
                    onClick={() => actions.setPlaybackSpeed(s)}
                    className={`py-2 rounded-xl text-xs font-bold transition-all ${
                      (audioSettings.playbackSpeed || 1.0) === s
                        ? 'bg-gradient-to-r from-orange-500 to-rose-500 text-white font-black'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>

            {/* Sleep Timer Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Sleep Timer / Auto-Stop
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {[
                  { label: 'Off', secs: null },
                  { label: '15m', secs: 15 * 60 },
                  { label: '30m', secs: 30 * 60 },
                  { label: '45m', secs: 45 * 60 },
                  { label: '1h', secs: 60 * 60 },
                  { label: 'End of Track', secs: -1 },
                ].map((opt) => {
                  const isSelected =
                    opt.secs === null
                      ? audioSettings.sleepTimerDuration === null
                      : audioSettings.sleepTimerDuration === opt.secs;
                  return (
                    <button
                      key={opt.label}
                      onClick={() => actions.setSleepTimer(opt.secs)}
                      className={`py-2 rounded-xl text-xs font-bold transition-all ${
                        isSelected
                          ? 'bg-orange-500 text-slate-950 font-black'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 10-Band EQ Modal from Expanded Player */}
      {showEqModal && (
        <div
          className="fixed inset-0 z-60 bg-black/85 backdrop-blur-2xl flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShowEqModal(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Sliders className="h-5 w-5 text-orange-400" />
                DSP Equalizer & Studio Processing
              </h3>
              <button
                onClick={() => setShowEqModal(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <EqualizerView />
          </div>
        </div>
      )}
    </motion.div>
  );
}
