import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';

interface TranscribeLyricsRequest {
  audioSnippetBase64?: string;
  audioMimeType?: string;
  vocalLanguageHint?: string;
  keyConfig?: ApiKeyConfig;
}

export async function POST(req: NextRequest) {
  try {
    const body: TranscribeLyricsRequest = await req.json();
    const { audioSnippetBase64, audioMimeType = 'audio/wav', vocalLanguageHint, keyConfig } = body;

    if (!audioSnippetBase64 || audioSnippetBase64.trim() === '') {
      return NextResponse.json(
        { success: false, error: 'Audio snippet is required for vocal transcription.' },
        { status: 400 }
      );
    }

    const cleanBase64 = audioSnippetBase64.replace(/^data:audio\/\w+;base64,/, '');

    const aiResult = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
        const audioPart = {
          inlineData: {
            mimeType: audioMimeType,
            data: cleanBase64,
          },
        };

        const prompt = `You are an expert Musicologist and Audio Transcriber specializing in identifying song lyrics from audio recordings.
Carefully listen to this audio snippet from a music track.

Tasks:
1. Transcribe the exact, verbatim lyrical words sung or spoken in this audio slice (especially hook, chorus, or opening verses).
2. If the song is in a non-English language (e.g. Hindi, Spanish, Korean, Japanese, Punjabi), provide both the native script and the romanized phonetic English script.
3. If the audio is purely instrumental (no sung or spoken words), set "isInstrumental": true and "lyrics": "".
4. Extract 1-3 prominent searchable lyric phrases.

Return ONLY a valid JSON object matching this schema (no markdown fences, no preface):
{
  "lyrics": "First line of lyrics transcribed\nSecond line of lyrics transcribed",
  "language": "English",
  "vocalConfidence": 95,
  "isInstrumental": false,
  "keyPhrases": ["phrase one", "phrase two"],
  "summary": "Clear vocals detected in chorus section"
}`;

        const response = await ai.models.generateContent({
          model: modelName,
          contents: {
            parts: [audioPart, { text: prompt }],
          },
        });

        return parseJsonFromAiResponse<{
          lyrics?: string;
          language?: string;
          vocalConfidence?: number;
          isInstrumental?: boolean;
          keyPhrases?: string[];
          summary?: string;
        }>(response.text);
      },
      'gemini-3.5-flash',
      'gemini-3.5-flash'
    );

    const parsedData = aiResult.data;

    return NextResponse.json({
      success: true,
      transcribedLyrics: parsedData.lyrics?.trim() || '',
      language: parsedData.language || 'Unknown',
      vocalConfidence: Math.min(100, Math.max(0, parsedData.vocalConfidence ?? 85)),
      isInstrumental: Boolean(parsedData.isInstrumental),
      keyPhrases: parsedData.keyPhrases || [],
      summary: parsedData.summary || 'Vocal transcription completed.',
      modelUsed: aiResult.modelUsed,
      keyLabel: aiResult.keyLabel,
    });
  } catch (error: any) {
    console.error('Transcribe lyrics API error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'Failed to transcribe lyrics from audio.',
      },
      { status: 500 }
    );
  }
}
