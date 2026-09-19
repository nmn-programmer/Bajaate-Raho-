'use client';

import React, { useState, useRef } from 'react';
import { useCurrentTime, usePlayerStore } from '@/lib/store/playerStore';

interface MiniPlayerScrubberProps {
  duration: number;
}

export function MiniPlayerScrubber({ duration }: MiniPlayerScrubberProps) {
  const currentTime = useCurrentTime();
  const [, actions] = usePlayerStore(() => ({}));
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const isPointerDownRef = useRef(false);

  const displayTime = scrubTime !== null ? scrubTime : currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (displayTime / duration) * 100)) : 0;

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isPointerDownRef.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    calculateSeek(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return;
    calculateSeek(e);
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

  const calculateSeek = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const ratio = rect.width > 0 ? x / rect.width : 0;
    const target = ratio * duration;
    setScrubTime(target);
  };

  return (
    <div
      id="player-progress-bar"
      role="slider"
      tabIndex={0}
      aria-label="Seek track position"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(displayTime)}
      aria-valuetext={`${formatTime(displayTime)} of ${formatTime(duration)}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          actions.seekTo(Math.min(duration, currentTime + 5));
        } else if (e.key === 'ArrowLeft') {
          actions.seekTo(Math.max(0, currentTime - 5));
        }
      }}
      className="group relative h-2 w-full cursor-pointer bg-slate-800/80 hover:h-3 transition-[height] duration-150 ease-out select-none touch-none focus:outline-none focus:ring-2 focus:ring-orange-500"
    >
      <div
        className="h-full bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 group-hover:brightness-110 relative transform-gpu"
        style={{ width: `${progressPercent}%`, willChange: 'width' }}
      >
        <span className="absolute right-0 top-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full bg-white shadow-md transition-transform active:scale-125" />
      </div>
    </div>
  );
}

export function MiniPlayerTimeLabels({ duration }: { duration: number }) {
  const currentTime = useCurrentTime();

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="hidden md:flex items-center gap-2 text-[10px] font-mono text-slate-400" aria-label="Playback time">
      <span>{formatTime(currentTime)}</span>
      <span aria-hidden="true">/</span>
      <span>{formatTime(duration)}</span>
    </div>
  );
}
