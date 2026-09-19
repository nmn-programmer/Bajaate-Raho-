import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { verifyTrackWithItunes, verifyTrackWithDeezer } from '@/lib/audio/catalogVerification';
import { searchLrclibWithArtistVerification, computeAlgorithmicLrcTimestamps } from '@/lib/audio/lyricsService';

interface EnrichAssetsRequest {
  trackId: string;
  confirmedTitle: string;
  confirmedArtist: string;
  confirmedAlbum?: string;
  youtubeVideoId?: string;
  duration?: number;
  keyConfig?: ApiKeyConfig;
}

export async function POST(req: NextRequest) {
  try {
    const body: EnrichAssetsRequest = await req.json();
    const {
      trackId,
      confirmedTitle,
      confirmedArtist,
      confirmedAlbum,
      youtubeVideoId,
      duration,
      keyConfig,
    } = body;

    if (!confirmedTitle || !confirmedArtist) {
      return NextResponse.json(
        { success: false, error: 'Confirmed song title and artist are required for deep enrichment.' },
        { status: 400 }
      );
    }

    const sourcesList: string[] = [];
    let resolvedAlbum = confirmedAlbum;
    let resolvedYear: number | undefined;
    let resolvedGenre: string | undefined;
    let resolvedBpm: number | undefined;
    let resolvedMusicalKey: string | undefined;
    let resolvedEnergy: number | undefined;
    let confidenceScore = 95;

    // 1. Parallel Task A: Apple Music / iTunes Master Cover Art (1400x1400) + Discography
    const itunesPromise = verifyTrackWithItunes(confirmedTitle, confirmedArtist, duration).catch((err) => {
      console.warn('iTunes asset lookup note:', err);
      return null;
    });

    // 2. Parallel Task B: Deezer Public API for 1000x1000 Cover Art & BPM
    const deezerPromise = verifyTrackWithDeezer(confirmedTitle, confirmedArtist, duration).catch((err) => {
      console.warn('Deezer asset lookup note:', err);
      return null;
    });

    // 3. Parallel Task C: YouTube Closed Captions (timedtext) if video ID is available
    let ytCaptionPromise: Promise<{ syncedLyrics?: string; plainLyrics?: string; source: string } | null> = Promise.resolve(null);
    if (youtubeVideoId) {
      ytCaptionPromise = (async () => {
        try {
          const reqUrl = new URL(req.url);
          const transcriptUrl = `${reqUrl.origin}/api/youtube/transcript?v=${youtubeVideoId}`;
          const res = await fetch(transcriptUrl, { signal: AbortSignal.timeout(4000) });
          if (res.ok) {
            const data = await res.json();
            if (data.success && data.hasCaptions && data.lrcLyrics) {
              return {
                syncedLyrics: data.lrcLyrics,
                plainLyrics: data.plainLyrics,
                source: 'YouTube Official Closed Captions',
              };
            }
          }
        } catch (ytErr) {
          console.warn('YouTube transcript note:', ytErr);
        }
        return null;
      })();
    }

    // 4. Parallel Task D: LRCLIB Community Database with Artist Verification
    const lrclibPromise = searchLrclibWithArtistVerification(confirmedArtist, confirmedTitle, duration).catch((err) => {
      console.warn('LRCLIB lookup note:', err);
      return { lrclibData: null, source: 'LRCLIB' };
    });

    // Await catalog & lyrics in parallel
    const [itunesMatch, deezerMatch, ytCaptions, lrclibResult] = await Promise.all([
      itunesPromise,
      deezerPromise,
      ytCaptionPromise,
      lrclibPromise,
    ]);

    // Build Artwork with Multiple Alternatives
    const alternatives: Array<{
      url: string;
      previewUrl?: string;
      source: string;
      dimensions: string;
      label: string;
    }> = [];

    let primaryArtwork: {
      url: string;
      previewUrl: string;
      source: string;
      dimensions: string;
      alternatives?: typeof alternatives;
    } | null = null;

    if (itunesMatch?.coverArtUrl) {
      sourcesList.push('Apple Music');
      primaryArtwork = {
        url: itunesMatch.coverArtUrl,
        previewUrl: itunesMatch.coverArtUrl.replace('/1400x1400bb.', '/400x400bb.'),
        source: 'Apple Music / iTunes CDN',
        dimensions: '1400×1400',
      };
      alternatives.push({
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

    if (deezerMatch?.coverArtUrl) {
      sourcesList.push('Deezer');
      alternatives.push({
        url: deezerMatch.coverArtUrl,
        previewUrl: deezerMatch.coverArtUrl,
        source: 'Deezer CDN',
        dimensions: '1000×1000',
        label: 'Deezer High-Res Album Cover (1000×1000)',
      });

      if (!primaryArtwork) {
        primaryArtwork = {
          url: deezerMatch.coverArtUrl,
          previewUrl: deezerMatch.coverArtUrl,
          source: 'Deezer High-Res CDN',
          dimensions: '1000×1000',
        };
      }

      if (!resolvedAlbum && deezerMatch.album) resolvedAlbum = deezerMatch.album;
      if (!resolvedBpm && deezerMatch.bpm) resolvedBpm = deezerMatch.bpm;
    }

    if (youtubeVideoId) {
      const ytMaxRes = `https://i.ytimg.com/vi/${youtubeVideoId}/maxresdefault.jpg`;
      const ytHq = `https://i.ytimg.com/vi/${youtubeVideoId}/hqdefault.jpg`;
      alternatives.push({
        url: ytMaxRes,
        previewUrl: ytHq,
        source: 'YouTube HD CDN',
        dimensions: '1280×720',
        label: 'YouTube HD MaxRes (1280×720)',
      });

      if (!primaryArtwork) {
        primaryArtwork = {
          url: ytMaxRes,
          previewUrl: ytHq,
          source: 'YouTube HD CDN',
          dimensions: '1280×720',
        };
        sourcesList.push('YouTube HD');
      }
    }

    if (!primaryArtwork) {
      const fallbackUrl = `https://picsum.photos/seed/${encodeURIComponent(confirmedTitle)}/800/800`;
      primaryArtwork = {
        url: fallbackUrl,
        previewUrl: fallbackUrl,
        source: 'Generated Master Art',
        dimensions: '800×800',
      };
    }
    primaryArtwork.alternatives = alternatives;

    // Resolve Synced Lyrics with Dual-Source priority
    let lyricsResult: {
      syncedLyrics?: string;
      plainLyrics?: string;
      source: string;
      isEstimatedSync: boolean;
    } | null = null;

    if (ytCaptions?.syncedLyrics) {
      lyricsResult = {
        syncedLyrics: ytCaptions.syncedLyrics,
        plainLyrics: ytCaptions.plainLyrics,
        source: ytCaptions.source,
        isEstimatedSync: false,
      };
      sourcesList.push('YouTube Official Closed Captions');
      confidenceScore = Math.max(confidenceScore, 98);
    } else if (lrclibResult?.lrclibData?.syncedLyrics) {
      lyricsResult = {
        syncedLyrics: lrclibResult.lrclibData.syncedLyrics,
        plainLyrics:
          lrclibResult.lrclibData.plainLyrics ||
          lrclibResult.lrclibData.syncedLyrics.replace(/\[\d{2}:\d{2}(?:\.\d{2,3})?\]/g, '').trim(),
        source: lrclibResult.source,
        isEstimatedSync: false,
      };
      sourcesList.push('LRCLIB Synced Lyrics');
      confidenceScore = Math.max(confidenceScore, 96);
    } else if (lrclibResult?.lrclibData?.plainLyrics) {
      const computed = computeAlgorithmicLrcTimestamps(
        lrclibResult.lrclibData.plainLyrics,
        duration || 180,
        3.5
      );
      lyricsResult = {
        syncedLyrics: computed.lrcLyrics,
        plainLyrics: lrclibResult.lrclibData.plainLyrics,
        source: `${lrclibResult.source} (Algorithmic Sync)`,
        isEstimatedSync: true,
      };
      sourcesList.push('LRCLIB Plain Lyrics');
    }

    // If still missing acoustics (Key, BPM, Energy) or Lyrics, query Gemini 3.5 Flash with search grounding
    const needsAiAcoustics = !resolvedMusicalKey || !resolvedBpm || !lyricsResult?.plainLyrics;
    if (needsAiAcoustics) {
      try {
        const aiAcousticsResult = await executeWithFailover(
          keyConfig,
          async (ai, modelName) => {
            const prompt = `You are an elite Musicologist and Acoustic Tagging Specialist.
Fetch official discography release details, acoustic metrics, and authentic verified lyrics for this track:

Song Title: "${confirmedTitle}"
Artist: "${confirmedArtist}"
Album Hint: "${resolvedAlbum || ''}"
${duration ? `Duration: ${Math.round(duration)} seconds` : ''}

Instructions:
1. Search Google for official musical key (e.g. "F# Minor", "C Major"), tempo BPM (e.g. 124), energy level (0-100), release year, and genre.
2. If verified lyrics are available, include full authentic plain lyrics.
3. Return ONLY a valid JSON object:
{
  "album": "Canonical Album",
  "year": 2021,
  "genre": "Synth-Pop",
  "bpm": 124,
  "musicalKey": "C Minor",
  "energy": 85,
  "plainLyrics": "Optional plain lyrics if found..."
}`;

            const response = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: {
                tools: [{ googleSearch: {} }],
              },
            });

            return parseJsonFromAiResponse<any>(response.text);
          },
          'gemini-3.8-flash',
          'gemini-3.8-flash'
        );

        if (aiAcousticsResult?.data) {
          const aiData = aiAcousticsResult.data;
          if (!resolvedAlbum && aiData.album) resolvedAlbum = aiData.album;
          if (!resolvedYear && typeof aiData.year === 'number') resolvedYear = aiData.year;
          if (!resolvedGenre && aiData.genre) resolvedGenre = aiData.genre;
          if (!resolvedBpm && typeof aiData.bpm === 'number') resolvedBpm = Math.round(aiData.bpm);
          if (!resolvedMusicalKey && aiData.musicalKey) resolvedMusicalKey = aiData.musicalKey;
          if (typeof aiData.energy === 'number') resolvedEnergy = Math.min(100, Math.max(0, Math.round(aiData.energy)));

          if (!lyricsResult && aiData.plainLyrics && aiData.plainLyrics.trim().length > 20) {
            const computed = computeAlgorithmicLrcTimestamps(aiData.plainLyrics, duration || 180, 3.5);
            lyricsResult = {
              syncedLyrics: computed.lrcLyrics,
              plainLyrics: aiData.plainLyrics,
              source: 'Gemini Search (Algorithmic Sync)',
              isEstimatedSync: true,
            };
            sourcesList.push('Gemini Lyrics');
          }

          sourcesList.push('Gemini Acoustic Analysis');
        }
      } catch (aiErr) {
        console.warn('AI acoustics lookup warning:', aiErr);
      }
    }

    const sourceSummary = Array.from(new Set(sourcesList)).join(' • ') || 'Verified Online Discography';

    return NextResponse.json({
      success: true,
      trackId,
      confidenceScore: Math.min(99, Math.max(70, confidenceScore)),
      sourceSummary,
      metadata: {
        title: confirmedTitle,
        artist: confirmedArtist,
        album: resolvedAlbum,
        year: resolvedYear,
        genre: resolvedGenre,
      },
      artwork: primaryArtwork,
      lyrics: lyricsResult || undefined,
      acoustics: {
        bpm: resolvedBpm,
        musicalKey: resolvedMusicalKey,
        energy: resolvedEnergy,
      },
    });
  } catch (error: any) {
    console.error('Enrich assets API error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'Failed to deeply enrich track assets.',
      },
      { status: 500 }
    );
  }
}
