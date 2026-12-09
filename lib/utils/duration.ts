/*
 * Provide duration logic for shared utilities.
 * Keep this shared utilities behavior reusable across the app.
 * Uses `types/audio.ts`.
 */

import { Track } from '@/types/audio';

/**
 * Checks whether a track or raw second count has a valid, known duration (> 0 and finite).
 */
export function hasDuration(target?: Track | Partial<Track> | number | null): boolean {
  if (target === null || target === undefined) return false;
  const sec = typeof target === 'number' ? target : target.duration;
  return typeof sec === 'number' && isFinite(sec) && sec > 0;
}

/**
 * Formats seconds into "M:SS" or "H:MM:SS".
 * Returns "—" (em-dash) when duration is unknown, 0, null, or non-finite (T14a.4).
 */
export function formatDuration(sec?: number | null): string {
  if (sec === null || sec === undefined || !isFinite(sec) || sec <= 0) {
    return '—';
  }

  const rounded = Math.round(sec);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;

  const paddedSeconds = seconds < 10 ? `0${seconds}` : `${seconds}`;

  if (hours > 0) {
    const paddedMinutes = minutes < 10 ? `0${minutes}` : `${minutes}`;
    return `${hours}:${paddedMinutes}:${paddedSeconds}`;
  }

  return `${minutes}:${paddedSeconds}`;
}

/**
 * Safely computes playback progress ratio [0, 1] without dividing by 0 when duration is unknown.
 */
export function getPlaybackProgressRatio(currentTimeSec: number, durationSec?: number | null): number {
  if (!hasDuration(durationSec) || (durationSec as number) <= 0) {
    return 0;
  }
  const ratio = currentTimeSec / (durationSec as number);
  return Math.min(1, Math.max(0, ratio));
}
