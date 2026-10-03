/**
 * Catalog Verification & Cross-Source Agreement Engine for Bajaate Raho!
 * Provides unified, rigorous verification against Apple Music (iTunes) and Deezer APIs
 * with standardized ±3.0s duration-window matching and cross-source consensus scoring.
 */

import { safeEncodeURIComponent } from '@/lib/utils/safeUri';

export interface VerifiedTrackMatch {
  source: string;
  title: string;
  artist: string;
  album?: string;
  year?: number;
  genre?: string;
  bpm?: number;
  coverArtUrl?: string;
  previewUrl?: string;
  durationSec?: number;
  durationDiffSec?: number;
  isExactDurationMatch: boolean;
  confidenceScore: number;
}

export interface CrossSourceAgreementResult {
  agreementStatus: 'unanimous' | 'majority' | 'disputed' | 'single_source';
  confidenceAdjustment: number; // e.g. -25 if conflicting artists
  finalConfidenceScore: number;
  disputeNotes: string[];
  resolvedArtist: string;
  resolvedTitle: string;
  sourcesAgreed: string[];
  sourcesDisputed: string[];
}

/**
 * Standardized iTunes / Apple Music catalog verification with ±3.0s tolerance
 */
export async function verifyTrackWithItunes(
  queryTitle: string,
  queryArtist?: string,
  durationSec?: number
): Promise<VerifiedTrackMatch | null> {
  if (!queryTitle || queryTitle.trim().length === 0) return null;

  try {
    const queryTerm = queryArtist ? `${queryArtist.trim()} ${queryTitle.trim()}` : queryTitle.trim();
    const itunesUrl = `https://itunes.apple.com/search?term=${safeEncodeURIComponent(
      queryTerm
    )}&entity=song&limit=5`;

    const res = await fetch(itunesUrl, {
      headers: { 'User-Agent': 'BajaateRahoAcousticIdentifier/2.5' },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) return null;

    const itunesData: { resultCount: number; results: any[] } = await res.json();
    if (!itunesData.results || itunesData.results.length === 0) return null;

    let bestMatch = itunesData.results[0];
    let isExact = false;
    let durDiff = 0;

    if (durationSec && durationSec > 0) {
      // 1. Check for exact duration match within ±3.0s
      const exactMatch = itunesData.results.find((item) => {
        if (!item.trackTimeMillis) return false;
        const itemDurSec = item.trackTimeMillis / 1000;
        return Math.abs(itemDurSec - durationSec) <= 3.0;
      });

      if (exactMatch) {
        bestMatch = exactMatch;
        isExact = true;
        durDiff = Math.abs(exactMatch.trackTimeMillis / 1000 - durationSec);
      } else {
        // 2. Pick the closest candidate by duration
        const sorted = [...itunesData.results].sort((a, b) => {
          const diffA = a.trackTimeMillis ? Math.abs(a.trackTimeMillis / 1000 - durationSec) : 9999;
          const diffB = b.trackTimeMillis ? Math.abs(b.trackTimeMillis / 1000 - durationSec) : 9999;
          return diffA - diffB;
        });
        bestMatch = sorted[0];
        durDiff = bestMatch.trackTimeMillis ? Math.abs(bestMatch.trackTimeMillis / 1000 - durationSec) : 9999;
        isExact = durDiff <= 3.0;
      }
    }

    // Extract year
    let yr: number | undefined;
    if (bestMatch.releaseDate) {
      const parsedYr = parseInt(bestMatch.releaseDate.slice(0, 4), 10);
      if (!isNaN(parsedYr)) yr = parsedYr;
    }

    // High-res cover art
    let highResArtwork: string | undefined;
    if (bestMatch.artworkUrl100) {
      highResArtwork = bestMatch.artworkUrl100.replace(/\/\d+x\d+bb\./, '/1400x1400bb.');
    }

    return {
      source: 'Apple Music / iTunes CDN',
      title: bestMatch.trackName || queryTitle,
      artist: bestMatch.artistName || (queryArtist || 'Unknown Artist'),
      album: bestMatch.collectionName,
      year: yr,
      genre: bestMatch.primaryGenreName,
      coverArtUrl: highResArtwork,
      previewUrl: bestMatch.previewUrl,
      durationSec: bestMatch.trackTimeMillis ? Math.round(bestMatch.trackTimeMillis / 1000) : undefined,
      durationDiffSec: durDiff,
      isExactDurationMatch: isExact,
      confidenceScore: isExact ? 96 : durDiff <= 10 ? 82 : 65,
    };
  } catch (err) {
    console.warn('verifyTrackWithItunes warning:', err);
    return null;
  }
}

/**
 * Standardized Deezer catalog verification with ±3.0s tolerance
 */
export async function verifyTrackWithDeezer(
  queryTitle: string,
  queryArtist?: string,
  durationSec?: number
): Promise<VerifiedTrackMatch | null> {
  if (!queryTitle || queryTitle.trim().length === 0) return null;

  try {
    const queryTerm = queryArtist ? `${queryArtist.trim()} ${queryTitle.trim()}` : queryTitle.trim();
    const deezerRes = await fetch(
      `https://api.deezer.com/search?q=${safeEncodeURIComponent(queryTerm)}&limit=4`,
      { signal: AbortSignal.timeout(5000) }
    );

    if (!deezerRes.ok) return null;

    const deezerData = await deezerRes.json();
    if (!deezerData?.data || deezerData.data.length === 0) return null;

    let dzTrack = deezerData.data[0];
    let isExact = false;
    let durDiff = 0;

    if (durationSec && durationSec > 0) {
      const exactMatch = deezerData.data.find((item: any) => {
        if (!item.duration) return false;
        return Math.abs(item.duration - durationSec) <= 3.0;
      });

      if (exactMatch) {
        dzTrack = exactMatch;
        isExact = true;
        durDiff = Math.abs(exactMatch.duration - durationSec);
      } else {
        const sorted = [...deezerData.data].sort((a: any, b: any) => {
          const diffA = a.duration ? Math.abs(a.duration - durationSec) : 9999;
          const diffB = b.duration ? Math.abs(b.duration - durationSec) : 9999;
          return diffA - diffB;
        });
        dzTrack = sorted[0];
        durDiff = dzTrack.duration ? Math.abs(dzTrack.duration - durationSec) : 9999;
        isExact = durDiff <= 3.0;
      }
    }

    const coverXl = dzTrack.album?.cover_xl || dzTrack.album?.cover_big;

    return {
      source: 'Deezer CDN',
      title: dzTrack.title || queryTitle,
      artist: dzTrack.artist?.name || (queryArtist || 'Unknown Artist'),
      album: dzTrack.album?.title,
      bpm: dzTrack.bpm ? Math.round(dzTrack.bpm) : undefined,
      coverArtUrl: coverXl,
      previewUrl: dzTrack.preview,
      durationSec: dzTrack.duration,
      durationDiffSec: durDiff,
      isExactDurationMatch: isExact,
      confidenceScore: isExact ? 95 : durDiff <= 10 ? 80 : 60,
    };
  } catch (err) {
    console.warn('verifyTrackWithDeezer warning:', err);
    return null;
  }
}

/**
 * Fuzzy comparison of two artist strings
 */
export function areArtistsFuzzyEqual(artistA?: string, artistB?: string): boolean {
  if (!artistA || !artistB) return true; // Can't contradict if one is missing
  const cleanA = artistA.toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanB = artistB.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!cleanA || !cleanB) return true;
  if (cleanA === cleanB) return true;
  if (cleanA.includes(cleanB) || cleanB.includes(cleanA)) return true;

  // Word overlap
  const wordsA = artistA.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const wordsB = artistB.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  if (wordsA.length > 0 && wordsB.length > 0) {
    const hasOverlap = wordsA.some((w) => cleanB.includes(w)) || wordsB.some((w) => cleanA.includes(w));
    if (hasOverlap) return true;
  }

  return false;
}

