import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { Type } from '@google/genai';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      title,
      artist,
      album,
      duration,
      keyConfig,
    }: {
      title: string;
      artist: string;
      album?: string;
      duration?: number;
      keyConfig?: ApiKeyConfig;
    } = body;

    const result = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
        const totalSec = duration || 180;
        const prompt = `You are a synchronized lyrics generator and master karaoke transcriber.
Provide accurate synchronized LRC format lyrics for:
Song: "${title}"
Artist: "${artist}"
Album: "${album || 'Single'}"
Approximate Duration: ${totalSec} seconds.

Guidelines:
- Each line MUST begin with a standard timestamp tag: [mm:ss.xx] (e.g. [00:12.40] Lyrics text here)
- Timestamps must span from start [00:02.00] to the end of the song ~[0${Math.floor(totalSec / 60)}:${Math.floor(totalSec % 60).toString().padStart(2, '0')}.00]
- Provide full, immersive lyrics (verses, chorus, bridge, outro).
- Also provide romanized/translated English lyrics if the original language is Hindi/Spanish/Japanese/etc.`;

        const response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                lrcLyrics: {
                  type: Type.STRING,
                  description: 'The raw standard LRC format text with [mm:ss.xx] tags on every line',
                },
                plainLyrics: {
                  type: Type.STRING,
                  description: 'Clean readable lyrics without timestamp tags',
                },
                language: { type: Type.STRING },
                songStory: { type: Type.STRING },
              },
              required: ['lrcLyrics', 'plainLyrics'],
            },
          },
        });

        const text = response.text;
        if (!text) throw new Error('Empty response from AI lyrics engine');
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
