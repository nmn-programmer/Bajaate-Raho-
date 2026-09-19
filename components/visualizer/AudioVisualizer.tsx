'use client';

import React from 'react';

export interface VisualizerProps {
  height?: number;
  mode?: 'bars' | 'wave' | 'circle' | 'spectrum';
  className?: string;
}

/**
 * AudioVisualizer is deactivated to eliminate CPU/GPU rendering cycles,
 * requestAnimationFrame loops, and memory overhead.
 */
export function AudioVisualizer(_props: VisualizerProps) {
  return null;
}
