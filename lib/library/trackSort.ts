/*
 * Provide track sort logic for library.
 * Keep this library behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/audio/energy.ts`.
 */

import { Track } from '@/types/audio';
import { getTrackEnergyPercent } from '@/lib/audio/energy';

export type SortDirection = 'asc' | 'desc';

export type LibrarySortField =
  | 'default'
  | 'title'
  | 'artist'
  | 'album'
  | 'trackNumber'
  | 'year'
  | 'addedAt'
  | 'lastPlayedAt'
  | 'playCount'
  | 'duration'
  | 'bpm'
  | 'energy'
  | 'genre'
  | 'musicalKey'
  | 'quality'
  | 'favorite';

export type PlaylistSortField = 'custom' | Exclude<LibrarySortField, 'default'>;

export type AnyTrackSortField = LibrarySortField | PlaylistSortField;

export interface SortOptionMeta<T extends string = LibrarySortField> {
  value: T;
  label: string;
  shortLabel: string;
  defaultDirection: SortDirection;
  ascLabel: string;
  descLabel: string;
}

export const TRACK_SORT_OPTIONS: SortOptionMeta<LibrarySortField>[] = [
  {
    value: 'default',
    label: 'Default Order',
    shortLabel: 'Default',
    defaultDirection: 'asc',
    ascLabel: 'Original Order',
    descLabel: 'Reversed Order',
  },
  {
    value: 'title',
    label: 'Title (A–Z)',
    shortLabel: 'Title',
    defaultDirection: 'asc',
    ascLabel: 'A → Z',
    descLabel: 'Z → A',
  },
  {
    value: 'artist',
    label: 'Artist',
    shortLabel: 'Artist',
    defaultDirection: 'asc',
    ascLabel: 'A → Z',
    descLabel: 'Z → A',
  },
  {
    value: 'album',
    label: 'Album',
    shortLabel: 'Album',
    defaultDirection: 'asc',
    ascLabel: 'A → Z',
    descLabel: 'Z → A',
  },
  {
    value: 'trackNumber',
    label: 'Track Number',
    shortLabel: 'Track #',
    defaultDirection: 'asc',
    ascLabel: 'Low → High',
    descLabel: 'High → Low',
  },
  {
    value: 'year',
    label: 'Release Year',
    shortLabel: 'Year',
    defaultDirection: 'desc',
    ascLabel: 'Oldest First',
    descLabel: 'Newest First',
  },
  {
    value: 'addedAt',
    label: 'Date Added',
    shortLabel: 'Date Added',
    defaultDirection: 'desc',
    ascLabel: 'Oldest First',
    descLabel: 'Newest First',
  },
  {
    value: 'lastPlayedAt',
    label: 'Recently Played',
    shortLabel: 'Recent Plays',
    defaultDirection: 'desc',
    ascLabel: 'Oldest Played',
    descLabel: 'Latest Played',
  },
  {
    value: 'playCount',
    label: 'Play Count',
    shortLabel: 'Plays',
    defaultDirection: 'desc',
    ascLabel: 'Least Played',
    descLabel: 'Most Played',
  },
  {
    value: 'duration',
    label: 'Duration',
    shortLabel: 'Duration',
    defaultDirection: 'desc',
    ascLabel: 'Shortest First',
    descLabel: 'Longest First',
  },
  {
    value: 'bpm',
    label: 'BPM / Tempo',
    shortLabel: 'BPM',
    defaultDirection: 'desc',
    ascLabel: 'Slowest First',
    descLabel: 'Fastest First',
  },
  {
    value: 'energy',
    label: 'Energy',
    shortLabel: 'Energy',
    defaultDirection: 'desc',
    ascLabel: 'Calmest First',
    descLabel: 'Highest Energy',
  },
  {
    value: 'genre',
    label: 'Genre',
    shortLabel: 'Genre',
    defaultDirection: 'asc',
    ascLabel: 'A → Z',
    descLabel: 'Z → A',
  },
  {
    value: 'musicalKey',
    label: 'Musical Key',
    shortLabel: 'Key',
    defaultDirection: 'asc',
    ascLabel: 'A → Z',
    descLabel: 'Z → A',
  },
  {
    value: 'quality',
    label: 'Audio Quality / Format',
    shortLabel: 'Quality',
    defaultDirection: 'desc',
    ascLabel: 'Compact First',
    descLabel: 'Lossless / Hi-Res First',
  },
  {
    value: 'favorite',
    label: 'Favorites First',
    shortLabel: 'Favorites',
    defaultDirection: 'desc',
    ascLabel: 'Non-Favorites First',
    descLabel: 'Favorites First',
  },
];

