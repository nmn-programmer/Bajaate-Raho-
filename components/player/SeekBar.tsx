'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Slider } from '@/components/ui/Slider';
import { usePlayerStore } from '@/lib/store/playerStore';
import { usePlaybackTime } from '@/lib/hooks/usePlaybackTime';
import { WaveformScrubber } from './WaveformScrubber';
import { cn } from '@/lib/utils';

export interface SeekBarProps {
  duration: number;
  variant?: 'mini' | 'compact' | 'fullscreen' | 'zen';
  showTimeLabels?: boolean;
  className?: string;
}

export function formatPlaybackTime(seconds: number): string {
  if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Shared SeekBar (T15.8)
 * Built on the Slider primitive (and WaveformScrubber when waveform style is active),
 * subscribing via usePlaybackTime so there is zero per-tick app-wide re-render.
 * Enforces touch-action: none, 44px coarse hit area (hit-44), and aria-valuetext ("1:23 of 3:45").
 */
export function SeekBar({
  duration,
  variant = 'mini',
  showTimeLabels = false,
  className,
}: SeekBarProps) {
  const currentTime = usePlaybackTime();
  const [{ currentTrack, customization }, actions] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    customization: s.customization,
  }));

  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const releaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const displayTime = scrubTime !== null ? scrubTime : currentTime;
  const safeDuration = Math.max(0, duration || 0);
  const ariaValueText = `${formatPlaybackTime(displayTime)} of ${formatPlaybackTime(safeDuration)}`;

  // Zero rubber-banding: clear scrubTime as soon as real currentTime catches up
  useEffect(() => {
    if (scrubTime !== null && Math.abs(currentTime - scrubTime) < 0.6) {
      setScrubTime(null);
      if (releaseTimerRef.current) {
        clearTimeout(releaseTimerRef.current);
        releaseTimerRef.current = null;
      }
    }
  }, [currentTime, scrubTime]);

  useEffect(() => {
    return () => {
      if (releaseTimerRef.current) {
        clearTimeout(releaseTimerRef.current);
      }
    };
  }, []);

  const handleChange = (val: number) => {
    if (releaseTimerRef.current) {
      clearTimeout(releaseTimerRef.current);
      releaseTimerRef.current = null;
    }
    setScrubTime(val);
  };

  const handleCommit = (val: number) => {
    actions.seekTo(val);
    releaseTimerRef.current = setTimeout(() => {
      setScrubTime(null);
    }, 350);
  };

  const isWaveformMode =
    variant === 'compact' ||
    (variant !== 'zen' && (customization?.scrubberStyle ?? 'waveform') !== 'linear');

  if (variant === 'compact') {
    return (
      <div className={cn('relative w-full touch-none hit-44', className)}>
        <WaveformScrubber
          track={currentTrack}
          duration={safeDuration}
          height={20}
          barCount={48}
          interactive={true}
          showTimeTooltip={true}
        />
      </div>
    );
  }

  if (isWaveformMode) {
    if (variant === 'mini') {
      return (
        <div
          className={cn(
            'relative w-full group/scrubber bg-slate-950/90 px-2 sm:px-6 pt-0.5 pb-0.5 border-b border-white/[0.04] transition-all touch-none hit-44',
            className
          )}
        >
          <WaveformScrubber
            track={currentTrack}
            duration={safeDuration}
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
      <div className={cn('w-full max-w-4xl mx-auto space-y-2', className)}>
        <div className="relative group/wave py-1 touch-none hit-44">
          <WaveformScrubber
            track={currentTrack}
            duration={safeDuration}
            height={32}
            barCount={128}
            interactive={true}
            showTimeTooltip={true}
            className="px-1"
          />
        </div>
        {showTimeLabels && (
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums font-bold text-slate-400 px-1 select-none">
            <span>{formatPlaybackTime(displayTime)}</span>
            <span>-{formatPlaybackTime(Math.max(0, safeDuration - displayTime))}</span>
          </div>
        )}
      </div>
    );
  }

  if (variant === 'zen') {
    return (
      <div className={cn('w-full space-y-2 pt-6', className)}>
        <Slider
          min={0}
          max={Math.max(1, Math.round(safeDuration))}
          step={1}
          size="sm"
          tone="emerald"
          value={Math.min(safeDuration, displayTime)}
          onChange={handleChange}
          onValueCommit={handleCommit}
          aria-label="Zen audio seekbar"
          aria-valuetext={ariaValueText}
          className="h-4 touch-none hit-44"
          trackClassName="h-1.5 bg-white/15"
          thumbClassName="h-3 w-3"
        />
        <div className="flex justify-between text-xs font-mono tabular-nums text-white/40 select-none">
          <span>{formatPlaybackTime(displayTime)}</span>
          <span>-{formatPlaybackTime(Math.max(0, safeDuration - displayTime))}</span>
        </div>
      </div>
    );
  }

  if (variant === 'fullscreen') {
    return (
      <div className={cn('w-full max-w-4xl mx-auto space-y-2', className)}>
        <Slider
          min={0}
          max={Math.max(1, Math.round(safeDuration))}
          step={1}
          size="md"
          tone="accent"
          value={Math.min(safeDuration, displayTime)}
          onChange={handleChange}
          onValueCommit={handleCommit}
          aria-label="Full screen audio seekbar"
          aria-valuetext={ariaValueText}
          className="touch-none hit-44"
          trackClassName="h-2.5 group-hover:h-3 bg-slate-800/80"
          thumbClassName="h-4 w-4 border-2 border-white bg-orange-500"
        />
        {showTimeLabels && (
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums font-bold text-slate-400 px-1 select-none">
            <span>{formatPlaybackTime(displayTime)}</span>
            <span>-{formatPlaybackTime(Math.max(0, safeDuration - displayTime))}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={cn('relative w-full group/scrubber', className)}>
      <Slider
        id="player-progress-bar"
        min={0}
        max={Math.max(1, Math.round(safeDuration))}
        step={1}
        size="sm"
        tone="accent"
        value={Math.min(safeDuration, displayTime)}
        onChange={handleChange}
        onValueCommit={handleCommit}
        aria-label="Seek track position"
        aria-valuetext={ariaValueText}
        className="h-3 rounded-none touch-none hit-44"
        trackClassName="h-2 group-hover:h-2.5 rounded-none bg-slate-800/80"
        rangeClassName="rounded-none"
      />
    </div>
  );
}
