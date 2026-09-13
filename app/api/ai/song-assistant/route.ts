import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { cleanTrackMetadata } from '@/lib/audio/metadataSanitizer';
import { AcoustIdResult } from '@/lib/audio/chromaprint';
import {
  verifyTrackWithItunes,
  verifyTrackWithDeezer,
  checkCrossSourceAgreement,
} from '@/lib/audio/catalogVerification';
import {
  searchLrclibWithArtistVerification,
  computeAlgorithmicLrcTimestamps,
} from '@/lib/audio/lyricsService';

interface SongAssistantRequest {
  trackId: string;
  currentTitle: string;
  currentArtist: string;
  currentAlbum?: string;
  youtubeId?: string;
  currentCoverArt?: string;
  sourceUrl?: string;
  identificationMode?: 'auto' | 'lyric-first' | 'instrumental';
  options: {
    extractMetadata: boolean;
    extractArtwork: boolean;
    extractLyrics: boolean;
    extractAcoustics: boolean;
  };
  userInputLyrics?: string;
  audioSnippetBase64?: string;
  multiPointSnippets?: Array<{
    label: string;
    timestampSec: number;
    base64Audio: string;
    energyRms: number;
  }>;
  hpssMetrics?: { hprRatio: number; transientDensity: number };
  fingerprint?: string;
  acoustIdMatch?: AcoustIdResult;
  duration?: number;
  keyConfig?: ApiKeyConfig;
}

interface ItunesSongResult {
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  trackTimeMillis?: number;
}

interface DeezerTrackResult {
  title?: string;
  artist?: { name?: string; picture_xl?: string };
  album?: { title?: string; cover_xl?: string; cover_big?: string; cover_medium?: string };
  bpm?: number;
  duration?: number;
}

interface LrclibResponse {
  id?: number;
  name?: string;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  plainLyrics?: string;
  syncedLyrics?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body: SongAssistantRequest = await req.json();
    const {
      trackId,
      currentTitle,
      currentArtist,
      currentAlbum,
      options,
      userInputLyrics,
      audioSnippetBase64,
      multiPointSnippets,
      hpssMetrics,
      fingerprint,
      acoustIdMatch,
      duration,
      keyConfig,
    } = body;

    if (!trackId || (!currentTitle && !userInputLyrics && !audioSnippetBase64 && !multiPointSnippets?.length)) {
      return NextResponse.json(
        { success: false, error: 'Missing required track identifiers or search query.' },
        { status: 400 }
      );
    }

    const identificationMode = body.identificationMode || 'auto';

    // 1. Sanitize track metadata to remove YouTube video junk, track numbers, and file extensions
    const sanitized = cleanTrackMetadata(currentTitle, currentArtist, currentAlbum);
    let targetTitle = sanitized.cleanTitle;
    let targetArtist = sanitized.cleanArtist;
    let resolvedAlbum = sanitized.cleanAlbum;
    let resolvedYear: number | undefined;
    let resolvedGenre: string | undefined;
    let resolvedBpm: number | undefined;
    let resolvedMusicalKey: string | undefined;
    let resolvedEnergy: number | undefined;
    let confidenceScore = 85;
    const sourcesList: string[] = [];

    // If AcoustID already resolved an exact match, prefill
    if (acoustIdMatch?.matched) {
      if (acoustIdMatch.title) targetTitle = acoustIdMatch.title;
      if (acoustIdMatch.artist) targetArtist = acoustIdMatch.artist;
      if (acoustIdMatch.album) resolvedAlbum = acoustIdMatch.album;
      if (acoustIdMatch.year) resolvedYear = acoustIdMatch.year;
      if (acoustIdMatch.genre) resolvedGenre = acoustIdMatch.genre;
      sourcesList.push('AcoustID & MusicBrainz Fingerprint Match');
    }

    const needsAiMetadataResolution =
      options.extractMetadata ||
      options.extractAcoustics ||
      Boolean(userInputLyrics?.trim()) ||
      Boolean(audioSnippetBase64) ||
      Boolean(multiPointSnippets?.length) ||
      identificationMode !== 'auto';

    let aiFailoverResult: any = null;