export const PLAYLIST_SORT_OPTIONS: SortOptionMeta<PlaylistSortField>[] = [
  {
    value: 'custom',
    label: 'Custom Order',
    shortLabel: 'Custom',
    defaultDirection: 'asc',
    ascLabel: 'Custom Order',
    descLabel: 'Reversed Custom',
  },
  ...TRACK_SORT_OPTIONS.filter(
    (opt): opt is SortOptionMeta<Exclude<LibrarySortField, 'default'>> => opt.value !== 'default'
  ),
];

const DEFAULT_DIRECTION_MAP: Record<AnyTrackSortField, SortDirection> = TRACK_SORT_OPTIONS.reduce(
  (acc, opt) => {
    acc[opt.value] = opt.defaultDirection;
    return acc;
  },
  { custom: 'asc' } as Record<AnyTrackSortField, SortDirection>
);

export function getDefaultSortDirection(field: AnyTrackSortField): SortDirection {
  return DEFAULT_DIRECTION_MAP[field] ?? 'asc';
}

export function getSortOptionMeta(
  field: AnyTrackSortField,
  isPlaylist = false
): SortOptionMeta<any> {
  const list = isPlaylist ? PLAYLIST_SORT_OPTIONS : TRACK_SORT_OPTIONS;
  return list.find((opt) => opt.value === field) ?? list[0];
}

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

const FORMAT_QUALITY_TIER: Record<string, number> = {
  flac: 6000,
  wav: 5800,
  opus: 2800,
  aac: 2400,
  m4a: 2300,
  ogg: 2200,
  mp3: 2000,
  webm: 1700,
  youtube: 1400,
};

export function computeTrackAudioQualityScore(track: Track): number {
  const fmt = (track.format || '').toLowerCase();
  let tier = FORMAT_QUALITY_TIER[fmt] ?? 1000;
  // Treat high-bitrate M4A (ALAC) as lossless tier
  if (fmt === 'm4a' && (track.bitrate || 0) >= 500) {
    tier = 5600;
  }
  const sampleRateScore = track.sampleRate ? track.sampleRate / 1000 : 44.1;
  const bitrateScore = track.bitrate ? track.bitrate : fmt === 'flac' || fmt === 'wav' ? 1411 : 192;
  return tier + sampleRateScore + bitrateScore * 0.5;
}

function parseTimestamp(value: string | number | undefined): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  return null;
}

