/*
 * Handle POST requests for `/api/ai/identify`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig, IdentificationPipelineMetrics } from '@/types/audio';
import { queryAcoustId, AcoustIdResult } from '@/lib/audio/chromaprint';
import {
  verifyTrackWithItunes,
  checkCrossSourceAgreement,
} from '@/lib/audio/catalogVerification';

export async function POST(req: NextRequest) {
  const startTime = Date.now();
  try {
    const body = await req.json();
    const {
      audioSnippetBase64,
      multiPointSnippets,
      vocalOnsetSec,
      detectedBpm,
      fingerprint,
      fingerprintHash,
      acoustIdMatch,
      fileName,
      rawTitle,
      rawArtist,
      duration,
      keyConfig,
      hpssMetrics,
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
      fingerprintHash?: string;
      acoustIdMatch?: AcoustIdResult;
      fileName?: string;
      rawTitle?: string;
      rawArtist?: string;
      duration?: number;
      keyConfig?: ApiKeyConfig;
      hpssMetrics?: { hprRatio: number; transientDensity: number };
    } = body;

    // STEP 1: Fast Cryptographic Chromaprint / AcoustID & MusicBrainz Query
    let resolvedAcoustId = acoustIdMatch;
    if ((!resolvedAcoustId || !resolvedAcoustId.matched) && fingerprint && duration) {
      try {
        resolvedAcoustId = await queryAcoustId(fingerprint, duration);
      } catch (err) {
        console.warn('Server AcoustID lookup note:', err);
      }
    }

    // STEP 2: Multi-Stage Hybrid AI Pipeline (Gemini 3.5 Flash Audio Extraction + Google Search Grounding)
    const result = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
        // --- STAGE 2A: Verbatim Lyric & Melodic Phrasing Extraction from Harmonic Audio ---
        let transcribedLyrics = '';

        const audioParts: any[] = [];
        if (multiPointSnippets && multiPointSnippets.length > 0) {
          for (const snip of multiPointSnippets) {
            if (snip.base64Audio) {
              audioParts.push({
                text: `[HPSS Harmonic Audio Slice: ${snip.label} at ~${snip.timestampSec}s, RMS: ${snip.energyRms}]`,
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
            const transcriptionPrompt = `Listen to these harmonic-separated audio slices carefully.
Task:
1. Transcribe any audible lyrics verbatim (chorus lines, verse phrases, repeated hooks, vocal ad-libs).
2. If language is non-English (e.g. Hindi, Spanish, Korean, Japanese, French), transcribe in original language or romanized phonetic script.
3. If no vocals are present, describe the key melody, lead instrument (e.g. acoustic guitar, piano, synth), and mood.`;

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
            console.warn('Stage 2A lyric transcription note:', tErr);
          }
        }

        // --- STAGE 2B: Grounded Identification & Discography Matching ---
        const cleanedFileName = (fileName || '')
          .replace(/^(yt_|y2mate\.com - |\[.*?\]|\d{1,3}[_.\s-]+)/i, '')
          .replace(/\.(mp3|wav|flac|m4a|aac|ogg)$/i, '')
          .replace(/[-_]/g, ' ')
          .trim();

        const prompt = `You are an elite World-Class Musicologist, Audio Fingerprinting Expert, and Discography Master.
Identify the exact song using the following multi-source acoustic and metadata clues:

--- ACOUSTIC & METADATA CLUES ---
${resolvedAcoustId?.matched ? `[AcoustID Exact Database Match]: Title="${resolvedAcoustId.title}", Artist="${resolvedAcoustId.artist}", Album="${resolvedAcoustId.album || ''}", MusicBrainzId="${resolvedAcoustId.musicBrainzId || ''}"` : ''}
${transcribedLyrics ? `[Audible Lyrics / Vocal Transcripts from Harmonic Audio]: "${transcribedLyrics}"` : ''}
- Cleaned Filename Clue: "${cleanedFileName}"
- Raw Title: "${rawTitle || ''}"
- Raw Artist: "${rawArtist || ''}"
- Track Duration: ${duration || 180} seconds
- Detected Vocal Onset: ~${vocalOnsetSec || 3.5}s
- Detected Rhythm: ~${detectedBpm || 120} BPM
- Harmonic-Percussive Ratio: ${hpssMetrics?.hprRatio || 1.0} (${(hpssMetrics?.hprRatio || 1.0) > 1.2 ? 'Melodic/Vocal dominant' : 'Rhythm/Beat dominant'})

--- TASK ---
1. Search Google using the lyrics transcript, AcoustID match, and filename clues to identify the authentic canonical Track Title, Primary Artist, Official Album, Release Year, and Primary Genre.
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

        // If AcoustID was matched, cross-verify candidate
        if (resolvedAcoustId?.matched) {
          if (!parsed.title || parsed.confidence < 70) {
            if (resolvedAcoustId.title) parsed.title = resolvedAcoustId.title;
            if (resolvedAcoustId.artist) parsed.artist = resolvedAcoustId.artist;
            if (resolvedAcoustId.album) parsed.album = resolvedAcoustId.album;
            if (resolvedAcoustId.year) parsed.year = resolvedAcoustId.year;
            if (resolvedAcoustId.genre) parsed.genre = resolvedAcoustId.genre;
            parsed.confidence = Math.max(parsed.confidence || 0, 94);
          }
        }

        return parsed;
      },
      'gemini-3.8-flash',
      'gemini-3.8-flash'
    );

    const identifiedData = result.data || {};

    // STEP 3: Verification Against Canonical Apple Music Store & Cross-Source Consensus (Finding 4 & 5)
    let verifiedSource = resolvedAcoustId?.matched ? 'AcoustID + MusicBrainz' : 'Gemini 3.8 Flash';
    let verifiedCoverArt: string | undefined;

    const candidateTitle = identifiedData.title || rawTitle || fileName;
    const candidateArtist = identifiedData.artist || rawArtist;

    let itunesMatch: any = null;
    if (candidateTitle) {
      try {
        // Finding 4: Standardize on rigorous ±3.0s window with closest-candidate fallback
        itunesMatch = await verifyTrackWithItunes(candidateTitle, candidateArtist, duration);

        if (itunesMatch && (itunesMatch.isExactDurationMatch || !duration)) {
          // Confirmed canonical match on iTunes
          verifiedSource = resolvedAcoustId?.matched
            ? 'AcoustID + Apple Music + MusicBrainz'
            : 'Apple Music CDN + Discogs Grounding';

          identifiedData.title = itunesMatch.title || identifiedData.title;
          identifiedData.artist = itunesMatch.artist || identifiedData.artist;
          if (itunesMatch.album) identifiedData.album = itunesMatch.album;
          if (itunesMatch.genre) identifiedData.genre = itunesMatch.genre;
          if (itunesMatch.year) identifiedData.year = itunesMatch.year;
          if (itunesMatch.coverArtUrl) {
            verifiedCoverArt = itunesMatch.coverArtUrl;
            identifiedData.coverArtUrl = verifiedCoverArt;
          }
          identifiedData.confidence = Math.min(99, Math.max(identifiedData.confidence || 85, 96));
        } else if (itunesMatch?.coverArtUrl && !identifiedData.coverArtUrl) {
          verifiedCoverArt = itunesMatch.coverArtUrl;
          identifiedData.coverArtUrl = verifiedCoverArt;
        }
      } catch (verErr) {
        console.warn('Metadata verification lookup note:', verErr);
      }
    }

    // Finding 5: Cross-Source Agreement Check across AcoustID, Gemini, and Apple Music
    const agreement = checkCrossSourceAgreement({
      originalArtist: rawArtist,
      originalTitle: rawTitle,
      geminiArtist: identifiedData.artist,
      geminiTitle: identifiedData.title,
      itunesArtist: itunesMatch?.artist,
      itunesTitle: itunesMatch?.title,
      acoustIdArtist: resolvedAcoustId?.artist,
      acoustIdTitle: resolvedAcoustId?.title,
      baseConfidence: identifiedData.confidence || 85,
    });

    identifiedData.confidence = agreement.finalConfidenceScore;
    if (agreement.agreementStatus === 'disputed') {
      verifiedSource = `${verifiedSource} (Disputed Match: ${agreement.disputeNotes[0] || 'conflicting artist records'})`;
      identifiedData.summary = `Notice: Multiple candidate matches found across audio catalogs. ${agreement.disputeNotes.join('; ')}. Please verify.`;
    }

    const latencyMs = Date.now() - startTime;
    const pipelineMetrics: IdentificationPipelineMetrics = {
      cachedHit: false,
      fingerprintHash: fingerprintHash,
      acoustIdMatched: Boolean(resolvedAcoustId?.matched),
      hpssApplied: true,
      hprRatio: hpssMetrics?.hprRatio,
      dspFiltered: true,
      verifiedBy: verifiedSource,
      confidence: identifiedData.confidence || 85,
      latencyMs,
    };

    return NextResponse.json({
      success: true,
      data: identifiedData,
      pipelineMetrics,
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
