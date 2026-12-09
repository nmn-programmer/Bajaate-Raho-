/*
 * Handle POST requests for `/api/ai/semantic-search`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { Type } from '@google/genai';
import {
  computeDeterministicDuplicates,
  enrichDuplicateGroupsWithQuality,
  computeDedupKey,
  scoreTrackQuality,
} from '@/lib/audio/dedup';
import { normalizeEnergyPercent } from '@/lib/audio/energy';

const MIN_SEMANTIC_RELEVANCE_SCORE = 55;

function generateLocalSemanticSearch(query: string, catalog: any[], isDedupe: boolean) {
  const queryLower = (query || '').toLowerCase().trim();
  const keywords = queryLower.split(/\s+/).filter((w) => w.length > 2);

  const matchedTracks = catalog
    .map((track) => {
      let score = 0;
      const text = `${track.title || ''} ${track.artist || ''} ${track.album || ''} ${track.genre || ''} ${(track.mood || []).join(' ')}`.toLowerCase();
      const energyPct = normalizeEnergyPercent(track.energy);

      for (const kw of keywords) {
        if (text.includes(kw)) score += 25;
      }

      // Keyword & vibe heuristics
      if (
        queryLower.includes('chill') ||
        queryLower.includes('ambient') ||
        queryLower.includes('relax') ||
        queryLower.includes('lofi') ||
        queryLower.includes('calm')
      ) {
        if (
          text.includes('chill') ||
          text.includes('acoustic') ||
          text.includes('ambient') ||
          text.includes('lofi') ||
          (energyPct !== null && energyPct < 50)
        ) {
          score += 25;
        }
      }

      if (
        queryLower.includes('upbeat') ||
        queryLower.includes('dance') ||
        queryLower.includes('edm') ||
        queryLower.includes('gym') ||
        queryLower.includes('workout') ||
        queryLower.includes('fast') ||
        queryLower.includes('party')
      ) {
        if (
          text.includes('dance') ||
          text.includes('edm') ||
          text.includes('electronic') ||
          (track.bpm && track.bpm > 120) ||
          (energyPct !== null && energyPct > 60)
        ) {
          score += 25;
        }
      }

      if (queryLower.includes('rock') && text.includes('rock')) score += 30;
      if (queryLower.includes('pop') && text.includes('pop')) score += 30;
      if (queryLower.includes('indie') && text.includes('indie')) score += 30;
      if (queryLower.includes('hip hop') || queryLower.includes('rap')) {
        if (text.includes('hip hop') || text.includes('rap')) score += 30;
      }
      if (queryLower.includes('favorite') && track.isFavorite) score += 20;

      const finalScore = Math.min(99, Math.round(score));
      return {
        id: track.id,
        trackId: track.id,
        score: finalScore,
        similarityScore: finalScore / 100,
        reason: `Acoustically matched based on metadata and keywords (${track.genre || 'General'}).`,
        matchReason: `Acoustically matched based on metadata and keywords (${track.genre || 'General'}).`,
      };
    })
    // Finding 9: Filter out weak/zero matches below minimum relevance floor
    .filter((track) => track.score >= MIN_SEMANTIC_RELEVANCE_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);

  // Deterministic duplicate groups detection using shared audio fidelity scoring
  const duplicateClusters = isDedupe ? computeDeterministicDuplicates(catalog) : [];

  return {
    matchedTracks,
    duplicateClusters,
    suggestedPlaylistTitle: query ? `Search: ${query}` : 'Library Analysis',
    vibeDescription:
      matchedTracks.length > 0
        ? `Found ${matchedTracks.length} tracks matching vibe "${query}" (≥${MIN_SEMANTIC_RELEVANCE_SCORE}% score).`
        : `No catalog tracks matched the minimum ${MIN_SEMANTIC_RELEVANCE_SCORE}% relevance floor for "${query}".`,
    isFallback: true,
  };
}

/**
 * Pre-filters large catalogs (Finding 6) so Gemini receives the most relevant candidates
 * instead of arbitrary first 80 tracks by array order.
 */
