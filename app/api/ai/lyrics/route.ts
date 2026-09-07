import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { cleanTrackMetadata } from '@/lib/audio/metadataSanitizer';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      title,
      artist,
      album,
      duration,
      vocalOnsetSec,
      detectedBpm,
      keyConfig,
    }: {
      title: string;
      artist: string;
      album?: string;
      duration?: number;
      vocalOnsetSec?: number;
      detectedBpm?: number;
      keyConfig?: ApiKeyConfig;
    } = body;

    const sanitized = cleanTrackMetadata(title, artist, album);
    const cleanTitle = sanitized.cleanTitle || title;
    const cleanArtist = sanitized.cleanArtist || artist;

    const result = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
        const totalSec = duration || 180;
        const onsetSec = vocalOnsetSec || 3.5;
        const onsetMinutes = Math.floor(onsetSec / 60).toString().padStart(2, '0');
        const onsetRemainderSec = (onsetSec % 60).toFixed(2).padStart(5, '0');
        const onsetFormatted = `${onsetMinutes}:${onsetRemainderSec}`;

        const prompt = `You are an elite Synchronized Lyrics Transcriber, Karaoke Engineer, and Discography Master.
Search Google for the verified, official lyrics, release details, and discography for:
Song Title: "${cleanTitle}"
Artist: "${cleanArtist}"
Album: "${album || 'Single'}"
Total Duration: ${totalSec} seconds
Detected First Vocal Onset Timestamp: ~[${onsetFormatted}]
${detectedBpm ? `Detected Tempo: ~${detectedBpm} BPM` : ''}

Strict Instructions:
1. Search and retrieve the canonical, official lyrics for this specific track and artist (via Genius, Musixmatch, Spotify). Do not hallucinate or guess lyrics.
2. Formulate perfectly synchronized LRC format lyrics with standard millisecond timestamps [mm:ss.xx] on every line.
3. The first line of vocal lyrics should begin close to the detected vocal onset time: [${onsetFormatted}].
4. Pacing: Space timestamps realistically according to verse, pre-chorus, chorus, bridge, and outro progression across the ${totalSec}s duration.
5. If the song is in Hindi, Japanese, Korean, Spanish, French, etc., provide the native script alongside romanized English transliteration.
6. Provide plainLyrics (all lines without timestamp tags) and a short songStory explaining the lyrical theme and musical origin.

Return ONLY a valid JSON object matching this schema:
{
  "lrcLyrics": "[00:04.50] First line of lyrics\n[00:08.20] Second line...",
  "plainLyrics": "First line of lyrics\nSecond line...",
  "songStory": "Musical background and story of the song"
}`;

        // Use Google Search Grounding to verify official discography and transcripts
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
      'gemini-3.1-flash-lite'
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
    console.error('AI Lyrics error:', err);
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to fetch synced lyrics',
      },
      { status: 500 }
    );
  }
}
