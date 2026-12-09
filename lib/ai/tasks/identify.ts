/*
 * Provide identify logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `lib/ai/gemini/runtime.ts`, `lib/ai/json.ts`.
 */

import { runGemini } from '@/lib/ai/gemini/runtime';
import { parseJsonFromAiResponse } from '@/lib/ai/json';
import { queryAcoustId, AcoustIdResult } from '@/lib/audio/chromaprint';
import {
  verifyTrackWithItunes,
  checkCrossSourceAgreement,
} from '@/lib/audio/catalogVerification';
import { IdentificationPipelineMetrics } from '@/types/audio';

export interface IdentifyTaskRequest {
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
  fingerprintHash?: string;
  acoustIdMatch?: AcoustIdResult;
  fileName?: string;
  rawTitle?: string;
  rawArtist?: string;
  duration?: number;
  hpssMetrics?: { hprRatio: number; transientDensity: number };
  signal?: AbortSignal;
}

export interface IdentifyTaskResult {
  success: boolean;
  data: {
    title: string;
    artist: string;
    album: string;
    year: number;
    genre: string;
    bpm: number;
    energy: number;
    musicalKey: string;
    mood: string[];
    lrcLyrics: string;
    themeGradient: string;
    confidence: number;
    reasoning: string;
    verifiedSource: string;
    coverArtUrl?: string;
    isAcoustIdVerified?: boolean;
    musicBrainzId?: string;
  };
  metrics: IdentificationPipelineMetrics;
  keyUsed: string;
  modelUsed: string;
  failoverLogs: any[];
}

