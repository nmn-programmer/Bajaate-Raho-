/*
 * Provide smart playlists logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/audio/energy.ts`.
 */

import { Playlist, Track } from '@/types/audio';
import { getTrackEnergyPercent } from '@/lib/audio/energy';

/**
 * Deterministically evaluates dynamic smart playlist rules against all library tracks.
 * Mimics iTunes / MusicBee Smart Playlists: updates dynamically as tracks are added or updated.
 */
export function evaluatePlaylistRules(playlist: Playlist, allTracks: Track[]): string[] {
  if (!playlist.isSmart || !playlist.smartRules || playlist.smartRules.length === 0) {
    return playlist.trackIds;
  }

  const mode = playlist.ruleMatchMode || 'all';

  const matched = allTracks.filter((t) => {
    const results = playlist.smartRules!.map((rule) => {
      let val: any = '';
      if (rule.field === 'genre') val = t.genre || '';
      else if (rule.field === 'artist') val = t.artist || '';
      else if (rule.field === 'album') val = t.album || '';
      else if (rule.field === 'title') val = t.title || '';
      else if (rule.field === 'year') val = t.year || 0;
      else if (rule.field === 'bpm') val = t.bpm || 0;
      else if (rule.field === 'energy') val = getTrackEnergyPercent(t) ?? 0;
      else if (rule.field === 'isFavorite') val = Boolean(t.isFavorite);
      else if (rule.field === 'hasLyrics') val = Boolean((t.lrcLyrics && t.lrcLyrics.length > 20) || (t.parsedLyrics && t.parsedLyrics.length > 0));
      else if (rule.field === 'format') val = (t.format || '').toLowerCase();
      else if (rule.field === 'playCount') val = t.playCount || 0;

      const targetStr = String(rule.value).toLowerCase();
      const currentStr = String(val).toLowerCase();

      if (rule.operator === 'equals') return currentStr === targetStr;
      if (rule.operator === 'contains') return currentStr.includes(targetStr);
      if (rule.operator === 'notEquals') return currentStr !== targetStr;
      if (rule.operator === 'greaterThan') return Number(val) >= Number(rule.value);
      if (rule.operator === 'lessThan') return Number(val) <= Number(rule.value);
      return false;
    });

    return mode === 'all' ? results.every(Boolean) : results.some(Boolean);
  });

  return matched.map((t) => t.id);
}

export interface SmartPlaylistPreset {
  id: string;
  name: string;
  description: string;
  rules: Playlist['smartRules'];
  ruleMatchMode: 'all' | 'any';
}

export const SMART_PLAYLIST_PRESETS: SmartPlaylistPreset[] = [
  {
    id: 'workout',
    name: 'High-BPM Workout',
    description: 'High tempo driving rhythms & high energy cardio (>125 BPM & >70% Energy)',
    ruleMatchMode: 'all',
    rules: [
      { id: 'p-1', field: 'bpm', operator: 'greaterThan', value: 125 },
      { id: 'p-2', field: 'energy', operator: 'greaterThan', value: 70 },
    ],
  },
  {
    id: 'chill',
    name: 'Nocturnal Chill',
    description: 'Mellow melodies, acoustic downtempo & lo-fi calm (<105 BPM & <45% Energy)',
    ruleMatchMode: 'all',
    rules: [
      { id: 'p-3', field: 'bpm', operator: 'lessThan', value: 105 },
      { id: 'p-4', field: 'energy', operator: 'lessThan', value: 45 },
    ],
  },
  {
    id: 'gems',
    name: 'Forgotten Gems',
    description: 'Hidden treasures in your library waiting to be rediscovered (Play Count = 0)',
    ruleMatchMode: 'all',
    rules: [
      { id: 'p-5', field: 'playCount', operator: 'equals', value: 0 },
    ],
  },
  {
    id: 'lossless',
    name: 'Lossless Masters',
    description: 'Audiophile studio master recordings (FLAC or WAV format)',
    ruleMatchMode: 'any',
    rules: [
      { id: 'p-6', field: 'format', operator: 'equals', value: 'flac' },
      { id: 'p-7', field: 'format', operator: 'equals', value: 'wav' },
    ],
  },
];
