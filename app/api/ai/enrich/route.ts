import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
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
        const prompt = `You are an elite Musicologist, Audio Tagging, Discography Archivist, and Metadata Classification AI.
Search Google to verify official discography records, authentic release years, official genres, exact artists, and verified track attributes for the following music tracks:

Input Tracks:
${JSON.stringify(tracks, null, 2)}

Instructions:
1. Search and verify the exact official release year, album name, canonical artist name, primary genre, subgenre, estimated BPM, energy level (0-100), musical key signature, and mood tags for each track.
2. If available, retrieve an authentic synchronized .lrc lyric snippet with [mm:ss.xx] timestamp tags.
3. Suggest a rich CSS linear gradient string reflecting the cover art aesthetics.
4. Output strictly a JSON array of enriched track objects. Each item must contain: id, title, artist, album, year, genre, bpm, energy, musicalKey, mood, lrcLyrics, themeGradient.`;

        const response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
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
      enrichedTracks: result.data,
      keyUsed: result.keyUsed,
      keyLabel: result.keyLabel,
      modelUsed: result.modelUsed,
      failoverLogs: result.failoverLogs,
      distributionStrategy: result.distributionStrategy,
      activeKeysCount: result.activeKeysCount,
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
