'use client';

/*
 * Render the Playlist Cover interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/workspace/HomeView.tsx`, `components/workspace/PlaylistsView.tsx`; imports `types/audio.ts`, `components/ui/CoverMosaic.tsx`.
 */

import React from 'react';
import { Track, Playlist } from '@/types/audio';
import { CoverMosaic } from './CoverMosaic';

export interface PlaylistCoverProps {
  playlist: Playlist;
  tracks: Track[];
  className?: string;
  fallbackIcon?: React.ReactNode;
}

/**
 * Renders a high-fidelity playlist cover with 0-gap mosaic generator and custom cover support.
 */
export function PlaylistCover({ playlist, tracks, className = 'h-full w-full object-cover', fallbackIcon }: PlaylistCoverProps) {
  return (
    <CoverMosaic
      playlist={playlist}
      tracks={tracks}
      className={className}
      fallbackIcon={fallbackIcon}
    />
  );
}
