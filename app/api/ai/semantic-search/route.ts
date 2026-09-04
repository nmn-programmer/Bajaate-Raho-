import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { Type } from '@google/genai';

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
      });
    }

    const isDedupe = detectDuplicates || action === 'deduplicate';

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

Music Library Catalog:
${JSON.stringify(rawList.slice(0, 150), null, 2)}

Provide structured output matching the schema. For duplicate clusters, ensure you include canonicalTitle, groupName, trackIds, similarityScore, recommendation, reason, and recommendedKeepId (the ID of the best quality/bitrate track to keep).`;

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
      'gemini-3.1-pro-preview'
    );

    const data = result.data || {};
    // Normalize response for both AiMagicView and API consumers
    const normalizedResults = (data.matchedTracks || []).map((m: any) => ({
      ...m,
      trackId: m.trackId || m.id,
    }));

    const normalizedDuplicateGroups = (data.duplicateClusters || []).map((g: any) => ({
      canonicalTitle: g.canonicalTitle || g.groupName || 'Duplicate Group',
      groupName: g.groupName || g.canonicalTitle || 'Duplicate Group',
      trackIds: g.trackIds || [],
      similarityScore: g.similarityScore || 95,
      recommendation: g.recommendation || g.reason || 'Identical or near-identical acoustic signature.',
      reason: g.reason || g.recommendation || 'Identical or near-identical acoustic signature.',
      recommendedKeepId: g.recommendedKeepId || (g.trackIds && g.trackIds[0]),
    }));

    return NextResponse.json({
      success: true,
      data: result.data,
      results: normalizedResults,
      explanation: data.vibeDescription || 'Acoustic vibe match completed.',
      duplicateGroups: normalizedDuplicateGroups,
      keyUsed: result.keyUsed,
      keyLabel: result.keyLabel,
      modelUsed: result.modelUsed,
      failoverLogs: result.failoverLogs,
      distributionStrategy: result.distributionStrategy,
      activeKeysCount: result.activeKeysCount,
    });
  } catch (err: any) {
    console.error('Semantic search error:', err);
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to execute semantic search',
      },
      { status: 500 }
    );
  }
}
