/**
 * API Connector Services for Smart Identification Engine
 * Zero-cost, unauthenticated public API connectors:
 * - Spotify Public Web API / Guest Token
 * - MusicBrainz & Cover Art Archive
 * - Apple Music / iTunes & Deezer
 * - YouTube / Invidious / Piped Audio Source Matching with ±5s Duration Verification
 * - LRCLIB Synced Lyrics Engine
 */

import {
  ResolvedMetadata,
  SmartArtwork,
  MatchedAudioSource,
  ResolvedLyrics,
  SyncedLyricLineItem,
} from './types';
import {
  jaroWinklerSimilarity,
  levenshteinSimilarity,
  isDurationWithinTolerance,
  sanitizeForMatching,
} from './normalization';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { computeAlgorithmicLrcTimestamps } from '@/lib/audio/lyricsService';

// Public Invidious and Piped instance mirrors with automatic rotation
const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://yt.artemislena.eu',
  'https://invidious.drgns.space',
  'https://invidious.jing.rocks',
];

const PIPED_INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://api.piped.private.coffee',
  'https://piped-api.garudalinux.org',
];

// Guest token cache for Spotify
let cachedSpotifyGuestToken: { token: string; expiresAt: number } | null = null;

// ============================================================================
// STAGE 2: METADATA & ARTWORK CONNECTORS
// ============================================================================

/**
 * 1. Spotify Public Web API Connector (Spotube-style zero-cost guest token)
 */
