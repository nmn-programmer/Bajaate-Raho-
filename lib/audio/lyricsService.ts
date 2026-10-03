/**
 * Unified Synced Lyrics & LRCLIB Pipeline for Bajaate Raho!
 * Enforces artist-name verification on LRCLIB fallback queries (Finding 3)
 * and computes algorithmic, honest timestamps from audio anchors when synced data is unavailable (Finding 2).
 */

import { areArtistsFuzzyEqual } from './catalogVerification';
import { safeEncodeURIComponent } from '@/lib/utils/safeUri';

export interface LrclibTrack {
  id: number;
  name: string;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics?: string;
  syncedLyrics?: string;
}

export interface LyricsFetchResult {
  syncedLyrics?: string;
  plainLyrics?: string;
  source: string;
  isEstimatedSync: boolean;
  songStory?: string;
}

/**
 * Searches LRCLIB with strict artist verification on fallback search results
 * to prevent returning wrong-artist songs of the same title.
 */
export async function searchLrclibWithArtistVerification(
  targetArtist: string,
  targetTitle: string,
  currentDurationSec?: number
): Promise<{ lrclibData: LrclibTrack | null; source: string }> {
  if (!targetTitle || targetTitle.trim().length === 0) {
    return { lrclibData: null, source: 'None' };
  }

  const cleanTitle = targetTitle.trim();
  const cleanArtist = (targetArtist || '').trim();

  // 1. Primary lookup: Exact artist & title via /api/get
  if (cleanArtist && cleanTitle) {
    try {
      const getUrl = `https://lrclib.net/api/get?artist_name=${safeEncodeURIComponent(
        cleanArtist
      )}&track_name=${safeEncodeURIComponent(cleanTitle)}${
        currentDurationSec && currentDurationSec > 0
          ? `&duration=${Math.round(currentDurationSec)}`
          : ''
      }`;

      const res = await fetch(getUrl, {
        headers: {
          'User-Agent': 'BajaateRahoAudioIdentifier/2.5 (https://github.com/bajaate-raho)',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok) {
        const exactData: LrclibTrack = await res.json();
        if (exactData && (exactData.syncedLyrics || exactData.plainLyrics)) {
          return {
            lrclibData: exactData,
            source: 'LRCLIB Community Database (Exact Match)',
          };
        }
      }
    } catch (e) {
      console.warn('LRCLIB exact get error:', e);
    }
  }

  // 2. Fallback lookup: /api/search with MANDATORY artist verification
  const queriesToTry = [
    cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle,
    cleanTitle,
  ];

  for (const q of queriesToTry) {
    if (!q || q.length < 2) continue;
    try {
      const searchRes = await fetch(
        `https://lrclib.net/api/search?q=${safeEncodeURIComponent(q.trim())}`,
        {
          headers: {
            'User-Agent': 'BajaateRahoAudioIdentifier/2.5 (https://github.com/bajaate-raho)',
          },
          signal: AbortSignal.timeout(4500),
        }
      );

      if (searchRes.ok) {
        const searchResults: LrclibTrack[] = await searchRes.json();
        if (Array.isArray(searchResults) && searchResults.length > 0) {
          // Filter candidate results with STRICT artist verification
          const artistVerifiedResults = searchResults.filter((r) => {
            if (!cleanArtist) return true; // If artist wasn't known, allow match
            return areArtistsFuzzyEqual(r.artistName, cleanArtist);
          });

          if (artistVerifiedResults.length > 0) {
            // Check for synced match first among artist-verified candidates
            const syncedMatch = artistVerifiedResults.find((r) => Boolean(r.syncedLyrics));
            if (syncedMatch) {
              return {
                lrclibData: syncedMatch,
                source: 'LRCLIB Community Database (Artist Verified)',
              };
            }

            // Otherwise accept plain lyrics from verified artist
            const plainMatch = artistVerifiedResults.find((r) => Boolean(r.plainLyrics));
            if (plainMatch) {
              return {
                lrclibData: plainMatch,
                source: 'LRCLIB Community Database (Plain Text, Artist Verified)',
              };
            }
          }
        }
      }
    } catch (searchErr) {
      // Continue to next query
    }
  }

  return { lrclibData: null, source: 'None' };
}

/**
 * Computes deterministic, mathematically consistent LRC timestamps for plain lyrics lines.
 * Instead of asking an LLM to hallucinate [mm:ss.xx] timestamps, this anchors line 1
 * to the detected vocalOnsetSec, leaves realistic musical breathing room before outro,
 * and paces lines weighted by character and word count.
 */
export function computeAlgorithmicLrcTimestamps(
  plainLyrics: string,
  durationSec: number = 180,
  vocalOnsetSec: number = 3.5
): { lrcLyrics: string; isEstimatedSync: boolean } {
  if (!plainLyrics || plainLyrics.trim().length === 0) {
    return { lrcLyrics: '', isEstimatedSync: false };
  }

  const rawLines = plainLyrics
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) {
    return { lrcLyrics: '', isEstimatedSync: false };
  }

  const onset = Math.max(0.5, Math.min(vocalOnsetSec, Math.max(2, durationSec * 0.2)));
  // Leave roughly 8-12 seconds of outro padding at the end of the song
  const outroOffset = Math.max(6, Math.min(15, durationSec * 0.08));
  const availableVocalDuration = Math.max(10, durationSec - onset - outroOffset);

  // Compute weight for each line based on character length (with minimum floor)
  const lineWeights = rawLines.map((l) => Math.max(8, l.length));
  const totalWeight = lineWeights.reduce((sum, w) => sum + w, 0);

  let currentTime = onset;
  const lrcLines: string[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const minutes = Math.floor(currentTime / 60)
      .toString()
      .padStart(2, '0');
    const seconds = Math.floor(currentTime % 60)
      .toString()
      .padStart(2, '0');
    const hundredths = Math.floor((currentTime % 1) * 100)
      .toString()
      .padStart(2, '0');

    lrcLines.push(`[${minutes}:${seconds}.${hundredths}] ${line}`);

    // Progress time according to line weight
    const lineSpan = (lineWeights[i] / totalWeight) * availableVocalDuration;
    // Add small pause between lines
    currentTime += Math.max(1.8, lineSpan);
  }

  return {
    lrcLyrics: lrcLines.join('\n'),
    isEstimatedSync: true,
  };
}
