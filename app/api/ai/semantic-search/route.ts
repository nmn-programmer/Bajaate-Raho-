import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig, Track } from '@/types/audio';
import { Type } from '@google/genai';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      query,
      catalog,
      keyConfig,
      detectDuplicates,
    }: {
      query?: string;
      catalog: Array<{
        id: string;
        title: string;
        artist: string;
        album: string;
        genre?: string;
        mood?: string[];
        bpm?: number;
        energy?: number;
        duration?: number;
        fingerprint?: string;
      }>;
      keyConfig?: ApiKeyConfig;
      detectDuplicates?: boolean;
    } = body;

    if (!catalog || catalog.length === 0) {
      return NextResponse.json({ success: true, matchedTrackIds: [], duplicates: [] });
    }

    const result = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
        const prompt = `You are a Semantic Audio Intelligence Engine for the music library system "Bajaate Raho!".
You need to process the provided music library catalog for:
${
  detectDuplicates
    ? '1. DUPLICATE DETECTION: Identify identical or near-identical duplicate tracks (alternate rips, misnamed copies, matching acoustic signatures/titles/artists).'
    : ''
}
${
  query
    ? `2. SEMANTIC SEARCH: Match and rank tracks against the natural language query: "${query}". Example matches: "chill late night rain", "upbeat workout synth", "romantic acoustic Bollywood", "90s rock drive".`
    : ''
}

Music Library Catalog:
${JSON.stringify(catalog.slice(0, 100), null, 2)}

Provide structured output matching the schema.`;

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
                      score: { type: Type.NUMBER, description: 'Relevance score 0 to 100' },
                      reason: { type: Type.STRING, description: 'Why this track matches the query' },
                    },
                    required: ['id', 'score', 'reason'],
                  },
                },
                duplicateClusters: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      groupName: { type: Type.STRING },
                      trackIds: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      similarityScore: { type: Type.NUMBER },
                      recommendation: { type: Type.STRING },
                    },
                    required: ['groupName', 'trackIds', 'similarityScore'],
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
        if (!text) throw new Error('Empty response from AI semantic search');
        return JSON.parse(text);
      },
      'gemini-3.5-flash',
      'gemini-3.1-pro-preview'
    );

    return NextResponse.json({
      success: true,
      data: result.data,
      keyUsed: result.keyUsed,
      keyLabel: result.keyLabel,
      modelUsed: result.modelUsed,
      failoverLogs: result.failoverLogs,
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