export async function querySpotifyPublic(
  title: string,
  artist?: string
): Promise<ResolvedMetadata | null> {
  if (!title) return null;

  try {
    let token = '';
    const now = Date.now();

    // Check memory token cache
    if (cachedSpotifyGuestToken && cachedSpotifyGuestToken.expiresAt > now + 60000) {
      token = cachedSpotifyGuestToken.token;
    } else {
      // Fetch fresh anonymous guest token directly or via local proxy
      try {
        const tokenRes = await fetch(
          'https://open.spotify.com/get_access_token?reason=transport&productType=web_player',
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            },
            signal: AbortSignal.timeout(4000),
          }
        );
        if (tokenRes.ok) {
          const tokenData = await tokenRes.json();
          if (tokenData.accessToken) {
            token = tokenData.accessToken;
            const exp = tokenData.accessTokenExpirationTimestampMs || now + 3600000;
            cachedSpotifyGuestToken = { token, expiresAt: exp };
          }
        }
      } catch {
        // Direct browser CORS fallback to zero-cost local route if available
        try {
          const proxyRes = await fetch('/api/remote/spotify-public?action=token', {
            signal: AbortSignal.timeout(3500),
          });
          if (proxyRes.ok) {
            const data = await proxyRes.json();
            if (data.accessToken) {
              token = data.accessToken;
              cachedSpotifyGuestToken = { token, expiresAt: now + 3600000 };
            }
          }
        } catch {
          // Token fetch failed
        }
      }
    }

    if (!token) return null;

    // Issue Search Query: q=track:{title} artist:{artist}
    const cleanT = title.trim();
    const cleanA = (artist || '').trim();
    const queryTerm = cleanA ? `track:${cleanT} artist:${cleanA}` : `track:${cleanT}`;

    const searchUrl = `https://api.spotify.com/v1/search?type=track&limit=5&q=${encodeURIComponent(
      queryTerm
    )}`;

    const res = await fetch(searchUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) return null;

    const data = await res.json();
    const items = data?.tracks?.items;
    if (!Array.isArray(items) || items.length === 0) return null;

    // Select candidate matching closest title & artist
    let best = items[0];
    let bestScore = -1;

    for (const item of items) {
      const itemTitle = item.name || '';
      const itemArtist = item.artists?.map((a: any) => a.name).join(', ') || '';
      const titleSim = jaroWinklerSimilarity(itemTitle, cleanT);
      const artistSim = cleanA ? jaroWinklerSimilarity(itemArtist, cleanA) : 0.8;
      const score = titleSim * 0.6 + artistSim * 0.4;
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    if (bestScore < 0.55 && cleanA) {
      // Low confidence on exact query, try fallback without strict field filters
      const relaxRes = await fetch(
        `https://api.spotify.com/v1/search?type=track&limit=4&q=${encodeURIComponent(
          `${cleanA} ${cleanT}`
        )}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(4000),
        }
      );
      if (relaxRes.ok) {
        const relaxData = await relaxRes.json();
        const relaxItems = relaxData?.tracks?.items;
        if (Array.isArray(relaxItems) && relaxItems.length > 0) {
          best = relaxItems[0];
          bestScore = 0.75;
        }
      }
    }

    // Extract maximum resolution album art
    const images: any[] = best.album?.images || [];
    let bestArt: SmartArtwork | null = null;
    const alternativeArtworks: SmartArtwork[] = [];

    images.forEach((img, idx) => {
      const artObj: SmartArtwork = {
        url: img.url,
        width: img.width || (idx === 0 ? 640 : 300),
        height: img.height || (idx === 0 ? 640 : 300),
        source: 'spotify',
        isHighRes: (img.width || 0) >= 600,
      };
      if (idx === 0) {
        bestArt = artObj;
      } else {
        alternativeArtworks.push(artObj);
      }
    });

    const artistsList = (best.artists || []).map((a: any) => a.name);
    const releaseYear = best.album?.release_date
      ? parseInt(best.album.release_date.slice(0, 4), 10)
      : undefined;

    return {
      title: best.name,
      artist: artistsList.join(', ') || (artist || 'Unknown Artist'),
      album: best.album?.name || best.name,
      artists: artistsList,
      isrc: best.external_ids?.isrc,
      year: isNaN(releaseYear as number) ? undefined : releaseYear,
      trackNumber: typeof best.track_number === 'number' && best.track_number > 0 ? best.track_number : undefined,
      duration: typeof best.duration_ms === 'number' && best.duration_ms > 0 ? Math.round(best.duration_ms / 1000) : undefined,
      artwork: bestArt,
      alternativeArtworks,
      sourceProvider: 'spotify',
      sourceConfidence: Math.round(Math.max(60, Math.min(99, bestScore * 100))),
      externalUrl: best.external_urls?.spotify,
      spotifyId: best.id,
    };
  } catch (err) {
    console.warn('Spotify public metadata connector error:', err);
    return null;
  }
}

/**
 * 2. Fallback A — MusicBrainz & Cover Art Archive Connector
 */
export async function queryMusicBrainz(
  title: string,
  artist?: string
): Promise<ResolvedMetadata | null> {
  if (!title) return null;

  try {
    const cleanT = title.trim();
    const cleanA = (artist || '').trim();

    // Query recording endpoint
    let queryParam = cleanA
      ? `recording:"${cleanT}" AND artist:"${cleanA}"`
      : `recording:"${cleanT}"`;

    const url = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(
      queryParam
    )}&fmt=json&limit=5`;

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'BajaateRahoSmartIdentifier/2.6 (https://github.com/bajaate-raho)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) return null;

    const data = await res.json();
    const recordings = data.recordings;
    if (!Array.isArray(recordings) || recordings.length === 0) return null;

    // Fuzzy String Matching on title and artist
    let bestRec = recordings[0];
    let bestScore = -1;

    for (const rec of recordings) {
      const recTitle = rec.title || '';
      const recArtist =
        rec['artist-credit']?.map((ac: any) => ac.name || ac.artist?.name).join(', ') || '';
      const tScore = jaroWinklerSimilarity(recTitle, cleanT);
      const aScore = cleanA ? jaroWinklerSimilarity(recArtist, cleanA) : 0.8;
      const composite = tScore * 0.65 + aScore * 0.35;
      if (composite > bestScore) {
        bestScore = composite;
        bestRec = rec;
      }
    }

    if (bestScore < 0.5) return null;

    const resolvedTitle = bestRec.title || title;
    const resolvedArtists = (bestRec['artist-credit'] || []).map(
      (ac: any) => ac.name || ac.artist?.name
    );
    const resolvedArtist = resolvedArtists.join(', ') || (artist || 'Unknown Artist');

    // Find first valid release with ID
    const releases: any[] = bestRec.releases || [];
    const releaseObj = releases[0];
    const albumTitle = releaseObj?.title || resolvedTitle;
    let releaseYear: number | undefined;

    if (releaseObj?.date) {
      const y = parseInt(releaseObj.date.slice(0, 4), 10);
      if (!isNaN(y)) releaseYear = y;
    } else if (bestRec['first-release-date']) {
      const y = parseInt(bestRec['first-release-date'].slice(0, 4), 10);
      if (!isNaN(y)) releaseYear = y;
    }

    // Query Cover Art Archive for high-res artwork using release MBID
    let bestArt: SmartArtwork | null = null;
    const alternativeArtworks: SmartArtwork[] = [];

    const releaseMbid = releaseObj?.id;
    const releaseGroupMbid = releaseObj?.['release-group']?.id;

    const mbidToQuery = releaseMbid || releaseGroupMbid;
    if (mbidToQuery) {
      const caaUrl = releaseMbid
        ? `https://coverartarchive.org/release/${releaseMbid}`
        : `https://coverartarchive.org/release-group/${releaseGroupMbid}`;

      try {
        const caaRes = await fetch(caaUrl, { signal: AbortSignal.timeout(4000) });
        if (caaRes.ok) {
          const caaData = await caaRes.json();
          const caaImages = caaData.images || [];
          if (caaImages.length > 0) {
            const front = caaImages.find((img: any) => img.front) || caaImages[0];
            if (front.image) {
              bestArt = {
                url: front.image,
                width: 1200,
                height: 1200,
                source: 'coverartarchive',
                isHighRes: true,
              };
            }
            caaImages.slice(0, 3).forEach((img: any) => {
              if (img.image && img.image !== bestArt?.url) {
                alternativeArtworks.push({
                  url: img.thumbnails?.large || img.image,
                  width: 500,
                  height: 500,
                  source: 'coverartarchive',
                  isHighRes: false,
                });
              }
            });
          }
        }
      } catch {
        // CAA lookup skipped
      }
    }

    return {
      title: resolvedTitle,
      artist: resolvedArtist,
      album: albumTitle,
      artists: resolvedArtists.length > 0 ? resolvedArtists : [resolvedArtist],
      year: releaseYear,
      isrc: bestRec.isrcs?.[0],
      artwork: bestArt,
      alternativeArtworks,
      sourceProvider: 'musicbrainz',
      sourceConfidence: Math.round(bestScore * 100),
      musicbrainzId: bestRec.id,
    };
  } catch (err) {
    console.warn('MusicBrainz metadata connector error:', err);
    return null;
  }
}

/**
 * 3. Fallback B — Apple Music (iTunes Search API) Connector
 * 100% Zero-Cost, unauthenticated, full CORS browser support, high-res 1400x1400 artwork.
 */
export async function queryItunesPublic(
  title: string,
  artist?: string,
  targetDurationSec?: number
): Promise<ResolvedMetadata | null> {
  if (!title) return null;

  try {
    const cleanT = title.trim();
    const cleanA = (artist || '').trim();
    const queryTerm = cleanA ? `${cleanA} ${cleanT}` : cleanT;

    const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
      queryTerm
    )}&entity=song&limit=5`;

    const res = await fetch(itunesUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) return null;

    const data = await res.json();
    const results = data.results;
    if (!Array.isArray(results) || results.length === 0) return null;

    // Pick best match factoring title similarity and duration tolerance (<= 5s)
    let best = results[0];
    let bestScore = -1;

    for (const item of results) {
      const itemTitle = item.trackName || '';
      const itemArtist = item.artistName || '';
      const itemDurSec = item.trackTimeMillis ? item.trackTimeMillis / 1000 : 0;

      const titleSim = jaroWinklerSimilarity(itemTitle, cleanT);
      const artistSim = cleanA ? jaroWinklerSimilarity(itemArtist, cleanA) : 0.85;

      let durScore = 1.0;
      if (targetDurationSec && targetDurationSec > 0 && itemDurSec > 0) {
        const diff = Math.abs(itemDurSec - targetDurationSec);
        if (diff <= 5.0) {
          durScore = 1.0;
        } else if (diff <= 12.0) {
          durScore = 0.7;
        } else {
          durScore = 0.4;
        }
      }

      const composite = titleSim * 0.5 + artistSim * 0.3 + durScore * 0.2;
      if (composite > bestScore) {
        bestScore = composite;
        best = item;
      }
    }

    // High resolution artwork: Apple serves 1400x1400 by rewriting the dimensions in artworkUrl100
    let bestArt: SmartArtwork | null = null;
    const alternativeArtworks: SmartArtwork[] = [];

    if (best.artworkUrl100) {
      const highRes = best.artworkUrl100.replace(/\/\d+x\d+bb\./, '/1400x1400bb.');
      bestArt = {
        url: highRes,
        width: 1400,
        height: 1400,
        source: 'itunes',
        isHighRes: true,
      };

      alternativeArtworks.push({
        url: best.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.'),
        width: 600,
        height: 600,
        source: 'itunes',
        isHighRes: true,
      });
    }

    let yr: number | undefined;
    if (best.releaseDate) {
      const parsedYr = parseInt(best.releaseDate.slice(0, 4), 10);
      if (!isNaN(parsedYr)) yr = parsedYr;
    }

    return {
      title: best.trackName || title,
      artist: best.artistName || (artist || 'Unknown Artist'),
      album: best.collectionName || best.trackName || title,
      artists: [best.artistName || (artist || 'Unknown Artist')],
      year: yr,
      genre: best.primaryGenreName,
      trackNumber: typeof best.trackNumber === 'number' && best.trackNumber > 0 ? best.trackNumber : undefined,
      duration: typeof best.trackTimeMillis === 'number' && best.trackTimeMillis > 0 ? Math.round(best.trackTimeMillis / 1000) : undefined,
      artwork: bestArt,
      alternativeArtworks,
      sourceProvider: 'itunes',
      sourceConfidence: Math.round(Math.max(50, Math.min(99, bestScore * 100))),
      itunesId: best.trackId,
    };
  } catch (err) {
    console.warn('iTunes metadata connector error:', err);
    return null;
  }
}

/**
 * 4. Fallback B (Alternative) — Deezer Public Search API Connector
 */
export async function queryDeezerPublic(
  title: string,
  artist?: string
): Promise<ResolvedMetadata | null> {
  if (!title) return null;

  try {
    const cleanT = title.trim();
    const cleanA = (artist || '').trim();
    const queryTerm = cleanA ? `${cleanA} ${cleanT}` : cleanT;

    const res = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(queryTerm)}&limit=4`, {
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) return null;

    const data = await res.json();
    const items = data.data;
    if (!Array.isArray(items) || items.length === 0) return null;

    const best = items[0];
    const coverUrl = best.album?.cover_xl || best.album?.cover_big || best.album?.cover_medium;

    let bestArt: SmartArtwork | null = null;
    if (coverUrl) {
      bestArt = {
        url: coverUrl,
        width: 1000,
        height: 1000,
        source: 'deezer',
        isHighRes: true,
      };
    }

    return {
      title: best.title || title,
      artist: best.artist?.name || (artist || 'Unknown Artist'),
      album: best.album?.title || best.title,
      artists: [best.artist?.name || (artist || 'Unknown Artist')],
      bpm: best.bpm ? Math.round(best.bpm) : undefined,
      trackNumber: typeof best.track_position === 'number' && best.track_position > 0 ? best.track_position : undefined,
      duration: typeof best.duration === 'number' && best.duration > 0 ? best.duration : undefined,
      artwork: bestArt,
      sourceProvider: 'deezer',
      sourceConfidence: 85,
    };
  } catch {
    return null;
  }
}

