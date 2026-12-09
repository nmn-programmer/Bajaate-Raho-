/*
 * Handle POST requests for `/api/ai/smart-playlist`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { Type } from '@google/genai';
import { normalizeEnergyPercent } from '@/lib/audio/energy';

function generateLocalSmartPlaylist(prompt: string, catalog: any[]) {
  const queryLower = prompt.toLowerCase();
  const keywords = queryLower.split(/\s+/).filter((w) => w.length > 2);

  const scored = catalog.map((track) => {
    let score = 0;
    const text = `${track.title} ${track.artist} ${track.album || ''} ${track.genre || ''} ${(track.mood || []).join(' ')}`.toLowerCase();
    const energyPct = normalizeEnergyPercent(track.energy);

    for (const kw of keywords) {
      if (text.includes(kw)) score += 15;
    }

    if (
      queryLower.includes('chill') &&
      (text.includes('chill') || text.includes('acoustic') || text.includes('ambient') || (energyPct !== null && energyPct < 50))
    )
      score += 25;
    if (
      queryLower.includes('upbeat') &&
      (text.includes('upbeat') || text.includes('dance') || text.includes('electronic') || (energyPct !== null && energyPct > 60))
    )
      score += 25;
    if (
      queryLower.includes('workout') &&
      (text.includes('workout') || text.includes('gym') || text.includes('running') || (track.bpm && track.bpm > 120))
    )
      score += 25;
    if (queryLower.includes('rock') && text.includes('rock')) score += 30;
    if (queryLower.includes('pop') && text.includes('pop')) score += 30;
    if (queryLower.includes('favorite') && track.isFavorite) score += 20;

    return { track, score: score + Math.random() * 5 };
  });

  scored.sort((a, b) => b.score - a.score);
  const matchedTrackIds = scored.slice(0, 20).map((s) => s.track.id);

  const cleanTitle =
    prompt.length > 35
      ? prompt.slice(0, 32) + '...'
      : prompt.charAt(0).toUpperCase() + prompt.slice(1) + ' Mix';

  return {
    playlistTitle: cleanTitle,
    description: `Curated smart playlist based on your vibe: "${prompt}".`,
    matchedTrackIds,
    smartRules: [
      { id: 'rule-1', field: 'genre', operator: 'contains', value: keywords[0] || 'Music' },
    ],
    ruleMatchMode: 'any',
    isFallback: true,
  };
}

/**
 * Pre-filters large catalogs by prompt relevance so Gemini is given the most relevant 100 tracks
 * rather than arbitrary first 80 tracks in array order (Finding 6).
 */
