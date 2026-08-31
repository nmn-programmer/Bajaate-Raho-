import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { Type } from '@google/genai';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      audioSnippetBase64,
      fileName,
      rawTitle,
      rawArtist,
      duration,
      keyConfig,
    }: {
      audioSnippetBase64?: string;
      fileName?: string;
      rawTitle?: string;
      rawArtist?: string;
      duration?: number;
      keyConfig?: ApiKeyConfig;
    } = body;

    const result = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
        const prompt = `You are the world's most advanced Music Fingerprint Recognition and Audio Analysis System.
Analyze this audio track snippet and metadata hints to identify the exact song, artist, album, genre, release year, BPM tempo, energy level, musical key, and lyrics.

Track Hints:
- File Name: "${fileName || 'unknown_audio_track.mp3'}"
- Raw Title: "${rawTitle || ''}"
- Raw Artist: "${rawArtist || ''}"
- Duration: ${duration || 0} seconds
${audioSnippetBase64 ? '- Audio Snippet (Base64 audio included in request).' : ''}

Task:
1. Identify or predict the most accurate Track Title, Primary Artist, Album, Release Year, and Genre.
2. Estimate musical features: BPM (beats per minute 60-200), Energy (0-100), Musical Key (e.g. "C Major", "F# Minor"), and Mood tags (e.g. ["Euphoric", "Upbeat", "Driving", "Synthwave"]).
3. Provide synchronized .lrc lyrics format (or best effort timestamped lyrics in [mm:ss.xx] format).
4. Provide a high quality visual artwork description or cover image aesthetic theme (vibrant CSS gradient string).

Output strictly in JSON matching the specified schema.`;

        const contents: any[] = [];
        if (audioSnippetBase64) {
          contents.push({
            inlineData: {
              mimeType: 'audio/wav',
              data: audioSnippetBase64,
            },
          });
        }
        contents.push({ text: prompt });

        const response = await ai.models.generateContent({
          model: modelName,
          contents: audioSnippetBase64 ? { parts: contents } : prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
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
                coverArtDescription: { type: Type.STRING },
                themeGradient: { type: Type.STRING },
                confidence: { type: Type.INTEGER },
                reasoning: { type: Type.STRING },
              },
              required: ['title', 'artist', 'album', 'genre', 'bpm', 'energy', 'mood', 'confidence'],
            },
          },
        });

        const text = response.text;
        if (!text) throw new Error('Empty response from AI engine');
        return JSON.parse(text);
      },
      'gemini-3.7-flash',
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
    console.error('AI identification error:', err);
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to identify track',
      },
      { status: 500 }
    );
  }
}