    // STEP 1: If metadata, acoustics, lyric hints, or audio snippet provided -> Run Gemini with Google Search Grounding
    if (needsAiMetadataResolution) {
      try {
        aiFailoverResult = await executeWithFailover(
          keyConfig,
          async (ai, modelName) => {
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
            } else if (audioSnippetBase64 && audioSnippetBase64 !== 'active_playback_context') {
              audioParts.push({
                inlineData: {
                  mimeType: 'audio/wav',
                  data: audioSnippetBase64,
                },
              });
            }

            let modeGuidance = '';
            if (identificationMode === 'lyric-first') {
              modeGuidance = `
SPECIAL MODE: LYRIC-FIRST SEARCH (STRICT)
- Listen closely to the audio slices or use the user lyric hints ("${userInputLyrics || ''}") to extract the EXACT verbatim opening lines of lyrics.
- Perform a strict Google/YouTube search with the opening lyrics enclosed in quotes: e.g. "opening line of lyrics" official audio OR topic.
- Match the exact song, YouTube official video ID, and verify the canonical track details.`;
            } else if (identificationMode === 'instrumental') {
              modeGuidance = `
SPECIAL MODE: INSTRUMENTAL & ACOUSTIC IDENTIFICATION
- The user specified this is an INSTRUMENTAL / OST / Ambient track (no singing vocals).
- Focus on acoustic timbre, lead instruments (e.g. Piano, Violin, Synthesizer, Sitar), Soundtrack/Film Score composer, and Chromaprint fingerprint.
- Explicitly return "isInstrumental": true.`;
            }

            const prompt = `You are a World-Class Audio Archivist, Musicologist, and Canonical Discography Matcher for the "Smart Identifier" audio system.
Identify and verify the official canonical music metadata, authentic release details, and acoustic attributes for this track:

Cleaned Search Title: "${targetTitle || 'Unknown'}"
Cleaned Artist: "${targetArtist || 'Unknown'}"
Album Hint: "${resolvedAlbum || 'Unknown'}"
Raw Original Title: "${currentTitle}"
Identification Mode: ${identificationMode.toUpperCase()}
${acoustIdMatch?.matched ? `[Exact AcoustID Database Match: "${acoustIdMatch.title}" by "${acoustIdMatch.artist}"]` : ''}
${userInputLyrics ? `User Remembered Lyrics / Phonetic Clues: "${userInputLyrics.trim()}"` : ''}
${hpssMetrics ? `Acoustic Harmonic-Percussive Ratio: ${hpssMetrics.hprRatio}` : ''}
${duration ? `Track Duration: ${Math.round(duration)} seconds` : ''}
${modeGuidance}

Instructions:
1. Search Google for official discography (YouTube, Spotify, Apple Music, Genius, MusicBrainz, Discogs) to resolve:
   - Canonical Track Title (clean, official)
   - Official Primary Artist(s)
   - Official Album / EP name
   - Release Year (4-digit integer)
   - Primary Genre (e.g. "Synth-Pop", "R&B", "Rock", "Bollywood", "Classical", "Film Score")
   - Estimated BPM (e.g. 124)
   - Musical Key Signature (e.g. "C# Minor", "F Major", "A Minor")
   - Energy Level (0 to 100)
   - YouTube Video ID if matched (11 characters)
   - Canonical Album Art image URL (high resolution if available from public CDN)
   - Confidence Score (0 to 100 integer)
   - Brief 1-sentence verification summary.

2. Return ONLY a valid JSON object with the following format (no markdown fences, no preface):
{
  "title": "Canonical Title",
  "artist": "Canonical Artist",
  "album": "Official Album Name",
  "year": 2021,
  "genre": "Synth-Pop",
  "bpm": 128,
  "musicalKey": "C# Minor",
  "energy": 84,
  "youtubeVideoId": "11_CHAR_ID",
  "coverArtUrl": "https://...",
  "confidenceScore": 96,
  "summary": "Verified official 2021 release via YouTube & Discogs."
}`;

            const response = await ai.models.generateContent({
              model: modelName,
              contents: audioParts.length > 0 ? { parts: [...audioParts, { text: prompt }] } : prompt,
              config: {
                tools: [{ googleSearch: {} }],
              },
            });

            return parseJsonFromAiResponse<any>(response.text);
          },
          'gemini-3.5-flash',
          'gemini-3.1-flash-lite'
        );

        if (aiFailoverResult?.data) {
          const aiData = aiFailoverResult.data;
          if (aiData.title) targetTitle = aiData.title;
          if (aiData.artist) targetArtist = aiData.artist;
          if (aiData.album) resolvedAlbum = aiData.album;
          if (typeof aiData.year === 'number') resolvedYear = aiData.year;
          if (aiData.genre) resolvedGenre = aiData.genre;
          if (typeof aiData.bpm === 'number') resolvedBpm = Math.round(aiData.bpm);
          if (aiData.musicalKey) resolvedMusicalKey = aiData.musicalKey;
          if (typeof aiData.energy === 'number') resolvedEnergy = Math.min(100, Math.max(0, Math.round(aiData.energy)));
          if (typeof aiData.confidenceScore === 'number') {
            confidenceScore = Math.min(99, Math.max(45, Math.round(aiData.confidenceScore)));
          }
          // Finding 11: Dynamic provenance label from actual modelUsed
          const usedModel = (aiFailoverResult.modelUsed || 'gemini-3.5-flash')
            .replace('gemini-', 'Gemini ')
            .replace(/-flash/g, ' Flash')
            .replace(/-pro/g, ' Pro')
            .replace(/-lite/g, ' Lite');
          sourcesList.push(`${usedModel} (Search Grounding)`);
        }
      } catch (err: any) {
        console.warn('Gemini metadata resolution warning:', err?.message || err);
      }
    }

    // STEP 2: Studio Artwork & Song Thumbnail Extraction (Apple Music 1400x1400 + Deezer 1000x1000 + YouTube HD + AI Verified)
    let artworkResult: {
      url: string;
      previewUrl: string;
      source: string;
      dimensions: string;
      alternatives?: Array<{
        url: string;
        previewUrl?: string;
        source: string;
        dimensions: string;
        label: string;
      }>;
    } | null = null;

    // Track verification matches for cross-source consensus check (Finding 5)
    let itunesMatch: any = null;
    let deezerMatch: any = null;

    if (options.extractArtwork) {
      const alternativesList: Array<{
        url: string;
        previewUrl?: string;
        source: string;
        dimensions: string;
        label: string;
      }> = [];

      // 2A: Query Apple Music / iTunes CDN for 1400x1400 Studio Master Cover Art using unified verification (Finding 4)
      try {
        itunesMatch = await verifyTrackWithItunes(targetTitle, targetArtist, duration);
        if (itunesMatch && itunesMatch.coverArtUrl) {
          artworkResult = {
            url: itunesMatch.coverArtUrl,
            previewUrl: itunesMatch.coverArtUrl.replace('/1400x1400bb.', '/400x400bb.'),
            source: 'Apple Music / iTunes CDN',
            dimensions: '1400×1400',
          };
          sourcesList.push('Apple Music');

          alternativesList.push({
            url: itunesMatch.coverArtUrl,
            previewUrl: itunesMatch.coverArtUrl.replace('/1400x1400bb.', '/400x400bb.'),
            source: 'Apple Music',
            dimensions: '1400×1400',
            label: 'Apple Music Studio Master (1400×1400)',
          });

          if (!resolvedAlbum && itunesMatch.album) resolvedAlbum = itunesMatch.album;
          if (!resolvedYear && itunesMatch.year) resolvedYear = itunesMatch.year;
          if (!resolvedGenre && itunesMatch.genre) resolvedGenre = itunesMatch.genre;
        }
      } catch (err: any) {
        console.warn('iTunes verification warning:', err?.message || err);
      }

      // 2B: Query Deezer Public API for 1000x1000 Album Art & Discography using unified verification (Finding 4)
      try {
        deezerMatch = await verifyTrackWithDeezer(targetTitle, targetArtist, duration);
        if (deezerMatch && deezerMatch.coverArtUrl) {
          alternativesList.push({
            url: deezerMatch.coverArtUrl,
            previewUrl: deezerMatch.coverArtUrl,
            source: 'Deezer High-Res CDN',
            dimensions: '1000×1000',
            label: 'Deezer Master Album Cover (1000×1000)',
          });
          sourcesList.push('Deezer CDN');

          if (!artworkResult) {
            artworkResult = {
              url: deezerMatch.coverArtUrl,
              previewUrl: deezerMatch.coverArtUrl,
              source: 'Deezer Master Cover',
              dimensions: '1000×1000',
            };
          }

          if (!resolvedAlbum && deezerMatch.album) resolvedAlbum = deezerMatch.album;
          if (!resolvedBpm && deezerMatch.bpm) resolvedBpm = deezerMatch.bpm;
        }
      } catch (deezerErr: any) {
        console.warn('Deezer verification warning:', deezerErr?.message || deezerErr);
      }

      // 2C: AI-verified cover art from Google Search Grounding if found
      if (aiFailoverResult?.data?.coverArtUrl && typeof aiFailoverResult.data.coverArtUrl === 'string' && aiFailoverResult.data.coverArtUrl.startsWith('http')) {
        alternativesList.push({
          url: aiFailoverResult.data.coverArtUrl,
          previewUrl: aiFailoverResult.data.coverArtUrl,
          source: 'Gemini AI Verified Artwork',
          dimensions: 'High-Res',
          label: 'AI-Verified Canonical Cover Art',
        });
        if (!artworkResult) {
          artworkResult = {
            url: aiFailoverResult.data.coverArtUrl,
            previewUrl: aiFailoverResult.data.coverArtUrl,
            source: 'Gemini AI Verified Artwork',
            dimensions: 'High-Res',
          };
        }
      }

      // 2D: Extract YouTube Video Frame Thumbnail if youtubeId / trackId / sourceUrl / coverArt present
      let ytId: string | undefined = body.youtubeId;
      if (!ytId && trackId?.startsWith('yt_')) {
        ytId = trackId.replace('yt_', '');
      }
      if (!ytId && body.sourceUrl) {
        const match = body.sourceUrl.match(/(?:v=|\/vi\/|youtu\.be\/|embed\/)([^&?#/]+)/);
        if (match?.[1]) ytId = match[1];
      }
      if (!ytId && body.currentCoverArt) {
        const match = body.currentCoverArt.match(/(?:ytimg\.com\/vi\/|youtube\.com\/vi\/)([^&?#/]+)/);
        if (match?.[1]) ytId = match[1];
      }

      if (ytId) {
        const ytMaxRes = `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`;
        const ytHq = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;

        alternativesList.push({
          url: ytMaxRes,
          previewUrl: ytHq,
          source: 'YouTube HD MaxRes CDN',
          dimensions: '1280×720',
          label: 'YouTube HD Video Thumbnail (1280×720)',
        });

        alternativesList.push({
          url: ytHq,
          previewUrl: ytHq,
          source: 'YouTube Standard CDN',
          dimensions: '480×360',
          label: 'YouTube Standard Thumbnail (480×360)',
        });

        // If no studio artwork found, default to YouTube MaxRes
        if (!artworkResult) {
          artworkResult = {
            url: ytMaxRes,
            previewUrl: ytHq,
            source: 'YouTube HD Video Thumbnail',
            dimensions: '1280×720',
          };
          sourcesList.push('YouTube HD');
        }
      }

      // 2E: Include current track artwork if present
      if (body.currentCoverArt && body.currentCoverArt.trim() && !body.currentCoverArt.includes('picsum.photos')) {
        alternativesList.push({
          url: body.currentCoverArt,
          previewUrl: body.currentCoverArt,
          source: 'Current Track Thumbnail',
          dimensions: 'Original',
          label: 'Current Track Cover Art',
        });
      }

      // 2F: Fallback if no artwork or thumbnail found yet
      if (!artworkResult) {
        if (body.currentCoverArt && body.currentCoverArt.trim()) {
          artworkResult = {
            url: body.currentCoverArt,
            previewUrl: body.currentCoverArt,
            source: 'Current Track Thumbnail',
            dimensions: 'Original',
          };
        } else {
          const fallbackUrl = `https://picsum.photos/seed/${encodeURIComponent(targetTitle || 'music')}/800/800`;
          artworkResult = {
            url: fallbackUrl,
            previewUrl: fallbackUrl,
            source: 'Generated Visual Thumbnail',
            dimensions: '800×800',
          };
        }
      }

      if (artworkResult && alternativesList.length > 0) {
        artworkResult.alternatives = alternativesList;
      }
    }

    // STEP 3: Synchronized Lyrics via YouTube Closed Captions, LRCLIB & Algorithmic Sync
    let lyricsResult: {
      syncedLyrics?: string;
      plainLyrics?: string;
      source: string;
      isEstimatedSync?: boolean;
    } | null = null;

    if (options.extractLyrics) {
      // 3A. Check YouTube Closed Captions (timedtext) if YouTube Video ID is available
      let candidateYtId = body.youtubeId || aiFailoverResult?.data?.youtubeVideoId;
      if (!candidateYtId && trackId?.startsWith('yt_')) {
        candidateYtId = trackId.replace('yt_', '');
      }

      if (candidateYtId) {
        try {
          const reqUrl = new URL(req.url);
          const transcriptUrl = `${reqUrl.origin}/api/youtube/transcript?v=${candidateYtId}`;
          const transcriptRes = await fetch(transcriptUrl, {
            signal: AbortSignal.timeout(4000),
          });

          if (transcriptRes.ok) {
            const transcriptData = await transcriptRes.json();
            if (transcriptData.success && transcriptData.hasCaptions && transcriptData.lrcLyrics) {
              lyricsResult = {
                syncedLyrics: transcriptData.lrcLyrics,
                plainLyrics: transcriptData.plainLyrics,
                source: transcriptData.source || 'YouTube Official Closed Captions',
                isEstimatedSync: false,
              };
              sourcesList.push('YouTube Official Closed Captions');
              confidenceScore = Math.max(confidenceScore, 98);
            }
          }
        } catch (ytCcErr: any) {
          console.warn('YouTube transcript fetch note:', ytCcErr?.message || ytCcErr);
        }
      }

      // 3B. Fallback to LRCLIB with strict artist verification
      if (!lyricsResult || !lyricsResult.syncedLyrics) {
        try {
          const { lrclibData, source: lrclibSource } = await searchLrclibWithArtistVerification(
            targetArtist,
            targetTitle,
            duration
          );

          if (lrclibData?.syncedLyrics) {
            lyricsResult = {
              syncedLyrics: lrclibData.syncedLyrics,
              plainLyrics:
                lrclibData.plainLyrics ||
                lrclibData.syncedLyrics.replace(/\[\d{2}:\d{2}(?:\.\d{2,3})?\]/g, '').trim(),
              source: lrclibSource,
              isEstimatedSync: false,
            };
            sourcesList.push('LRCLIB Synced Lyrics');
            confidenceScore = Math.max(confidenceScore, 95);
          } else if (lrclibData?.plainLyrics && !lyricsResult?.plainLyrics) {
            // Authentic plain lyrics with algorithmic pacing
            const computed = computeAlgorithmicLrcTimestamps(
              lrclibData.plainLyrics,
              duration || 180,
              3.5
            );
            lyricsResult = {
              syncedLyrics: computed.lrcLyrics,
              plainLyrics: lrclibData.plainLyrics,
              source: `${lrclibSource} (Algorithmic Sync)`,
              isEstimatedSync: true,
            };
            sourcesList.push('LRCLIB Lyrics (Algorithmic Pacing)');
            confidenceScore = Math.max(confidenceScore, 90);
          }
        } catch (err: any) {
          console.warn('LRCLIB lyrics fetch warning:', err?.message || err);
        }
      }

      // If LRCLIB had no lyrics, invoke Gemini 3.5 Flash with Google Search Grounding for authentic PLAIN lyrics
      if (!lyricsResult || !lyricsResult.plainLyrics) {
        try {
          const aiLyricsResult = await executeWithFailover(
            keyConfig,
            async (ai, modelName) => {
              const lyricsPrompt = `You are an elite Musicologist and Lyrics Archivist.
Search Google for the authentic, verified plain lyrics for this song:

Song Title: "${targetTitle}"
Artist: "${targetArtist}"
${userInputLyrics ? `User Remembered Lyrics Clue: "${userInputLyrics.trim()}"` : ''}

Instructions:
1. Search Google (Genius, Musixmatch, Spotify Lyrics, AZLyrics) for authentic official lyrics. Do NOT fabricate or invent lyrics.
2. If the song is in Hindi / Punjabi / Spanish / etc., provide the native script alongside romanized English.
3. Return ONLY a valid JSON object matching this schema:
{
  "plainLyrics": "First line of song\nSecond line of song..."
}`;

              const response = await ai.models.generateContent({
                model: modelName,
                contents: lyricsPrompt,
                config: {
                  tools: [{ googleSearch: {} }],
                },
              });

              return parseJsonFromAiResponse<any>(response.text);
            },
            'gemini-3.5-flash',
            'gemini-3.1-flash-lite'
          );

          if (aiLyricsResult?.data?.plainLyrics) {
            const computed = computeAlgorithmicLrcTimestamps(
              aiLyricsResult.data.plainLyrics,
              duration || 180,
              3.5
            );
            const usedLyricsModel = (aiLyricsResult.modelUsed || 'gemini-3.5-flash')
              .replace('gemini-', 'Gemini ')
              .replace(/-flash/g, ' Flash')
              .replace(/-pro/g, ' Pro')
              .replace(/-lite/g, ' Lite');
            lyricsResult = {
              syncedLyrics: computed.lrcLyrics,
              plainLyrics: aiLyricsResult.data.plainLyrics,
              source: `${usedLyricsModel} (Algorithmic Pacing)`,
              isEstimatedSync: true,
            };
            sourcesList.push(`${usedLyricsModel} Lyrics`);
            confidenceScore = Math.max(confidenceScore, 88);
          }
        } catch (aiLyricsErr: any) {
          console.warn('Gemini lyrics generation fallback warning:', aiLyricsErr?.message || aiLyricsErr);
        }
      }
    }

    // Finding 5: Cross-Source Agreement Check across Gemini, iTunes, Deezer, and AcoustId
    const crossCheck = checkCrossSourceAgreement({
      originalArtist: currentArtist,
      originalTitle: currentTitle,
      geminiArtist: targetArtist,
      geminiTitle: targetTitle,
      itunesArtist: itunesMatch?.artist,
      itunesTitle: itunesMatch?.title,
      deezerArtist: deezerMatch?.artist,
      deezerTitle: deezerMatch?.title,
      acoustIdArtist: body.acoustIdMatch?.artist,
      acoustIdTitle: body.acoustIdMatch?.title,
      baseConfidence: confidenceScore,
    });
    confidenceScore = crossCheck.finalConfidenceScore;
    if (crossCheck.agreementStatus === 'disputed' && crossCheck.disputeNotes.length > 0) {
      sourcesList.push(`Notice: Disputed candidate metadata (${crossCheck.disputeNotes[0]})`);
    }

    // Determine finalized source summary string
    let sourceSummary = 'Local Analysis';
    if (sourcesList.length > 0) {
      sourceSummary = Array.from(new Set(sourcesList)).join(' • ');
    } else if (artworkResult) {
      sourceSummary = artworkResult.source;
    } else if (lyricsResult) {
      sourceSummary = lyricsResult.source;
    }

    return NextResponse.json({
      success: true,
      trackId,
      confidenceScore: Math.min(99, Math.max(45, confidenceScore)),
      sourceSummary,
      metadata: options.extractMetadata
        ? {
            title: targetTitle,
            artist: targetArtist,
            album: resolvedAlbum,
            year: resolvedYear,
            genre: resolvedGenre,
          }
        : undefined,
      acoustics: options.extractAcoustics
        ? {
            bpm: resolvedBpm,
            musicalKey: resolvedMusicalKey,
            energy: resolvedEnergy,
          }
        : undefined,
      artwork: options.extractArtwork && artworkResult ? artworkResult : undefined,
      lyrics: options.extractLyrics && lyricsResult ? lyricsResult : undefined,
      keyUsed: aiFailoverResult?.keyUsed,
      keyLabel: aiFailoverResult?.keyLabel,
    });
  } catch (error: any) {
    console.error('Smart Identifier API handler error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'Failed to process Smart Identifier request.',
      },
      { status: 500 }
    );
  }
}
