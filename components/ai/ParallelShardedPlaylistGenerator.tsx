'use client';

import React from 'react';
import { Playlist } from '@/types/audio';
import { PlaylistStudio } from '@/components/ai/playlist/PlaylistStudio';

interface ParallelShardedPlaylistGeneratorProps {
  onPlaylistCreated?: (playlist: Playlist) => void;
  compact?: boolean;
}

/**
 * Backward-compatible wrapper that renders the new single-pass PlaylistStudio engine.
 */
export function ParallelShardedPlaylistGenerator({
  onPlaylistCreated,
  compact = false,
}: ParallelShardedPlaylistGeneratorProps) {
  return <PlaylistStudio onPlaylistCreated={onPlaylistCreated} compact={compact} />;
}