function selectCandidateCatalog(rawList: any[], query: string = '', isDedupe: boolean = false, maxCount = 100): any[] {
  if (rawList.length <= maxCount) return rawList;

  if (isDedupe) {
    // Prioritize tracks that share duplicate signatures or have high potential to be duplicates
    const keyCountMap = new Map<string, number>();
    for (const t of rawList) {
      const k = computeDedupKey(t.title, t.artist);
      keyCountMap.set(k, (keyCountMap.get(k) || 0) + 1);
    }

    const priorityTracks: any[] = [];
    const remainingTracks: any[] = [];

    for (const t of rawList) {
      const k = computeDedupKey(t.title, t.artist);
      if ((keyCountMap.get(k) || 0) > 1) {
        priorityTracks.push(t);
      } else {
        remainingTracks.push(t);
      }
    }

    // Sort remaining by audio quality so highest-res files are in the window
    remainingTracks.sort((a, b) => scoreTrackQuality(b) - scoreTrackQuality(a));
    return [...priorityTracks, ...remainingTracks].slice(0, maxCount);
  }

  // If query is provided, score and select top matching candidates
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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      query,
      catalog,
      tracks,
      keyConfig,
      detectDuplicates,
      action,
    }: {
      query?: string;
      catalog?: any[];
      tracks?: any[];
      keyConfig?: ApiKeyConfig;
      detectDuplicates?: boolean;
      action?: string;
    } = body;

    const rawList = catalog || tracks || [];
    if (!rawList || rawList.length === 0) {
      return NextResponse.json({
        success: true,
        results: [],
        matchedTracks: [],
        duplicateGroups: [],
        duplicateClusters: [],
        catalogSize: 0,
        consideredCount: 0,
        catalogTruncated: false,
      });
    }

    const isDedupe = detectDuplicates || action === 'deduplicate';
    const validCatalogIds = new Set(rawList.map((t) => t.id));

    // Finding 6: Smart pre-selection instead of arbitrary slice(0, 80)
    const candidatePool = selectCandidateCatalog(rawList, query, isDedupe, 100);
    const catalogTruncated = rawList.length > candidatePool.length;

    let resultData: any = null;
    let failoverMetadata: any = {};

    try {
      const result = await executeWithFailover(
        keyConfig,
        async (ai, modelName) => {
          const prompt = `You are a Semantic Audio Intelligence Engine for the music library system "Bajaate Raho!".
You need to process the provided music library catalog for:
${
  isDedupe
    ? '1. DUPLICATE DETECTION: Identify identical or near-identical duplicate tracks (alternate rips, misnamed copies, matching acoustic signatures, titles, artists, durations).'
    : ''
}
${
  query || action === 'semantic_search'
    ? `2. SEMANTIC SEARCH: Match and rank tracks against the natural language query: "${query || 'recommended tracks'}". Example matches: "chill late night rain", "upbeat workout synth", "romantic acoustic Bollywood", "90s rock drive".`
    : ''
}

Music Library Catalog (${candidatePool.length} tracks):
${JSON.stringify(
  candidatePool.map((t) => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album,
    format: t.format,
    bitrate: t.bitrate,
    duration: t.duration,
    genre: t.genre,
  }))
)}

Provide structured output matching the schema. For duplicate clusters, ensure you include canonicalTitle, groupName, trackIds, similarityScore, recommendation, and reason.`;

          const response = await ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  matchedTracks: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        trackId: { type: Type.STRING },
                        score: { type: Type.NUMBER, description: 'Relevance score 0 to 100' },
                        reason: { type: Type.STRING, description: 'Why this track matches the query' },
                      },
                      required: ['score', 'reason'],
                    },
                  },
                  duplicateClusters: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        canonicalTitle: { type: Type.STRING },
                        groupName: { type: Type.STRING },
                        trackIds: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        similarityScore: { type: Type.NUMBER },
                        recommendation: { type: Type.STRING },
                        reason: { type: Type.STRING },
                        recommendedKeepId: { type: Type.STRING },
                      },
                      required: ['trackIds', 'similarityScore'],
                    },
                  },
                  suggestedPlaylistTitle: { type: Type.STRING },
                  vibeDescription: { type: Type.STRING },
                },
                required: ['matchedTracks', 'duplicateClusters'],
              },
            },
          });

          const text = response.text;
          return parseJsonFromAiResponse<any>(text);
        },
        'gemini-3.8-flash',
        'gemini-3.8-flash'
      );

      resultData = result.data;
      failoverMetadata = {
        keyUsed: result.keyUsed,
        keyLabel: result.keyLabel,
        modelUsed: result.modelUsed,
        failoverLogs: result.failoverLogs,
        distributionStrategy: result.distributionStrategy,
        activeKeysCount: result.activeKeysCount,
      };
    } catch (aiErr) {
      console.warn('AI semantic search encountered error/timeout, falling back to local acoustic heuristic engine:', aiErr);
      resultData = generateLocalSemanticSearch(query || '', rawList, isDedupe);
      failoverMetadata = {
        keyUsed: 'Local Fallback',
        keyLabel: 'Acoustic Heuristic Engine',
        modelUsed: 'local-heuristic',
        failoverLogs: [],
        distributionStrategy: 'single_key',
        activeKeysCount: 1,
      };
    }

    const data = resultData || {};

    // Finding 7 & 9: Validate that AI-returned track IDs actually exist in the source catalog
    // and meet the minimum relevance score floor (≥55)
    const rawMatches = data.matchedTracks || [];
    const validMatches = rawMatches.filter((m: any) => {
      const id = m.trackId || m.id;
      const score = typeof m.score === 'number' ? m.score : 0;
      return id && validCatalogIds.has(id) && score >= MIN_SEMANTIC_RELEVANCE_SCORE;
    });
    const droppedMatchCount = rawMatches.length - validMatches.length;

    const normalizedResults = validMatches.map((m: any) => {
      const rawScore = typeof m.score === 'number' ? Math.round(m.score) : 60;
      return {
        ...m,
        trackId: m.trackId || m.id,
        id: m.trackId || m.id,
        score: rawScore,
        similarityScore: rawScore > 1 ? rawScore / 100 : rawScore,
        reason: m.reason || m.matchReason || 'Matches acoustic vibe profile.',
        matchReason: m.reason || m.matchReason || 'Matches acoustic vibe profile.',
      };
    });

    // Finding 1 & 7: ALWAYS run deterministic bitrate/format scoring server-side on every duplicate group
    // and validate track IDs exist in catalog.
    const rawClusters = data.duplicateClusters || [];
    const normalizedDuplicateGroups = enrichDuplicateGroupsWithQuality(rawClusters, rawList);

    return NextResponse.json({
      success: true,
      data: resultData,
      results: normalizedResults,
      explanation: data.vibeDescription || 'Acoustic vibe match completed.',
      duplicateGroups: normalizedDuplicateGroups,
      catalogSize: rawList.length,
      consideredCount: candidatePool.length,
      catalogTruncated,
      droppedInvalidTrackCount: droppedMatchCount,
      ...failoverMetadata,
    });
  } catch (err: any) {
    console.error('Semantic search error:', err);
    try {
      const body = await req.json().catch(() => ({}));
      const rawList = body.catalog || body.tracks || [];
      const fallbackData = generateLocalSemanticSearch(
        body.query || '',
        rawList,
        Boolean(body.detectDuplicates || body.action === 'deduplicate')
      );
      const normalizedResults = (fallbackData.matchedTracks || []).map((m: any) => ({ ...m, trackId: m.id }));
      const normalizedDuplicateGroups = enrichDuplicateGroupsWithQuality(fallbackData.duplicateClusters, rawList);

      return NextResponse.json({
        success: true,
        data: fallbackData,
        results: normalizedResults,
        explanation: fallbackData.vibeDescription,
        duplicateGroups: normalizedDuplicateGroups,
        catalogSize: rawList.length,
        consideredCount: rawList.length,
        catalogTruncated: false,
        keyUsed: 'Local Fallback',
        keyLabel: 'Acoustic Heuristic Engine',
        modelUsed: 'local-heuristic',
      });
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: err.message || 'Failed to execute semantic search',
        },
        { status: 500 }
      );
    }
  }
}
