/*
 * Provide stagger logic for motion.
 * Keep this motion behavior reusable across the app.
 * Used by `components/ai/playlist/PlaylistStudio.tsx`, `components/workspace/ApiKeyManagerView.tsx`.
 */

import React from 'react';

export const ANIM_CAP = 16;

/**
 * animIndex helper (T13b.1):
 * Returns style with CSS custom property '--i' for the first 16 items.
 * Items at or above ANIM_CAP return undefined, so items mounted later during
 * virtualized scrolling never trigger entrance animation choreography.
 */
export function animIndex(i: number): React.CSSProperties | undefined {
  if (i >= 0 && i < ANIM_CAP) {
    return { '--i': i } as React.CSSProperties;
  }
  return undefined;
}