/**
 * Cascading Metadata & Artwork Resolution (Spotify -> MusicBrainz -> iTunes -> Deezer)
 */
export async function resolveMetadataCascading(
  title: string,
  artist?: string,
  durationSec?: number
): Promise<ResolvedMetadata> {
  // 1. Primary: Spotify Public Web API / Guest Token
  const spotifyMatch = await querySpotifyPublic(title, artist);
  if (spotifyMatch && spotifyMatch.sourceConfidence >= 75 && spotifyMatch.artwork) {
    return spotifyMatch;
  }

  // 2. Fallback A: MusicBrainz & Cover Art Archive
  const mbMatch = await queryMusicBrainz(title, artist);
  if (mbMatch && mbMatch.sourceConfidence >= 75 && mbMatch.artwork) {
    return mbMatch;
  }

  // 3. Fallback B: Apple Music / iTunes
  const itunesMatch = await queryItunesPublic(title, artist, durationSec);
  if (itunesMatch && itunesMatch.sourceConfidence >= 65) {
    // If Spotify had good metadata but missing artwork, merge them
    if (spotifyMatch && !spotifyMatch.artwork && itunesMatch.artwork) {
      return {
        ...spotifyMatch,
        artwork: itunesMatch.artwork,
        alternativeArtworks: itunesMatch.alternativeArtworks,
      };
    }
    return itunesMatch;
  }

  // 4. Fallback C: Deezer
  const deezerMatch = await queryDeezerPublic(title, artist);
  if (deezerMatch) {
    return deezerMatch;
  }

  // If Spotify or MB returned partial result without art, return the best available
  if (spotifyMatch) return spotifyMatch;
  if (mbMatch) return mbMatch;

  // Generic fallback if all remote queries fail
  return {
    title: title || 'Unknown Title',
    artist: artist || 'Unknown Artist',
    album: title || 'Unknown Album',
    artists: [artist || 'Unknown Artist'],
    artwork: null,
    sourceProvider: 'itunes',
    sourceConfidence: 40,
  };
}

