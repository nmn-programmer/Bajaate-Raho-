'use client';

import React, { useEffect, useState, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Play, X, RotateCcw, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type { Track } from '@/types/audio';

const COUNTDOWN_DURATION_MS = 5000;

interface SessionData {
  track: Track;
  currentTime: number;
  activeTab: string;
}

function ActiveFloatingBanner({
  session,
  actions,
}: {
  session: SessionData;
  actions: {
    resumeLastLeftOff: () => void;
    dismissLastLeftOffBanner: () => void;
  };
}) {
  const [timeLeftMs, setTimeLeftMs] = useState(COUNTDOWN_DURATION_MS);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const startTime = Date.now();
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, COUNTDOWN_DURATION_MS - elapsed);
      setTimeLeftMs(remaining);

      if (remaining <= 0) {
        clearInterval(interval);
        actions.dismissLastLeftOffBanner();
      }
    }, 40);

    timerRef.current = interval;

    return () => {
      clearInterval(interval);
    };
  }, [actions]);

  const { track, currentTime, activeTab } = session;

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const getTabLabel = (tab: string) => {
    switch (tab) {
      case 'library':
        return 'Music Library';
      case 'drives':
        return 'Remote Drives';
      case 'ai_magic':
        return 'AI Audio Lab';
      case 'tagging':
        return 'Batch Tagging';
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

  // Circular progress math (radius = 14, circumference = 2 * pi * 14 = 87.964)
  const radius = 14;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(1, Math.max(0, timeLeftMs / COUNTDOWN_DURATION_MS));
  const strokeDashoffset = circumference * (1 - progress);
  const secondsRemaining = Math.max(1, Math.ceil(timeLeftMs / 1000));

  const handleResume = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    actions.resumeLastLeftOff();
  };

  const handleDismiss = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    actions.dismissLastLeftOffBanner();
  };

  return (
    <motion.aside
      id="resume-left-off-floating-modal"
      role="dialog"
      aria-label="Resume Left Off Session"
      initial={{ opacity: 0, y: 28, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20, scale: 0.94 }}
      transition={{ type: 'spring', damping: 24, stiffness: 320 }}
      className="fixed bottom-24 sm:bottom-28 right-3 sm:right-6 md:right-8 z-50 max-w-[calc(100vw-1.5rem)] sm:max-w-md w-full sm:w-[420px] pointer-events-auto"
    >
      <div className="relative overflow-hidden rounded-2xl border border-orange-500/40 bg-slate-950/95 p-4 shadow-2xl shadow-black/80 backdrop-blur-xl ring-1 ring-white/10 transition-all">
        {/* Ambient Glow Accent */}
        <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-orange-500/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-10 -left-10 h-32 w-32 rounded-full bg-rose-500/15 blur-2xl" />

        {/* Top Bar: Badge, Countdown indicator, and Circular Close Button */}
        <div className="relative z-10 flex items-center justify-between gap-3 mb-2.5">
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 rounded-full bg-orange-500/20 border border-orange-500/35 px-2.5 py-0.5 text-[10px] font-extrabold text-orange-400 uppercase tracking-wider shadow-sm">
              <Sparkles className="h-3 w-3 text-orange-400" />
              Resume Session
            </span>
            <span className="text-[11px] font-medium text-slate-400 font-mono">
              {secondsRemaining}s
            </span>
          </div>

          {/* Circular Countdown Progress with centered Close Button */}
          <div className="relative flex items-center justify-center">
            <svg className="h-9 w-9 -rotate-90 transform" viewBox="0 0 36 36">
              <defs>
                <linearGradient id="timer-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#f97316" />
                  <stop offset="100%" stopColor="#f43f5e" />
                </linearGradient>
              </defs>
              {/* Background Ring Track */}
              <circle
                cx="18"
                cy="18"
                r={radius}
                className="stroke-slate-800"
                strokeWidth="2.5"
                fill="none"
              />
              {/* Animated Countdown Ring */}
              <circle
                cx="18"
                cy="18"
                r={radius}
                stroke="url(#timer-gradient)"
                strokeWidth="2.5"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                fill="none"
                className="transition-all duration-75 ease-linear"
              />
            </svg>

            <button
              id="resume-modal-dismiss-btn"
              onClick={handleDismiss}
              className="absolute flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:text-white hover:bg-white/10 active:scale-90 transition-all"
              title={`Close (${secondsRemaining}s remaining)`}
              aria-label="Dismiss session resume prompt"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Track Details & Position */}
        <div className="relative z-10 flex items-center gap-3 mb-3.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-orange-500 to-rose-500 text-white shadow-md shadow-orange-500/20">
            <RotateCcw className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">
              {track.title} <span className="text-slate-400 font-normal">by {track.artist}</span>
            </p>
            <p className="text-[11px] text-slate-300 mt-0.5 truncate">
              Resume at <span className="font-mono font-bold text-orange-400">{formatTime(currentTime)}</span> in <span className="font-semibold text-slate-200">{getTabLabel(activeTab)}</span>
            </p>
          </div>
        </div>

        {/* Actions: Resume CTA */}
        <div className="relative z-10 flex items-center gap-2">
          <button
            id="resume-modal-continue-btn"
            onClick={handleResume}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 hover:from-orange-600 hover:to-pink-600 px-4 py-2 text-xs font-black text-white shadow-lg shadow-orange-500/25 transition-all hover:scale-[1.02] active:scale-[0.98]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Continue Playing from {formatTime(currentTime)}</span>
          </button>
        </div>
      </div>
    </motion.aside>
  );
}

export function ResumeLeftOffBanner() {
  const [{ lastLeftOffSession }, actions] = usePlayerStore((s) => ({
    lastLeftOffSession: s.lastLeftOffSession,
  }));

  const isVisible = Boolean(
    lastLeftOffSession &&
    !lastLeftOffSession.dismissed &&
    lastLeftOffSession.currentTime > 2
  );

  return (
    <AnimatePresence>
      {isVisible && lastLeftOffSession && (
        <ActiveFloatingBanner
          key={`${lastLeftOffSession.track.id}-${lastLeftOffSession.currentTime}`}
          session={lastLeftOffSession}
          actions={actions}
        />
      )}
    </AnimatePresence>
  );
}

