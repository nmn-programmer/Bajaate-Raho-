'use client';

/*
 * Render the Full Screen Scrubber Leaf interface in the music playback area.
 * Show this component’s content and handle its user actions.
 * Used by its parent screen; imports `components/player/SeekBar.tsx`.
 */

import React from 'react';
import { SeekBar } from './SeekBar';

interface FullScreenScrubberLeafProps {
  duration: number;
}

export function FullScreenZenScrubber({ duration }: FullScreenScrubberLeafProps) {
  return <SeekBar duration={duration} variant="zen" showTimeLabels />;
}

export function FullScreenMainScrubber({ duration }: FullScreenScrubberLeafProps) {
  return <SeekBar duration={duration} variant="fullscreen" showTimeLabels />;
}
