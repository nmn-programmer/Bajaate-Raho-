/*
 * Provide engine logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/ai/gemini/runtime.ts`.
 */

import { Track, GeminiUsage } from '@/types/audio';
import { runGemini } from '@/lib/ai/gemini/runtime';
import { parseJsonFromAiResponse } from '@/lib/ai/json';
import { buildCatalog, CompactCatalog } from './catalog';
import { buildPlaylistSystemInstruction, buildPlaylistUserContent } from './prompt';
import { mapToPlaylistError, PlaylistEngineError } from './errors';

export interface PlaylistRequest {
  prompt: string;
  tracks: Track[];
  targetCount: 'auto' | number;
  strictness: 'loose' | 'balanced' | 'strict';
  order: 'flow' | 'ranked';
  pinnedTrackIds?: string[];
  excludeArtists?: string[];
  previous?: { trackIds: string[]; feedback: string };
  wantSmartRules?: boolean;
  signal?: AbortSignal;
  onProgress?: (p: { stage: 'prepare' | 'score' | 'curate'; done: number; total: number }) => void;
}

export interface PlaylistItem {
  trackId: string;
  score: number;
  reason: string;
}

export interface PlaylistEngineResult {
  title: string;
  description: string;
  items: PlaylistItem[];
  smartRules?: any[];
  ruleMatchMode?: 'all' | 'any';
  stats: {
    libraryCount: number;
    consideredCount: number;
    selectedCount: number;
    stages: 1 | 2;
    model: string;
    thinking: string;
    tokens: GeminiUsage;
    ms: number;
    keyLabel: string;
    coverage: CompactCatalog['coverage'];
  };
  warnings: string[];
}

const PLAYLIST_JSON_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    description: { type: 'STRING' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          i: { type: 'INTEGER' },
          s: { type: 'INTEGER' },
          r: { type: 'STRING' },
        },
        required: ['i', 's', 'r'],
      },
    },
    smartRules: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          field: { type: 'STRING' },
          operator: { type: 'STRING' },
          value: { type: 'STRING' },
        },
      },
    },
    ruleMatchMode: { type: 'STRING' },
  },
  required: ['title', 'description', 'items'],
};

/**
 * Validates, filters, deduplicates, and clamps AI generated indices to authentic library tracks.
 */
function validateAndMapItems(
  rawItems: any[],
  entries: Array<{ idx: number; trackId: string }>,
  tracksById: Map<string, Track>,
  opts: {
    strictness: 'loose' | 'balanced' | 'strict';
    pinnedTrackIds?: string[];
    excludeArtists?: string[];
  }
): { items: PlaylistItem[]; warnings: string[] } {
  const warnings: string[] = [];
  const idxToTrackId = new Map<number, string>(entries.map((e) => [e.idx, e.trackId]));
  const seenTrackIds = new Set<string>();
  const validated: PlaylistItem[] = [];

  const minScore = opts.strictness === 'loose' ? 5 : opts.strictness === 'strict' ? 8 : 6;
  const excludeArtistsLower = (opts.excludeArtists || []).map((a) => a.toLowerCase().trim()).filter(Boolean);

  let invalidIdxCount = 0;
  let belowThresholdCount = 0;
  let excludedArtistCount = 0;

  for (const raw of rawItems) {
    if (!raw || typeof raw.i !== 'number') continue;
    const trackId = idxToTrackId.get(raw.i);
    if (!trackId) {
      invalidIdxCount++;
      continue;
    }

    if (seenTrackIds.has(trackId)) continue; // first mention wins
    seenTrackIds.add(trackId);

    const score = Math.max(0, Math.min(10, Math.round(typeof raw.s === 'number' ? raw.s : 7)));
    if (score < minScore) {
      belowThresholdCount++;
      continue;
    }

    const track = tracksById.get(trackId);
    if (track && excludeArtistsLower.length > 0) {
      const artistLower = (track.artist || '').toLowerCase();
      if (excludeArtistsLower.some((ex) => artistLower.includes(ex))) {
        excludedArtistCount++;
        continue;
      }
    }

    const reason = typeof raw.r === 'string' && raw.r.trim() ? raw.r.trim().slice(0, 120) : 'Matches playlist mood and vibe';

    validated.push({
      trackId,
      score,
      reason,
    });
  }

  if (invalidIdxCount > 0) {
    warnings.push(`Model returned ${invalidIdxCount} invalid index reference(s) (safely ignored).`);
  }
  if (belowThresholdCount > 0) {
    warnings.push(`${belowThresholdCount} candidate track(s) dropped below ${opts.strictness} strictness threshold.`);
  }
  if (excludedArtistCount > 0) {
    warnings.push(`${excludedArtistCount} track(s) removed matching excluded artists.`);
  }

  // Ensure pinned tracks are preserved
  if (opts.pinnedTrackIds && opts.pinnedTrackIds.length > 0) {
    for (const pinnedId of opts.pinnedTrackIds) {
      if (!seenTrackIds.has(pinnedId) && tracksById.has(pinnedId)) {
        validated.unshift({
          trackId: pinnedId,
          score: 10,
          reason: 'Pinned by user',
        });
        seenTrackIds.add(pinnedId);
      }
    }
  }

  return { items: validated, warnings };
}

