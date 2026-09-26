'use client';

import React, { useState, useEffect, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Play, X, RotateCcw, Timer } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

const AUTO_DISMISS_DURATION_MS = 10000;

export function ResumeLeftOffBanner() {
  const [{ lastLeftOffSession }, actions] = usePlayerStore((s) => ({
    lastLeftOffSession: s.lastLeftOffSession,
  }));

  const [timeLeftMs, setTimeLeftMs] = useState(AUTO_DISMISS_DURATION_MS);
  const [isHovered, setIsHovered] = useState(false);
  const startTimeRef = useRef<number | null>(null);
  const remainingTimeOnPauseRef = useRef<number>(AUTO_DISMISS_DURATION_MS);

  const isVisible = Boolean(
    lastLeftOffSession &&
    !lastLeftOffSession.dismissed &&
    lastLeftOffSession.currentTime > 2
  );

  // 10-Second Auto-dismiss Countdown Timer with Hover Pause
  useEffect(() => {
    if (!isVisible) return;
    if (isHovered) {
      startTimeRef.current = null;
      return;
    }

    startTimeRef.current = performance.now();
    const interval = setInterval(() => {
      if (!startTimeRef.current) return;
      const elapsed = performance.now() - startTimeRef.current;
      const currentRemaining = Math.max(0, remainingTimeOnPauseRef.current - elapsed);
      setTimeLeftMs(currentRemaining);

      if (currentRemaining <= 0) {
        clearInterval(interval);
        actions.dismissLastLeftOffBanner();
      }
    }, 60);

    return () => {
      clearInterval(interval);
      if (startTimeRef.current) {
        const elapsed = performance.now() - startTimeRef.current;
        remainingTimeOnPauseRef.current = Math.max(0, remainingTimeOnPauseRef.current - elapsed);
      }
    };
  }, [isVisible, isHovered, actions]);

  if (!isVisible || !lastLeftOffSession) {
    return null;
  }

  const { track, currentTime, activeTab } = lastLeftOffSession;

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const getTabLabel = (tab: string) => {
    switch (tab) {
      case 'library':
        return 'Music Library';
      case 'artists':
        return 'Artists Hub';
      case 'drives':
        return 'Remote Drives';
      case 'ai_magic':
        return 'AI Audio Lab';
      case 'tagging':
        return 'Smart Identification';
      case 'playlists':
        return 'Playlists Vault';
      case 'equalizer':
        return '10-Band Equalizer';
      case 'keys':
        return 'API Keys Studio';
      case 'offline':
        return 'Offline Vault';
      case 'settings':
        return 'Settings';
      default:
        return 'Library';
    }
  };

  const secondsRemaining = Math.ceil(timeLeftMs / 1000);
  const progressPercent = Math.max(0, Math.min(100, (timeLeftMs / AUTO_DISMISS_DURATION_MS) * 100));

  return (
    <AnimatePresence>
      <motion.aside
        id="resume-left-off-hover-modal"
        initial={{ opacity: 0, y: 30, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.95 }}
        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className="fixed bottom-24 sm:bottom-22 right-3 sm:right-6 z-40 max-w-sm sm:max-w-md w-[calc(100vw-1.5rem)] sm:w-auto overflow-hidden rounded-2xl border border-orange-500/40 bg-slate-900/95 p-4 shadow-2xl backdrop-blur-2xl ring-1 ring-white/10"
        aria-live="polite"
        role="dialog"
        aria-label="Resume Left Off Session"
      >
        {/* Subtle Ambient Background Mesh */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-orange-500/10 via-transparent to-rose-500/10 opacity-70" />

        <div className="relative z-10 flex items-start justify-between gap-3">
          {/* Track Cover / Icon */}
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-tr from-orange-500 to-rose-500 text-white shadow-lg shadow-orange-500/20">
            {track.coverArt ? (
              <img
                src={track.coverArt}
                alt={track.title}
                className="h-full w-full object-cover"
                loading="eager"
              />
            ) : (
              <RotateCcw className="h-5 w-5" />
            )}
            <div className="absolute inset-0 bg-black/20" />
            <RotateCcw className="absolute bottom-1 right-1 h-3.5 w-3.5 text-white/90 drop-shadow" />
          </div>

          {/* Session Details */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/20 border border-orange-500/40 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-orange-400">
                <RotateCcw className="h-2.5 w-2.5" />
                Resume Session
              </span>

              {/* 10-Second Auto-dismiss Pill */}
              <span
                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold transition-colors ${
                  isHovered
                    ? 'bg-slate-800 text-slate-400 border border-slate-700'
                    : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                }`}
                title={isHovered ? 'Timer paused on hover' : `Auto-closes in ${secondsRemaining}s`}
              >
                <Timer className="h-2.5 w-2.5" />
                <span>{isHovered ? 'Paused' : `${secondsRemaining}s`}</span>
              </span>
            </div>

            <p className="mt-1 text-xs font-bold text-white truncate">
              {track.title}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {track.artist} • <span className="font-semibold text-slate-300">{getTabLabel(activeTab)}</span>
            </p>
          </div>

          {/* Dismiss Button */}
          <button
            type="button"
            id="btn-dismiss-resume-modal"
            onClick={() => actions.dismissLastLeftOffBanner()}
            className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
            title="Dismiss"
            aria-label="Dismiss resume prompt"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Action Button */}
        <div className="relative z-10 mt-3 flex items-center gap-2">
          <button
            type="button"
            id="btn-resume-playback-modal"
            onClick={() => actions.resumeLastLeftOff()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 hover:from-orange-600 hover:to-pink-600 px-3.5 py-2 text-xs font-black text-white shadow-lg shadow-orange-500/25 transition-all hover:scale-[1.02] active:scale-98"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Resume Playing ({formatTime(currentTime)})</span>
          </button>
        </div>

        {/* 10-Second Auto-dismiss Progress Bar along bottom */}
        <div
          className="absolute bottom-0 left-0 right-0 h-1 bg-slate-800/80 overflow-hidden"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`h-full transition-all ease-linear ${
              isHovered
                ? 'bg-slate-500'
                : 'bg-gradient-to-r from-orange-500 to-rose-500'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </motion.aside>
    </AnimatePresence>
  );
}

