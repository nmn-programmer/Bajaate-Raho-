'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useCurrentTime, usePlayerStore } from '@/lib/store/playerStore';
import { WaveformScrubber } from './WaveformScrubber';

interface FullScreenScrubberLeafProps {
  duration: number;
}

export function FullScreenZenScrubber({ duration }: FullScreenScrubberLeafProps) {
  const currentTime = useCurrentTime();
  const [, actions] = usePlayerStore(() => ({}));
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const scrubBarRef = useRef<HTMLDivElement>(null);

  const activeDisplayTime = isScrubbing && scrubTime !== null ? scrubTime : currentTime;
  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, activeDisplayTime / duration)) : 0;

  const formatTime = (secs: number) => {
    if (!secs || isNaN(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const handleScrubMove = useCallback((clientX: number) => {
    if (!scrubBarRef.current || duration <= 0) return;
    const rect = scrubBarRef.current.getBoundingClientRect();
    const clickX = clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    setScrubTime(ratio * duration);
  }, [duration]);

  const handleScrubStart = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    setIsScrubbing(true);
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    handleScrubMove(clientX);
  };

  useEffect(() => {
    if (!isScrubbing) return;
    const onMove = (e: MouseEvent | TouchEvent) => {
      const clientX = 'touches' in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
      handleScrubMove(clientX);
    };
    const onEnd = () => {
      setIsScrubbing(false);
      if (scrubTime !== null) {
        actions.seekTo(scrubTime);
        setTimeout(() => {
          setScrubTime(null);
        }, 350);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove);
    window.addEventListener('touchend', onEnd);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    };
  }, [isScrubbing, scrubTime, actions, handleScrubMove]);

  // Zero rubber-banding: clear scrubTime as soon as real currentTime catches up
  useEffect(() => {
    if (!isScrubbing && scrubTime !== null) {
      if (Math.abs(currentTime - scrubTime) < 0.6) {
        setScrubTime(null);
      }
    }
  }, [currentTime, scrubTime, isScrubbing]);

  return (
    <div className="w-full space-y-2 pt-6">
      <div
        ref={scrubBarRef}
        role="slider"
        tabIndex={0}
        aria-label="Zen audio seekbar"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(activeDisplayTime)}
        aria-valuetext={`${formatTime(activeDisplayTime)} of ${formatTime(duration)}`}
        onMouseDown={handleScrubStart}
        onTouchStart={handleScrubStart}
        className="relative h-1.5 w-full cursor-pointer rounded-full bg-white/15 overflow-hidden select-none touch-none focus:outline-none focus:ring-1 focus:ring-emerald-400"
      >
        {/* GPU hardware-composited scaleX avoids layout recalculation on every time tick */}
        <div
          className="h-full w-full bg-emerald-400 transform-gpu origin-left"
          style={{
            transform: `scaleX(${progressRatio})`,
            willChange: 'transform',
          }}
        />
      </div>
      <div className="flex justify-between text-xs font-mono tabular-nums text-white/40 select-none">
        <span>{formatTime(activeDisplayTime)}</span>
        <span>-{formatTime(Math.max(0, duration - activeDisplayTime))}</span>
      </div>
    </div>
  );
}

