/*
 * Provide index logic for music search.
 * Keep this music search behavior reusable across the app.
 * Uses `types/audio.ts`.
 */

import { Track } from '@/types/audio';

/**
 * Normalizes a string for fast token matching:
 * NFKD diacritics stripping, lowercase, punctuation collapse.
 */
export function normalizeText(str: string): string {
  if (!str) return '';
  return str
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Transliteration-light phonetic canonicalizer for Hinglish / Romanized song pairs
 * Handles pairs like aa/a, ee/i, oo/u, v/w, z/j, ya/ia (e.g. kesariya <-> kesaria)
 * Strictly used for MATCHING rank calculations, never displayed in UI.
 */
export function toTransliteratedVariant(normalizedStr: string): string {
  if (!normalizedStr) return '';
  return normalizedStr
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/ea/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/ph/g, 'f')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/bh/g, 'b')
    .replace(/jh/g, 'j')
    .replace(/ch/g, 'c')
    .replace(/sh/g, 's')
    .replace(/iy[aeo]/g, 'ia')
    .replace(/iy/g, 'i')
    .replace(/riya/g, 'ria')
    .replace(/ya\b/g, 'ia')
    .replace(/([aeiou])ya/g, '$1ia')
    .replace(/ii+/g, 'i')
    .replace(/([b-df-hj-np-tv-z])y([b-df-hj-np-tv-z]|\b)/g, '$1i$2')
    .replace(/y\b/g, 'i')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface IndexedTrack {
  id: string;
  track: Track;
  titleNorm: string;
  titleTrans: string;
  artistNorm: string;
  artistTrans: string;
  albumNorm: string;
  albumTrans: string;
  genreNorm: string;
  keyNorm: string;
  titleWords: string[];
  artistWords: string[];
  albumWords: string[];
  titleWordsTrans: string[];
  artistWordsTrans: string[];
  albumWordsTrans: string[];
  playCount: number;
  recencyScore: number;
}

export interface SearchIndex {
  tracksRef: Track[];
  indexedTracks: IndexedTrack[];
  trackMap: Map<string, Track>;
}

// Module-level memoization cache based on tracks array identity
let memoizedTracksRef: Track[] | null = null;
let memoizedSearchIndex: SearchIndex | null = null;

export function buildSearchIndex(tracks: Track[]): SearchIndex {
  if (tracks === memoizedTracksRef && memoizedSearchIndex) {
    return memoizedSearchIndex;
  }

  const trackMap = new Map<string, Track>();
  const indexedTracks: IndexedTrack[] = new Array(tracks.length);

  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    trackMap.set(t.id, t);

    const titleNorm = normalizeText(t.title || '');
    const titleTrans = toTransliteratedVariant(titleNorm);
    const artistNorm = normalizeText(t.artist || '');
    const artistTrans = toTransliteratedVariant(artistNorm);
    const albumNorm = normalizeText(t.album || '');
    const albumTrans = toTransliteratedVariant(albumNorm);
    const genreNorm = normalizeText(t.genre || '');
    const keyNorm = normalizeText(t.musicalKey || '');

    const titleWords = titleNorm ? titleNorm.split(' ') : [];
    const artistWords = artistNorm ? artistNorm.split(' ') : [];
    const albumWords = albumNorm ? albumNorm.split(' ') : [];

    const titleWordsTrans = titleTrans ? titleTrans.split(' ') : [];
    const artistWordsTrans = artistTrans ? artistTrans.split(' ') : [];
    const albumWordsTrans = albumTrans ? albumTrans.split(' ') : [];

    // Compute normalized recency score 0-99
    let recencyScore = 0;
    if (t.lastPlayedAt) {
      recencyScore = Math.min(99, Math.floor(t.lastPlayedAt / 10000000000));
    } else if (t.year) {
      recencyScore = Math.min(99, t.year % 100);
    }

    indexedTracks[i] = {
      id: t.id,
      track: t,
      titleNorm,
      titleTrans,
      artistNorm,
      artistTrans,
      albumNorm,
      albumTrans,
      genreNorm,
      keyNorm,
      titleWords,
      artistWords,
      albumWords,
      titleWordsTrans,
      artistWordsTrans,
      albumWordsTrans,
      playCount: t.playCount || 0,
      recencyScore,
    };
  }

  memoizedTracksRef = tracks;
  memoizedSearchIndex = {
    tracksRef: tracks,
    indexedTracks,
    trackMap,
  };

  return memoizedSearchIndex;
}

export interface SearchResultItem {
  id: string;
  track: Track;
  score: number;
  matchField: 'title' | 'artist' | 'album' | 'genre' | 'key';
}

/**
 * Searches the precomputed index with ranking:
 * exact title > title prefix > word-start (title/artist/album) > substring > genre/key
 * Tie-breaks by playCount then recency.
 * Target execution time: < 2-8 ms for 5,000 tracks.
 */
