import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { cleanTrackMetadata } from '@/lib/audio/metadataSanitizer';
import { AcoustIdResult } from '@/lib/audio/chromaprint';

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
      Boolean(multiPointSnippets?.length);

    let aiFailoverResult: any = null;

    // STEP 1: If metadata, acoustics, lyric hints, or audio snippet provided -> Run Gemini 3.8 Flash with Google Search Grounding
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

            const prompt = `You are a World-Class Audio Archivist, Musicologist, and Canonical Discography Matcher for the "Smart Identifier" audio system.
Identify and verify the official canonical music metadata, authentic release details, and acoustic attributes for this track:

Cleaned Search Title: "${targetTitle || 'Unknown'}"
Cleaned Artist: "${targetArtist || 'Unknown'}"
Album Hint: "${resolvedAlbum || 'Unknown'}"
Raw Original Title: "${currentTitle}"
${acoustIdMatch?.matched ? `[Exact AcoustID Database Match: "${acoustIdMatch.title}" by "${acoustIdMatch.artist}"]` : ''}
${userInputLyrics ? `User Remembered Lyrics / Phonetic Clues: "${userInputLyrics.trim()}"` : ''}
${hpssMetrics ? `Acoustic Harmonic-Percussive Ratio: ${hpssMetrics.hprRatio}` : ''}
${duration ? `Track Duration: ${Math.round(duration)} seconds` : ''}

Instructions:
1. Search Google for official discography (Spotify, Apple Music, Genius, MusicBrainz, Discogs) to resolve:
   - Canonical Track Title (clean, official)
   - Official Primary Artist(s)
   - Official Album / EP name
   - Release Year (4-digit integer)
   - Primary Genre (e.g. "Synth-Pop", "R&B", "Rock", "Bollywood", "Electronic", "Hip-Hop")
   - Estimated BPM (e.g. 124)
   - Musical Key Signature (e.g. "C# Minor", "F Major", "A Minor")
   - Energy Level (0 to 100)
   - Canonical Album Art image URL (high resolution if available from public CDN)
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
  "coverArtUrl": "https://...",
  "confidenceScore": 96,
  "summary": "Verified official 2021 release via Apple Music & Discogs."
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
          'gemini-2.5-flash'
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
          sourcesList.push('Gemini 3.8 Flash (Search Grounding)');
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

    if (options.extractArtwork) {
      const alternativesList: Array<{
        url: string;
        previewUrl?: string;
        source: string;
        dimensions: string;
        label: string;
      }> = [];

      // 2A: Query Apple Music / iTunes CDN for 1400x1400 Studio Master Cover Art using cleaned query
      try {
        const queryTerm = targetArtist ? `${targetArtist} ${targetTitle}` : targetTitle;
        const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
          queryTerm
        )}&entity=song&limit=4`;

        const res = await fetch(itunesUrl, {
          headers: { 'User-Agent': 'BajaateRahoAudioIdentifier/2.0' },
          signal: AbortSignal.timeout(6000),
        });

        if (res.ok) {
          const itunesData: { resultCount: number; results: ItunesSongResult[] } = await res.json();
          if (itunesData.results && itunesData.results.length > 0) {
            let bestMatch = itunesData.results[0];

            // Tier 3 Duration Cross-Referencing: Match track duration within ±3 seconds to prevent picking wrong edits
            if (duration && duration > 0) {
              const exactDurationMatch = itunesData.results.find((item) => {
                if (!item.trackTimeMillis) return false;
                const itemDurSec = item.trackTimeMillis / 1000;
                return Math.abs(itemDurSec - duration) <= 3.0;
              });

              if (exactDurationMatch) {
                bestMatch = exactDurationMatch;
              } else {
                // Find closest duration match if exact ±3s wasn't met
                bestMatch = [...itunesData.results].sort((a, b) => {
                  const diffA = a.trackTimeMillis ? Math.abs(a.trackTimeMillis / 1000 - duration) : 9999;
                  const diffB = b.trackTimeMillis ? Math.abs(b.trackTimeMillis / 1000 - duration) : 9999;
                  return diffA - diffB;
                })[0];
              }
            }

            if (bestMatch.artworkUrl100) {
              const highResUrl = bestMatch.artworkUrl100.replace(/\/\d+x\d+bb\./, '/1400x1400bb.');
              const previewUrl = bestMatch.artworkUrl100.replace(/\/\d+x\d+bb\./, '/400x400bb.');

              artworkResult = {
                url: highResUrl,
                previewUrl,
                source: 'Apple Music / iTunes CDN',
                dimensions: '1400×1400',
              };
              sourcesList.push('Apple Music');

              alternativesList.push({
                url: highResUrl,
                previewUrl,
                source: 'Apple Music',
                dimensions: '1400×1400',
                label: 'Apple Music Studio Master (1400×1400)',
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

      // 2B: Query Deezer Public API for 1000x1000 Album Art & Discography
      try {
        const deezerQuery = targetArtist ? `${targetArtist} ${targetTitle}` : targetTitle;
        const deezerRes = await fetch(
          `https://api.deezer.com/search?q=${encodeURIComponent(deezerQuery)}&limit=3`,
          {
            signal: AbortSignal.timeout(5000),
          }
        );
        if (deezerRes.ok) {
          const deezerData = await deezerRes.json();
          if (deezerData?.data && deezerData.data.length > 0) {
            let dzTrack: DeezerTrackResult = deezerData.data[0];

            // Tier 3 Duration Cross-Referencing: Match track duration within ±3 seconds
            if (duration && duration > 0) {
              const exactDurationMatch = deezerData.data.find((item: DeezerTrackResult) => {
                if (!item.duration) return false;
                return Math.abs(item.duration - duration) <= 3.0;
              });

              if (exactDurationMatch) {
                dzTrack = exactDurationMatch;
              } else {
                dzTrack = [...deezerData.data].sort((a: DeezerTrackResult, b: DeezerTrackResult) => {
                  const diffA = a.duration ? Math.abs(a.duration - duration) : 9999;
                  const diffB = b.duration ? Math.abs(b.duration - duration) : 9999;
                  return diffA - diffB;
                })[0];
              }
            }

            const coverXl = dzTrack.album?.cover_xl || dzTrack.album?.cover_big;
            if (coverXl) {
              alternativesList.push({
                url: coverXl,
                previewUrl: dzTrack.album?.cover_medium || coverXl,
                source: 'Deezer High-Res CDN',
                dimensions: '1000×1000',
                label: 'Deezer Master Album Cover (1000×1000)',
              });
              sourcesList.push('Deezer CDN');

              if (!artworkResult) {
                artworkResult = {
                  url: coverXl,
                  previewUrl: dzTrack.album?.cover_medium || coverXl,
                  source: 'Deezer Master Cover',
                  dimensions: '1000×1000',
                };
              }

              if (!resolvedAlbum && dzTrack.album?.title) {
                resolvedAlbum = dzTrack.album.title;
              }
              if (!resolvedBpm && dzTrack.bpm) {
                resolvedBpm = Math.round(dzTrack.bpm);
              }
            }
          }
        }
      } catch (deezerErr: any) {
        console.warn('Deezer artwork fetch note:', deezerErr?.message || deezerErr);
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

    // STEP 3: Synchronized Lyrics via LRCLIB Multi-Step API with Gemini 3.8 Flash Fallback
    let lyricsResult: { syncedLyrics?: string; plainLyrics?: string; source: string } | null = null;
    if (options.extractLyrics) {
      try {
        let lrclibData: LrclibResponse | null = null;

        // Try exact match with cleaned artist & title
        if (targetArtist && targetTitle) {
          const lrclibGetUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(
            targetArtist
          )}&track_name=${encodeURIComponent(targetTitle)}`;

          const lrclibRes = await fetch(lrclibGetUrl, {
            headers: {
              'User-Agent': 'BajaateRahoAudioIdentifier/2.0 (https://github.com/bajaate-raho)',
            },
            signal: AbortSignal.timeout(5000),
          });

          if (lrclibRes.ok) {
            lrclibData = await lrclibRes.json();
          }
        }

        // If not found or missing synced lyrics, try LRCLIB search queries
        if (!lrclibData || !lrclibData.syncedLyrics) {
          const queriesToTry = [
            targetArtist ? `${targetArtist} ${targetTitle}` : targetTitle,
            targetTitle,
            currentTitle,
          ];

          for (const q of queriesToTry) {
            if (!q || q.length < 2) continue;
            try {
              const searchRes = await fetch(
                `https://lrclib.net/api/search?q=${encodeURIComponent(q.trim())}`,
                {
                  headers: {
                    'User-Agent': 'BajaateRahoAudioIdentifier/2.0 (https://github.com/bajaate-raho)',
                  },
                  signal: AbortSignal.timeout(4500),
                }
              );
              if (searchRes.ok) {
                const searchResults: LrclibResponse[] = await searchRes.json();
                if (Array.isArray(searchResults) && searchResults.length > 0) {
                  const syncedMatch = searchResults.find((r) => Boolean(r.syncedLyrics));
                  if (syncedMatch) {
                    lrclibData = syncedMatch;
                    break;
                  } else if (!lrclibData && searchResults[0]?.plainLyrics) {
                    lrclibData = searchResults[0];
                  }
                }
              }
            } catch (sErr) {
              // Continue to next query
            }
          }
        }

        if (lrclibData && (lrclibData.syncedLyrics || lrclibData.plainLyrics)) {
          lyricsResult = {
            syncedLyrics: lrclibData.syncedLyrics || undefined,
            plainLyrics: lrclibData.plainLyrics || undefined,
            source: 'LRCLIB Community Database',
          };
          sourcesList.push('LRCLIB Synced Lyrics');
          if (lrclibData.syncedLyrics) {
            confidenceScore = Math.max(confidenceScore, 95);
          }
        }
      } catch (err: any) {
        console.warn('LRCLIB API lyrics fetch warning:', err?.message || err);
      }

      // If LRCLIB had no synced lyrics, invoke Gemini 3.8 Flash with Google Search Grounding for exact lyrics
      if (!lyricsResult || !lyricsResult.syncedLyrics) {
        try {
          const aiLyricsResult = await executeWithFailover(
            keyConfig,
            async (ai, modelName) => {
              const lyricsPrompt = `You are an elite Musicologist, Karaoke Engineer, and Lyrics Synchronizer for "Smart Identifier".
Search Google for the authentic, official lyrics for this song and format them with synchronized line timestamps:

Song Title: "${targetTitle}"
Artist: "${targetArtist}"
${userInputLyrics ? `User Remembered Lyrics Clue: "${userInputLyrics.trim()}"` : ''}

Instructions:
1. Search Google (Genius, Musixmatch, Spotify Lyrics, AZLyrics) for authentic official lyrics.
2. Provide synchronized LRC format with [mm:ss.xx] timestamps on every line (e.g. [00:12.45] First lyric line).
3. If the song is in Hindi / Punjabi / Spanish / etc., provide the native script alongside romanized English.
4. Return ONLY a valid JSON object matching this schema:
{
  "syncedLyrics": "[00:08.50]First line of song\n[00:13.20]Second line of song...",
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
            'gemini-2.5-flash'
          );

          if (aiLyricsResult?.data?.syncedLyrics) {
            lyricsResult = {
              syncedLyrics: aiLyricsResult.data.syncedLyrics,
              plainLyrics: aiLyricsResult.data.plainLyrics || aiLyricsResult.data.syncedLyrics.replace(/\[\d{2}:\d{2}(?:\.\d{2,3})?\]/g, '').trim(),
              source: 'Gemini 3.8 Flash (Grounded Transcription)',
            };
            sourcesList.push('Gemini AI Lyrics');
            confidenceScore = Math.max(confidenceScore, 92);
          }
        } catch (aiLyricsErr: any) {
          console.warn('Gemini lyrics generation fallback warning:', aiLyricsErr?.message || aiLyricsErr);
        }
      }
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
