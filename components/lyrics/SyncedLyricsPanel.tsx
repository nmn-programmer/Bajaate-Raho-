'use client';

/*
 * Render the Synced Lyrics Panel interface in the lyrics area.
 * Show this component’s content and handle its user actions.
 * Used by `components/RightContextPanel.tsx`, `components/player/FullScreenPlayer.tsx`; imports `lib/store/playerStore.ts`, `lib/audio/tagParser.ts`.
 */

import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { searchLrclibWithArtistVerification, computeAlgorithmicLrcTimestamps } from '@/lib/audio/lyricsService';
import { computeActiveLyricIndex, subscribeCurrentTime, getCurrentTime } from '@/lib/store/core';
import { Button, IconButton } from '@/components/ui';
import { notify } from '@/lib/toast';
import { offlineFeatureReason } from '@/lib/network/onlineAvailability';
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
  MoreHorizontal,
} from 'lucide-react';

interface SyncedLyricsPanelProps {
  compact?: boolean;
}

type LyricFontSize = 'compact' | 'standard' | 'large' | 'karaoke';

export function SyncedLyricsPanel({ compact = false }: SyncedLyricsPanelProps) {
  const [{ currentTrack, activeLyricIndex, isAiProcessing, isOnline }, actions] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    activeLyricIndex: s.activeLyricIndex,
    isAiProcessing: s.isAiProcessing,
    isOnline: s.isOnline,
  }));
  const activeLineRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [showSyncControls, setShowSyncControls] = useState<boolean>(false);
  const [isLineSyncMode, setIsLineSyncMode] = useState<boolean>(false);
  const [showMoreMenu, setShowMoreMenu] = useState<boolean>(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [focusVocalMode, setFocusVocalMode] = useState<boolean>(false);
  const [fontSize, setFontSize] = useState<LyricFontSize>('standard');
  const [pausedTrackKey, setPausedTrackKey] = useState<string | null>(null);
  const [copiedLineIdx, setCopiedLineIdx] = useState<number | null>(null);

  // Manual Paste LRC State
  const [showManualLrcInput, setShowManualLrcInput] = useState<boolean>(false);
  const [pastedLrcText, setPastedLrcText] = useState<string>('');

  const autoResumeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const programmaticScrollUntilRef = useRef<number>(0);

  useEffect(() => {
    if (!showMoreMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMoreMenu(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showMoreMenu]);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      try {
        if (localStorage.getItem('bajaate_focus_vocal_mode') === 'true') {
          setFocusVocalMode(true);
        }
        const savedFontSize = localStorage.getItem('bajaate_lyrics_font_size') as LyricFontSize;
        if (savedFontSize && ['compact', 'standard', 'large', 'karaoke'].includes(savedFontSize)) {
          setFontSize(savedFontSize);
        }
      } catch {}
    });
    return () => cancelAnimationFrame(rafId);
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
  const activeTrackPauseKey = trackId ?? '__none__';
  const isAutoScrollPaused = pausedTrackKey === activeTrackPauseKey;
  const trackArtist = currentTrack?.artist;
  const trackTitle = currentTrack?.title;
  const trackDuration = currentTrack?.duration;
  const trackParsedLyrics = currentTrack?.parsedLyrics;
  const trackLrcLyrics = currentTrack?.lrcLyrics;

  // Auto-fetch synced lyrics from LRCLIB if current track lacks lyrics
  useEffect(() => {
    if (!trackId || !isOnline) return;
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
  }, [trackId, trackArtist, trackTitle, trackDuration, trackParsedLyrics, trackLrcLyrics, actions, isOnline]);

  const currentOffsetMs = currentTrack?.lyricsSyncOffsetMs || 0;
  const currentOffsetSec = (currentOffsetMs / 1000).toFixed(1);
  const formattedOffsetSign = currentOffsetMs > 0 ? '+' : '';

  const prevLyricIndexRef = useRef<number>(-1);

  const effectiveActiveLyricIndex = useMemo(() => {
    if (lyrics.length === 0) return -1;
    if (currentTrack) {
      return computeActiveLyricIndex({ ...currentTrack, parsedLyrics: lyrics }, currentTimeSec);
    }
    return activeLyricIndex;
  }, [lyrics, currentTrack, currentTimeSec, activeLyricIndex]);

  const scrollActiveLineIntoContainer = useCallback((behavior: 'auto' | 'smooth') => {
    const container = containerRef.current;
    const activeEl = activeLineRef.current;
    if (!container || !activeEl) return;

    const containerRect = container.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();
    const offsetWithinContainer = activeRect.top - containerRect.top + container.scrollTop;
    const targetTop = Math.max(0, offsetWithinContainer - container.clientHeight / 2 + activeRect.height / 2);

    programmaticScrollUntilRef.current = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + (behavior === 'smooth' ? 500 : 120);
    container.scrollTo({
      top: targetTop,
      behavior,
    });
  }, []);

  // Resume auto-scroll helper
  const resumeAutoScroll = useCallback(() => {
    setPausedTrackKey(null);
    if (autoResumeTimerRef.current) {
      clearTimeout(autoResumeTimerRef.current);
      autoResumeTimerRef.current = null;
    }
    scrollActiveLineIntoContainer('smooth');
  }, [scrollActiveLineIntoContainer]);

  // Listen for user wheel/touch/scrollbar interactions inside the lyrics container to pause auto-scroll cleanly
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scheduleAutoResume = () => {
      setPausedTrackKey(activeTrackPauseKey);
      if (autoResumeTimerRef.current) {
        clearTimeout(autoResumeTimerRef.current);
      }
      autoResumeTimerRef.current = setTimeout(() => {
        setPausedTrackKey(null);
        scrollActiveLineIntoContainer('smooth');
      }, 6000);
    };

    const handleUserScrollInput = () => {
      scheduleAutoResume();
    };

    const handleScroll = () => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now <= programmaticScrollUntilRef.current) {
        return;
      }
      scheduleAutoResume();
    };

    container.addEventListener('wheel', handleUserScrollInput, { passive: true });
    container.addEventListener('touchmove', handleUserScrollInput, { passive: true });
    container.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      container.removeEventListener('wheel', handleUserScrollInput);
      container.removeEventListener('touchmove', handleUserScrollInput);
      container.removeEventListener('scroll', handleScroll);
      if (autoResumeTimerRef.current) {
        clearTimeout(autoResumeTimerRef.current);
      }
    };
  }, [scrollActiveLineIntoContainer, activeTrackPauseKey]);

  // Reset scroll tracking when switching tracks
  useEffect(() => {
    prevLyricIndexRef.current = -1;
    if (containerRef.current) {
      programmaticScrollUntilRef.current = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 120;
      containerRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [trackId]);

  // Auto-scroll lyrics smoothly to keep active line centered (when not paused by user scroll)
  useEffect(() => {
    if (isAutoScrollPaused || effectiveActiveLyricIndex < 0) return;
    if (!activeLineRef.current || !containerRef.current) return;

    const prevIdx = prevLyricIndexRef.current;
    const isLargeJump = prevIdx < 0 || Math.abs(effectiveActiveLyricIndex - prevIdx) > 2;
    scrollActiveLineIntoContainer(isLargeJump ? 'auto' : 'smooth');
    prevLyricIndexRef.current = effectiveActiveLyricIndex;
  }, [effectiveActiveLyricIndex, isAutoScrollPaused, scrollActiveLineIntoContainer]);

  // Window visibility catch-up
  useEffect(() => {
    const handleVisibilityCatchup = () => {
      if (document.visibilityState === 'visible' && !isAutoScrollPaused) {
        scrollActiveLineIntoContainer('auto');
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityCatchup);
    window.addEventListener('focus', handleVisibilityCatchup);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityCatchup);
      window.removeEventListener('focus', handleVisibilityCatchup);
    };
  }, [isAutoScrollPaused, scrollActiveLineIntoContainer]);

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
    if (!isOnline) return;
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

  const handleCopyAllLyrics = async () => {
    if (lyrics.length === 0) return;
    const text = lyrics.map((l) => l.text).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      notify.success('Copied Full Lyrics', `${lyrics.length} lines copied to clipboard`);
    } catch {
      notify.info('Lyrics ready', 'Could not access clipboard');
    }
    setShowMoreMenu(false);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden relative">
      {/* Compact Single-Row Panel Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-3 sm:px-4 py-2.5 bg-slate-950/96 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Mic2 className="h-4 w-4 text-[var(--accent-strong)] shrink-0" />
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200 truncate">
            Synced Lyrics
          </h3>
          {currentOffsetMs !== 0 && (
            <span className="shrink-0 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-surface)] px-1.5 py-0.5 text-2xs font-mono font-bold text-[var(--accent-strong)] tabular-nums">
              {formattedOffsetSign}{currentOffsetSec}s
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            size="xs"
            variant="soft"
            onClick={handleFetchLyrics}
            disabled={!isOnline}
            title={!isOnline ? offlineFeatureReason('synced-lyrics') : 'Open Smart Song Assistant (LRCLIB & AI Synced Karaoke)'}
            leftIcon={<Sparkles className="h-3 w-3 shrink-0" />}
            className="whitespace-nowrap"
          >
            <span>Smart Assistant</span>
          </Button>

          <div ref={moreMenuRef} className="relative">
            <IconButton
              type="button"
              size="xs"
              variant={showMoreMenu ? 'soft' : 'secondary'}
              onClick={() => setShowMoreMenu((prev) => !prev)}
              aria-label="Lyrics display and calibration options"
              aria-expanded={showMoreMenu}
              aria-haspopup="menu"
              tooltip="Lyrics Options"
              icon={<MoreHorizontal className="h-3.5 w-3.5" />}
            />

            {showMoreMenu && (
              <div
                role="menu"
                className="absolute right-0 top-9 z-40 w-52 rounded-2xl border border-slate-700/80 bg-slate-900/98 p-1.5 text-xs text-slate-200 shadow-2xl space-y-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleFontSizeCycle();
                  }}
                  className="focus-ring flex w-full items-center justify-between rounded-xl px-2.5 py-2 hover:bg-slate-800 transition-colors text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Type className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
                    <span>Text Size</span>
                  </span>
                  <span className="text-2xs font-mono uppercase text-[var(--accent-strong)] font-bold">
                    {fontSize}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    toggleFocusVocalMode();
                    setShowMoreMenu(false);
                  }}
                  className="focus-ring flex w-full items-center justify-between rounded-xl px-2.5 py-2 hover:bg-slate-800 transition-colors text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Eye className="h-3.5 w-3.5 text-purple-400" />
                    <span>Focus Vocal</span>
                  </span>
                  {focusVocalMode && <Check className="h-3.5 w-3.5 text-[var(--accent-strong)]" />}
                </button>

                {lyrics.length > 0 && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowSyncControls((prev) => !prev);
                        setShowMoreMenu(false);
                      }}
                      className="focus-ring flex w-full items-center justify-between rounded-xl px-2.5 py-2 hover:bg-slate-800 transition-colors text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
                        <span>Sync Nudge</span>
                      </span>
                      {showSyncControls && <Check className="h-3.5 w-3.5 text-[var(--accent-strong)]" />}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsLineSyncMode((prev) => !prev);
                        setShowMoreMenu(false);
                      }}
                      className="focus-ring flex w-full items-center justify-between rounded-xl px-2.5 py-2 hover:bg-slate-800 transition-colors text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Target className="h-3.5 w-3.5 text-rose-400" />
                        <span>Line Sync Mode</span>
                      </span>
                      {isLineSyncMode && <Check className="h-3.5 w-3.5 text-[var(--accent-strong)]" />}
                    </button>
                  </>
                )}

                <div className="my-1 border-t border-slate-800/80" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowManualLrcInput((prev) => !prev);
                    setShowMoreMenu(false);
                  }}
                  className="focus-ring flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-slate-800 transition-colors text-left font-medium cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-slate-400" />
                  <span>Paste LRC Text</span>
                </button>

                {lyrics.length > 0 && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleCopyAllLyrics}
                    className="focus-ring flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-slate-800 transition-colors text-left font-medium cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 text-slate-400" />
                    <span>Copy All Lyrics</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* KARAOKE LYRICS SYNC NUDGE TOOLBAR */}
      {showSyncControls && lyrics.length > 0 && (
        <div className="border-b border-slate-800/80 bg-slate-950/90 p-3 space-y-2 shrink-0 animate-in slide-in-from-top-2 duration-150">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-300 flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
              <span>Real-Time Sync Nudge:</span>
            </span>
            <span className="font-mono text-2xs text-slate-400 tabular-nums">
              Shift: <strong className="text-[var(--accent-strong)] font-bold">{formattedOffsetSign}{currentOffsetSec}s</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => handleNudge(-1000)}
                className="font-mono"
                title="Shift lyrics 1.0s earlier"
              >
                -1.0s
              </Button>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => handleNudge(-500)}
                className="font-mono"
                title="Shift lyrics 0.5s earlier"
              >
                -0.5s
              </Button>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => handleNudge(-100)}
                className="font-mono"
                title="Shift lyrics 0.1s earlier"
              >
                -0.1s
              </Button>
            </div>

            <Button
              type="button"
              size="xs"
              variant="secondary"
              onClick={handleResetNudge}
              disabled={currentOffsetMs === 0}
              title="Reset offset back to 0.0s"
              leftIcon={<RotateCcw className="h-3 w-3 text-[var(--accent-strong)]" />}
            >
              <span>Reset</span>
            </Button>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => handleNudge(100)}
                className="font-mono"
                title="Shift lyrics 0.1s later"
              >
                +0.1s
              </Button>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => handleNudge(500)}
                className="font-mono"
                title="Shift lyrics 0.5s later"
              >
                +0.5s
              </Button>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => handleNudge(1000)}
                className="font-mono"
                title="Shift lyrics 1.0s later"
              >
                +1.0s
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MANUAL LRC INPUT DRAWER */}
      {showManualLrcInput && (
        <div className="border-b border-slate-800 bg-slate-950 p-3 space-y-2.5 shrink-0 animate-in slide-in-from-top-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-300">
            <span className="flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-[var(--accent-strong)]" />
              <span>Paste LRC Timed Lyrics</span>
            </span>
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Close manual LRC input"
              onClick={() => setShowManualLrcInput(false)}
            >
              <X className="h-4 w-4" />
            </IconButton>
          </div>
          <textarea
            value={pastedLrcText}
            onChange={(e) => setPastedLrcText(e.target.value)}
            placeholder="[00:12.50] First synchronized lyric line&#10;[00:16.80] Second synchronized line..."
            className="focus-ring w-full h-24 rounded-xl border border-slate-800 bg-slate-900/80 p-2 text-xs font-mono text-slate-200 placeholder-slate-600 outline-none focus:border-[var(--accent-border)]"
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => setShowManualLrcInput(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="xs"
              variant="primary"
              onClick={handleSavePastedLrc}
              leftIcon={<Save className="h-3.5 w-3.5" />}
            >
              <span>Apply Lyrics</span>
            </Button>
          </div>
        </div>
      )}

      {/* Lyrics Scrollable Area */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto px-3 sm:px-4 py-5 space-y-2.5 scrollbar-spotify relative select-text"
      >
        {/* Intro Instrumental Interlude check before line 0 */}
        {lyrics.length > 0 && lyrics[0].timeMs >= 2500 && (
          (() => {
            const introBreakActive = effectiveCurrentTimeMs < (lyrics[0].timeMs - 400);
            const remainingIntroSec = Math.max(1, Math.ceil((lyrics[0].timeMs - effectiveCurrentTimeMs) / 1000));

            if (!introBreakActive) return null;

            return (
              <div className="flex items-center justify-center py-2 px-4 my-2 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-surface)] shadow-lg mx-auto w-fit animate-in fade-in zoom-in-95 duration-200">
                <div className="flex items-center gap-1.5 mr-3">
                  <span className="h-2 w-2 rounded-full bg-[var(--accent-strong)] animate-bounce [animation-delay:-0.3s]" />
                  <span className="h-2 w-2 rounded-full bg-rose-400 animate-bounce [animation-delay:-0.15s]" />
                  <span className="h-2 w-2 rounded-full bg-pink-400 animate-bounce" />
                </div>
                <span className="font-mono text-xs font-bold text-[var(--accent-strong)] tabular-nums">
                  Intro Instrumental • {remainingIntroSec}s
                </span>
              </div>
            );
          })()
        )}

        {lyrics.length > 0 ? (
          lyrics.map((line, idx) => {
            const isActive = idx === effectiveActiveLyricIndex;
            const isPast = idx < effectiveActiveLyricIndex;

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
                  className={`group relative cursor-pointer transition-[opacity,transform,background-color,border-color] duration-200 rounded-2xl px-3 sm:px-4 py-2.5 text-left select-none border ${
                    isActive
                      ? focusVocalMode
                        ? 'bg-[var(--accent-surface)] border-[var(--accent-border)] ring-1 ring-[var(--accent-border)] scale-[1.015] shadow-lg my-2'
                        : 'bg-[var(--accent-surface)] border-[var(--accent-border)] scale-[1.01] shadow-md'
                      : isPast
                      ? focusVocalMode
                        ? 'border-transparent opacity-30 hover:opacity-80'
                        : 'border-transparent text-slate-500 hover:text-slate-300 opacity-60'
                      : focusVocalMode
                      ? 'border-transparent opacity-45 hover:opacity-85'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className={isLineSyncMode ? 'flex items-center justify-between gap-2' : 'w-full'}>
                    <p
                      className={`tracking-wide transition-colors duration-200 leading-relaxed ${
                        isActive
                          ? `${fontSizeClasses.active} text-white`
                          : `${fontSizeClasses.inactive} text-slate-300`
                      }`}
                    >
                      {line.text}
                    </p>

                    {isLineSyncMode ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="xs"
                          variant="danger"
                          onClick={(e) => handleAlignLine(e, idx)}
                          title="Snap & Align this line to current audio position"
                          leftIcon={<Target className="h-3 w-3 text-rose-400" />}
                        >
                          <span>Sync</span>
                        </Button>
                        <span className="text-2xs font-mono text-slate-400 tabular-nums">
                          {Math.floor(line.timeMs / 60000)}:
                          {Math.floor((line.timeMs % 60000) / 1000)
                            .toString()
                            .padStart(2, '0')}
                        </span>
                      </div>
                    ) : (
                      <div className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto transition-opacity">
                        <IconButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label="Copy this lyric line"
                          onClick={(e) => handleCopyLine(e, line.text, idx)}
                          title="Copy this lyric line"
                        >
                          {isCopied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        </IconButton>
                      </div>
                    )}
                  </div>
                </div>

                {/* Instrumental Break Counter */}
                {isInterludeBreakActive && (
                  <div className="flex items-center justify-center py-2 px-4 my-2 rounded-2xl border border-rose-500/30 bg-gradient-to-r from-purple-500/15 via-slate-900/90 to-rose-500/15 shadow-xl mx-auto w-fit animate-in fade-in zoom-in-95 duration-200">
                    <div className="flex items-center gap-1.5 mr-3">
                      <span className="h-2 w-2 rounded-full bg-[var(--accent-strong)] animate-bounce [animation-delay:-0.3s]" />
                      <span className="h-2 w-2 rounded-full bg-rose-400 animate-bounce [animation-delay:-0.15s]" />
                      <span className="h-2 w-2 rounded-full bg-pink-400 animate-bounce" />
                    </div>
                    <span className="font-mono text-xs font-bold text-rose-300 tabular-nums">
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
              {!isOnline && (
                <p className="basis-full text-xs text-amber-300" role="status">
                  {offlineFeatureReason('synced-lyrics')}
                </p>
              )}
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={handleFetchLyrics}
                disabled={!isOnline}
                title={!isOnline ? offlineFeatureReason('synced-lyrics') : undefined}
                aria-label="Use Smart Assistant to generate synchronized lyrics"
                leftIcon={<Sparkles className="h-3.5 w-3.5" />}
              >
                <span>Smart Assistant (Sync Lyrics)</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setShowManualLrcInput((prev) => !prev)}
                leftIcon={<FileText className="h-3.5 w-3.5 text-[var(--accent-strong)]" />}
              >
                <span>Paste LRC</span>
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Floating Apple Music / Spotify Style "Resume Auto-Scroll" Pill */}
      {isAutoScrollPaused && lyrics.length > 0 && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 pointer-events-auto animate-in fade-in slide-in-from-bottom-3 duration-200">
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={resumeAutoScroll}
            className="rounded-full shadow-2xl"
            leftIcon={<ArrowDown className="h-3.5 w-3.5 animate-bounce" />}
          >
            <span>Resume Auto-Scroll</span>
          </Button>
        </div>
      )}
    </div>
  );
}
