'use client';

import React, { useEffect, useRef, useState, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { Sparkles, Mic2, Music, RefreshCw, Volume2, SlidersHorizontal, RotateCcw, Target, ChevronDown, ChevronUp } from 'lucide-react';

interface SyncedLyricsPanelProps {
  compact?: boolean;
}

export function SyncedLyricsPanel({ compact = false }: SyncedLyricsPanelProps) {
  const [{ currentTrack, activeLyricIndex, isAiProcessing }, actions] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    activeLyricIndex: s.activeLyricIndex,
    isAiProcessing: s.isAiProcessing,
  }));
  const activeLineRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [showSyncControls, setShowSyncControls] = useState<boolean>(true);

  const lyrics = (currentTrack?.parsedLyrics && currentTrack.parsedLyrics.length > 0)
    ? currentTrack.parsedLyrics
    : (currentTrack?.lrcLyrics ? parseLrcLyrics(currentTrack.lrcLyrics) : []);
  const currentOffsetMs = currentTrack?.lyricsSyncOffsetMs || 0;
  const currentOffsetSec = (currentOffsetMs / 1000).toFixed(1);
  const formattedOffsetSign = currentOffsetMs > 0 ? '+' : '';

  const prevLyricIndexRef = useRef<number>(-1);

  // Auto-scroll lyrics smoothly to keep active line centered,
  // snapping instantly without jarring jumps if catching up after background mode or large seeks.
  useEffect(() => {
    if (activeLineRef.current && containerRef.current) {
      const prevIdx = prevLyricIndexRef.current;
      const isLargeJump = prevIdx < 0 || Math.abs(activeLyricIndex - prevIdx) > 2;

      activeLineRef.current.scrollIntoView({
        behavior: isLargeJump ? 'auto' : 'smooth',
        block: 'center',
      });
      prevLyricIndexRef.current = activeLyricIndex;
    }
  }, [activeLyricIndex]);

  // Window visibility catch-up: instantly snap active line when returning from background
  useEffect(() => {
    const handleVisibilityCatchup = () => {
      if (document.visibilityState === 'visible' && activeLineRef.current) {
        activeLineRef.current.scrollIntoView({
          behavior: 'auto',
          block: 'center',
        });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityCatchup);
    window.addEventListener('focus', handleVisibilityCatchup);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityCatchup);
      window.removeEventListener('focus', handleVisibilityCatchup);
    };
  }, []);

  const handleLineClick = (timeMs: number) => {
    actions.seekTo(timeMs / 1000);
  };

  const handleFetchLyrics = () => {
    if (currentTrack) {
      actions.openSongAssistant(currentTrack);
    }
  };

  const handleNudge = (shiftMs: number) => {
    if (currentTrack) {
      actions.nudgeTrackLyricsSync(currentTrack.id, shiftMs);
    }
  };

  const handleResetNudge = () => {
    if (currentTrack) {
      actions.nudgeTrackLyricsSync(currentTrack.id, 0, true);
    }
  };

  const handleAlignLine = (e: React.MouseEvent, idx: number) => {
    e.stopPropagation();
    if (currentTrack) {
      actions.alignLyricLineToPlayhead(currentTrack.id, idx);
    }
  };

  if (!currentTrack) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-slate-500">
        <Music className="h-10 w-10 mb-2 opacity-40" />
        <p className="text-sm font-medium">Select a track to view synchronized lyrics</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Panel Header */}
      <div className="flex flex-wrap items-center justify-between border-b border-slate-800/80 px-4 py-3 bg-slate-950/40 gap-2">
        <div className="flex items-center gap-2">
          <Mic2 className="h-4 w-4 text-orange-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Synced Karaoke Lyrics
          </h3>
          {currentOffsetMs !== 0 && (
            <span className="rounded-md border border-orange-500/40 bg-orange-500/10 px-1.5 py-0.5 text-[10px] font-mono font-bold text-orange-400">
              Offset: {formattedOffsetSign}{currentOffsetSec}s
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {lyrics.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSyncControls((prev) => !prev)}
              title="Toggle Karaoke Sync Nudge Calibration"
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                showSyncControls
                  ? 'border-orange-500/60 bg-orange-500/20 text-orange-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>Sync Nudge</span>
              {showSyncControls ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          )}

          <button
            onClick={handleFetchLyrics}
            title="Open Smart Song Assistant (LRCLIB & AI Synced Karaoke)"
            className="flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-500/10 px-2.5 py-1 text-[11px] font-semibold text-orange-400 hover:bg-orange-500/20 transition-all"
          >
            <Sparkles className="h-3 w-3" />
            <span>Smart Assistant</span>
          </button>
        </div>
      </div>

      {/* KARAOKE LYRICS SYNC NUDGE TOOLBAR */}
      {showSyncControls && lyrics.length > 0 && (
        <div className="border-b border-slate-800/80 bg-slate-950/80 p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-slate-300 flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5 text-orange-400" />
              <span>Real-Time Sync Nudge:</span>
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              Current Shift: <strong className="text-orange-400 font-bold">{formattedOffsetSign}{currentOffsetSec}s</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleNudge(-1000)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 hover:text-white px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
                title="Shift lyrics 1.0s earlier"
              >
                -1.0s
              </button>
              <button
                type="button"
                onClick={() => handleNudge(-500)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 hover:text-white px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
                title="Shift lyrics 0.5s earlier"
              >
                -0.5s
              </button>
              <button
                type="button"
                onClick={() => handleNudge(-100)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 hover:text-white px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
                title="Shift lyrics 0.1s earlier"
              >
                -0.1s
              </button>
            </div>

            <button
              type="button"
              onClick={handleResetNudge}
              disabled={currentOffsetMs === 0}
              className="flex items-center gap-1 rounded-lg border border-slate-700/60 bg-slate-800/60 hover:bg-slate-800 disabled:opacity-40 text-slate-300 px-2.5 py-1 text-[11px] font-bold transition-all"
              title="Reset offset back to 0.0s"
            >
              <RotateCcw className="h-3 w-3 text-orange-400" />
              <span>Reset 0.0s</span>
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleNudge(100)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 hover:text-white px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
                title="Shift lyrics 0.1s later"
              >
                +0.1s
              </button>
              <button
                type="button"
                onClick={() => handleNudge(500)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 hover:text-white px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
                title="Shift lyrics 0.5s later"
              >
                +0.5s
              </button>
              <button
                type="button"
                onClick={() => handleNudge(1000)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 hover:text-white px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
                title="Shift lyrics 1.0s later"
              >
                +1.0s
              </button>
            </div>
          </div>
          <p className="text-[10px] text-slate-500 italic text-center pt-0.5">
            Tip: Hover any line below and click <Target className="inline h-3 w-3 text-rose-400 -mt-0.5" /> to snap that line directly to current audio playback!
          </p>
        </div>
      )}

      {/* Lyrics Scrollable Area */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto px-4 py-6 space-y-4 scroll-smooth"
      >
        {lyrics.length > 0 ? (
          lyrics.map((line, idx) => {
            const isActive = idx === activeLyricIndex;
            const isPast = idx < activeLyricIndex;

            return (
              <div
                key={`${line.timeMs}-${idx}`}
                ref={isActive ? activeLineRef : null}
                onClick={() => handleLineClick(line.timeMs)}
                className={`group relative cursor-pointer transition-all duration-300 rounded-xl px-3 py-2 text-left ${
                  isActive
                    ? 'bg-gradient-to-r from-orange-500/20 via-rose-500/15 to-pink-500/10 border-l-4 border-orange-400 scale-[1.02] shadow-lg shadow-orange-500/10'
                    : isPast
                    ? 'text-slate-500 hover:text-slate-300 opacity-70'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p
                    className={`font-semibold tracking-wide transition-all ${
                      isActive
                        ? 'text-base sm:text-lg font-black text-transparent bg-clip-text bg-gradient-to-r from-orange-300 via-rose-300 to-pink-300 leading-snug'
                        : 'text-xs sm:text-sm font-medium leading-relaxed'
                    }`}
                  >
                    {line.text}
                  </p>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => handleAlignLine(e, idx)}
                      title="Snap & Align this line to current audio position"
                      className="opacity-0 group-hover:opacity-100 flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold text-rose-300 transition-opacity"
                    >
                      <Target className="h-3 w-3 text-rose-400" />
                      <span className="hidden sm:inline">Sync Here</span>
                    </button>

                    <span className="text-[10px] font-mono text-slate-600">
                      {Math.floor(line.timeMs / 60000)}:
                      {Math.floor((line.timeMs % 60000) / 1000)
                        .toString()
                        .padStart(2, '0')}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="flex flex-col items-center justify-center h-48 text-center space-y-3">
            <p className="text-xs text-slate-400">No synchronized lyrics loaded for this track.</p>
            <button
              onClick={handleFetchLyrics}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-orange-500/20 active:scale-95 transition-all"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>✨ Smart Assistant (Sync Lyrics)</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

