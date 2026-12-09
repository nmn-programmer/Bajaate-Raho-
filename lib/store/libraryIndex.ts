/*
 * Provide library index logic for shared application state.
 * Keep this shared application state behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/audio/tagParser.ts`.
 */

import { Track } from '@/types/audio';
import { generateProceduralCoverArt } from '@/lib/audio/tagParser';
import {
  sortTracks,
  getDefaultSortDirection,
  AnyTrackSortField,
  SortDirection,
} from '@/lib/library/trackSort';

/**
 * Intelligent Artist Identification Model
 * Parses raw artist strings containing multiple artists (e.g. "Parmish Verma & Pardhaan",
 * "Arijit Singh, Shreya Ghoshal & Pritam", "Taylor Swift feat. Post Malone", "A / B", "A x B")
 * into distinct individual artist entities so the song is assigned to each individual artist.
 */
export function parseArtistNames(rawArtist: string): string[] {
  if (!rawArtist || !rawArtist.trim()) {
    return ['Unknown Artist'];
  }

  const trimmed = rawArtist.trim();

  // Famous band exceptions that should stay unified
  const BAND_EXCEPTIONS = [
    'earth, wind & fire',
    'simon & garfunkel',
    'hall & oates',
    'brooks & dunn',
    'kool & the gang',
    'crosby, stills, nash & young',
    'kc & the sunshine band',
    'florence + the machine',
    'emerson, lake & palmer',
    'sly & the family stone',
    'blood, sweat & tears',
    'seals & crofts',
    'iron & wine',
  ];

  if (BAND_EXCEPTIONS.includes(trimmed.toLowerCase())) {
    return [trimmed];
  }

  // Replace multi-artist delimiters (&, and, feat, ft, featuring, with, w/, x, vs, comma, slash, semicolon)
  let normalized = trimmed
    .replace(/\s+[\(\[](?:feat\.?|ft\.?|featuring|with|w\/)\s+([^\)\]]+)[\)\]]/gi, ' | $1')
    .replace(/\s+(?:feat\.?|ft\.?|featuring|with|w\/)\s+/gi, ' | ')
    .replace(/\s+(?:x|vs\.?)\s+/gi, ' | ')
    .replace(/\s*;\s*/g, ' | ')
    .replace(/\s*\/\s*/g, ' | ')
    .replace(/\s+and\s+/gi, ' | ')
    .replace(/\s+&\s+/g, ' | ')
    .replace(/,\s+/g, ' | ');

  const parts = normalized
    .split('|')
    .map((p) => p.trim().replace(/^[\(\[\{]+|[\)\]\}]+$/g, '').trim())
    .filter((p) => p.length > 0 && !['feat', 'ft', 'featuring', 'various artists', 'unknown'].includes(p.toLowerCase()));

  // Deduplicate case-insensitively
  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of parts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(part);
    }
  }

  return result.length > 0 ? result : [trimmed];
}

export interface AlbumAggregate {
  album: string;
  artist: string;
  coverArt: string;
  year?: number;
  tracks: Track[];
}

export interface ArtistAggregate {
  artist: string;
  coverArt: string;
  tracks: Track[];
  albumCount: number;
  albums: string[];
  totalDurationSec: number;
  formattedDuration: string;
  totalPlays: number;
  dominantGenre: string;
  genres: string[];
  topTrack: Track | null;
}

export interface GenreAggregate {
  genre: string;
  tracks: Track[];
}

export interface LibraryMetrics {
  totalDurationSec: number;
  formattedTotalTime: string;
  totalTracks: number;
  totalOffline: number;
}

// Internal cache slots
let cachedTracksRef: Track[] | null = null;
let cachedTrackMap: Map<string, Track> | null = null;
let cachedAlbums: AlbumAggregate[] | null = null;
let cachedArtists: ArtistAggregate[] | null = null;
let cachedGenres: GenreAggregate[] | null = null;
let cachedMetrics: LibraryMetrics | null = null;
const sortedCache = new Map<string, Track[]>();

function ensureCacheFreshness(tracks: Track[]) {
  if (tracks !== cachedTracksRef) {
    cachedTracksRef = tracks;
    cachedTrackMap = null;
    cachedAlbums = null;
    cachedArtists = null;
    cachedGenres = null;
    cachedMetrics = null;
    sortedCache.clear();
  }
}

export function getTrackMap(tracks: Track[]): Map<string, Track> {
  ensureCacheFreshness(tracks);
  if (cachedTrackMap) return cachedTrackMap;

  cachedTrackMap = new Map<string, Track>();
  for (let i = 0; i < tracks.length; i++) {
    cachedTrackMap.set(tracks[i].id, tracks[i]);
  }
  return cachedTrackMap;
}

export function getAlbumsAggregate(tracks: Track[]): AlbumAggregate[] {
  ensureCacheFreshness(tracks);
  if (cachedAlbums) return cachedAlbums;

  const map = new Map<string, AlbumAggregate>();
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const albumName = t.album ? t.album.trim() : 'Single Releases';
    const existing = map.get(albumName);
    if (!existing) {
      map.set(albumName, {
        album: albumName,
        artist: t.artist ? t.artist.trim() : 'Various Artists',
        coverArt: t.coverArt || generateProceduralCoverArt(albumName, t.artist || 'Album'),
        year: t.year,
        tracks: [t],
      });
    } else {
      existing.tracks.push(t);
      if (!existing.year && t.year) {
        existing.year = t.year;
      }
      if ((!existing.coverArt || existing.coverArt.includes('placeholder')) && t.coverArt) {
        existing.coverArt = t.coverArt;
      }
    }
  }

  // Sort albums by year descending, or alphabetical if year unavailable
  const albumsList = Array.from(map.values()).sort((a, b) => {
    if (a.year && b.year && a.year !== b.year) {
      return b.year - a.year;
    }
    return a.album.localeCompare(b.album);
  });

  cachedAlbums = albumsList;
  return cachedAlbums;
}