export function FullScreenMainScrubber({ duration }: FullScreenScrubberLeafProps) {
  const currentTime = useCurrentTime();
  const [{ currentTrack, customization }, actions] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    customization: s.customization,
  }));
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverXRatio, setHoverXRatio] = useState<number>(0);
  const isWaveformMode = customization?.scrubberStyle !== 'linear';
  const scrubBarRef = useRef<HTMLDivElement>(null);

  const activeDisplayTime = isScrubbing && scrubTime !== null ? scrubTime : currentTime;
  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, activeDisplayTime / duration)) : 0;
  const progressPercent = progressRatio * 100;

  const formatTime = (secs: number) => {
    if (!secs || isNaN(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const handleScrubMove = useCallback((clientX: number) => {
    if (!scrubBarRef.current || duration <= 0) return;
    const rect = scrubBarRef.current.getBoundingClientRect();
    const clickX = clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    const targetSec = ratio * duration;
    setScrubTime(targetSec);
    setHoverTime(targetSec);
    setHoverXRatio(ratio);
  }, [duration]);

  const handleBarMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    setHoverTime(ratio * duration);
    setHoverXRatio(ratio);
  };

  const handleScrubStart = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    setIsScrubbing(true);
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    handleScrubMove(clientX);
  };

  useEffect(() => {
    if (!isScrubbing) return;
    const onMove = (e: MouseEvent | TouchEvent) => {
      const clientX = 'touches' in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
      handleScrubMove(clientX);
    };
    const onEnd = () => {
      setIsScrubbing(false);
      if (scrubTime !== null) {
        actions.seekTo(scrubTime);
        setTimeout(() => {
          setScrubTime(null);
        }, 350);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove);
    window.addEventListener('touchend', onEnd);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    };
  }, [isScrubbing, scrubTime, actions, handleScrubMove]);

  // Zero rubber-banding: clear scrubTime as soon as real currentTime catches up
  useEffect(() => {
    if (!isScrubbing && scrubTime !== null) {
      if (Math.abs(currentTime - scrubTime) < 0.6) {
        setScrubTime(null);
      }
    }
  }, [currentTime, scrubTime, isScrubbing]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      actions.seekTo(Math.min(duration, currentTime + 5));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      actions.seekTo(Math.max(0, currentTime - 5));
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-2">
      {isWaveformMode ? (
        <div className="relative group/wave py-1">
          <WaveformScrubber
            track={currentTrack}
            duration={duration}
            height={32}
            barCount={128}
            interactive={true}
            showTimeTooltip={true}
            className="px-1"
          />
        </div>
      ) : (
        <div
          ref={scrubBarRef}
          role="slider"
          tabIndex={0}
          aria-label="Full screen audio seekbar"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(activeDisplayTime)}
          aria-valuetext={`${formatTime(activeDisplayTime)} of ${formatTime(duration)}`}
          onKeyDown={handleKeyDown}
          onMouseDown={handleScrubStart}
          onTouchStart={handleScrubStart}
          onMouseMove={handleBarMouseMove}
          onMouseLeave={() => setHoverTime(null)}
          className="group relative h-3 w-full cursor-pointer flex items-center rounded-full bg-slate-800/80 p-0.5 transition-all hover:h-4 select-none touch-none focus:outline-none focus:ring-1 focus:ring-orange-500"
        >
          {/* Progress Track Fill: GPU composited scaleX */}
          <div className="relative h-full w-full overflow-hidden rounded-full pointer-events-none">
            <div
              className={`h-full w-full rounded-full bg-gradient-to-r from-orange-500 via-rose-500 to-amber-400 shadow-[0_0_12px_var(--track-accent-glow)] transform-gpu origin-left ${
                isScrubbing ? 'transition-none' : 'transition-opacity duration-150'
              }`}
              style={{
                transform: `scaleX(${progressRatio})`,
                willChange: 'transform',
              }}
            />
          </div>

          {/* Glowing Touch Handle: GPU transform */}
          <div
            className={`absolute top-1/2 -translate-y-1/2 h-4 w-4 rounded-full border-2 border-white bg-orange-500 shadow-lg pointer-events-none transform-gpu ${
              isScrubbing ? 'scale-125 transition-none' : 'transition-transform group-hover:scale-125'
            }`}
            style={{
              left: `${progressPercent}%`,
              transform: 'translate(-50%, -50%)',
              willChange: 'left',
            }}
          />

          {/* Hover Tooltip Timestamp Preview */}
          {hoverTime !== null && (
            <div
              className="absolute -top-8 -translate-x-1/2 rounded-md bg-slate-900 border border-slate-700 px-2 py-0.5 text-[10px] font-mono font-bold text-orange-400 shadow-md pointer-events-none z-20"
              style={{ left: `${hoverXRatio * 100}%` }}
            >
              {formatTime(hoverTime)}
            </div>
          )}
        </div>
      )}

      {/* Time Labels */}
      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums font-bold text-slate-400 px-1 select-none">
        <span>{formatTime(activeDisplayTime)}</span>
        <span>-{formatTime(Math.max(0, duration - activeDisplayTime))}</span>
      </div>
    </div>
  );
}
