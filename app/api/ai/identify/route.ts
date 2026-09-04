import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { queryAcoustId } from '@/lib/audio/chromaprint';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      audioSnippetBase64,
      multiPointSnippets,
      vocalOnsetSec,
      detectedBpm,
      fingerprint,
      acoustIdMatch,
      fileName,
      rawTitle,
      rawArtist,
      duration,
      keyConfig,
    }: {
      audioSnippetBase64?: string;
      multiPointSnippets?: Array<{
        label: string;
        timestampSec: number;
        base64Audio: string;
        energyRms: number;
      }>;
      vocalOnsetSec?: number;
      detectedBpm?: number;
      fingerprint?: string;
      acoustIdMatch?: { matched: boolean; title?: string; artist?: string; album?: string; score?: number };
      fileName?: string;
      rawTitle?: string;
      rawArtist?: string;
      duration?: number;
      keyConfig?: ApiKeyConfig;
    } = body;

    // 1. If we have a Chromaprint fingerprint and not already matched, query AcoustID database
    let resolvedAcoustId = acoustIdMatch;
    if ((!resolvedAcoustId || !resolvedAcoustId.matched) && fingerprint && duration) {
      try {
        resolvedAcoustId = await queryAcoustId(fingerprint, duration);
      } catch (err) {
        console.warn('Server AcoustID fallback lookup error:', err);
      }
    }

    const result = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
        // --- STAGE 1: Lyric & Vocal Acoustic Transcription Pipeline ---
        let transcribedLyrics = '';
        let acousticDescription = '';

        // Gather all audio slices
        const audioParts: any[] = [];
        if (multiPointSnippets && multiPointSnippets.length > 0) {
          for (const snip of multiPointSnippets) {
            if (snip.base64Audio) {
              audioParts.push({
                text: `[Audio Slice: ${snip.label} at ~${snip.timestampSec}s, RMS Energy: ${snip.energyRms}]`,
              });
              audioParts.push({
                inlineData: {
                  mimeType: 'audio/wav',
                  data: snip.base64Audio,
                },
              });
            }
          }
        } else if (audioSnippetBase64) {
          audioParts.push({
            inlineData: {
              mimeType: 'audio/wav',
              data: audioSnippetBase64,
            },
          });
        }

        if (audioParts.length > 0) {
          try {
            const transcriptionPrompt = `Listen to these audio slices carefully.
Task:
1. Transcribe any audible sung or spoken lyrics verbatim (even short phrases, chorus hooks, vocal chants, or words).
2. If there are no vocals, describe the musical genre, lead instruments, and mood.
3. Keep the transcription clean and factual.`;

            const stage1Response = await ai.models.generateContent({
              model: modelName,
              contents: {
                parts: [...audioParts, { text: transcriptionPrompt }],
              },
            });

            const transcriptionText = stage1Response.text || '';
            if (transcriptionText.length > 5) {
              transcribedLyrics = transcriptionText;
            }
          } catch (tErr) {
            console.warn('Stage 1 lyric transcription note:', tErr);
          }
        }

        // --- STAGE 2: Grounded Identification & Discography Search ---
        const cleanedFileName = (fileName || '')
          .replace(/^(yt_|y2mate\.com - |\[.*?\]|\d{1,3}[_.\s-]+)/i, '')
          .replace(/\.(mp3|wav|flac|m4a|aac|ogg)$/i, '')
          .replace(/[-_]/g, ' ')
          .trim();

        const prompt = `You are an elite Musicologist, Audio Fingerprinting Expert, and Discography Master.
Identify the exact song using the following multi-source acoustic and metadata clues:

--- CLUES ---
${resolvedAcoustId?.matched ? `[AcoustID Exact Database Match: Title="${resolvedAcoustId.title}", Artist="${resolvedAcoustId.artist}", Album="${resolvedAcoustId.album || ''}"]` : ''}
${transcribedLyrics ? `[Audible Lyrics / Vocal Transcripts from Audio]: "${transcribedLyrics}"` : ''}
- Cleaned Filename Clue: "${cleanedFileName}"
- Raw Title: "${rawTitle || ''}"
- Raw Artist: "${rawArtist || ''}"
- Track Duration: ${duration || 180} seconds
- Detected Vocal Onset: ~${vocalOnsetSec || 3.5}s
- Detected Rhythm: ~${detectedBpm || 120} BPM

--- TASK ---
1. Search Google using the lyrics transcript, AcoustID match, and filename clues to identify the authentic canonical Track Title, Primary Artist, Official Album, Release Year, and Primary Genre.
2. Provide BPM tempo, Energy score (0-100), Musical Key (e.g. "C# Minor", "G Major"), and Mood tags.
3. Provide synchronized .lrc formatted lyrics with [mm:ss.xx] timestamps matching the track pacing.
4. Provide a vibrant CSS linear gradient string representing the album artwork.
5. Provide a confidence score (0-100) and brief identification reasoning.

Return strictly a valid JSON object matching the schema:
{
  "title": "Song Title",
  "artist": "Artist Name",
  "album": "Album Name",
  "year": 2024,
  "genre": "Genre",
  "bpm": 124,
  "energy": 80,
  "musicalKey": "A Minor",
  "mood": ["Energetic", "Catchy"],
  "lrcLyrics": "[00:04.20] First line of lyrics...",
  "themeGradient": "linear-gradient(135deg, #f97316 0%, #e11d48 100%)",
  "confidence": 95,
  "reasoning": "Identified via lyric transcription match on Google Search and verified AcoustID discography."
}`;

        const stage2Response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });

        const text = stage2Response.text;
        const parsed = parseJsonFromAiResponse<any>(text);

        // Enhance with AcoustID verification if confidence was low
        if (resolvedAcoustId?.matched && (!parsed.title || parsed.confidence < 60)) {
          if (resolvedAcoustId.title) parsed.title = resolvedAcoustId.title;
          if (resolvedAcoustId.artist) parsed.artist = resolvedAcoustId.artist;
          if (resolvedAcoustId.album) parsed.album = resolvedAcoustId.album;
          parsed.confidence = Math.max(parsed.confidence || 0, 92);
        }

        return parsed;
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
