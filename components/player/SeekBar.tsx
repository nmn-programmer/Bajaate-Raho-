'use client';

/*
 * Render the Seek Bar interface in the music playback area.
 * Show this component’s content and handle its user actions.
 * Used by `components/player/CompactMiniDock.tsx`, `components/player/FullScreenPlayer.tsx`; imports `components/ui/Slider.tsx`, `lib/store/playerStore.ts`.
 */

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
 * Isolated leaf time-label subscriber so waveform bars & parent wrappers
 * experience zero React re-renders during steady-state playback ticks.
 */
function SeekBarTimeLabels({
  duration,
  className,
}: {
  duration: number;
  className?: string;
}) {
  const currentTime = usePlaybackTime();
  const safeDuration = Math.max(0, duration || 0);
  const clamped = Math.min(safeDuration, currentTime);

  return (
    <div
      className={cn(
        'flex items-center justify-between text-[11px] font-mono tabular-nums font-bold text-slate-400 px-1 select-none',
        className
      )}
    >
      <span>{formatPlaybackTime(clamped)}</span>
      <span>-{formatPlaybackTime(Math.max(0, safeDuration - clamped))}</span>
    </div>
  );
}

/**
 * Leaf subscriber for linear Slider-based seekbars (zen, linear fullscreen, linear mini).
 */
function LinearSeekBar({
  duration,
  variant,
  showTimeLabels,
  className,
}: {
  duration: number;
  variant: 'mini' | 'fullscreen' | 'zen';
  showTimeLabels: boolean;
  className?: string;
}) {
  const currentTime = usePlaybackTime();
  const [, actions] = usePlayerStore(() => ({}));

  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const releaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const displayTime = scrubTime !== null ? scrubTime : currentTime;
  const safeDuration = Math.max(0, duration || 0);
  const ariaValueText = `${formatPlaybackTime(displayTime)} of ${formatPlaybackTime(safeDuration)}`;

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

/**
 * Shared SeekBar (T15.8)
 * Waveform branches stay unsubscribed from high-frequency time ticks;
 * time labels subscribe only inside the tiny SeekBarTimeLabels leaf component.
 */
export function SeekBar({
  duration,
  variant = 'mini',
  showTimeLabels = false,
  className,
}: SeekBarProps) {
  const [{ currentTrack, scrubberStyle }] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    scrubberStyle: s.customization?.scrubberStyle ?? 'waveform',
  }));

  const safeDuration = Math.max(0, duration || 0);
  const isWaveformMode =
    variant === 'compact' || (variant !== 'zen' && scrubberStyle !== 'linear');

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
        {showTimeLabels && <SeekBarTimeLabels duration={safeDuration} />}
      </div>
    );
  }

  return (
    <LinearSeekBar
      duration={safeDuration}
      variant={variant}
      showTimeLabels={showTimeLabels}
      className={className}
    />
  );
}
