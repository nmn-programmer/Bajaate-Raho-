'use client';

/*
 * Render the Parallel Sharded Playlist Generator interface in the AI and playlist tools area.
 * Show this component’s content and handle its user actions.
 * Used by `components/workspace/AiMagicView.tsx`, `components/workspace/PlaylistsView.tsx`; imports `types/audio.ts`, `components/ai/playlist/PlaylistStudio.tsx`.
 */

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