function selectRelevantCatalogCandidates(prompt: string, catalog: any[], maxCandidates = 100): any[] {
  if (catalog.length <= maxCandidates) return catalog;

  const queryLower = prompt.toLowerCase();
  const words = queryLower.split(/\s+/).filter((w) => w.length > 2);

  const scored = catalog.map((t) => {
    let score = 0;
    const text = `${t.title || ''} ${t.artist || ''} ${t.album || ''} ${t.genre || ''} ${(t.mood || []).join(' ')}`.toLowerCase();

    for (const w of words) {
      if (text.includes(w)) score += 10;
    }

    if (queryLower.includes('favorite') && t.isFavorite) score += 20;
    if (queryLower.includes('fast') || queryLower.includes('workout') || queryLower.includes('upbeat')) {
      if (t.bpm && t.bpm > 125) score += 15;
    }
    if (queryLower.includes('slow') || queryLower.includes('chill') || queryLower.includes('relax')) {
      if (t.bpm && t.bpm < 100) score += 15;
    }

    return { track: t, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxCandidates).map((s) => s.track);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      prompt,
      catalog,
      tracks,
      keyConfig,
      sourcePlaylistIds,
    }: {
      prompt: string;
      catalog?: any[];
      tracks?: any[];
      keyConfig?: ApiKeyConfig;
      sourcePlaylistIds?: string[];
    } = body;

    if (!prompt || !prompt.trim()) {
      return NextResponse.json({ success: false, error: 'Prompt is required' }, { status: 400 });
    }

    const rawCatalog = catalog || tracks || [];
    if (!rawCatalog || rawCatalog.length === 0) {
      return NextResponse.json({
        success: true,
        data: {
          playlistTitle: 'AI Playlist',
          description: 'Library is empty. Add songs to your library to generate AI playlists.',
          matchedTrackIds: [],
          smartRules: [],
        },
        catalogSize: 0,
        consideredCount: 0,
        catalogTruncated: false,
      });
    }

    const validIds = new Set<string>(rawCatalog.map((t: any) => t.id));

    // Finding 6: Smart candidate selection rather than slice(0, 80)
    const candidates = selectRelevantCatalogCandidates(prompt, rawCatalog, 100);
    const catalogTruncated = rawCatalog.length > candidates.length;

    const catalogSnippet = candidates.map((t: any) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      album: t.album,
      genre: t.genre || 'Unknown',
      year: t.year || null,
      bpm: t.bpm || null,
      energy: normalizeEnergyPercent(t.energy),
      durationSecs: t.duration || 180,
      mood: t.mood || [],
      hasLyrics: Boolean(t.lrcLyrics && t.lrcLyrics.length > 20),
      isFavorite: Boolean(t.isFavorite),
    }));

    let resultData: any = null;
    let failoverMetadata: any = {};

    try {
      const result = await executeWithFailover(
        keyConfig,
        async (ai, modelName) => {
          const aiPrompt = `You are an AI Playlist Curation Specialist for the music library system "Bajaate Raho!".
User Request / Goal: "${prompt.trim()}"

Target Audio Catalog (${catalogSnippet.length} tracks available):
${JSON.stringify(catalogSnippet)}

Your task:
1. Parse the request carefully. Respect the theme, mood, duration, artists, or genres specified.
2. Select the best matching tracks from the target catalog in optimal, enjoyable listening sequence.
3. CRITICAL: Use ONLY the exact track "id" values present in the Target Audio Catalog. Never invent or alter IDs.
4. Generate a creative playlist title and brief description explaining the vibe.
5. Extract structured smart rule filters if applicable (e.g. genre == 'Synthwave', bpm > 120, releaseYear >= 2018).

Output JSON strictly conforming to the requested schema.`;

          const response = await ai.models.generateContent({
            model: modelName,
            contents: aiPrompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  playlistTitle: { type: Type.STRING },
                  description: { type: Type.STRING },
                  matchedTrackIds: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  smartRules: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        field: {
                          type: Type.STRING,
                          description: 'One of: genre, year, bpm, energy, artist, album, isFavorite, hasLyrics, title',
                        },
                        operator: {
                          type: Type.STRING,
                          description: 'One of: equals, contains, greaterThan, lessThan, notEquals',
                        },
                        value: { type: Type.STRING, description: 'Filter value as string' },
                      },
                      required: ['id', 'field', 'operator', 'value'],
                    },
                  },
                  ruleMatchMode: { type: Type.STRING, description: 'all or any' },
                },
                required: ['playlistTitle', 'description', 'matchedTrackIds'],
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
      console.warn('AI smart playlist generation encountered error/timeout, falling back to local acoustic heuristic engine:', aiErr);
      resultData = generateLocalSmartPlaylist(prompt, rawCatalog);
      failoverMetadata = {
        keyUsed: 'Local Fallback',
        keyLabel: 'Acoustic Heuristic Engine',
        modelUsed: 'local-heuristic',
        failoverLogs: [],
        distributionStrategy: 'single_key',
        activeKeysCount: 1,
      };
    }

    // Finding 7: Post-validate AI matchedTrackIds against the real catalog
    const rawIds: string[] = resultData?.matchedTrackIds || [];
    const validTrackIds = rawIds.filter((id) => typeof id === 'string' && validIds.has(id));
    const droppedCount = rawIds.length - validTrackIds.length;

    // If AI hallucinates all IDs or returns none, fall back to local heuristic selection
    let finalTrackIds = validTrackIds;
    if (finalTrackIds.length === 0 && rawCatalog.length > 0) {
      const localBackup = generateLocalSmartPlaylist(prompt, rawCatalog);
      finalTrackIds = localBackup.matchedTrackIds;
    }

    const sanitizedResultData = {
      ...resultData,
      matchedTrackIds: finalTrackIds,
    };

    return NextResponse.json({
      success: true,
      data: sanitizedResultData,
      catalogSize: rawCatalog.length,
      consideredCount: candidates.length,
      catalogTruncated,
      droppedInvalidTrackCount: droppedCount,
      ...failoverMetadata,
    });
  } catch (err: any) {
    console.error('Smart playlist error:', err);
    try {
      const body = await req.json().catch(() => ({}));
      const rawCatalog = body.catalog || body.tracks || [];
      const fallbackData = generateLocalSmartPlaylist(body.prompt || 'Vibe Mix', rawCatalog);
      return NextResponse.json({
        success: true,
        data: fallbackData,
        catalogSize: rawCatalog.length,
        consideredCount: rawCatalog.length,
        catalogTruncated: false,
        keyUsed: 'Local Fallback',
        keyLabel: 'Acoustic Heuristic Engine',
        modelUsed: 'local-heuristic',
      });
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: err.message || 'Failed to generate smart playlist',
        },
        { status: 500 }
      );
    }
  }
}