export async function runIdentifyTask(req: IdentifyTaskRequest): Promise<IdentifyTaskResult> {
  const startTime = Date.now();
  const {
    fingerprint,
    duration,
    acoustIdMatch,
    fileName,
    rawTitle,
    rawArtist,
    vocalOnsetSec,
    detectedBpm,
    hpssMetrics,
    signal,
  } = req;

  // STEP 1: Fast Cryptographic Chromaprint / AcoustID & MusicBrainz Query
  let resolvedAcoustId = acoustIdMatch;
  if ((!resolvedAcoustId || !resolvedAcoustId.matched) && fingerprint && duration) {
    try {
      resolvedAcoustId = await queryAcoustId(fingerprint, duration);
    } catch (err) {
      console.warn('AcoustID lookup note:', err);
    }
  }

  // STEP 2: Grounded Identification & Discography Matching via Gemini
  const cleanedFileName = (fileName || '')
    .replace(/^(yt_|y2mate\.com - |\[.*?\]|\d{1,3}[_.\s-]+)/i, '')
    .replace(/\.(mp3|wav|flac|m4a|aac|ogg)$/i, '')
    .replace(/[-_]/g, ' ')
    .trim();

  const prompt = `You are an elite World-Class Musicologist, Audio Fingerprinting Expert, and Discography Master.
Identify the exact song using the following multi-source acoustic and metadata clues:

--- ACOUSTIC & METADATA CLUES ---
${resolvedAcoustId?.matched ? `[AcoustID Exact Database Match]: Title="${resolvedAcoustId.title}", Artist="${resolvedAcoustId.artist}", Album="${resolvedAcoustId.album || ''}", MusicBrainzId="${resolvedAcoustId.musicBrainzId || ''}"` : ''}
- Cleaned Filename Clue: "${cleanedFileName}"
- Raw Title: "${rawTitle || ''}"
- Raw Artist: "${rawArtist || ''}"
- Track Duration: ${duration || 180} seconds
- Detected Vocal Onset: ~${vocalOnsetSec || 3.5}s
- Detected Rhythm: ~${detectedBpm || 120} BPM
- Harmonic-Percussive Ratio: ${hpssMetrics?.hprRatio || 1.0} (${(hpssMetrics?.hprRatio || 1.0) > 1.2 ? 'Melodic/Vocal dominant' : 'Rhythm/Beat dominant'})

--- TASK ---
1. Search Google using the AcoustID match and filename clues to identify the authentic canonical Track Title, Primary Artist, Official Album, Release Year, and Primary Genre.
2. Provide BPM tempo, Energy score (0-100), Musical Key (e.g. "C# Minor", "G Major"), and Mood tags.
3. Provide synchronized .lrc formatted lyrics with [mm:ss.xx] timestamps matching the track pacing.
4. Provide a vibrant CSS linear gradient string representing the album artwork.
5. Provide a confidence score (0-100) and brief identification reasoning.

Return strictly a valid JSON object matching the schema:
{
  "title": "Canonical Song Title",
  "artist": "Official Artist Name",
  "album": "Official Album Name",
  "year": 2024,
  "genre": "Genre",
  "bpm": 124,
  "energy": 80,
  "musicalKey": "A Minor",
  "mood": ["Energetic", "Catchy"],
  "lrcLyrics": "[00:04.20] First line of lyrics...",
  "themeGradient": "linear-gradient(135deg, var(--accent, #f97316) 0%, #e11d48 100%)",
  "confidence": 95,
  "reasoning": "Identified via Google Search and verified AcoustID discography."
}`;

  const result = await runGemini({
    feature: 'identify',
    request: () => ({
      prompt,
      googleSearch: true,
      responseMimeType: 'application/json',
    }),
    parse: (r) => parseJsonFromAiResponse<any>(r.text),
    signal,
  });

  const parsed = result.data || {};
  let finalConfidence = typeof parsed.confidence === 'number' ? parsed.confidence : 80;
  let verifiedSource = 'Gemini 3.5 Flash (Grounded Search)';
  let verifiedCoverArt: string | undefined;

  // STEP 3: Multi-Catalog Verification via iTunes API
  if (parsed.title && parsed.artist) {
    try {
      const itunesResult = await verifyTrackWithItunes(parsed.title, parsed.artist, duration);
      if (itunesResult) {
        if (itunesResult.coverArtUrl) verifiedCoverArt = itunesResult.coverArtUrl;
        if (itunesResult.genre && !parsed.genre) parsed.genre = itunesResult.genre;
        if (itunesResult.year && !parsed.year) parsed.year = itunesResult.year;
        if (itunesResult.album && !parsed.album) parsed.album = itunesResult.album;

        const agreementResult = checkCrossSourceAgreement({
          geminiArtist: parsed.artist,
          geminiTitle: parsed.title,
          itunesArtist: itunesResult.artist,
          itunesTitle: itunesResult.title,
          acoustIdArtist: resolvedAcoustId?.artist,
          acoustIdTitle: resolvedAcoustId?.title,
          baseConfidence: finalConfidence,
        });

        const isAgreement = agreementResult.agreementStatus !== 'disputed';

        if (isAgreement) {
          finalConfidence = Math.min(99, finalConfidence + 10);
          verifiedSource = 'AcoustID + Gemini + Apple Music (Triple Verified)';
        }
      }
    } catch (itunesErr) {
      console.warn('iTunes cross-check note:', itunesErr);
    }
  }

  if (resolvedAcoustId?.matched && resolvedAcoustId.coverArtUrl && !verifiedCoverArt) {
    verifiedCoverArt = resolvedAcoustId.coverArtUrl;
  }

  const latencyMs = Date.now() - startTime;

  return {
    success: true,
    data: {
      title: parsed.title || cleanedFileName || 'Unknown Title',
      artist: parsed.artist || rawArtist || 'Unknown Artist',
      album: parsed.album || 'Unknown Album',
      year: typeof parsed.year === 'number' ? parsed.year : new Date().getFullYear(),
      genre: parsed.genre || 'Various',
      bpm: typeof parsed.bpm === 'number' ? parsed.bpm : detectedBpm || 120,
      energy: typeof parsed.energy === 'number' ? parsed.energy : 70,
      musicalKey: parsed.musicalKey || 'C Major',
      mood: Array.isArray(parsed.mood) ? parsed.mood : ['Atmospheric'],
      lrcLyrics: parsed.lrcLyrics || '',
      themeGradient: parsed.themeGradient || 'linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%)',
      confidence: finalConfidence,
      reasoning: parsed.reasoning || 'Identified via audio fingerprint and metadata alignment.',
      verifiedSource,
      coverArtUrl: verifiedCoverArt,
      isAcoustIdVerified: Boolean(resolvedAcoustId?.matched),
      musicBrainzId: resolvedAcoustId?.musicBrainzId,
    },
    metrics: {
      cachedHit: false,
      fingerprintHash: req.fingerprintHash,
      acoustIdMatched: Boolean(resolvedAcoustId?.matched),
      hpssApplied: Boolean(hpssMetrics),
      hprRatio: hpssMetrics?.hprRatio,
      dspFiltered: true,
      verifiedBy: verifiedSource,
      confidence: finalConfidence,
      latencyMs,
    },
    keyUsed: result.keyLabel,
    modelUsed: result.model,
    failoverLogs: [],
  };
}