/**
 * Main Accurate Client-Side AI Playlist Generation Engine.
 */
export async function generatePlaylist(req: PlaylistRequest): Promise<PlaylistEngineResult> {
  const startTime = Date.now();
  const {
    prompt,
    tracks,
    targetCount,
    strictness,
    order,
    pinnedTrackIds,
    excludeArtists,
    previous,
    wantSmartRules,
    signal,
    onProgress,
  } = req;

  if (!tracks || tracks.length === 0) {
    throw new PlaylistEngineError('empty', 'Your music library is currently empty. Add songs first.');
  }

  onProgress?.({ stage: 'prepare', done: 0, total: tracks.length });

  const compact = buildCatalog(tracks, { withDuration: true });
  const tracksById = new Map<string, Track>(tracks.map((t) => [t.id, t]));
  const trackIdToIdx = new Map<string, number>(compact.entries.map((e) => [e.trackId, e.idx]));

  const pinnedIndices = pinnedTrackIds
    ?.map((id) => trackIdToIdx.get(id))
    .filter((idx): idx is number => idx !== undefined);

  const prevIndices = previous
    ? {
        playlistIndices: previous.trackIds
          .map((id) => trackIdToIdx.get(id))
          .filter((idx): idx is number => idx !== undefined),
        feedback: previous.feedback,
      }
    : undefined;

  // Decision: Single-call vs Two-stage based on token budget (100k limit)
  const isSingleCall = compact.estTokens <= 100_000;

  if (isSingleCall) {
    onProgress?.({ stage: 'curate', done: 0, total: 1 });

    const systemInstruction = buildPlaylistSystemInstruction({
      targetCount,
      strictness,
      order,
      wantSmartRules,
    });

    const userContent = buildPlaylistUserContent({
      prompt,
      catalogTable: compact.text,
      totalTracks: tracks.length,
      targetCount,
      strictness,
      order,
      pinnedIndices,
      excludeArtists,
      previous: prevIndices,
      wantSmartRules,
    });

    try {
      const result = await runGemini({
        feature: 'playlist',
        request: () => ({
          prompt: userContent,
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: PLAYLIST_JSON_SCHEMA,
        }),
        parse: (r) => parseJsonFromAiResponse<any>(r.text),
        signal,
      });

      onProgress?.({ stage: 'curate', done: 1, total: 1 });

      const parsed = result.data || {};
      const { items: validatedItems, warnings } = validateAndMapItems(
        Array.isArray(parsed.items) ? parsed.items : [],
        compact.entries,
        tracksById,
        { strictness, pinnedTrackIds, excludeArtists }
      );

      if (validatedItems.length === 0) {
        throw new PlaylistEngineError(
          'empty',
          'No songs in your library matched this prompt and strictness level. Try "Loose" strictness or a broader prompt.'
        );
      }

      const totalMs = Date.now() - startTime;

      return {
        title: parsed.title || `Vibe: ${prompt}`,
        description: parsed.description || `AI curated playlist for "${prompt}".`,
        items: validatedItems,
        smartRules: parsed.smartRules,
        ruleMatchMode: parsed.ruleMatchMode === 'all' ? 'all' : 'any',
        stats: {
          libraryCount: tracks.length,
          consideredCount: tracks.length,
          selectedCount: validatedItems.length,
          stages: 1,
          model: result.model,
          thinking: 'auto',
          tokens: result.usage,
          ms: totalMs,
          keyLabel: result.keyLabel,
          coverage: compact.coverage,
        },
        warnings,
      };
    } catch (err: any) {
      throw mapToPlaylistError(err);
    }
  }

  // --- Two-Stage Pipeline for very large libraries (> 100k tokens) ---
  const CHUNK_SIZE_TRACKS = 500;
  const chunks: Track[][] = [];
  for (let i = 0; i < tracks.length; i += CHUNK_SIZE_TRACKS) {
    chunks.push(tracks.slice(i, i + CHUNK_SIZE_TRACKS));
  }

  onProgress?.({ stage: 'score', done: 0, total: chunks.length });

  const scoredCandidates: Array<{ trackId: string; score: number }> = [];

  for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
    if (signal?.aborted) break;

    const chunkTracks = chunks[cIdx];
    const chunkCatalog = buildCatalog(chunkTracks, { withDuration: true });
    const chunkIdxMap = new Map<number, string>(chunkCatalog.entries.map((e) => [e.idx, e.trackId]));

    const scorePrompt = `Review the catalog below and score tracks for the prompt: "${prompt}".
Return JSON array of items scoring 4 or higher: [{"i": 1, "s": 8}]`;

    try {
      const chunkResult = await runGemini({
        feature: 'playlist',
        request: () => ({
          prompt: `${scorePrompt}\n\nCATALOG:\n${chunkCatalog.text}`,
          responseMimeType: 'application/json',
          thinkingLevel: 'low',
        }),
        parse: (r) => parseJsonFromAiResponse<Array<{ i: number; s: number }>>(r.text),
        signal,
      });

      const list = Array.isArray(chunkResult.data) ? chunkResult.data : [];
      for (const item of list) {
        const tId = chunkIdxMap.get(item.i);
        if (tId) {
          scoredCandidates.push({ trackId: tId, score: item.s });
        }
      }
    } catch (chunkErr) {
      console.warn(`Two-stage scoring chunk ${cIdx} note:`, chunkErr);
    }

    onProgress?.({ stage: 'score', done: cIdx + 1, total: chunks.length });
  }

  // Curate top candidates
  const targetN = typeof targetCount === 'number' ? targetCount : 30;
  const maxCurateCount = Math.min(400, Math.max(150, 4 * targetN));

  scoredCandidates.sort((a, b) => b.score - a.score);
  const topCandidateIds = new Set(scoredCandidates.slice(0, maxCurateCount).map((s) => s.trackId));

  // Include pinned tracks in candidate pool
  if (pinnedTrackIds) {
    for (const pId of pinnedTrackIds) topCandidateIds.add(pId);
  }

  const curatedSubsetTracks = tracks.filter((t) => topCandidateIds.has(t.id));
  const subCompact = buildCatalog(curatedSubsetTracks, { withDuration: true });

  onProgress?.({ stage: 'curate', done: 0, total: 1 });

  const systemInstruction = buildPlaylistSystemInstruction({
    targetCount,
    strictness,
    order,
    wantSmartRules,
  });

  const subTrackIdToIdx = new Map<string, number>(subCompact.entries.map((e) => [e.trackId, e.idx]));
  const subPinnedIndices = pinnedTrackIds
    ?.map((id) => subTrackIdToIdx.get(id))
    .filter((idx): idx is number => idx !== undefined);

  const userContent = buildPlaylistUserContent({
    prompt,
    catalogTable: subCompact.text,
    totalTracks: curatedSubsetTracks.length,
    targetCount,
    strictness,
    order,
    pinnedIndices: subPinnedIndices,
    excludeArtists,
    previous: prevIndices,
    wantSmartRules,
  });

  try {
    const finalResult = await runGemini({
      feature: 'playlist',
      request: () => ({
        prompt: userContent,
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: PLAYLIST_JSON_SCHEMA,
      }),
      parse: (r) => parseJsonFromAiResponse<any>(r.text),
      signal,
    });

    onProgress?.({ stage: 'curate', done: 1, total: 1 });

    const parsed = finalResult.data || {};
    const { items: validatedItems, warnings } = validateAndMapItems(
      Array.isArray(parsed.items) ? parsed.items : [],
      subCompact.entries,
      tracksById,
      { strictness, pinnedTrackIds, excludeArtists }
    );

    const totalMs = Date.now() - startTime;

    return {
      title: parsed.title || `Vibe: ${prompt}`,
      description: parsed.description || `AI curated playlist for "${prompt}".`,
      items: validatedItems,
      smartRules: parsed.smartRules,
      ruleMatchMode: parsed.ruleMatchMode === 'all' ? 'all' : 'any',
      stats: {
        libraryCount: tracks.length,
        consideredCount: curatedSubsetTracks.length,
        selectedCount: validatedItems.length,
        stages: 2,
        model: finalResult.model,
        thinking: 'auto',
        tokens: finalResult.usage,
        ms: totalMs,
        keyLabel: finalResult.keyLabel,
        coverage: compact.coverage,
      },
      warnings,
    };
  } catch (err: any) {
    throw mapToPlaylistError(err);
  }
}
