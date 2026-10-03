'use client';

import React, { useState, useRef } from 'react';
import { useCurrentTime, usePlayerStore } from '@/lib/store/playerStore';
import { WaveformScrubber } from './WaveformScrubber';
import { formatDuration } from '@/lib/utils/duration';

interface MiniPlayerScrubberProps {
  duration: number;
}

export function MiniPlayerScrubber({ duration }: MiniPlayerScrubberProps) {
  const currentTime = useCurrentTime();
  const [
    { currentTrack, customization },
    actions,
  ] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    customization: s.customization,
  }));

  const mode = customization?.scrubberStyle || 'waveform';
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const isPointerDownRef = useRef(false);
  const releaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const displayTime = scrubTime !== null ? scrubTime : currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (displayTime / duration) * 100)) : 0;

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (releaseTimerRef.current) {
      clearTimeout(releaseTimerRef.current);
      releaseTimerRef.current = null;
    }
    isPointerDownRef.current = true;
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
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

  // Zero rubber-banding: clear scrubTime as soon as real currentTime catches up to the seek
  React.useEffect(() => {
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

  const calculateSeek = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const ratio = rect.width > 0 ? x / rect.width : 0;
    const target = ratio * duration;
    setScrubTime(target);
  };

  if (mode === 'waveform') {
    return (
      <div className="relative w-full group/scrubber bg-slate-950/90 px-2 sm:px-6 pt-0.5 pb-0.5 border-b border-white/[0.04] transition-all">
        <WaveformScrubber
          track={currentTrack}
          duration={duration}
          height={14}
          barCount={128}
          interactive={true}
          showTimeTooltip={true}
          className="transition-opacity group-hover/scrubber:brightness-110"
        />
      </div>
    );
  }

  return (
    <div className="relative w-full group/scrubber">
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
        onPointerCancel={handlePointerUp}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            actions.seekTo(Math.min(duration, currentTime + 5));
          } else if (e.key === 'ArrowLeft') {
            actions.seekTo(Math.max(0, currentTime - 5));
          }
        }}
        className="relative h-2 w-full cursor-pointer bg-slate-800/80 hover:h-2.5 transition-[height] duration-150 ease-out select-none touch-none focus:outline-none focus:ring-1 focus:ring-orange-500"
      >
        <div className="relative h-full w-full overflow-hidden">
          <div
            className="h-full w-full bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 group-hover/scrubber:brightness-110 transform-gpu origin-left"
            style={{ transform: `scaleX(${progressPercent / 100})`, willChange: 'transform' }}
          />
        </div>
        <span
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full bg-white shadow-md transition-transform active:scale-125 pointer-events-none"
          style={{ left: `${progressPercent}%` }}
        />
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
    <div className="hidden md:flex items-center gap-2 text-2xs font-mono tabular-nums text-slate-400" aria-label="Playback time">
      <span>{formatTime(currentTime)}</span>
      <span aria-hidden="true">/</span>
      <span>{formatTime(duration)}</span>
    </div>
  );
}