export function getArtistsAggregate(tracks: Track[]): ArtistAggregate[] {
  ensureCacheFreshness(tracks);
  if (cachedArtists) return cachedArtists;

  const map = new Map<string, {
    artist: string;
    coverArt: string;
    tracks: Track[];
    albumSet: Set<string>;
    genreCountMap: Map<string, number>;
    totalDurationSec: number;
    totalPlays: number;
    topTrack: Track | null;
  }>();

  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const rawArtist = t.artist ? t.artist.trim() : 'Unknown Artist';
    const parsedArtists = parseArtistNames(rawArtist);

    for (const artistName of parsedArtists) {
      let entry = map.get(artistName);

      if (!entry) {
        entry = {
          artist: artistName,
          coverArt: t.coverArt || generateProceduralCoverArt(artistName, 'Artist'),
          tracks: [],
          albumSet: new Set<string>(),
          genreCountMap: new Map<string, number>(),
          totalDurationSec: 0,
          totalPlays: 0,
          topTrack: t,
        };
        map.set(artistName, entry);
      }

      if (!entry.tracks.some((tr) => tr.id === t.id)) {
        entry.tracks.push(t);
        if (t.album && t.album.trim()) {
          entry.albumSet.add(t.album.trim());
        }
        const g = (t.genre || 'Other').trim();
        entry.genreCountMap.set(g, (entry.genreCountMap.get(g) || 0) + 1);

        const dur = t.duration || 0;
        entry.totalDurationSec += dur;
        const plays = t.playCount || 0;
        entry.totalPlays += plays;

        if (!entry.topTrack || plays > (entry.topTrack.playCount || 0)) {
          entry.topTrack = t;
        }
      }

      if (t.coverArt && (!entry.coverArt || entry.coverArt.includes('default') || entry.coverArt.includes('placeholder'))) {
        entry.coverArt = t.coverArt;
      }
    }
  }

  const result: ArtistAggregate[] = [];
  for (const entry of map.values()) {
    // Determine dominant genre
    let dominantGenre = 'Various';
    let maxGenreCount = 0;
    for (const [gen, count] of entry.genreCountMap.entries()) {
      if (count > maxGenreCount) {
        maxGenreCount = count;
        dominantGenre = gen;
      }
    }

    const totalSec = entry.totalDurationSec;
    let formattedDuration = '';
    if (totalSec >= 3600) {
      formattedDuration = `${(totalSec / 3600).toFixed(1)} hrs`;
    } else {
      formattedDuration = `${Math.floor(totalSec / 60)} min`;
    }

    const albums = Array.from(entry.albumSet);
    const resolvedCoverArt = entry.coverArt || generateProceduralCoverArt(entry.artist, 'Artist');

    result.push({
      artist: entry.artist,
      coverArt: resolvedCoverArt,
      tracks: entry.tracks,
      albumCount: Math.max(1, albums.length),
      albums,
      totalDurationSec: totalSec,
      formattedDuration,
      totalPlays: entry.totalPlays,
      dominantGenre,
      genres: Array.from(entry.genreCountMap.keys()),
      topTrack: entry.topTrack,
    });
  }

  cachedArtists = result;
  return cachedArtists;
}

export function getGenresAggregate(tracks: Track[]): GenreAggregate[] {
  ensureCacheFreshness(tracks);
  if (cachedGenres) return cachedGenres;

  const map = new Map<string, Track[]>();
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const g = t.genre || 'Other';
    const list = map.get(g);
    if (!list) {
      map.set(g, [t]);
    } else {
      list.push(t);
    }
  }

  cachedGenres = Array.from(map.entries()).map(([genre, tList]) => ({
    genre,
    tracks: tList,
  }));
  return cachedGenres;
}

export function getLibraryMetrics(tracks: Track[], cachedOfflineTrackIds: string[] = []): LibraryMetrics {
  ensureCacheFreshness(tracks);
  if (cachedMetrics) return cachedMetrics;

  let totalDurationSec = 0;
  for (let i = 0; i < tracks.length; i++) {
    totalDurationSec += tracks[i].duration || 0;
  }

  const hours = (totalDurationSec / 3600).toFixed(1);

  cachedMetrics = {
    totalDurationSec,
    formattedTotalTime: `${hours} hrs`,
    totalTracks: tracks.length,
    totalOffline: cachedOfflineTrackIds.length,
  };

  return cachedMetrics;
}

export function getSortedTracks(
  tracks: Track[],
  sortBy: AnyTrackSortField | string = 'default',
  direction?: SortDirection
): Track[] {
  ensureCacheFreshness(tracks);
  const field = (sortBy || 'default') as AnyTrackSortField;
  const dir = direction ?? getDefaultSortDirection(field);
  const cacheKey = `${field}:${dir}`;
  const hit = sortedCache.get(cacheKey);
  if (hit) return hit;

  const sorted = sortTracks(tracks, field, dir);
  sortedCache.set(cacheKey, sorted);
  return sorted;
}
