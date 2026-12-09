'use client';

/*
 * Render the Resume Left Off Banner interface in the ResumeLeftOffBanner.tsx area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/store/playerStore.ts`, `components/ui/index.ts`.
 */

import React, { useState, useEffect, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Button, IconButton } from '@/components/ui';
import { Play, X, RotateCcw, Timer } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { setVisibleInterval } from '@/lib/utils/visibleInterval';

const AUTO_DISMISS_DURATION_MS = 10000;

export function ResumeLeftOffBanner() {
  const [{ lastLeftOffSession }, actions] = usePlayerStore((s) => ({
    lastLeftOffSession: s.lastLeftOffSession,
  }));

  const [remainingSec, setRemainingSec] = useState(10);
  const [isHovered, setIsHovered] = useState(false);
  const remainingTimeMsRef = useRef<number>(AUTO_DISMISS_DURATION_MS);
  const startTimeRef = useRef<number | null>(null);

  const isVisible = Boolean(
    lastLeftOffSession &&
    !lastLeftOffSession.dismissed &&
    lastLeftOffSession.currentTime > 2
  );

  // Auto-dismiss timeout + 1s text ticker (zero high-frequency setInterval)
  useEffect(() => {
    if (!isVisible) return;

    if (isHovered) {
      if (startTimeRef.current !== null) {
        const elapsed = performance.now() - startTimeRef.current;
        remainingTimeMsRef.current = Math.max(0, remainingTimeMsRef.current - elapsed);
        startTimeRef.current = null;
      }
      return;
    }

    startTimeRef.current = performance.now();
    const currentRemaining = remainingTimeMsRef.current;

    const timeout = setTimeout(() => {
      actions.dismissLastLeftOffBanner();
    }, currentRemaining);

    // Update remaining seconds display once per second
    const disposeTicker = setVisibleInterval(() => {
      if (startTimeRef.current !== null) {
        const elapsed = performance.now() - startTimeRef.current;
        const currentMs = Math.max(0, remainingTimeMsRef.current - elapsed);
        setRemainingSec(Math.ceil(currentMs / 1000));
      }
    }, 1000);

    return () => {
      clearTimeout(timeout);
      disposeTicker();
      if (startTimeRef.current !== null) {
        const elapsed = performance.now() - startTimeRef.current;
        remainingTimeMsRef.current = Math.max(0, remainingTimeMsRef.current - elapsed);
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
        return 'Library';
      case 'settings':
        return 'Settings';
      default:
        return 'Library';
    }
  };

  const progressPercent = Math.max(0, Math.min(100, (remainingSec / 10) * 100));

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
        className="pointer-events-auto relative max-w-sm sm:max-w-md w-full sm:w-96 overflow-hidden rounded-2xl border border-orange-500/40 bg-slate-900 p-4 shadow-2xl"
        aria-live="polite"
        role="status"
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
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/20 border border-orange-500/40 px-2 py-0.5 text-2xs font-black uppercase tracking-wider text-orange-400">
                <RotateCcw className="h-2.5 w-2.5" />
                Resume Session
              </span>

              {/* 10-Second Auto-dismiss Pill */}
              <span
                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-2xs font-bold transition-colors ${
                  isHovered
                    ? 'bg-slate-800 text-slate-400 border border-slate-700'
                    : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                }`}
                title={isHovered ? 'Timer paused on hover' : `Auto-closes in ${remainingSec}s`}
              >
                <Timer className="h-2.5 w-2.5" />
                <span>{isHovered ? 'Paused' : `${remainingSec}s`}</span>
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
          <IconButton
            type="button"
            id="btn-dismiss-resume-modal"
            size="sm"
            variant="ghost"
            onClick={() => actions.dismissLastLeftOffBanner()}
            tooltip="Dismiss"
            aria-label="Dismiss resume prompt"
            icon={<X className="h-4 w-4" />}
          />
        </div>

        {/* Action Button */}
        <div className="relative z-10 mt-3 flex items-center gap-2">
          <Button
            type="button"
            id="btn-resume-playback-modal"
            variant="primary"
            size="sm"
            onClick={() => actions.resumeLastLeftOff()}
            leftIcon={<Play className="h-3.5 w-3.5 fill-current" />}
            className="w-full"
          >
            Resume Playing ({formatTime(currentTime)})
          </Button>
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
            className={`h-full transition-all duration-1000 ease-linear ${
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
