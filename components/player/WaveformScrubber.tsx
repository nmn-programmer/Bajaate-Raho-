'use client';

/*
 * Render the Waveform Scrubber interface in the music playback area.
 * Show this component’s content and handle its user actions.
 * Used by `components/player/SeekBar.tsx`; imports `types/audio.ts`, `lib/store/playerStore.ts`.
 */

import React, { useRef, useMemo, useCallback, useEffect, useId } from 'react';
import { Track } from '@/types/audio';
import { usePlayerStore } from '@/lib/store/playerStore';
import { getCurrentTime, subscribeCurrentTime } from '@/lib/store/core';
import { getTrackWaveform } from '@/lib/audio/waveformCache';

interface WaveformScrubberProps {
  track: Track | null;
  duration: number;
  height?: number;
  barCount?: number;
  interactive?: boolean;
  className?: string;
  showTimeTooltip?: boolean;
}

function formatTime(seconds: number): string {
  if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Ref-Driven SVG Waveform Scrubber
 * - Zero React re-renders during steady-state playback ticks (updates SVG clip rects & playhead line directly via refs).
 * - Zero React re-renders during mouse scrub/hover (rAF-coalesced DOM & SVG attribute updates).
 * - Zero backdrop-blur on hover tooltip.
 */
export function WaveformScrubber({
  track,
  duration,
  height = 16,
  barCount = 128,
  interactive = true,
  className = '',
  showTimeTooltip = true,
}: WaveformScrubberProps) {
  const [, actions] = usePlayerStore(() => ({}));

  const uniqueId = useId().replace(/:/g, '_');
  const gradientId = `waveform-grad-${uniqueId}`;
  const playedClipId = `waveform-played-${uniqueId}`;
  const unplayedClipId = `waveform-unplayed-${uniqueId}`;

  const containerRef = useRef<HTMLDivElement>(null);
  const playedClipRectRef = useRef<SVGRectElement>(null);
  const unplayedClipRectRef = useRef<SVGRectElement>(null);
  const playheadLineRef = useRef<SVGLineElement>(null);
  const hoverLineRef = useRef<SVGLineElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const isPointerDownRef = useRef(false);
  const scrubTimeRef = useRef<number | null>(null);
  const releaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const pendingHoverRef = useRef<{ x: number; percent: number; time: number } | null>(null);

  const svgWidth = 1000;
  const svgHeight = 100;

  const applyVisualTime = useCallback(
    (timeSec: number) => {
      const safeDur = duration > 0 ? duration : 0;
      const clamped = safeDur > 0 ? Math.min(safeDur, Math.max(0, timeSec)) : 0;
      const percent = safeDur > 0 ? (clamped / safeDur) * 100 : 0;
      const cutoffX = (percent / 100) * svgWidth;

      if (playedClipRectRef.current) {
        playedClipRectRef.current.setAttribute('width', String(cutoffX));
      }
      if (unplayedClipRectRef.current) {
        unplayedClipRectRef.current.setAttribute('x', String(cutoffX));
        unplayedClipRectRef.current.setAttribute('width', String(Math.max(0, svgWidth - cutoffX)));
      }
      if (playheadLineRef.current) {
        playheadLineRef.current.setAttribute('x1', String(cutoffX));
        playheadLineRef.current.setAttribute('x2', String(cutoffX));
      }
      if (containerRef.current && interactive) {
        containerRef.current.setAttribute('aria-valuenow', String(Math.round(clamped)));
        containerRef.current.setAttribute(
          'aria-valuetext',
          `${formatTime(clamped)} of ${formatTime(safeDur)}`
        );
      }
    },
    [duration, interactive]
  );

  // Subscribe imperatively to playback clock without re-rendering React tree
  useEffect(() => {
    const syncFromStore = () => {
      const realTime = getCurrentTime();
      if (!isPointerDownRef.current && scrubTimeRef.current !== null) {
        if (Math.abs(realTime - scrubTimeRef.current) < 0.6) {
          scrubTimeRef.current = null;
          if (releaseTimerRef.current) {
            clearTimeout(releaseTimerRef.current);
            releaseTimerRef.current = null;
          }
        }
      }
      applyVisualTime(scrubTimeRef.current !== null ? scrubTimeRef.current : realTime);
    };

    syncFromStore();
    return subscribeCurrentTime(syncFromStore);
  }, [applyVisualTime]);

  useEffect(() => {
    return () => {
      if (releaseTimerRef.current) clearTimeout(releaseTimerRef.current);
      if (hoverRafRef.current !== null) cancelAnimationFrame(hoverRafRef.current);
    };
  }, []);

  // Retrieve cached 64/128-bar waveform peaks
  const peaks = useMemo(() => {
    return getTrackWaveform(track, barCount);
  }, [track, barCount]);

  const barSpacing = svgWidth / barCount;
  const barWidth = Math.max(2.4, barSpacing * 0.65);

  const barsPathD = useMemo(() => {
    const r = barWidth / 2;
    let path = '';
    for (let idx = 0; idx < peaks.length; idx++) {
      const amp = peaks[idx];
      const barHeight = Math.max(5, amp * (svgHeight - 8));
      const y = (svgHeight - barHeight) / 2;
      const x = idx * barSpacing + (barSpacing - barWidth) / 2;

      path +=
        `M ${x + r},${y} ` +
        `h ${barWidth - 2 * r} ` +
        `a ${r},${r} 0 0 1 ${r},${r} ` +
        `v ${barHeight - 2 * r} ` +
        `a ${r},${r} 0 0 1 -${r},${r} ` +
        `h -${barWidth - 2 * r} ` +
        `a ${r},${r} 0 0 1 -${r},-${r} ` +
        `v -${barHeight - 2 * r} ` +
        `a ${r},${r} 0 0 1 ${r},-${r} Z `;
    }
    return path;
  }, [peaks, barSpacing, barWidth]);

  const flushHoverVisuals = useCallback(() => {
    hoverRafRef.current = null;
    const hover = pendingHoverRef.current;
    if (!hover) {
      if (hoverLineRef.current) hoverLineRef.current.style.opacity = '0';
      if (tooltipRef.current) tooltipRef.current.style.opacity = '0';
      return;
    }

    const hoverCutoffX = (hover.percent / 100) * svgWidth;
    if (hoverLineRef.current) {
      hoverLineRef.current.setAttribute('x1', String(hoverCutoffX));
      hoverLineRef.current.setAttribute('x2', String(hoverCutoffX));
      hoverLineRef.current.style.opacity = '1';
    }
    if (tooltipRef.current) {
      tooltipRef.current.style.left = `${hover.x}px`;
      tooltipRef.current.style.opacity = '1';
      tooltipRef.current.textContent = formatTime(hover.time);
    }
  }, []);

  const calculateSeekFromPointer = useCallback(
    (clientX: number) => {
      if (!containerRef.current || duration <= 0) return 0;
      const rect = containerRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
      const ratio = rect.width > 0 ? x / rect.width : 0;
      return ratio * duration;
    },
    [duration]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || duration <= 0) return;
    if (releaseTimerRef.current) {
      clearTimeout(releaseTimerRef.current);
      releaseTimerRef.current = null;
    }
    isPointerDownRef.current = true;
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    const targetTime = calculateSeekFromPointer(e.clientX);
    scrubTimeRef.current = targetTime;
    applyVisualTime(targetTime);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const percent = rect.width > 0 ? (x / rect.width) * 100 : 0;
    const time = (percent / 100) * (duration || 0);

    pendingHoverRef.current = { x, percent, time };
    if (hoverRafRef.current === null) {
      hoverRafRef.current = requestAnimationFrame(flushHoverVisuals);
    }

    if (isPointerDownRef.current) {
      const targetTime = calculateSeekFromPointer(e.clientX);
      scrubTimeRef.current = targetTime;
      applyVisualTime(targetTime);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPointerDownRef.current) {
      isPointerDownRef.current = false;
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}

      if (scrubTimeRef.current !== null) {
        const target = scrubTimeRef.current;
        actions.seekTo(target);
        releaseTimerRef.current = setTimeout(() => {
          if (!isPointerDownRef.current) {
            scrubTimeRef.current = null;
            applyVisualTime(getCurrentTime());
          }
        }, 400);
      }
    }
  };

  const handlePointerLeave = () => {
    if (!isPointerDownRef.current) {
      pendingHoverRef.current = null;
      if (hoverRafRef.current !== null) {
        cancelAnimationFrame(hoverRafRef.current);
        hoverRafRef.current = null;
      }
      if (hoverLineRef.current) hoverLineRef.current.style.opacity = '0';
      if (tooltipRef.current) tooltipRef.current.style.opacity = '0';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!interactive || duration <= 0) return;
    const cur = getCurrentTime();
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      actions.seekTo(Math.min(duration, cur + 5));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      actions.seekTo(Math.max(0, cur - 5));
    }
  };

  return (
    <div
      ref={containerRef}
      role={interactive ? 'slider' : undefined}
      tabIndex={interactive ? 0 : -1}
      aria-label="Audio waveform progress seekbar"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={0}
      aria-valuetext={`0:00 of ${formatTime(duration)}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onKeyDown={handleKeyDown}
      style={{ height: `${height}px` }}
      className={`group relative w-full select-none touch-none flex items-center ${
        interactive ? 'cursor-pointer focus:outline-none focus:ring-1 focus:ring-orange-500 rounded-lg' : ''
      } ${className}`}
    >
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--track-accent-color, var(--accent, #f97316))" />
            <stop offset="60%" stopColor="var(--track-accent-secondary, #f43f5e)" />
            <stop offset="100%" stopColor="var(--track-accent-glow, var(--accent-strong, #fb923c))" />
          </linearGradient>

          <clipPath id={playedClipId}>
            <rect ref={playedClipRectRef} x="0" y="0" width={0} height={svgHeight} />
          </clipPath>

          <clipPath id={unplayedClipId}>
            <rect ref={unplayedClipRectRef} x={0} y="0" width={svgWidth} height={svgHeight} />
          </clipPath>
        </defs>

        <path
          d={barsPathD}
          clipPath={`url(#${unplayedClipId})`}
          className="fill-slate-700/50 group-hover:fill-slate-600/70 transition-colors duration-150"
        />

        <path
          d={barsPathD}
          clipPath={`url(#${playedClipId})`}
          fill={`url(#${gradientId})`}
          className="brightness-105"
        />

        <line
          ref={playheadLineRef}
          x1={0}
          y1={2}
          x2={0}
          y2={svgHeight - 2}
          stroke="white"
          strokeWidth={2}
          strokeLinecap="round"
        />

        {interactive && (
          <line
            ref={hoverLineRef}
            x1={0}
            y1={10}
            x2={0}
            y2={svgHeight - 10}
            stroke="rgba(255, 255, 255, 0.45)"
            strokeWidth={1.5}
            strokeDasharray="4 2"
            style={{ opacity: 0 }}
          />
        )}
      </svg>

      {showTimeTooltip && interactive && (
        <div
          ref={tooltipRef}
          className="pointer-events-none absolute -top-8 -translate-x-1/2 rounded-lg bg-slate-950/96 border border-slate-700/80 px-2 py-0.5 text-[11px] font-mono font-bold text-white shadow-xl z-30 transition-opacity duration-100"
          style={{ left: '0px', opacity: 0 }}
        />
      )}
    </div>
  );
}
