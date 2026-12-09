'use client';

/*
 * Render the Mini Player Scrubber interface in the music playback area.
 * Show this component’s content and handle its user actions.
 * Used by `components/player/MiniPlayer.tsx`; imports `lib/hooks/usePlaybackTime.ts`, `components/player/SeekBar.tsx`.
 */

import React from 'react';
import { usePlaybackTime } from '@/lib/hooks/usePlaybackTime';
import { SeekBar, formatPlaybackTime } from './SeekBar';

interface MiniPlayerScrubberProps {
  duration: number;
}

export function MiniPlayerScrubber({ duration }: MiniPlayerScrubberProps) {
  return <SeekBar duration={duration} variant="mini" />;
}

export function MiniPlayerTimeLabels({ duration }: { duration: number }) {
  const currentTime = usePlaybackTime();

  return (
    <div className="hidden md:flex items-center gap-2 text-2xs font-mono tabular-nums text-slate-400" aria-label="Playback time">
      <span>{formatPlaybackTime(currentTime)}</span>
      <span aria-hidden="true">/</span>
      <span>{formatPlaybackTime(duration)}</span>
    </div>
  );
}
