'use client';

import React, { useEffect, useRef } from 'react';
import { youtubePlayer } from '@/lib/audio/youtubePlayer';

export function YouTubePlayerHost() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Initialize YouTube IFrame player singleton
    youtubePlayer.init('youtube-player-element');
  }, []);

  return (
    <div
      id="youtube-player-portal"
      aria-hidden="true"
      className="fixed -top-[9999px] -left-[9999px] pointer-events-none z-[-9999] overflow-hidden w-[300px] h-[300px]"
    >
      <div id="youtube-player-element" ref={containerRef} />
    </div>
  );
}