export function searchTracks(index: SearchIndex, rawQuery: string, limit = 20): SearchResultItem[] {
  const normQ = normalizeText(rawQuery);
  if (!normQ) return [];

  const transQ = toTransliteratedVariant(normQ);
  const items = index.indexedTracks;
  const len = items.length;
  const scoredResults: SearchResultItem[] = [];

  for (let i = 0; i < len; i++) {
    const item = items[i];
    let score = 0;
    let matchField: 'title' | 'artist' | 'album' | 'genre' | 'key' = 'title';

    // 1. Exact Title Match
    if (item.titleNorm === normQ) {
      score = 10000;
      matchField = 'title';
    } else if (item.titleTrans === transQ) {
      score = 8500;
      matchField = 'title';
    }
    // 2. Title Prefix Match
    else if (item.titleNorm.startsWith(normQ)) {
      score = 6000;
      matchField = 'title';
    } else if (item.titleTrans.startsWith(transQ)) {
      score = 5200;
      matchField = 'title';
    }
    // 3. Word-start Matches (title > artist > album)
    else if (item.titleWords.some((w) => w.startsWith(normQ))) {
      score = 4000;
      matchField = 'title';
    } else if (item.artistWords.some((w) => w.startsWith(normQ))) {
      score = 3000;
      matchField = 'artist';
    } else if (item.albumWords.some((w) => w.startsWith(normQ))) {
      score = 2000;
      matchField = 'album';
    } else if (item.titleWordsTrans.some((w) => w.startsWith(transQ))) {
      score = 3600;
      matchField = 'title';
    } else if (item.artistWordsTrans.some((w) => w.startsWith(transQ))) {
      score = 2700;
      matchField = 'artist';
    } else if (item.albumWordsTrans.some((w) => w.startsWith(transQ))) {
      score = 1800;
      matchField = 'album';
    }
    // 4. Substring Matches
    else if (item.titleNorm.includes(normQ)) {
      score = 1500;
      matchField = 'title';
    } else if (item.artistNorm.includes(normQ)) {
      score = 1200;
      matchField = 'artist';
    } else if (item.albumNorm.includes(normQ)) {
      score = 1000;
      matchField = 'album';
    } else if (item.titleTrans.includes(transQ)) {
      score = 1350;
      matchField = 'title';
    } else if (item.artistTrans.includes(transQ)) {
      score = 1050;
      matchField = 'artist';
    } else if (item.albumTrans.includes(transQ)) {
      score = 900;
      matchField = 'album';
    }
    // 5. Genre & Musical Key Matches
    else if (item.genreNorm && item.genreNorm.includes(normQ)) {
      score = 600;
      matchField = 'genre';
    } else if (item.keyNorm && item.keyNorm.includes(normQ)) {
      score = 500;
      matchField = 'key';
    }

    if (score > 0) {
      // Tie-break weighting
      const finalScore = score * 100000 + (item.playCount % 1000) * 10 + (item.recencyScore % 100);
      scoredResults.push({
        id: item.id,
        track: item.track,
        score: finalScore,
        matchField,
      });
    }
  }

  // Sort descending by finalScore
  scoredResults.sort((a, b) => b.score - a.score);
  return scoredResults.slice(0, limit);
}

/**
 * Escapes regex special characters
 */
function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Returns an array of text segments and highlight flags for <mark> rendering
 */
export interface HighlightSegment {
  text: string;
  isMatch: boolean;
}

export function highlightMatches(text: string, query: string): HighlightSegment[] {
  if (!text || !query.trim()) {
    return [{ text, isMatch: false }];
  }

  const cleanQuery = query.trim();
  const pattern = new RegExp(`(${escapeRegExp(cleanQuery)})`, 'gi');
  const parts = text.split(pattern);

  if (parts.length <= 1) {
    // If standard literal match failed, test case-insensitive phonetic / diacritic match
    const normQ = normalizeText(cleanQuery);
    if (normQ && normQ.length >= 2) {
      const normText = normalizeText(text);
      const matchIdx = normText.indexOf(normQ);
      if (matchIdx >= 0) {
        // Approximate substring match slice
        const start = Math.max(0, matchIdx);
        const end = Math.min(text.length, start + cleanQuery.length);
        return [
          { text: text.slice(0, start), isMatch: false },
          { text: text.slice(start, end), isMatch: true },
          { text: text.slice(end), isMatch: false },
        ].filter((s) => s.text.length > 0);
      }
    }
    return [{ text, isMatch: false }];
  }

  return parts
    .filter((p) => p.length > 0)
    .map((part) => ({
      text: part,
      isMatch: part.toLowerCase() === cleanQuery.toLowerCase(),
    }));
}
