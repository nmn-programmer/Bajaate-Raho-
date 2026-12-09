/*
 * Handle POST requests for `/api/ai/lyrics`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { cleanTrackMetadata } from '@/lib/audio/metadataSanitizer';
import {
  searchLrclibWithArtistVerification,
  computeAlgorithmicLrcTimestamps,
} from '@/lib/audio/lyricsService';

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
    const totalSec = duration && duration > 0 ? duration : 180;
    const onsetSec = typeof vocalOnsetSec === 'number' && vocalOnsetSec > 0 ? vocalOnsetSec : 3.5;
    const onsetMinutes = Math.floor(onsetSec / 60).toString().padStart(2, '0');
    const onsetRemainderSec = (onsetSec % 60).toFixed(2).padStart(5, '0');
    const onsetFormatted = `${onsetMinutes}:${onsetRemainderSec}`;

    // STEP 1: LRCLIB First Pipeline with strict Artist-Verification (Finding 2 & 3)
    try {
      const { lrclibData, source: lrclibSource } = await searchLrclibWithArtistVerification(
        cleanArtist,
        cleanTitle,
        totalSec
      );

      if (lrclibData?.syncedLyrics) {
        return NextResponse.json({
          success: true,
          data: {
            lrcLyrics: lrclibData.syncedLyrics,
            plainLyrics:
              lrclibData.plainLyrics ||
              lrclibData.syncedLyrics.replace(/\[\d{2}:\d{2}(?:\.\d{2,3})?\]/g, '').trim(),
            songStory: `Verified synchronized lyrics retrieved directly from LRCLIB community database.`,
            source: lrclibSource,
            isEstimatedSync: false,
          },
          keyUsed: 'LRCLIB Direct',
          keyLabel: 'LRCLIB Database',
          modelUsed: 'lrclib-direct',
          failoverLogs: [],
          distributionStrategy: 'community_database',
          activeKeysCount: 1,
        });
      }

      // If LRCLIB had authentic plain lyrics but no synced LRC, compute honest algorithmic pacing
      if (lrclibData?.plainLyrics) {
        const computed = computeAlgorithmicLrcTimestamps(lrclibData.plainLyrics, totalSec, onsetSec);
        return NextResponse.json({
          success: true,
          data: {
            lrcLyrics: computed.lrcLyrics,
            plainLyrics: lrclibData.plainLyrics,
            songStory: `Authentic lyrics retrieved from LRCLIB. Line timing algorithmically paced across ${totalSec}s from vocal onset [${onsetFormatted}].`,
            source: `${lrclibSource} (Algorithmic Pacing)`,
            isEstimatedSync: true,
          },
          keyUsed: 'LRCLIB Heuristic Pacing',
          keyLabel: 'LRCLIB + DSP Anchor',
          modelUsed: 'dsp-algorithmic-pacing',
          failoverLogs: [],
          distributionStrategy: 'community_database',
          activeKeysCount: 1,
        });
      }
    } catch (lrclibErr) {
      console.warn('LRCLIB lookup warning in /api/ai/lyrics:', lrclibErr);
    }

    // STEP 2: Grounded Search via Gemini for authentic plain lyrics + Algorithmic Pacing
    // (We do NOT ask the model to fabricate [mm:ss.xx] timestamps)
    const result = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
        const prompt = `You are an elite Musicologist, Audio Tagging, and Lyrics Archivist.
Search Google for the authentic, verified lyrics and background story for:
Song Title: "${cleanTitle}"
Artist: "${cleanArtist}"
Album: "${album || 'Single'}"
Total Duration: ${totalSec} seconds
Detected First Vocal Onset: ~[${onsetFormatted}]
${detectedBpm ? `Detected Tempo: ~${detectedBpm} BPM` : ''}

Strict Instructions:
1. Search and retrieve the authentic, verified plain lyrics for this track via Genius, Musixmatch, Spotify, or official song releases. Do NOT invent or guess lyrics.
2. If the song is in Hindi, Japanese, Korean, Spanish, French, etc., provide the native script alongside romanized transliteration.
3. Provide a brief songStory explaining the background, composers, or musical origins.

Return ONLY a valid JSON object matching this schema:
{
  "plainLyrics": "First line of lyrics\nSecond line of lyrics\nThird line...",
  "songStory": "Musical background and story of the song"
}`;

        const response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });

        const text = response.text;
        return parseJsonFromAiResponse<{ plainLyrics: string; songStory?: string }>(text);
      },
      'gemini-3.8-flash',
      'gemini-3.8-flash'
    );

    const aiData = result.data || { plainLyrics: '', songStory: '' };
    const plainLyrics = aiData.plainLyrics || '';

    // Compute honest, mathematically consistent timestamps instead of model hallucinations
    const computedSync = computeAlgorithmicLrcTimestamps(plainLyrics, totalSec, onsetSec);

    return NextResponse.json({
      success: true,
      data: {
        lrcLyrics: computedSync.lrcLyrics,
        plainLyrics,
        songStory:
          aiData.songStory ||
          `Lyrics grounded via Google Search. Line pacing algorithmically mapped across ${totalSec}s.`,
        source: 'Gemini Search Grounding (Algorithmic Pacing)',
        isEstimatedSync: true,
      },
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
