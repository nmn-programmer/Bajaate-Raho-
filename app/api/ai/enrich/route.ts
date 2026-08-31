import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig, TrackMetadata } from '@/types/audio';
import { Type } from '@google/genai';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      tracks,
      keyConfig,
    }: {
      tracks: Array<{ id: string; title: string; artist: string; album?: string; genre?: string }>;
      keyConfig?: ApiKeyConfig;
    } = body;

    if (!tracks || tracks.length === 0) {
      return NextResponse.json({ success: false, error: 'No tracks provided' }, { status: 400 });
    }

    const result = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
        const prompt = `You are an elite Musicologist, Audio Tagging, and Metadata Classification AI.
Enrich the following music tracks with high-fidelity metadata, genre categorization, release year, BPM estimation, energy rating (0-100), musical key, mood descriptors, and a beautiful synchronized .lrc lyric snippet.

Input Tracks:
${JSON.stringify(tracks, null, 2)}

Provide enriched data for each track. Output JSON array of objects.`;

        const response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  title: { type: Type.STRING },
                  artist: { type: Type.STRING },
                  album: { type: Type.STRING },
                  year: { type: Type.INTEGER },
                  genre: { type: Type.STRING },
                  bpm: { type: Type.INTEGER },
                  energy: { type: Type.INTEGER },
                  musicalKey: { type: Type.STRING },
                  mood: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  lrcLyrics: { type: Type.STRING },
                  themeGradient: { type: Type.STRING },
                  suggestedCoverUrl: { type: Type.STRING },
                },
                required: ['id', 'title', 'artist', 'album', 'genre', 'bpm', 'energy', 'mood'],
              },
            },
          },
        });

        const text = response.text;
        if (!text) throw new Error('Empty response from AI enrichment');
        return JSON.parse(text);
      },
      'gemini-3.7-flash',
      'gemini-3.1-pro-preview'
    );

    return NextResponse.json({
      success: true,
      enrichedTracks: result.data,
      keyUsed: result.keyUsed,
      keyLabel: result.keyLabel,
      modelUsed: result.modelUsed,
      failoverLogs: result.failoverLogs,
    });
  } catch (err: any) {
    console.error('AI enrich error:', err);
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to enrich metadata',
      },
      { status: 500 }
    );
  }
}