function normalizeString(value: string | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function compareNullableValues<T>(
  aVal: T | null,
  bVal: T | null,
  direction: SortDirection,
  comparePresent: (a: T, b: T) => number
): number {
  const aMissing = aVal === null;
  const bMissing = bVal === null;
  // Missing / zero metadata always anchored at the bottom regardless of asc/desc direction
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;

  const cmp = comparePresent(aVal, bVal);
  return direction === 'asc' ? cmp : -cmp;
}

function compareStrings(a: string, b: string): number {
  return naturalCollator.compare(a, b);
}

function compareNumbers(a: number, b: number): number {
  return a - b;
}

function tieBreakTracks(a: Track, b: Track): number {
  const albumCmp = compareNullableValues(
    normalizeString(a.album),
    normalizeString(b.album),
    'asc',
    compareStrings
  );
  if (albumCmp !== 0) return albumCmp;

  const discA = a.discNumber && a.discNumber > 0 ? a.discNumber : null;
  const discB = b.discNumber && b.discNumber > 0 ? b.discNumber : null;
  const discCmp = compareNullableValues(discA, discB, 'asc', compareNumbers);
  if (discCmp !== 0) return discCmp;

  const numA = a.trackNumber && a.trackNumber > 0 ? a.trackNumber : null;
  const numB = b.trackNumber && b.trackNumber > 0 ? b.trackNumber : null;
  const numCmp = compareNullableValues(numA, numB, 'asc', compareNumbers);
  if (numCmp !== 0) return numCmp;

  return naturalCollator.compare(a.title || '', b.title || '');
}

export function compareTracks(
  a: Track,
  b: Track,
  sortBy: AnyTrackSortField,
  direction: SortDirection
): number {
  let primary = 0;

  switch (sortBy) {
    case 'default':
    case 'custom':
      return 0;

    case 'title':
      primary = compareNullableValues(
        normalizeString(a.title),
        normalizeString(b.title),
        direction,
        compareStrings
      );
      break;

    case 'artist':
      primary = compareNullableValues(
        normalizeString(a.artist),
        normalizeString(b.artist),
        direction,
        compareStrings
      );
      break;

    case 'album':
      primary = compareNullableValues(
        normalizeString(a.album),
        normalizeString(b.album),
        direction,
        compareStrings
      );
      if (primary === 0) {
        return tieBreakTracks(a, b);
      }
      break;

    case 'trackNumber':
      primary = compareNullableValues(
        a.trackNumber && a.trackNumber > 0 ? a.trackNumber : null,
        b.trackNumber && b.trackNumber > 0 ? b.trackNumber : null,
        direction,
        compareNumbers
      );
      break;

    case 'year':
      primary = compareNullableValues(
        a.year && a.year > 0 ? a.year : null,
        b.year && b.year > 0 ? b.year : null,
        direction,
        compareNumbers
      );
      break;

    case 'addedAt':
      primary = compareNullableValues(
        parseTimestamp(a.addedAt) ?? a.lastModifiedMs ?? null,
        parseTimestamp(b.addedAt) ?? b.lastModifiedMs ?? null,
        direction,
        compareNumbers
      );
      break;

    case 'lastPlayedAt':
      primary = compareNullableValues(
        parseTimestamp(a.lastPlayedAt),
        parseTimestamp(b.lastPlayedAt),
        direction,
        compareNumbers
      );
      break;

    case 'playCount': {
      const countA = typeof a.playCount === 'number' && a.playCount >= 0 ? a.playCount : 0;
      const countB = typeof b.playCount === 'number' && b.playCount >= 0 ? b.playCount : 0;
      primary = direction === 'asc' ? countA - countB : countB - countA;
      break;
    }

    case 'duration':
      primary = compareNullableValues(
        a.duration && a.duration > 0 ? a.duration : null,
        b.duration && b.duration > 0 ? b.duration : null,
        direction,
        compareNumbers
      );
      break;

    case 'bpm':
      primary = compareNullableValues(
        a.bpm && a.bpm > 0 ? a.bpm : null,
        b.bpm && b.bpm > 0 ? b.bpm : null,
        direction,
        compareNumbers
      );
      break;

    case 'energy':
      primary = compareNullableValues(
        getTrackEnergyPercent(a),
        getTrackEnergyPercent(b),
        direction,
        compareNumbers
      );
      break;

    case 'genre':
      primary = compareNullableValues(
        normalizeString(a.genre),
        normalizeString(b.genre),
        direction,
        compareStrings
      );
      break;

    case 'musicalKey':
      primary = compareNullableValues(
        normalizeString(a.musicalKey),
        normalizeString(b.musicalKey),
        direction,
        compareStrings
      );
      break;

    case 'quality':
      primary = compareNullableValues(
        computeTrackAudioQualityScore(a),
        computeTrackAudioQualityScore(b),
        direction,
        compareNumbers
      );
      break;

    case 'favorite': {
      const favA = a.isFavorite ? 1 : 0;
      const favB = b.isFavorite ? 1 : 0;
      primary = direction === 'desc' ? favB - favA : favA - favB;
      break;
    }

    default:
      primary = 0;
  }

  if (primary !== 0) return primary;
  return tieBreakTracks(a, b);
}

/**
 * Deterministically sorts tracks according to field & direction while bottom-anchoring missing metadata
 * and preserving exact order for 'default' / 'custom' (or reversing when direction === 'desc').
 */
export function sortTracks(
  tracks: Track[],
  sortBy: AnyTrackSortField = 'default',
  direction: SortDirection = getDefaultSortDirection(sortBy)
): Track[] {
  if (tracks.length <= 1) return tracks.slice();

  if (sortBy === 'default' || sortBy === 'custom') {
    return direction === 'desc' ? tracks.slice().reverse() : tracks.slice();
  }

  const indexById = new Map<string, number>();
  for (let i = 0; i < tracks.length; i++) {
    indexById.set(tracks[i].id, i);
  }

  return tracks.slice().sort((a, b) => {
    const cmp = compareTracks(a, b, sortBy, direction);
    if (cmp !== 0) return cmp;
    return (indexById.get(a.id) ?? 0) - (indexById.get(b.id) ?? 0);
  });
}
