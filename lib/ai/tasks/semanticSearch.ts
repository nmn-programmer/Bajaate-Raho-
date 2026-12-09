/*
 * Provide semantic search logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `lib/ai/gemini/runtime.ts`, `lib/ai/json.ts`.
 */

import { runGemini } from '@/lib/ai/gemini/runtime';
import { parseJsonFromAiResponse } from '@/lib/ai/json';
import { Track } from '@/types/audio';
import {
  computeDeterministicDuplicates,
  enrichDuplicateGroupsWithQuality,
  computeDedupKey,
  scoreTrackQuality,
} from '@/lib/audio/dedup';

export interface SemanticSearchResult {
  success: boolean;
  matchedTracks: Array<{
    id: string;
    trackId: string;
    score: number;
    similarityScore: number;
    reason: string;
    matchReason: string;
  }>;
  duplicateClusters?: any[];
  suggestedPlaylistTitle: string;
  vibeDescription: string;
  isFallback?: boolean;
  keyUsed: string;
  modelUsed: string;
}

const MIN_SEMANTIC_RELEVANCE_SCORE = 55;

export function normalizeEnergy(t: Pick<Track, 'energy'>): number | null {
  if (t.energy === undefined || t.energy === null) return null;
  const val = Number(t.energy);
  if (isNaN(val)) return null;
  if (val <= 1 && val > 0 && !Number.isInteger(val)) {
    return Math.round(val * 100);
  }
  return Math.max(0, Math.min(100, Math.round(val)));
}

function selectCandidateCatalog(rawList: Track[], query: string = '', isDedupe: boolean = false, maxCount = 100): Track[] {
  if (rawList.length <= maxCount) return rawList;

  if (isDedupe) {
    const keyCountMap = new Map<string, number>();
    for (const t of rawList) {
      const k = computeDedupKey(t.title, t.artist);
      keyCountMap.set(k, (keyCountMap.get(k) || 0) + 1);
    }

    const priorityTracks: Track[] = [];
    const remainingTracks: Track[] = [];

    for (const t of rawList) {
      const k = computeDedupKey(t.title, t.artist);
      if ((keyCountMap.get(k) || 0) > 1) {
        priorityTracks.push(t);
      } else {
        remainingTracks.push(t);
      }
    }

    remainingTracks.sort((a, b) => scoreTrackQuality(b) - scoreTrackQuality(a));
    return [...priorityTracks, ...remainingTracks].slice(0, maxCount);
  }

  const queryLower = query.toLowerCase().trim();
  const queryWords = queryLower.split(/\s+/).filter((w) => w.length > 2);

  const scored = rawList.map((t) => {
    let s = 0;
    const fullText = `${t.title || ''} ${t.artist || ''} ${t.album || ''} ${t.genre || ''} ${(t.mood || []).join(' ')}`.toLowerCase();
    for (const w of queryWords) {
      if (fullText.includes(w)) s += 10;
    }
    return { track: t, score: s };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxCount).map((item) => item.track);
}

export async function runSemanticSearchTask(
  query: string,
  catalog: Track[],
  isDedupe: boolean = false,
  signal?: AbortSignal
): Promise<SemanticSearchResult> {
  const effectiveCatalog = selectCandidateCatalog(catalog, query, isDedupe, 120);

  const simplifiedCatalog = effectiveCatalog.map((t) => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album,
    genre: t.genre,
    year: t.year,
    bpm: t.bpm,
    energy: normalizeEnergy(t),
    mood: t.mood,
    musicalKey: t.musicalKey,
    hasLyrics: Boolean(t.lrcLyrics),
    bitrate: t.bitrate,
    sampleRate: t.sampleRate,
    fileSize: t.fileSize,
  }));

  const prompt = `You are an elite AI Audio Analyst, Playlist Curator, and Library Semanticist.
Search and semantically analyze the user's music library based on the user's query and instructions.

User Query / Objective: "${query}"
Mode: ${isDedupe ? 'Deduplication & Quality Clustering' : 'Natural Language Semantic Vibe Search'}

Library Catalog (${simplifiedCatalog.length} tracks):
${JSON.stringify(simplifiedCatalog, null, 2)}

Instructions:
${
  isDedupe
    ? `1. Identify duplicate tracks (same or nearly identical song and artist across different albums, live/remastered versions, or varying bitrates/file formats).
2. Group duplicate tracks together into "clusters".
3. For each duplicate group, recommend the "keeperTrackId" (highest bitrate, lossless FLAC/WAV, authentic master) and explain why.`
    : `1. Rank and score all tracks that match the vibe, mood, genre, tempo, era, or semantic meaning of the user query.
2. Provide a score (0 to 100) and a concise, high-fidelity reason for matching each track.
3. Suggest an evocative playlist title and a rich vibe description.`
}

Return strictly a valid JSON object matching this schema:
{
  "matchedTracks": [
    {
      "id": "exact_track_id",
      "score": 95,
      "reason": "Clear explanation of semantic match"
    }
  ],
  "suggestedPlaylistTitle": "Evocative Title",
  "vibeDescription": "Rich summary of the vibe and matching criteria"${isDedupe ? ',\n  "duplicateClusters": [{"groupName": "Song Title", "keeperTrackId": "id", "tracks": ["id1", "id2"], "reason": "Reason"}]' : ''}
}`;

  const result = await runGemini({
    feature: 'semanticSearch',
    request: () => ({
      prompt,
      responseMimeType: 'application/json',
    }),
    parse: (r) => parseJsonFromAiResponse<any>(r.text),
    signal,
  });

  const parsed = result.data || {};
  let rawMatches = Array.isArray(parsed.matchedTracks) ? parsed.matchedTracks : [];

  let mappedMatches = rawMatches
    .filter((m: any) => m && m.id && typeof m.score === 'number')
    .map((m: any) => ({
      id: String(m.id),
      trackId: String(m.id),
      score: Math.min(100, Math.max(0, Math.round(m.score))),
      similarityScore: Math.min(1, Math.max(0, m.score / 100)),
      reason: m.reason || 'Semantically matched vibe.',
      matchReason: m.reason || 'Semantically matched vibe.',
    }))
    .filter((m: any) => m.score >= MIN_SEMANTIC_RELEVANCE_SCORE)
    .sort((a: any, b: any) => b.score - a.score);

  let rawClusters = isDedupe ? computeDeterministicDuplicates(catalog) : [];
  if (isDedupe && Array.isArray(parsed.duplicateClusters) && parsed.duplicateClusters.length > 0) {
    rawClusters = enrichDuplicateGroupsWithQuality(parsed.duplicateClusters, catalog);
  }

  return {
    success: true,
    matchedTracks: mappedMatches,
    duplicateClusters: rawClusters,
    suggestedPlaylistTitle: parsed.suggestedPlaylistTitle || (query ? `Vibe: ${query}` : 'Library Analysis'),
    vibeDescription: parsed.vibeDescription || `Analyzed ${catalog.length} tracks for "${query}".`,
    keyUsed: result.keyLabel,
    modelUsed: result.model,
  };
}
