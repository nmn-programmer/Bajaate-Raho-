'use client';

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
