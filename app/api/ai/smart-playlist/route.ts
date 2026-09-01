import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig, Track, SmartPlaylistRule } from '@/types/audio';
import { Type } from '@google/genai';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      prompt,
      catalog,
      keyConfig,
      sourcePlaylistIds,
      generateRulesOnly,
    }: {
      prompt: string;
      catalog: Array<{
        id: string;
        title: string;
        artist: string;
        album: string;
        genre?: string;
        year?: number;
        bpm?: number;
        energy?: number;
        duration?: number;
        mood?: string[];
        lrcLyrics?: string;
        hasLyrics?: boolean;
        isFavorite?: boolean;
      }>;
      keyConfig?: ApiKeyConfig;
      sourcePlaylistIds?: string[];
      generateRulesOnly?: boolean;
    } = body;

    if (!prompt || !prompt.trim()) {
      return NextResponse.json({ success: false, error: 'Prompt is required' }, { status: 400 });
    }

    if (!catalog || catalog.length === 0) {
      return NextResponse.json({ success: true, matchedTrackIds: [], playlistTitle: 'AI Playlist', description: 'Catalog is empty' });
    }

    const catalogSnippet = catalog.map((t) => ({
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
        const aiPrompt = `You are an AI Playlist Curation Specialist for "Bajaate Raho!".
User Request / Goal: "${prompt}"

Target Audio Catalog:
${JSON.stringify(catalogSnippet.slice(0, 150), null, 2)}

Your task:
1. Parse the request carefully. Respect scope (e.g. if user requests only lyrical songs, duration limits like 45 minutes, specific mood, tempo BPM, or energy).
2. Select the best matching tracks from the target catalog in optimal listening sequence.
3. Generate a catchy playlist title and brief description explaining the vibe.
4. Also extract structured rule filters if applicable (e.g., genre == 'Synthwave', bpm > 120, releaseYear >= 2018).

Output JSON matching the required schema.`;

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
        if (!text) throw new Error('Empty response from AI Smart Playlist service');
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
    console.error('Smart playlist error:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to generate smart playlist' },
      { status: 500 }
    );
  }
}