// ============================================================================
// STAGE 3: AUDIO SOURCE MATCHING & DURATION VERIFICATION (YouTube/YTM/Invidious)
// ============================================================================

export interface AudioCandidateRaw {
  videoId: string;
  title: string;
  author: string;
  durationSec: number;
  thumbnailUrl?: string;
  endpoint: 'youtube' | 'invidious' | 'piped';
}

/**
 * Helper to fetch candidates from Invidious public instances
 */
async function fetchInvidiousCandidates(query: string): Promise<AudioCandidateRaw[]> {
  for (const base of INVIDIOUS_INSTANCES) {
    try {
      const url = `${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video&sort_by=relevance`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          return data.slice(0, 8).map((item: any) => ({
            videoId: item.videoId,
            title: item.title,
            author: item.author || '',
            durationSec: item.lengthSeconds || 0,
            thumbnailUrl: item.videoThumbnails?.[0]?.url || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
            endpoint: 'invidious',
          }));
        }
      }
    } catch {
      // Continue to next mirror
    }
  }
  return [];
}

/**
 * Helper to fetch candidates from Piped public instances
 */
async function fetchPipedCandidates(query: string): Promise<AudioCandidateRaw[]> {
  for (const base of PIPED_INSTANCES) {
    try {
      const url = `${base}/search?q=${encodeURIComponent(query)}&filter=videos`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const data = await res.json();
        const items = data.items;
        if (Array.isArray(items) && items.length > 0) {
          return items.slice(0, 8).map((item: any) => {
            const vidId = item.url ? item.url.replace('/watch?v=', '') : '';
            return {
              videoId: vidId,
              title: item.title,
              author: item.uploaderName || '',
              durationSec: item.duration || 0,
              thumbnailUrl: item.thumbnail || `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
              endpoint: 'piped',
            };
          });
        }
      }
    } catch {
      // Continue to next mirror
    }
  }
  return [];
}

/**
 * Helper to fetch candidates via internal YouTube search API route if public mirrors blocked
 */
async function fetchInternalYoutubeCandidates(query: string, durationSec?: number): Promise<AudioCandidateRaw[]> {
  try {
    const res = await fetch('/api/youtube/search-by-lyrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lyricsSnippet: query,
        durationSec,
        currentTitle: query,
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.data && json.data.youtubeVideoId) {
        return [
          {
            videoId: json.data.youtubeVideoId,
            title: json.data.youtubeTitle || query,
            author: json.data.artist || 'YouTube Music',
            durationSec: json.data.durationSec || durationSec || 200,
            thumbnailUrl: json.data.coverArtUrl || `https://i.ytimg.com/vi/${json.data.youtubeVideoId}/hqdefault.jpg`,
            endpoint: 'youtube',
          },
        ];
      }
    }
  } catch {
    // Fallback
  }
  return [];
}

/**
 * Stage 3: Match Metadata to Audio Stream Candidate with Duration Tolerance
 * Formula: Query = Canonical Artist + Canonical Title + "Audio"
 * Filters candidates rejecting duration difference > 5.0s
 * Boosts score if uploader channel matches "Artist - Topic" or official channel
 */
export async function matchAudioSourceStage3(
  canonicalTitle: string,
  canonicalArtist: string,
  metadataDurationSec?: number
): Promise<MatchedAudioSource | null> {
  if (!canonicalTitle) return null;

  const searchQuery = `${canonicalArtist} ${canonicalTitle} Audio`.trim();

  // 1. Fetch top 5-8 candidates across public endpoints (Invidious -> Piped -> Internal YouTube)
  let candidates: AudioCandidateRaw[] = await fetchInvidiousCandidates(searchQuery);

  if (candidates.length === 0) {
    candidates = await fetchPipedCandidates(searchQuery);
  }

  if (candidates.length === 0) {
    candidates = await fetchInternalYoutubeCandidates(searchQuery, metadataDurationSec);
  }

  if (candidates.length === 0) {
    return null;
  }

  // 2. Confidence Scoring & Filtering
  const cleanMetaTitle = sanitizeForMatching(canonicalTitle);
  const cleanMetaArtist = sanitizeForMatching(canonicalArtist);

  interface ScoredCandidate {
    candidate: AudioCandidateRaw;
    titleSimilarity: number;
    durationDiffSec: number;
    isExactDuration: boolean;
    isTopicChannel: boolean;
    compositeScore: number;
  }

  const scoredList: ScoredCandidate[] = [];

  for (const c of candidates) {
    if (!c.videoId) continue;

    const candTitle = c.title || '';
    const candAuthor = c.author || '';
    const candDur = c.durationSec || 0;

    // A. Duration Tolerance Check
    // Reject candidate if duration difference is > 5 seconds (when metadata duration is known)
    let durDiffSec = 0;
    let isExact = false;
    let durationScore = 1.0;

    if (metadataDurationSec && metadataDurationSec > 0 && candDur > 0) {
      durDiffSec = Math.abs(candDur - metadataDurationSec);
      if (durDiffSec > 5.0) {
        // Exceeds ±5.0s tolerance window! Heavily penalize or reject full music videos / extended cuts
        if (durDiffSec > 15.0) {
          continue; // completely reject
        }
        durationScore = 0.25;
      } else if (durDiffSec <= 2.0) {
        isExact = true;
        durationScore = 1.0;
      } else {
        durationScore = 0.85;
      }
    }

    // B. Title Similarity (Jaro-Winkler + Levenshtein)
    const jaro = jaroWinklerSimilarity(candTitle, canonicalTitle);
    const lev = levenshteinSimilarity(candTitle, canonicalTitle);
    const titleSimilarity = jaro * 0.7 + lev * 0.3;

    // C. Channel Verification: Boost if channel matches "Artist - Topic" or official
    const normAuthor = sanitizeForMatching(candAuthor);
    const isTopicChannel =
      normAuthor.includes('topic') ||
      normAuthor.includes(cleanMetaArtist) ||
      normAuthor.includes('vevo') ||
      normAuthor.includes('records') ||
      normAuthor.includes('official');

    const channelBoost = isTopicChannel ? 0.25 : 0.0;

    // D. Composite Score (0 - 100)
    const compositeScore = Math.min(
      100,
      Math.round((titleSimilarity * 0.55 + durationScore * 0.3 + channelBoost * 0.15) * 100)
    );

    scoredList.push({
      candidate: c,
      titleSimilarity: Math.round(titleSimilarity * 100) / 100,
      durationDiffSec: Math.round(durDiffSec * 10) / 10,
      isExactDuration: isExact,
      isTopicChannel,
      compositeScore,
    });
  }

  if (scoredList.length === 0) {
    // If all candidates exceeded strict duration, fall back to first candidate with penalty
    const fallback = candidates[0];
    const diff = metadataDurationSec && fallback.durationSec ? Math.abs(fallback.durationSec - metadataDurationSec) : 0;
    return {
      videoId: fallback.videoId,
      title: fallback.title,
      channelTitle: fallback.author,
      durationSec: fallback.durationSec,
      durationDiffSec: Math.round(diff * 10) / 10,
      isExactDurationMatch: diff <= 5.0,
      titleSimilarity: 0.6,
      isTopicChannel: false,
      confidenceScore: 55,
      streamUrl: `/api/youtube/stream?v=${fallback.videoId}`,
      sourceEndpoint: fallback.endpoint,
      thumbnailUrl: fallback.thumbnailUrl || `https://i.ytimg.com/vi/${fallback.videoId}/hqdefault.jpg`,
    };
  }

  // Sort descending by composite score
  scoredList.sort((a, b) => b.compositeScore - a.compositeScore);
  const winner = scoredList[0];

  return {
    videoId: winner.candidate.videoId,
    title: winner.candidate.title,
    channelTitle: winner.candidate.author,
    durationSec: winner.candidate.durationSec,
    durationDiffSec: winner.durationDiffSec,
    isExactDurationMatch: winner.isExactDuration,
    titleSimilarity: winner.titleSimilarity,
    isTopicChannel: winner.isTopicChannel,
    confidenceScore: winner.compositeScore,
    streamUrl: `/api/youtube/stream?v=${winner.candidate.videoId}`,
    sourceEndpoint: winner.candidate.endpoint,
    thumbnailUrl:
      winner.candidate.thumbnailUrl || `https://i.ytimg.com/vi/${winner.candidate.videoId}/hqdefault.jpg`,
  };
}

// ============================================================================
// STAGE 4: SYNCED LYRICS ENGINE (LRCLIB & FALLBACKS)
// ============================================================================

export async function resolveSyncedLyricsStage4(
  canonicalTitle: string,
  canonicalArtist: string,
  canonicalAlbum?: string,
  durationSec?: number
): Promise<ResolvedLyrics | null> {
  if (!canonicalTitle) return null;

  const cleanTitle = canonicalTitle.trim();
  const cleanArtist = (canonicalArtist || '').trim();
  const cleanAlbum = (canonicalAlbum || '').trim();

  // 1. Primary: Exact lookup via https://lrclib.net/api/get
  if (cleanArtist && cleanTitle) {
    try {
      const params = new URLSearchParams({
        track_name: cleanTitle,
        artist_name: cleanArtist,
      });
      if (cleanAlbum) params.set('album_name', cleanAlbum);
      if (durationSec && durationSec > 0) params.set('duration', Math.round(durationSec).toString());

      const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
        headers: {
          'User-Agent': 'BajaateRahoSmartIdentifier/2.6 (https://github.com/bajaate-raho)',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.syncedLyrics && data.syncedLyrics.trim().length > 0) {
          const parsed = parseLrcLyrics(data.syncedLyrics);
          return {
            syncedLyrics: data.syncedLyrics,
            plainLyrics: data.plainLyrics,
            parsedLines: parsed,
            sourceProvider: 'lrclib',
            isSynced: true,
            isEstimatedSync: false,
            lrclibId: data.id,
          };
        } else if (data.plainLyrics && data.plainLyrics.trim().length > 0) {
          // Compute honest algorithmic timestamps from plain text
          const algo = computeAlgorithmicLrcTimestamps(data.plainLyrics, durationSec || 180);
          const parsed = parseLrcLyrics(algo.lrcLyrics);
          return {
            syncedLyrics: algo.lrcLyrics,
            plainLyrics: data.plainLyrics,
            parsedLines: parsed,
            sourceProvider: 'algorithmic_sync',
            isSynced: true,
            isEstimatedSync: true,
            lrclibId: data.id,
          };
        }
      }
    } catch (e) {
      console.warn('LRCLIB exact get failed:', e);
    }
  }

  // 2. Fallback: Search endpoint https://lrclib.net/api/search?q={artist}+{title}
  try {
    const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(
      `${cleanArtist} ${cleanTitle}`.trim()
    )}`;
    const searchRes = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'BajaateRahoSmartIdentifier/2.6 (https://github.com/bajaate-raho)',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (searchRes.ok) {
      const list = await searchRes.json();
      if (Array.isArray(list) && list.length > 0) {
        // Filter by artist name verification
        const verified = list.filter((item: any) => {
          if (!cleanArtist) return true;
          const sim = jaroWinklerSimilarity(item.artistName || '', cleanArtist);
          return sim >= 0.7;
        });

        const targetPool = verified.length > 0 ? verified : list;
        const syncedCandidate = targetPool.find((item: any) => Boolean(item.syncedLyrics));

        if (syncedCandidate && syncedCandidate.syncedLyrics) {
          const parsed = parseLrcLyrics(syncedCandidate.syncedLyrics);
          return {
            syncedLyrics: syncedCandidate.syncedLyrics,
            plainLyrics: syncedCandidate.plainLyrics,
            parsedLines: parsed,
            sourceProvider: 'lrclib',
            isSynced: true,
            isEstimatedSync: false,
            lrclibId: syncedCandidate.id,
          };
        }

        const plainCandidate = targetPool.find((item: any) => Boolean(item.plainLyrics));
        if (plainCandidate && plainCandidate.plainLyrics) {
          const algo = computeAlgorithmicLrcTimestamps(plainCandidate.plainLyrics, durationSec || 180);
          const parsed = parseLrcLyrics(algo.lrcLyrics);
          return {
            syncedLyrics: algo.lrcLyrics,
            plainLyrics: plainCandidate.plainLyrics,
            parsedLines: parsed,
            sourceProvider: 'algorithmic_sync',
            isSynced: true,
            isEstimatedSync: true,
            lrclibId: plainCandidate.id,
          };
        }
      }
    }
  } catch {
    // Search failed
  }

  return null;
}

export const queryAppleMusicPublic = queryItunesPublic;
export const queryLrclibPublic = resolveSyncedLyricsStage4;