/**
 * Cross-source agreement verification across Gemini, Apple Music, Deezer, and AcoustID.
 * Prevents blindly trusting an incorrect Gemini output into subsequent queries.
 */
export function checkCrossSourceAgreement(inputs: {
  originalArtist?: string;
  originalTitle?: string;
  geminiArtist?: string;
  geminiTitle?: string;
  itunesArtist?: string;
  itunesTitle?: string;
  deezerArtist?: string;
  deezerTitle?: string;
  acoustIdArtist?: string;
  acoustIdTitle?: string;
  baseConfidence?: number;
}): CrossSourceAgreementResult {
  const {
    originalArtist,
    geminiArtist,
    itunesArtist,
    deezerArtist,
    acoustIdArtist,
    geminiTitle,
    itunesTitle,
    deezerTitle,
    baseConfidence = 90,
  } = inputs;

  const artistCandidates: Array<{ source: string; artist: string }> = [];
  if (acoustIdArtist && acoustIdArtist.trim()) artistCandidates.push({ source: 'AcoustID', artist: acoustIdArtist.trim() });
  if (geminiArtist && geminiArtist.trim()) artistCandidates.push({ source: 'Gemini', artist: geminiArtist.trim() });
  if (itunesArtist && itunesArtist.trim()) artistCandidates.push({ source: 'Apple Music', artist: itunesArtist.trim() });
  if (deezerArtist && deezerArtist.trim()) artistCandidates.push({ source: 'Deezer', artist: deezerArtist.trim() });

  const disputeNotes: string[] = [];
  const sourcesAgreed: string[] = [];
  const sourcesDisputed: string[] = [];

  if (artistCandidates.length <= 1) {
    const fallbackArtist = artistCandidates[0]?.artist || originalArtist || 'Unknown Artist';
    const fallbackTitle = itunesTitle || deezerTitle || geminiTitle || inputs.originalTitle || 'Unknown Title';
    return {
      agreementStatus: 'single_source',
      confidenceAdjustment: 0,
      finalConfidenceScore: Math.min(88, Math.max(50, baseConfidence)),
      disputeNotes: [],
      resolvedArtist: fallbackArtist,
      resolvedTitle: fallbackTitle,
      sourcesAgreed: artistCandidates.map((c) => c.source),
      sourcesDisputed: [],
    };
  }

  // Check pairwise agreement
  let conflicts = 0;
  for (let i = 0; i < artistCandidates.length; i++) {
    for (let j = i + 1; j < artistCandidates.length; j++) {
      const a = artistCandidates[i];
      const b = artistCandidates[j];
      const matches = areArtistsFuzzyEqual(a.artist, b.artist);
      if (!matches) {
        conflicts++;
        disputeNotes.push(`Disagreement: ${a.source} identified "${a.artist}" vs ${b.source} identified "${b.artist}"`);
        if (!sourcesDisputed.includes(a.source)) sourcesDisputed.push(a.source);
        if (!sourcesDisputed.includes(b.source)) sourcesDisputed.push(b.source);
      } else {
        if (!sourcesAgreed.includes(a.source)) sourcesAgreed.push(a.source);
        if (!sourcesAgreed.includes(b.source)) sourcesAgreed.push(b.source);
      }
    }
  }

  let agreementStatus: 'unanimous' | 'majority' | 'disputed' = 'unanimous';
  let confidenceAdjustment = 0;

  if (conflicts > 0) {
    if (sourcesAgreed.length >= 2 && sourcesDisputed.length === 1) {
      // E.g. AcoustID and Apple Music agree, but Gemini was slightly off
      agreementStatus = 'majority';
      confidenceAdjustment = -12;
    } else {
      // Major conflict between sources
      agreementStatus = 'disputed';
      confidenceAdjustment = -28;
    }
  }

  // Pick canonical resolved artist: Prefer AcoustID or Apple Music/Deezer over ungrounded guess if conflict
  let resolvedArtist = geminiArtist || itunesArtist || deezerArtist || originalArtist || 'Unknown Artist';
  if (agreementStatus === 'disputed' && itunesArtist && deezerArtist && areArtistsFuzzyEqual(itunesArtist, deezerArtist)) {
    resolvedArtist = itunesArtist;
  } else if (acoustIdArtist) {
    resolvedArtist = acoustIdArtist;
  } else if (itunesArtist) {
    resolvedArtist = itunesArtist;
  }

  const resolvedTitle = itunesTitle || deezerTitle || geminiTitle || inputs.originalTitle || 'Unknown Title';
  const finalConfidenceScore = Math.min(99, Math.max(40, baseConfidence + confidenceAdjustment));

  return {
    agreementStatus,
    confidenceAdjustment,
    finalConfidenceScore,
    disputeNotes,
    resolvedArtist,
    resolvedTitle,
    sourcesAgreed,
    sourcesDisputed,
  };
}
