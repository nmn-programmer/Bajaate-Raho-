'use client';

import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { searchLrclibWithArtistVerification, computeAlgorithmicLrcTimestamps } from '@/lib/audio/lyricsService';
import { subscribeCurrentTime, getCurrentTime } from '@/lib/store/core';
import { notify } from '@/lib/toast';
import {
  Sparkles,
  Mic2,
  Music,
  SlidersHorizontal,
  RotateCcw,
  Target,
  ChevronDown,
  ChevronUp,
  Eye,
  ArrowDown,
  Copy,
  Check,
  Type,
  FileText,
  Save,
  X,
} from 'lucide-react';

interface SyncedLyricsPanelProps {
  compact?: boolean;
}

type LyricFontSize = 'compact' | 'standard' | 'large' | 'karaoke';

export function SyncedLyricsPanel({ compact = false }: SyncedLyricsPanelProps) {
  const [{ currentTrack, activeLyricIndex, isAiProcessing }, actions] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    activeLyricIndex: s.activeLyricIndex,
    isAiProcessing: s.isAiProcessing,
  }));
  const activeLineRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [showSyncControls, setShowSyncControls] = useState<boolean>(false);
  const [focusVocalMode, setFocusVocalMode] = useState<boolean>(false);
  const [fontSize, setFontSize] = useState<LyricFontSize>('standard');
  const [isAutoScrollPaused, setIsAutoScrollPaused] = useState<boolean>(false);
  const [copiedLineIdx, setCopiedLineIdx] = useState<number | null>(null);

  // Manual Paste LRC State
  const [showManualLrcInput, setShowManualLrcInput] = useState<boolean>(false);
  const [pastedLrcText, setPastedLrcText] = useState<string>('');

  const autoResumeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isUserInteractingRef = useRef<boolean>(false);

  useEffect(() => {
    try {
      if (localStorage.getItem('bajaate_focus_vocal_mode') === 'true') {
        setFocusVocalMode(true);
      }
      const savedFontSize = localStorage.getItem('bajaate_lyrics_font_size') as LyricFontSize;
      if (savedFontSize && ['compact', 'standard', 'large', 'karaoke'].includes(savedFontSize)) {
        setFontSize(savedFontSize);
      }
    } catch {}
  }, []);

  const [currentTimeSec, setCurrentTimeSec] = useState<number>(() => getCurrentTime());

  // High-frequency subscription for smooth instrumental countdown and active vocal animations
  useEffect(() => {
    const unsub = subscribeCurrentTime(() => {
      setCurrentTimeSec(getCurrentTime());
    });
    return unsub;
  }, []);

  const toggleFocusVocalMode = () => {
    setFocusVocalMode((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('bajaate_focus_vocal_mode', String(next));
      }
      return next;
    });
  };

  const handleFontSizeCycle = () => {
    const order: LyricFontSize[] = ['compact', 'standard', 'large', 'karaoke'];
    const nextIdx = (order.indexOf(fontSize) + 1) % order.length;
    const nextSize = order[nextIdx];
    setFontSize(nextSize);
    if (typeof window !== 'undefined') {
      localStorage.setItem('bajaate_lyrics_font_size', nextSize);
    }
  };

  const parsedLyrics = currentTrack?.parsedLyrics;
  const lrcLyrics = currentTrack?.lrcLyrics;

  const lyrics = useMemo(() => {
    if (parsedLyrics && parsedLyrics.length > 0) {
      return parsedLyrics;
    }
    if (lrcLyrics) {
      return parseLrcLyrics(lrcLyrics);
    }
    return [];
  }, [parsedLyrics, lrcLyrics]);

  const trackId = currentTrack?.id;
  const trackArtist = currentTrack?.artist;
  const trackTitle = currentTrack?.title;
  const trackDuration = currentTrack?.duration;
  const trackParsedLyrics = currentTrack?.parsedLyrics;
  const trackLrcLyrics = currentTrack?.lrcLyrics;

  // Auto-fetch synced lyrics from LRCLIB if current track lacks lyrics
  useEffect(() => {
    if (!trackId) return;
    const hasLyrics = Boolean(
      (trackParsedLyrics && trackParsedLyrics.length > 0) ||
      (trackLrcLyrics && trackLrcLyrics.trim().length > 0)
    );

    if (!hasLyrics && trackTitle) {
      let isCancelled = false;
      searchLrclibWithArtistVerification(trackArtist || '', trackTitle, trackDuration)
        .then(({ lrclibData }) => {
          if (isCancelled || !lrclibData) return;
          if (lrclibData.syncedLyrics) {
            const parsed = parseLrcLyrics(lrclibData.syncedLyrics);
            if (parsed.length > 0) {
              actions.updateTrack(trackId, {
                lrcLyrics: lrclibData.syncedLyrics,
                parsedLyrics: parsed,
              });
            }
          } else if (lrclibData.plainLyrics) {
            const paced = computeAlgorithmicLrcTimestamps(lrclibData.plainLyrics, trackDuration || 180);
            const lrcText = paced.lrcLyrics;
            const parsed = parseLrcLyrics(lrcText);
            if (parsed.length > 0) {
              actions.updateTrack(trackId, {
                lrcLyrics: lrcText,
                parsedLyrics: parsed,
              });
            }
          }
        })
        .catch(() => {});

      return () => {
        isCancelled = true;
      };
    }
  }, [trackId, trackArtist, trackTitle, trackDuration, trackParsedLyrics, trackLrcLyrics, actions]);

  const currentOffsetMs = currentTrack?.lyricsSyncOffsetMs || 0;
  const currentOffsetSec = (currentOffsetMs / 1000).toFixed(1);
  const formattedOffsetSign = currentOffsetMs > 0 ? '+' : '';

  const prevLyricIndexRef = useRef<number>(-1);

  // Resume auto-scroll helper
  const resumeAutoScroll = useCallback(() => {
    setIsAutoScrollPaused(false);
    if (autoResumeTimerRef.current) {
      clearTimeout(autoResumeTimerRef.current);
      autoResumeTimerRef.current = null;
    }
    if (activeLineRef.current && containerRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, []);

  // Listen for user scroll/touch to suspend auto-scroll temporarily
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleUserInteractionStart = () => {
      isUserInteractingRef.current = true;
    };

    const handleUserInteractionEnd = () => {
      isUserInteractingRef.current = false;
    };

    const handleScroll = () => {
      if (isUserInteractingRef.current) {
        setIsAutoScrollPaused(true);
        if (autoResumeTimerRef.current) {
          clearTimeout(autoResumeTimerRef.current);
        }
        // Auto-resume after 6 seconds of inactivity
        autoResumeTimerRef.current = setTimeout(() => {
          setIsAutoScrollPaused(false);
          if (activeLineRef.current) {
            activeLineRef.current.scrollIntoView({
              behavior: 'smooth',
              block: 'center',
            });
          }
        }, 6000);
      }
    };

    container.addEventListener('wheel', handleUserInteractionStart, { passive: true });
    container.addEventListener('touchstart', handleUserInteractionStart, { passive: true });
    container.addEventListener('pointerdown', handleUserInteractionStart, { passive: true });
    window.addEventListener('mouseup', handleUserInteractionEnd, { passive: true });
    window.addEventListener('touchend', handleUserInteractionEnd, { passive: true });
    container.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      container.removeEventListener('wheel', handleUserInteractionStart);
      container.removeEventListener('touchstart', handleUserInteractionStart);
      container.removeEventListener('pointerdown', handleUserInteractionStart);
      window.removeEventListener('mouseup', handleUserInteractionEnd);
      window.removeEventListener('touchend', handleUserInteractionEnd);
      container.removeEventListener('scroll', handleScroll);
      if (autoResumeTimerRef.current) {
        clearTimeout(autoResumeTimerRef.current);
      }
    };
  }, []);

  // Auto-scroll lyrics smoothly to keep active line centered (when not paused by user scroll)
  useEffect(() => {
    if (!isAutoScrollPaused && activeLineRef.current && containerRef.current) {
      const prevIdx = prevLyricIndexRef.current;
      const isLargeJump = prevIdx < 0 || Math.abs(activeLyricIndex - prevIdx) > 2;

      activeLineRef.current.scrollIntoView({
        behavior: isLargeJump ? 'auto' : 'smooth',
        block: 'center',
      });
      prevLyricIndexRef.current = activeLyricIndex;
    }
  }, [activeLyricIndex, isAutoScrollPaused]);

  // Window visibility catch-up
  useEffect(() => {
    const handleVisibilityCatchup = () => {
      if (document.visibilityState === 'visible' && !isAutoScrollPaused && activeLineRef.current) {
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
  }, [isAutoScrollPaused]);

  const handleLineClick = (timeMs: number) => {
    actions.seekTo(timeMs / 1000);
  };

  const handleCopyLine = (e: React.MouseEvent, text: string, idx: number) => {
    e.stopPropagation();
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedLineIdx(idx);
      notify.success('Copied Lyric Line', text.slice(0, 45));
      setTimeout(() => setCopiedLineIdx(null), 2000);
    }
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

  const handleSavePastedLrc = () => {
    if (!currentTrack || !pastedLrcText.trim()) return;
    const parsed = parseLrcLyrics(pastedLrcText.trim());
    if (parsed.length === 0) {
      notify.error('Invalid LRC Format', 'Please paste valid timestamped [mm:ss.xx] lines.');
      return;
    }
    actions.updateTrack(currentTrack.id, {
      lrcLyrics: pastedLrcText.trim(),
      parsedLyrics: parsed,
    });
    notify.success('Lyrics Applied', `Loaded ${parsed.length} synchronized lines.`);
    setShowManualLrcInput(false);
    setPastedLrcText('');
  };

  if (!currentTrack) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-slate-500 select-none">
        <Music className="h-10 w-10 mb-2 opacity-40 animate-pulse" />
        <p className="text-sm font-semibold text-slate-400">Select a track to view synchronized lyrics</p>
      </div>
    );
  }

  // Calculate current effective playhead in ms with track offset applied
  const effectiveCurrentTimeMs = (currentTimeSec * 1000) + currentOffsetMs;

  // Typography font size mapping
  const fontSizeClasses = {
    compact: {
      active: focusVocalMode ? 'text-lg sm:text-xl font-black' : 'text-sm sm:text-base font-bold',
      inactive: 'text-xs font-normal',
    },
    standard: {
      active: focusVocalMode ? 'text-xl sm:text-2xl font-black' : 'text-base sm:text-lg font-black',
      inactive: 'text-xs sm:text-sm font-medium',
    },
    large: {
      active: focusVocalMode ? 'text-2xl sm:text-3xl font-black' : 'text-lg sm:text-xl font-black',
      inactive: 'text-sm sm:text-base font-medium',
    },
    karaoke: {
      active: 'text-2xl sm:text-4xl font-black tracking-tight leading-snug',
      inactive: 'text-base sm:text-lg font-semibold',
    },
  }[fontSize];

  return (
    <div className="flex flex-col h-full overflow-hidden relative">
      {/* Panel Header */}
      <div className="flex flex-wrap items-center justify-between border-b border-slate-800/80 px-3 sm:px-4 py-2.5 bg-slate-950/60 backdrop-blur-md gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <Mic2 className="h-4 w-4 text-orange-400" />
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
            Synced Lyrics
          </h3>
          {currentOffsetMs !== 0 && (
            <span className="rounded-md border border-orange-500/40 bg-orange-500/10 px-1.5 py-0.5 text-2xs font-mono font-bold text-orange-400">
              {formattedOffsetSign}{currentOffsetSec}s
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5">
          {/* Typography Size Toggle */}
          <button
            type="button"
            onClick={handleFontSizeCycle}
            title={`Font size: ${fontSize.toUpperCase()} (Click to toggle)`}
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-300 transition-colors"
          >
            <Type className="h-3 w-3 text-orange-400" />
            <span className="hidden sm:inline capitalize">{fontSize}</span>
          </button>

          {/* Focus Vocal Toggle */}
          <button
            type="button"
            onClick={toggleFocusVocalMode}
            title={focusVocalMode ? 'Disable Focus Vocal mode' : 'Enable Apple Music style Focus Vocal typography'}
            className={`flex items-center gap-1.5 rounded-lg border px-2 sm:px-2.5 py-1 text-[11px] font-semibold transition-all ${
              focusVocalMode
                ? 'border-purple-500/60 bg-purple-500/20 text-purple-300 shadow-sm shadow-purple-500/20'
                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Eye className="h-3 w-3" />
            <span className="hidden sm:inline">Focus</span>
          </button>

          {lyrics.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSyncControls((prev) => !prev)}
              title="Toggle Karaoke Sync Nudge Calibration"
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-all ${
                showSyncControls
                  ? 'border-orange-500/60 bg-orange-500/20 text-orange-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>Nudge</span>
              {showSyncControls ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          )}

          <button
            type="button"
            onClick={handleFetchLyrics}
            title="Open Smart Song Assistant (LRCLIB & AI Synced Karaoke)"
            className="flex items-center gap-1 rounded-lg border border-orange-500/40 bg-orange-500/10 px-2 py-1 text-[11px] font-semibold text-orange-400 hover:bg-orange-500/20 transition-all"
          >
            <Sparkles className="h-3 w-3" />
            <span className="hidden sm:inline">Smart Assistant</span>
          </button>
        </div>
      </div>

      {/* KARAOKE LYRICS SYNC NUDGE TOOLBAR */}
      {showSyncControls && lyrics.length > 0 && (
        <div className="border-b border-slate-800/80 bg-slate-950/90 p-3 space-y-2 shrink-0 animate-in slide-in-from-top-2 duration-150">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-slate-300 flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5 text-orange-400" />
              <span>Real-Time Sync Nudge:</span>
            </span>
            <span className="font-mono text-2xs text-slate-400">
              Shift: <strong className="text-orange-400 font-bold">{formattedOffsetSign}{currentOffsetSec}s</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleNudge(-1000)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
                title="Shift lyrics 1.0s earlier"
              >
                -1.0s
              </button>
              <button
                type="button"
                onClick={() => handleNudge(-500)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
                title="Shift lyrics 0.5s earlier"
              >
                -0.5s
              </button>
              <button
                type="button"
                onClick={() => handleNudge(-100)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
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
              <span>Reset</span>
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleNudge(100)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
                title="Shift lyrics 0.1s later"
              >
                +0.1s
              </button>
              <button
                type="button"
                onClick={() => handleNudge(500)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
                title="Shift lyrics 0.5s later"
              >
                +0.5s
              </button>
              <button
                type="button"
                onClick={() => handleNudge(1000)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 px-2 py-1 text-[11px] font-mono font-bold text-slate-300 transition-colors"
                title="Shift lyrics 1.0s later"
              >
                +1.0s
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANUAL LRC INPUT DRAWER */}
      {showManualLrcInput && (
        <div className="border-b border-slate-800 bg-slate-950 p-3 space-y-2.5 shrink-0 animate-in slide-in-from-top-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-300">
            <span className="flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-orange-400" />
              <span>Paste LRC Timed Lyrics</span>
            </span>
            <button
              type="button"
              onClick={() => setShowManualLrcInput(false)}
              className="p-1 rounded text-slate-500 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <textarea
            value={pastedLrcText}
            onChange={(e) => setPastedLrcText(e.target.value)}
            placeholder="[00:12.50] First synchronized lyric line&#10;[00:16.80] Second synchronized line..."
            className="w-full h-24 rounded-xl border border-slate-800 bg-slate-900/80 p-2 text-xs font-mono text-slate-200 placeholder-slate-600 outline-none focus:border-orange-500/70"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowManualLrcInput(false)}
              className="px-3 py-1 text-xs text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSavePastedLrc}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 px-3 py-1 text-xs font-bold text-white shadow-md shadow-orange-500/20 hover:brightness-110"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Apply Lyrics</span>
            </button>
          </div>
        </div>
      )}

      {/* Lyrics Scrollable Area */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto px-3 sm:px-5 py-6 space-y-3.5 scrollbar-spotify relative select-text"
      >
        {/* Intro Instrumental Interlude check before line 0 */}
        {lyrics.length > 0 && lyrics[0].timeMs >= 2500 && (
          (() => {
            const introBreakActive = effectiveCurrentTimeMs < (lyrics[0].timeMs - 400);
            const remainingIntroSec = Math.max(1, Math.ceil((lyrics[0].timeMs - effectiveCurrentTimeMs) / 1000));

            if (!introBreakActive) return null;

            return (
              <div className="flex items-center justify-center py-2 px-4 my-2 rounded-2xl border border-orange-500/30 bg-gradient-to-r from-orange-500/10 via-slate-900/90 to-rose-500/10 shadow-lg mx-auto w-fit animate-in fade-in zoom-in-95 duration-200">
                <div className="flex items-center gap-1.5 mr-3">
                  <span className="h-2 w-2 rounded-full bg-orange-400 animate-bounce [animation-delay:-0.3s]" />
                  <span className="h-2 w-2 rounded-full bg-rose-400 animate-bounce [animation-delay:-0.15s]" />
                  <span className="h-2 w-2 rounded-full bg-pink-400 animate-bounce" />
                </div>
                <span className="font-mono text-xs font-bold text-orange-300">
                  Intro Instrumental • {remainingIntroSec}s
                </span>
              </div>
            );
          })()
        )}

        {lyrics.length > 0 ? (
          lyrics.map((line, idx) => {
            const isActive = idx === activeLyricIndex;
            const isPast = idx < activeLyricIndex;

            // Interlude check
            const nextLine = lyrics[idx + 1];
            const gapToNext = nextLine ? (nextLine.timeMs - line.timeMs) : 0;
            const hasInterludeBreak = gapToNext >= 7000;
            const isInterludeBreakActive = hasInterludeBreak &&
              effectiveCurrentTimeMs >= (line.timeMs + 2500) &&
              effectiveCurrentTimeMs < (nextLine.timeMs - 400);
            const remainingInterludeSec = isInterludeBreakActive
              ? Math.max(1, Math.ceil((nextLine.timeMs - effectiveCurrentTimeMs) / 1000))
              : 0;

            const isCopied = copiedLineIdx === idx;

            return (
              <React.Fragment key={`${line.timeMs}-${idx}`}>
                <div
                  ref={isActive ? activeLineRef : null}
                  onClick={() => handleLineClick(line.timeMs)}
                  className={`group relative cursor-pointer transition-all duration-300 rounded-2xl px-3 sm:px-4 py-2.5 text-left select-none ${
                    isActive
                      ? focusVocalMode
                        ? 'bg-gradient-to-r from-orange-500/25 via-rose-500/20 to-pink-500/15 border-l-4 border-orange-400 scale-[1.02] shadow-xl shadow-orange-500/20 my-2'
                        : 'bg-gradient-to-r from-orange-500/20 via-rose-500/15 to-pink-500/10 border-l-4 border-orange-400 scale-[1.01] shadow-lg shadow-orange-500/10'
                      : isPast
                      ? focusVocalMode
                        ? 'opacity-25 hover:opacity-75 blur-[0.3px] transition-all'
                        : 'text-slate-500 hover:text-slate-300 opacity-60'
                      : focusVocalMode
                      ? 'opacity-40 hover:opacity-85 transition-all'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`tracking-wide transition-all ${
                        isActive
                          ? `${fontSizeClasses.active} text-transparent bg-clip-text bg-gradient-to-r from-orange-200 via-rose-200 to-amber-200 drop-shadow-[0_0_20px_rgba(249,115,22,0.4)]`
                          : `${fontSizeClasses.inactive} text-slate-300`
                      }`}
                    >
                      {line.text}
                    </p>

                    <div className="flex items-center gap-1.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      {/* Copy Line Action */}
                      <button
                        type="button"
                        onClick={(e) => handleCopyLine(e, line.text, idx)}
                        title="Copy this lyric line"
                        className="p-1 rounded text-slate-400 hover:text-orange-400 hover:bg-slate-800 transition-colors"
                      >
                        {isCopied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      </button>

                      {/* Snap/Align Line */}
                      <button
                        type="button"
                        onClick={(e) => handleAlignLine(e, idx)}
                        title="Snap & Align this line to current audio position"
                        className="flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-1.5 py-0.5 text-2xs font-bold text-rose-300 transition-colors"
                      >
                        <Target className="h-3 w-3 text-rose-400" />
                        <span className="hidden sm:inline">Sync</span>
                      </button>

                      <span className="text-2xs font-mono text-slate-500 hidden sm:inline">
                        {Math.floor(line.timeMs / 60000)}:
                        {Math.floor((line.timeMs % 60000) / 1000)
                          .toString()
                          .padStart(2, '0')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Instrumental Break Counter */}
                {isInterludeBreakActive && (
                  <div className="flex items-center justify-center py-2 px-4 my-2 rounded-2xl border border-rose-500/30 bg-gradient-to-r from-purple-500/15 via-slate-900/90 to-rose-500/15 shadow-xl mx-auto w-fit animate-in fade-in zoom-in-95 duration-200">
                    <div className="flex items-center gap-1.5 mr-3">
                      <span className="h-2 w-2 rounded-full bg-orange-400 animate-bounce [animation-delay:-0.3s]" />
                      <span className="h-2 w-2 rounded-full bg-rose-400 animate-bounce [animation-delay:-0.15s]" />
                      <span className="h-2 w-2 rounded-full bg-pink-400 animate-bounce" />
                    </div>
                    <span className="font-mono text-xs font-bold text-rose-300">
                      Instrumental Break • {remainingInterludeSec}s
                    </span>
                  </div>
                )}
              </React.Fragment>
            );
          })
        ) : (
          <div className="flex flex-col items-center justify-center h-48 text-center space-y-3.5">
            <p className="text-xs text-slate-400 font-medium">No synchronized lyrics loaded for this track.</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleFetchLyrics}
                aria-label="Use Smart Assistant to generate synchronized lyrics"
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-orange-500/20 active:scale-95 transition-all"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>✨ Smart Assistant (Sync Lyrics)</span>
              </button>
              <button
                type="button"
                onClick={() => setShowManualLrcInput((prev) => !prev)}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors"
              >
                <FileText className="h-3.5 w-3.5 text-orange-400" />
                <span>Paste LRC</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Floating Apple Music / Spotify Style "Resume Auto-Scroll" Pill */}
      {isAutoScrollPaused && lyrics.length > 0 && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 pointer-events-auto animate-in fade-in slide-in-from-bottom-3 duration-200">
          <button
            type="button"
            onClick={resumeAutoScroll}
            className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-orange-500 to-rose-500 text-white font-extrabold text-xs px-4 py-1.5 shadow-2xl shadow-orange-500/50 hover:brightness-110 active:scale-95 transition-all border border-orange-400/40"
          >
            <ArrowDown className="h-3.5 w-3.5 animate-bounce" />
            <span>Resume Auto-Scroll</span>
          </button>
        </div>
      )}
    </div>
  );
}
