'use client';

import React, { useState, useRef, useMemo, useCallback, useEffect, useId } from 'react';
import { Track } from '@/types/audio';
import { useCurrentTime, usePlayerStore } from '@/lib/store/playerStore';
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

export function WaveformScrubber({
  track,
  duration,
  height = 16,
  barCount = 128,
  interactive = true,
  className = '',
  showTimeTooltip = true,
}: WaveformScrubberProps) {
  const currentTime = useCurrentTime();
  const [, actions] = usePlayerStore(() => ({}));

  const uniqueId = useId().replace(/:/g, '_');
  const gradientId = `waveform-grad-${uniqueId}`;
  const playedClipId = `waveform-played-${uniqueId}`;
  const unplayedClipId = `waveform-unplayed-${uniqueId}`;

  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [hoverPosition, setHoverPosition] = useState<{ x: number; percent: number; time: number } | null>(null);
  const isPointerDownRef = useRef(false);
  const releaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (releaseTimerRef.current) clearTimeout(releaseTimerRef.current);
    };
  }, []);

  const displayTime = scrubTime !== null ? scrubTime : currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (displayTime / duration) * 100)) : 0;

  // Retrieve cached 64/128-bar waveform peaks
  const peaks = useMemo(() => {
    return getTrackWaveform(track, barCount);
  }, [track, barCount]);

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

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
    setScrubTime(targetTime);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const percent = rect.width > 0 ? (x / rect.width) * 100 : 0;
    const time = (percent / 100) * (duration || 0);

    setHoverPosition({ x, percent, time });

    if (isPointerDownRef.current) {
      const targetTime = calculateSeekFromPointer(e.clientX);
      setScrubTime(targetTime);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPointerDownRef.current) {
      isPointerDownRef.current = false;
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}

      if (scrubTime !== null) {
        const target = scrubTime;
        actions.seekTo(target);
        releaseTimerRef.current = setTimeout(() => {
          if (!isPointerDownRef.current) {
            setScrubTime(null);
          }
        }, 400);
      }
    }
  };

  // Zero rubber-banding: clear scrubTime as soon as real currentTime catches up
  useEffect(() => {
    if (!isPointerDownRef.current && scrubTime !== null) {
      if (Math.abs(currentTime - scrubTime) < 0.6) {
        setScrubTime(null);
        if (releaseTimerRef.current) {
          clearTimeout(releaseTimerRef.current);
          releaseTimerRef.current = null;
        }
      }
    }
  }, [currentTime, scrubTime]);

  const handlePointerLeave = () => {
    if (!isPointerDownRef.current) {
      setHoverPosition(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!interactive || duration <= 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      actions.seekTo(Math.min(duration, currentTime + 5));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      actions.seekTo(Math.max(0, currentTime - 5));
    }
  };

  // SVG viewBox coordinates
  const svgWidth = 1000;
  const svgHeight = 100;
  const barSpacing = svgWidth / barCount;
  const barWidth = Math.max(2.4, barSpacing * 0.65);

  // Single memoized SVG path D combining all 128 rounded bars:
  // Replaces 256 individual SVG <rect> DOM elements with 2 lightweight <path> elements!
  const barsPathD = useMemo(() => {
    const r = barWidth / 2;
    let path = '';
    for (let idx = 0; idx < peaks.length; idx++) {
      const amp = peaks[idx];
      const barHeight = Math.max(5, amp * (svgHeight - 8));
      const y = (svgHeight - barHeight) / 2;
      const x = idx * barSpacing + (barSpacing - barWidth) / 2;

      // Rounded rect path
      path += `M ${x + r},${y} ` +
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

  const activeCutoffX = (progressPercent / 100) * svgWidth;
  const hoverCutoffX = hoverPosition ? (hoverPosition.percent / 100) * svgWidth : null;

  return (
    <div
      ref={containerRef}
      role={interactive ? 'slider' : undefined}
      tabIndex={interactive ? 0 : -1}
      aria-label="Audio waveform progress seekbar"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(displayTime)}
      aria-valuetext={`${formatTime(displayTime)} of ${formatTime(duration)}`}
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
      {/* SVG Waveform Graphic */}
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          {/* Radiant Dynamic Gradient for Played Bars */}
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--track-accent-color, var(--accent, #f97316))" />
            <stop offset="60%" stopColor="var(--track-accent-secondary, #f43f5e)" />
            <stop offset="100%" stopColor="var(--track-accent-glow, var(--accent-strong, #fb923c))" />
          </linearGradient>

          {/* Mask for Played portion */}
          <clipPath id={playedClipId}>
            <rect x="0" y="0" width={activeCutoffX} height={svgHeight} />
          </clipPath>

          {/* Mask for Unplayed portion */}
          <clipPath id={unplayedClipId}>
            <rect x={activeCutoffX} y="0" width={svgWidth - activeCutoffX} height={svgHeight} />
          </clipPath>
        </defs>

        {/* 1. Base Unplayed Background Bars (Single combined path) */}
        <path
          d={barsPathD}
          clipPath={`url(#${unplayedClipId})`}
          className="fill-slate-700/50 group-hover:fill-slate-600/70 transition-colors duration-150"
        />

        {/* 2. Radiant Played Foreground Bars (Single combined path) */}
        <path
          d={barsPathD}
          clipPath={`url(#${playedClipId})`}
          fill={`url(#${gradientId})`}
          className="brightness-105 filter drop-shadow-[0_0_2px_rgba(249,115,22,0.4)]"
        />

        {/* 3. Playhead Indicator Pin */}
        <line
          x1={activeCutoffX}
          y1={2}
          x2={activeCutoffX}
          y2={svgHeight - 2}
          stroke="white"
          strokeWidth={2}
          strokeLinecap="round"
          className="filter drop-shadow-[0_0_4px_rgba(255,255,255,0.85)]"
        />

        {/* 4. Hover Ghost Scrub Line */}
        {hoverCutoffX !== null && interactive && (
          <line
            x1={hoverCutoffX}
            y1={10}
            x2={hoverCutoffX}
            y2={svgHeight - 10}
            stroke="rgba(255, 255, 255, 0.45)"
            strokeWidth={1.5}
            strokeDasharray="4 2"
          />
        )}
      </svg>

      {/* Floating Hover Time Tooltip */}
      {showTimeTooltip && hoverPosition && interactive && (
        <div
          className="pointer-events-none absolute -top-8 -translate-x-1/2 rounded-lg bg-slate-900/95 border border-slate-700/80 px-2 py-0.5 text-[11px] font-mono font-bold text-white shadow-xl backdrop-blur-md z-30"
          style={{ left: `${hoverPosition.x}px` }}
        >
          {formatTime(hoverPosition.time)}
        </div>
      )}
    </div>
  );
}
