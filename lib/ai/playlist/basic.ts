/*
 * Provide basic logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/ai/playlist/catalog.ts`.
 */

import { Track } from '@/types/audio';
import { normalizeEnergy } from './catalog';

export interface BasicPlaylistResult {
  title: string;
  description: string;
  items: Array<{
    trackId: string;
    score: number;
    reason: string;
  }>;
  source: 'basic';
}

/**
 * Deterministic fallback keyword and vibe matcher when AI / network is unavailable.
 * Strictly avoids random noise or fake success claims. Returns up to 25 items.
 */
export function basicKeywordMatch(prompt: string, tracks: Track[]): BasicPlaylistResult {
  const queryLower = (prompt || '').toLowerCase().trim();
  const keywords = queryLower.split(/\s+/).filter((w) => w.length > 2);

  const scoredTracks = tracks.map((track) => {
    let score = 0;
    const title = (track.title || '').toLowerCase();
    const artist = (track.artist || '').toLowerCase();
    const album = (track.album || '').toLowerCase();
    const genre = (track.genre || '').toLowerCase();
    const moods = (track.mood || []).join(' ').toLowerCase();
    const fullText = `${title} ${artist} ${album} ${genre} ${moods}`;

    // Exact phrase match
    if (queryLower.length > 3 && fullText.includes(queryLower)) {
      score += 40;
    }

    // Keyword matching
    for (const kw of keywords) {
      if (title.includes(kw)) score += 20;
      if (artist.includes(kw)) score += 20;
      if (genre.includes(kw)) score += 15;
      if (moods.includes(kw)) score += 15;
      if (album.includes(kw)) score += 10;
    }

    // Tempo and Energy heuristics
    const energy = normalizeEnergy(track);
    const bpm = track.bpm;

    if (
      queryLower.includes('chill') ||
      queryLower.includes('ambient') ||
      queryLower.includes('relax') ||
      queryLower.includes('calm') ||
      queryLower.includes('lofi')
    ) {
      if (energy !== null && energy < 50) score += 20;
      if (bpm !== undefined && bpm < 100) score += 15;
    }

    if (
      queryLower.includes('upbeat') ||
      queryLower.includes('dance') ||
      queryLower.includes('party') ||
      queryLower.includes('workout') ||
      queryLower.includes('gym') ||
      queryLower.includes('energetic')
    ) {
      if (energy !== null && energy >= 60) score += 20;
      if (bpm !== undefined && bpm >= 120) score += 15;
    }

    // Favorite bias
    if (track.isFavorite) score += 5;

    // Normalize to 0-10 scale
    const finalScore = Math.min(10, Math.max(1, Math.round(score / 10)));

    return {
      trackId: track.id,
      score: finalScore,
      rawScore: score,
      reason: `Keyword match on ${track.genre || 'genre'} & metadata`,
    };
  });

  const matchingItems = scoredTracks
    .filter((t) => t.rawScore > 0)
    .sort((a, b) => b.rawScore - a.rawScore)
    .slice(0, 25)
    .map((t) => ({
      trackId: t.trackId,
      score: t.score,
      reason: t.reason,
    }));

  return {
    title: prompt ? `Match: ${prompt}` : 'Curated Selection',
    description: `Basic keyword matching for "${prompt}". AI was offline or bypassed.`,
    items: matchingItems,
    source: 'basic',
  };
}
