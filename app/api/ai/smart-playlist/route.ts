import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { Type } from '@google/genai';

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
      });
    }

    const catalogSnippet = rawCatalog.map((t: any) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      album: t.album,
      genre: t.genre || 'Unknown',
      year: t.year || null,
      bpm: t.bpm || null,
      energy: t.energy ? Math.round(t.energy * 100) : null,
      durationSecs: t.duration || 180,
      mood: t.mood || [],
      hasLyrics: Boolean(t.lrcLyrics && t.lrcLyrics.length > 20),
      isFavorite: Boolean(t.isFavorite),
    }));

    const result = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
        const aiPrompt = `You are an AI Playlist Curation Specialist for the music library system "Bajaate Raho!".
User Request / Goal: "${prompt.trim()}"

Target Audio Catalog (${catalogSnippet.length} tracks available):
${JSON.stringify(catalogSnippet.slice(0, 150), null, 2)}

Your task:
1. Parse the request carefully. Respect the theme, mood, duration, artists, or genres specified.
2. Select the best matching tracks from the target catalog in optimal, enjoyable listening sequence.
3. Generate a creative playlist title and brief description explaining the vibe.
4. Extract structured smart rule filters if applicable (e.g. genre == 'Synthwave', bpm > 120, releaseYear >= 2018).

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
      'gemini-3.1-pro-preview'
    );

    return NextResponse.json({
      success: true,
      data: result.data,
      keyUsed: result.keyUsed,
      keyLabel: result.keyLabel,
      modelUsed: result.modelUsed,
      failoverLogs: result.failoverLogs,
      distributionStrategy: result.distributionStrategy,
      activeKeysCount: result.activeKeysCount,
    });
  } catch (err: any) {
    console.error('Smart playlist error:', err);
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to generate smart playlist',
      },
      { status: 500 }
    );
  }
}
