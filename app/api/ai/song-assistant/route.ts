import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';

interface SongAssistantRequest {
  trackId: string;
  currentTitle: string;
  currentArtist: string;
  currentAlbum?: string;
  youtubeId?: string;
  currentCoverArt?: string;
  sourceUrl?: string;
  options: {
    extractMetadata: boolean;
    extractArtwork: boolean;
    extractLyrics: boolean;
    extractAcoustics: boolean;
  };
  userInputLyrics?: string;
  audioSnippetBase64?: string;
  keyConfig?: ApiKeyConfig;
}

interface ItunesSongResult {
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  primaryGenreName?: string;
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
      keyConfig,
    } = body;

    if (!trackId || (!currentTitle && !userInputLyrics && !audioSnippetBase64)) {
      return NextResponse.json(
        { success: false, error: 'Missing required track identifiers or search query.' },
        { status: 400 }
      );
    }

    let targetTitle = (currentTitle || '').trim();
    let targetArtist = (currentArtist || '').trim();
    let resolvedAlbum = (currentAlbum || '').trim();
    let resolvedYear: number | undefined;
    let resolvedGenre: string | undefined;
    let resolvedBpm: number | undefined;
    let resolvedMusicalKey: string | undefined;
    let resolvedEnergy: number | undefined;
    let confidenceScore = 85;
    const sourcesList: string[] = [];

    const needsAiMetadataResolution =
      options.extractMetadata ||
      options.extractAcoustics ||
      Boolean(userInputLyrics?.trim()) ||
      Boolean(audioSnippetBase64);

    let aiFailoverResult: any = null;

    // STEP 1: If metadata, acoustics, lyric hints, or audio snippet provided -> Run Gemini 2.5 Flash with Search Grounding
    if (needsAiMetadataResolution) {
      try {
        aiFailoverResult = await executeWithFailover(
          keyConfig,
          async (ai, modelName) => {
            const prompt = `You are a World-Class Audio Archivist, Musicologist, and Canonical Discography Matcher.
Identify and verify the official canonical music metadata, authentic release details, and acoustic attributes for this track:

Current Title: "${targetTitle || 'Unknown'}"
Current Artist: "${targetArtist || 'Unknown'}"
Current Album: "${resolvedAlbum || 'Unknown'}"
${userInputLyrics ? `User Remembered Lyrics / Phonetic Clues: "${userInputLyrics.trim()}"` : ''}
${audioSnippetBase64 ? 'Note: An audio snippet was recorded/provided for acoustic identification.' : ''}

Instructions:
1. Search Google for official discography (MusicBrainz, Spotify, Apple Music, Genius, Discogs) to resolve:
   - Canonical Track Title (without low-quality tag artifacts like "(Official Video)", "HD 1080p", "[Audio]")
   - Official Primary Artist(s)
   - Official Album / EP name
   - Release Year (4-digit integer)
   - Primary Genre (e.g. "Synth-Pop", "R&B", "Rock", "Bollywood", "Electronic")
   - Estimated BPM (e.g. 124)
   - Musical Key Signature (e.g. "C# Minor", "F Major", "A Minor")
   - Energy Level (0 to 100)
   - Confidence Score (0 to 100 integer representing how confident you are in this canonical match)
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
  "confidenceScore": 96,
  "summary": "Verified official 2021 release via Apple Music & Discogs."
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
          'gemini-2.5-flash',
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
          sourcesList.push('Gemini Search Grounding');
        }
      } catch (err: any) {
        console.warn('Gemini metadata resolution warning:', err?.message || err);
        // Do not crash - continue with whatever track info is available
      }
    }

    // STEP 2: Studio Artwork & Song Thumbnail Extraction (Apple Music 1400x1400 + YouTube HD Video Thumbnail + Alternatives)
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

    if (options.extractArtwork) {
      const alternativesList: Array<{
        url: string;
        previewUrl?: string;
        source: string;
        dimensions: string;
        label: string;
      }> = [];

      // 2A: Query Apple Music / iTunes CDN for 1400x1400 Studio Master Cover Art
      try {
        const queryTerm = `${targetArtist} ${targetTitle}`.trim() || targetTitle;
        const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
          queryTerm
        )}&entity=song&limit=3`;

        const res = await fetch(itunesUrl, {
          headers: { 'User-Agent': 'BajaateRahoAudioAssistant/1.0' },
          signal: AbortSignal.timeout(6000),
        });

        if (res.ok) {
          const itunesData: { resultCount: number; results: ItunesSongResult[] } = await res.json();
          if (itunesData.results && itunesData.results.length > 0) {
            const bestMatch = itunesData.results[0];
            if (bestMatch.artworkUrl100) {
              const highResUrl = bestMatch.artworkUrl100.replace(/\/\d+x\d+bb\./, '/1400x1400bb.');
              const previewUrl = bestMatch.artworkUrl100.replace(/\/\d+x\d+bb\./, '/300x300bb.');

              artworkResult = {
                url: highResUrl,
                previewUrl,
                source: 'Apple Music / iTunes CDN',
                dimensions: '1400x1400',
              };
              sourcesList.push('Apple Music');

              alternativesList.push({
                url: highResUrl,
                previewUrl,
                source: 'Apple Music / iTunes CDN',
                dimensions: '1400x1400',
                label: 'Studio Master Cover Art (1400×1400)',
              });

              // Backfill album or year if missing
              if (!resolvedAlbum && bestMatch.collectionName) {
                resolvedAlbum = bestMatch.collectionName;
              }
              if (!resolvedYear && bestMatch.releaseDate) {
                const yr = parseInt(bestMatch.releaseDate.slice(0, 4), 10);
                if (!isNaN(yr)) resolvedYear = yr;
              }
              if (!resolvedGenre && bestMatch.primaryGenreName) {
                resolvedGenre = bestMatch.primaryGenreName;
              }
            }
          }
        }
      } catch (err: any) {
        console.warn('iTunes artwork fetch warning:', err?.message || err);
      }

      // 2B: Extract YouTube Video Frame Thumbnail if youtubeId / trackId / sourceUrl / coverArt present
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
          dimensions: '1280x720',
          label: 'YouTube HD Video Thumbnail (1280×720)',
        });

        alternativesList.push({
          url: ytHq,
          previewUrl: ytHq,
          source: 'YouTube Standard CDN',
          dimensions: '480x360',
          label: 'YouTube Standard Frame Thumbnail (480×360)',
        });

        // If no iTunes result, use YouTube MaxRes as primary artworkResult
        if (!artworkResult) {
          artworkResult = {
            url: ytMaxRes,
            previewUrl: ytHq,
            source: 'YouTube HD Video Thumbnail',
            dimensions: '1280x720',
          };
          sourcesList.push('YouTube CDN');
        }
      }

      // 2C: Include current track artwork if present
      if (body.currentCoverArt && body.currentCoverArt.trim()) {
        alternativesList.push({
          url: body.currentCoverArt,
          previewUrl: body.currentCoverArt,
          source: 'Current Track Cover Art',
          dimensions: 'Original',
          label: 'Current Track Thumbnail',
        });
      }

      // 2D: Fallback if no artwork or thumbnail found yet
      if (!artworkResult) {
        if (body.currentCoverArt && body.currentCoverArt.trim()) {
          artworkResult = {
            url: body.currentCoverArt,
            previewUrl: body.currentCoverArt,
            source: 'Current Track Cover Art',
            dimensions: 'Original',
          };
        } else {
          const fallbackUrl = `https://picsum.photos/seed/${encodeURIComponent(targetTitle || 'music')}/800/800`;
          artworkResult = {
            url: fallbackUrl,
            previewUrl: fallbackUrl,
            source: 'Generated Music Visual Thumbnail',
            dimensions: '800x800',
          };
        }
      }

      if (artworkResult && alternativesList.length > 0) {
        artworkResult.alternatives = alternativesList;
      }
    }

    // STEP 3: Synchronized Lyrics via LRCLIB API with Gemini Fallback
    let lyricsResult: { syncedLyrics?: string; plainLyrics?: string; source: string } | null = null;
    if (options.extractLyrics) {
      try {
        // First try exact GET on LRCLIB
        const lrclibGetUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(
          targetArtist
        )}&track_name=${encodeURIComponent(targetTitle)}`;

        const lrclibRes = await fetch(lrclibGetUrl, {
          headers: {
            'User-Agent': 'BajaateRahoAudioAssistant/1.0 (https://github.com/bajaate-raho)',
          },
          signal: AbortSignal.timeout(6000),
        });

        let lrclibData: LrclibResponse | null = null;
        if (lrclibRes.ok) {
          lrclibData = await lrclibRes.json();
        } else if (lrclibRes.status === 404) {
          // If 404, try LRCLIB search endpoint as fuzzy fallback
          const searchQuery = `${targetArtist} ${targetTitle}`.trim();
          const searchRes = await fetch(
            `https://lrclib.net/api/search?q=${encodeURIComponent(searchQuery)}`,
            {
              headers: {
                'User-Agent': 'BajaateRahoAudioAssistant/1.0 (https://github.com/bajaate-raho)',
              },
              signal: AbortSignal.timeout(5000),
            }
          );
          if (searchRes.ok) {
            const searchResults: LrclibResponse[] = await searchRes.json();
            if (Array.isArray(searchResults) && searchResults.length > 0) {
              lrclibData = searchResults.find((r) => Boolean(r.syncedLyrics)) || searchResults[0];
            }
          }
        }

        if (lrclibData && (lrclibData.syncedLyrics || lrclibData.plainLyrics)) {
          lyricsResult = {
            syncedLyrics: lrclibData.syncedLyrics || undefined,
            plainLyrics: lrclibData.plainLyrics || undefined,
            source: 'LRCLIB Community Database',
          };
          sourcesList.push('LRCLIB');
          // High confidence when synced lyrics match from LRCLIB
          if (lrclibData.syncedLyrics) {
            confidenceScore = Math.max(confidenceScore, 94);
          }
        }
      } catch (err: any) {
        console.warn('LRCLIB API lyrics fetch warning:', err?.message || err);
      }

      // If LRCLIB had no synced lyrics, fallback to Gemini AI formatted lyrics
      if (!lyricsResult || !lyricsResult.syncedLyrics) {
        try {
          const aiLyricsResult = await executeWithFailover(
            keyConfig,
            async (ai, modelName) => {
              const lyricsPrompt = `You are an expert Music Transcriber & Karaoke Lyricist.
Provide line-by-line synchronized LRC lyrics with [mm:ss.xx] timestamps for the official song:
Track: "${targetTitle}"
Artist: "${targetArtist}"

Instructions:
1. Provide the complete lyrics formatted in standard .LRC format:
   Example:
   [00:12.45]First line of the song
   [00:16.80]Second line of the lyrics
2. Output ONLY the raw LRC text lines. Do not wrap in markdown quotes or extra conversational text.`;

              const response = await ai.models.generateContent({
                model: modelName,
                contents: lyricsPrompt,
              });

              return response.text?.trim() || '';
            },
            'gemini-2.5-flash',
            'gemini-3.1-flash-lite'
          );

          if (aiLyricsResult?.data && aiLyricsResult.data.includes('[')) {
            lyricsResult = {
              syncedLyrics: aiLyricsResult.data,
              plainLyrics: aiLyricsResult.data.replace(/\[\d{2}:\d{2}(?:\.\d{2,3})?\]/g, '').trim(),
              source: 'Gemini AI Transcriber',
            };
            sourcesList.push('Gemini AI Lyrics');
          }
        } catch (aiLyricsErr: any) {
          console.warn('Gemini lyrics generation fallback warning:', aiLyricsErr?.message || aiLyricsErr);
        }
      }
    }

    // Determine finalized source summary string
    let sourceSummary = 'Local Analysis';
    if (sourcesList.length > 0) {
      sourceSummary = Array.from(new Set(sourcesList)).join(' + ');
    } else if (artworkResult) {
      sourceSummary = 'Apple Music (iTunes)';
    } else if (lyricsResult) {
      sourceSummary = lyricsResult.source;
    }

    return NextResponse.json({
      success: true,
      trackId,
      confidenceScore: Math.min(99, Math.max(40, confidenceScore)),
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
    console.error('Song Assistant API handler error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'Failed to process Smart Song Assistant request.',
      },
      { status: 500 }
    );
  }
}
