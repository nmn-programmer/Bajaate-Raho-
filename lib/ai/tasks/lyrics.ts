/*
 * Provide lyrics logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `lib/ai/gemini/runtime.ts`, `lib/ai/json.ts`.
 */

import { runGemini } from '@/lib/ai/gemini/runtime';
import { parseJsonFromAiResponse } from '@/lib/ai/json';
import { cleanTrackMetadata } from '@/lib/audio/metadataSanitizer';
import {
  searchLrclibWithArtistVerification,
  computeAlgorithmicLrcTimestamps,
} from '@/lib/audio/lyricsService';

export interface LyricsTaskRequest {
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  vocalOnsetSec?: number;
  detectedBpm?: number;
  signal?: AbortSignal;
}

export interface LyricsTaskResult {
  success: boolean;
  data: {
    lrcLyrics: string;
    plainLyrics: string;
    songStory: string;
    source: string;
    isEstimatedSync: boolean;
  };
  keyUsed: string;
  modelUsed: string;
  failoverLogs: any[];
}

export async function runLyricsTask(req: LyricsTaskRequest): Promise<LyricsTaskResult> {
  const { title, artist, album, duration, vocalOnsetSec, detectedBpm, signal } = req;

  const sanitized = cleanTrackMetadata(title, artist, album);
  const cleanTitle = sanitized.cleanTitle || title;
  const cleanArtist = sanitized.cleanArtist || artist;
  const totalSec = duration && duration > 0 ? duration : 180;
  const onsetSec = typeof vocalOnsetSec === 'number' && vocalOnsetSec > 0 ? vocalOnsetSec : 3.5;
  const onsetMinutes = Math.floor(onsetSec / 60).toString().padStart(2, '0');
  const onsetRemainderSec = (onsetSec % 60).toFixed(2).padStart(5, '0');
  const onsetFormatted = `${onsetMinutes}:${onsetRemainderSec}`;

  // STEP 1: Direct LRCLIB Query first with Artist Verification
  try {
    const { lrclibData, source: lrclibSource } = await searchLrclibWithArtistVerification(
      cleanArtist,
      cleanTitle,
      totalSec
    );

    if (lrclibData?.syncedLyrics) {
      return {
        success: true,
        data: {
          lrcLyrics: lrclibData.syncedLyrics,
          plainLyrics:
            lrclibData.plainLyrics ||
            lrclibData.syncedLyrics.replace(/\[\d{2}:\d{2}(?:\.\d{2,3})?\]/g, '').trim(),
          songStory: 'Verified synchronized lyrics retrieved directly from LRCLIB community database.',
          source: lrclibSource,
          isEstimatedSync: false,
        },
        keyUsed: 'LRCLIB Direct',
        modelUsed: 'lrclib-direct',
        failoverLogs: [],
      };
    }

    if (lrclibData?.plainLyrics) {
      const computed = computeAlgorithmicLrcTimestamps(lrclibData.plainLyrics, totalSec, onsetSec);
      return {
        success: true,
        data: {
          lrcLyrics: computed.lrcLyrics,
          plainLyrics: lrclibData.plainLyrics,
          songStory: `Authentic lyrics retrieved from LRCLIB. Line timing algorithmically paced across ${totalSec}s from vocal onset [${onsetFormatted}].`,
          source: `${lrclibSource} (Algorithmic Pacing)`,
          isEstimatedSync: true,
        },
        keyUsed: 'LRCLIB Heuristic Pacing',
        modelUsed: 'dsp-algorithmic-pacing',
        failoverLogs: [],
      };
    }
  } catch (lrclibErr) {
    console.warn('LRCLIB lookup note in runLyricsTask:', lrclibErr);
  }

  // STEP 2: Grounded Gemini Search with Google Search Grounding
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
  "plainLyrics": "First line of lyrics\\nSecond line of lyrics\\nThird line...",
  "songStory": "Musical background and story of the song"
}`;

  const result = await runGemini({
    feature: 'lyrics',
    request: () => ({
      prompt,
      googleSearch: true,
      responseMimeType: 'application/json',
    }),
    parse: (r) => parseJsonFromAiResponse<{ plainLyrics: string; songStory?: string }>(r.text),
    signal,
  });

  const aiData = result.data || { plainLyrics: '', songStory: '' };
  const plainLyrics = aiData.plainLyrics || '';
  const computedSync = computeAlgorithmicLrcTimestamps(plainLyrics, totalSec, onsetSec);

  return {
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
    keyUsed: result.keyLabel,
    modelUsed: result.model,
    failoverLogs: [],
  };
}
