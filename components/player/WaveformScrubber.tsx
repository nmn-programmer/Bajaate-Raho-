'use client';

import React, { useState, useRef, useMemo, useCallback } from 'react';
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

  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [hoverPosition, setHoverPosition] = useState<{ x: number; percent: number; time: number } | null>(null);
  const isPointerDownRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const displayTime = scrubTime !== null ? scrubTime : currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (displayTime / duration) * 100)) : 0;

  // Retrieve cached 64-bar waveform peaks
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
        actions.seekTo(scrubTime);
        setScrubTime(null);
      }
    }
  };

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

  // SVG viewBox coordinates for dense continuous vertical lines
  const svgWidth = 1000;
  const svgHeight = 100;
  const barSpacing = svgWidth / barCount;
  const barWidth = Math.max(2.4, barSpacing * 0.65);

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
          <linearGradient id="waveform-played-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--track-accent-color, #f97316)" />
            <stop offset="60%" stopColor="var(--track-accent-secondary, #f43f5e)" />
            <stop offset="100%" stopColor="var(--track-accent-glow, #fb923c)" />
          </linearGradient>

          {/* Mask for Played portion */}
          <clipPath id={`waveform-played-clip-${track?.id || 'default'}`}>
            <rect x="0" y="0" width={activeCutoffX} height={svgHeight} />
          </clipPath>

          {/* Mask for Unplayed portion */}
          <clipPath id={`waveform-unplayed-clip-${track?.id || 'default'}`}>
            <rect x={activeCutoffX} y="0" width={svgWidth - activeCutoffX} height={svgHeight} />
          </clipPath>
        </defs>

        {/* 1. Base Unplayed Background Bars */}
        <g clipPath={`url(#waveform-unplayed-clip-${track?.id || 'default'})`}>
          {peaks.map((amp, idx) => {
            const barHeight = Math.max(5, amp * (svgHeight - 8));
            const y = (svgHeight - barHeight) / 2;
            const x = idx * barSpacing + (barSpacing - barWidth) / 2;
            return (
              <rect
                key={`unplayed-${idx}`}
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                rx={barWidth / 2}
                className="fill-slate-700/50 group-hover:fill-slate-600/70 transition-colors duration-150"
              />
            );
          })}
        </g>

        {/* 2. Radiant Played Foreground Bars */}
        <g clipPath={`url(#waveform-played-clip-${track?.id || 'default'})`}>
          {peaks.map((amp, idx) => {
            const barHeight = Math.max(5, amp * (svgHeight - 8));
            const y = (svgHeight - barHeight) / 2;
            const x = idx * barSpacing + (barSpacing - barWidth) / 2;
            return (
              <rect
                key={`played-${idx}`}
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                rx={barWidth / 2}
                fill="url(#waveform-played-gradient)"
                className="brightness-105 filter drop-shadow-[0_0_2px_rgba(249,115,22,0.4)]"
              />
            );
          })}
        </g>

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
          className="pointer-events-none absolute -top-8 -translate-x-1/2 rounded-md bg-slate-900/95 border border-slate-700/80 px-2 py-0.5 text-[11px] font-mono font-bold text-white shadow-xl backdrop-blur-md z-30"
          style={{ left: `${hoverPosition.x}px` }}
        >
          {formatTime(hoverPosition.time)}
        </div>
      )}
    </div>
  );
}
