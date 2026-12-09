'use client';

/*
 * Render the Tagging Queue View interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by `lib/nav/viewLoaders.ts`; imports `components/workspace/SmartIdentificationView.tsx`.
 */

import React from 'react';
import { SmartIdentificationView } from './SmartIdentificationView';

/**
 * TaggingQueueView now completely delegates to the Smart Identification Engine.
 * Replaces legacy manual tagging with the automated, zero-cost, Spotube-grade 5-stage pipeline:
 * Stage 1: Tag Extraction & String Normalization
 * Stage 2: Metadata & Artwork Resolution (Spotify / MusicBrainz / Deezer / iTunes)
 * Stage 3: Audio Source Matching & Duration Verification (YouTube/YTM ±5s)
 * Stage 4: Synced Lyrics Engine (LRCLIB & Fallbacks)
 * Stage 5: Unified Cache & Store Output
 */
export function TaggingQueueView() {
  return <SmartIdentificationView />;
}

export default TaggingQueueView;
