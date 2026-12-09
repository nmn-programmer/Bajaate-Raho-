'use client';

/*
 * Render the Volume Slider interface in the music playback area.
 * Show this component’s content and handle its user actions.
 * Used by `components/player/CompactMiniDock.tsx`, `components/player/FullScreenPlayer.tsx`; imports `components/ui/Slider.tsx`, `lib/store/playerStore.ts`.
 */

import React from 'react';
import { Slider } from '@/components/ui/Slider';
import { usePlayerStore } from '@/lib/store/playerStore';
import { cn } from '@/lib/utils';

export interface VolumeSliderProps {
  className?: string;
  sliderClassName?: string;
  showPercentage?: boolean;
  size?: 'sm' | 'md';
}

/**
 * Shared VolumeSlider (T15.8)
 * Built on the Slider primitive with 44px touch target (hit-44), touch-action: none,
 * and identical behavior across MiniPlayer, CompactMiniDock, and FullScreenPlayer.
 */
export function VolumeSlider({
  className,
  sliderClassName,
  showPercentage = false,
  size = 'sm',
}: VolumeSliderProps) {
  const [{ volume, isMuted }, actions] = usePlayerStore((s) => ({
    volume: s.volume,
    isMuted: s.isMuted,
  }));

  const effectiveVolume = isMuted ? 0 : volume;
  const pct = Math.round(effectiveVolume * 100);

  const handleVolumeChange = (nextVal: number) => {
    actions.setVolume(nextVal);
    if (isMuted && nextVal > 0) {
      actions.toggleMute();
    }
  };

  return (
    <div className={cn('flex items-center gap-2 select-none', className)}>
      <Slider
        min={0}
        max={1}
        step={0.01}
        size={size}
        value={effectiveVolume}
        onChange={handleVolumeChange}
        aria-label="Volume"
        aria-valuetext={isMuted || pct === 0 ? 'Muted (0%)' : `${pct}%`}
        className={cn('w-20 touch-none hit-44', sliderClassName)}
      />
      {showPercentage && (
        <span className="text-2xs font-mono font-bold tabular-nums text-slate-300 w-8 text-right">
          {pct}%
        </span>
      )}
    </div>
  );
}
