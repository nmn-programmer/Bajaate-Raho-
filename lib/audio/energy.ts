/*
 * Provide energy logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `types/audio.ts`.
 */

import { Track } from '@/types/audio';

export const HIGH_ENERGY_THRESHOLD = 70;

/**
 * Normalizes energy values across both legacy 0..1 floats and 0..100 integer percentages
 * into a consistent 0..100 integer scale. Returns null when energy metadata is missing.
 */
export function normalizeEnergyPercent(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }
  const scaled = value <= 1 ? value * 100 : value;
  return Math.max(0, Math.min(100, Math.round(scaled)));
}

export function getTrackEnergyPercent(
  track: Pick<Track, 'energy'> | null | undefined
): number | null {
  if (!track) return null;
  return normalizeEnergyPercent(track.energy);
}

export function isHighEnergyTrack(
  track: Pick<Track, 'energy'> | null | undefined,
  threshold = HIGH_ENERGY_THRESHOLD
): boolean {
  const energy = getTrackEnergyPercent(track);
  return energy !== null && energy >= threshold;
}
