/**
 * API Connector Services for Smart Identification Engine
 * Zero-cost, unauthenticated public API connectors:
 * - YouTube Music Innertube API (WEB_REMIX Client - 100% catalog coverage)
 * - Spotify Public Web API / Guest Token & Search Proxy
 * - Apple Music / iTunes Search (1400x1400 Studio Master Artwork)
 * - LRCLIB Synced Lyrics Engine
 * - MusicBrainz (Optional secondary fallback)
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
  sanitizeForMatching,
} from './normalization';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { computeAlgorithmicLrcTimestamps } from '@/lib/audio/lyricsService';
import { safeEncodeURIComponent } from '@/lib/utils/safeUri';
import { runLyricsVideoSearchTask } from '@/lib/ai/tasks/lyricsVideoSearch';

// Guest token cache for Spotify
let cachedSpotifyGuestToken: { token: string; expiresAt: number } | null = null;

// ============================================================================
// STAGE 2: METADATA & ARTWORK CONNECTORS
// ============================================================================

/**
 * 1. YouTube Music Innertube Connector (`WEB_REMIX` Client)
 * Zero-cost, unauthenticated official song catalog search.
 * Extremely high hit-rate for Desi, regional, OST, bootlegs, and unreleased singles.
 */
export async function queryYouTubeMusicCandidates(
  title: string,
  artist?: string,
  targetDurationSec?: number,
  limit: number = 8
): Promise<Array<ResolvedMetadata & { ytmVideoId?: string; durationDiffSec?: number; isExactMatch?: boolean }>> {
  if (!title) return [];

  try {
    const cleanT = title.trim();
    const cleanA = (artist || '').trim();
    const queryTerm = cleanA ? `${cleanA} ${cleanT}` : cleanT;

    let items: any[] = [];

    // Attempt via Next.js server proxy first (avoids browser CORS)
    try {
      const proxyRes = await fetch('/api/remote/ytm-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: queryTerm, limit }),
        signal: AbortSignal.timeout(5000),
      });

      if (proxyRes.ok) {
        const json = await proxyRes.json();
        if (Array.isArray(json.results) && json.results.length > 0) {
          items = json.results;
        }
      }
    } catch {
      // Fallback
    }

    if (items.length === 0) return [];

    const candidates: Array<ResolvedMetadata & { ytmVideoId?: string; durationDiffSec?: number; isExactMatch?: boolean }> = [];

    for (const item of items) {
      const itemTitle = item.title || '';
      const itemArtist = item.artist || '';
      const itemDur = item.durationSec || 0;

      const titleSim = jaroWinklerSimilarity(itemTitle, cleanT);
      const artistSim = cleanA ? jaroWinklerSimilarity(itemArtist, cleanA) : 0.85;

      let durScore = 1.0;
      let diffSec: number | undefined;
      let isExact = false;

      if (targetDurationSec && targetDurationSec > 0 && itemDur > 0) {
        diffSec = Math.round(Math.abs(itemDur - targetDurationSec) * 10) / 10;
        if (diffSec <= 2.5) {
          durScore = 1.0;
          isExact = true;
        } else if (diffSec <= 6.0) {
          durScore = 0.85;
        } else if (diffSec <= 15.0) {
          durScore = 0.65;
        } else {
          durScore = 0.35;
        }
      }

      const compositeScore = titleSim * 0.45 + artistSim * 0.25 + durScore * 0.3;
      const confidence = Math.round(Math.max(40, Math.min(99, compositeScore * 100)));

      let artwork: SmartArtwork | null = null;
      if (item.thumbnailUrl) {
        artwork = {
          url: item.thumbnailUrl,
          width: 1080,
          height: 1080,
          source: 'ytm',
          isHighRes: true,
        };
      }

      candidates.push({
        title: item.title || title,
        artist: item.artist || (artist || 'Unknown Artist'),
        album: item.album || item.title || title,
        artists: [item.artist || (artist || 'Unknown Artist')],
        duration: itemDur > 0 ? itemDur : undefined,
        durationDiffSec: diffSec,
        isExactMatch: isExact,
        artwork,
        alternativeArtworks: artwork ? [artwork] : [],
        sourceProvider: 'ytm',
        sourceConfidence: confidence,
        ytmVideoId: item.videoId,
        externalUrl: `https://music.youtube.com/watch?v=${item.videoId}`,
      });
    }

    // Sort by confidence descending
    candidates.sort((a, b) => b.sourceConfidence - a.sourceConfidence);
    return candidates.slice(0, limit);
  } catch (err) {
    console.warn('YouTube Music connector error:', err);
    return [];
  }
}

export async function queryYouTubeMusic(
  title: string,
  artist?: string,
  targetDurationSec?: number
): Promise<(ResolvedMetadata & { ytmVideoId?: string; durationDiffSec?: number; isExactMatch?: boolean }) | null> {
  const candidates = await queryYouTubeMusicCandidates(title, artist, targetDurationSec, 1);
  return candidates[0] || null;
}

/**
 * 2. Spotify Public Web API Connector (Spotube-style zero-cost guest token)
 * Fetches standardized metadata, ISRC codes, and 640x640 album artwork.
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
      // Fetch fresh anonymous guest token
      try {
        const tokenRes = await fetch(
          'https://open.spotify.com/get_access_token?reason=transport&productType=web_player',
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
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
        // Direct browser CORS fallback to local route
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

    const cleanT = title.trim();
    const cleanA = (artist || '').trim();
    const queryTerm = cleanA ? `track:${cleanT} artist:${cleanA}` : `track:${cleanT}`;

    let items: any[] = [];

    // Attempt direct search if token exists
    if (token) {
      try {
        const searchUrl = `https://api.spotify.com/v1/search?type=track&limit=5&q=${safeEncodeURIComponent(
          queryTerm
        )}`;

        const res = await fetch(searchUrl, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(4500),
        });

        if (res.ok) {
          const data = await res.json();
          items = data?.tracks?.items || [];
        }
      } catch {
        // Direct call failed (possible CORS in browser)
      }
    }

    // Server-side proxy fallback
    if (items.length === 0) {
      try {
        const proxyRes = await fetch(
          `/api/remote/spotify-public?action=search&q=${safeEncodeURIComponent(
            cleanA ? `${cleanA} ${cleanT}` : cleanT
          )}`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (proxyRes.ok) {
          const data = await proxyRes.json();
          items = data?.tracks?.items || [];
        }
      } catch {
        // Proxy failed
      }
    }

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
 * 3. Apple Music / iTunes Search API Connector
 * 100% Zero-Cost, unauthenticated, full CORS browser support, delivers 1400x1400+ Studio Master Artwork.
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

    const itunesUrl = `https://itunes.apple.com/search?term=${safeEncodeURIComponent(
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
        if (diff <= 4.0) {
          durScore = 1.0;
        } else if (diff <= 10.0) {
          durScore = 0.75;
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
 * 4. MusicBrainz & Cover Art Archive (Secondary Fallback)
 */
export async function queryMusicBrainz(
  title: string,
  artist?: string
): Promise<ResolvedMetadata | null> {
  if (!title) return null;

  try {
    const cleanT = title.trim();
    const cleanA = (artist || '').trim();

    const queryParam = cleanA
      ? `recording:"${cleanT}" AND artist:"${cleanA}"`
      : `recording:"${cleanT}"`;

    const url = `https://musicbrainz.org/ws/2/recording/?query=${safeEncodeURIComponent(
      queryParam
    )}&fmt=json&limit=3`;

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'BajaateRahoSmartIdentifier/3.0 (https://github.com/bajaate-raho)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
    });

    if (!res.ok) return null;

    const data = await res.json();
    const recordings = data.recordings;
    if (!Array.isArray(recordings) || recordings.length === 0) return null;

    const bestRec = recordings[0];
    const resolvedTitle = bestRec.title || title;
    const resolvedArtists = (bestRec['artist-credit'] || []).map(
      (ac: any) => ac.name || ac.artist?.name
    );
    const resolvedArtist = resolvedArtists.join(', ') || (artist || 'Unknown Artist');
    const releases: any[] = bestRec.releases || [];
    const releaseObj = releases[0];

    return {
      title: resolvedTitle,
      artist: resolvedArtist,
      album: releaseObj?.title || resolvedTitle,
      artists: resolvedArtists.length > 0 ? resolvedArtists : [resolvedArtist],
      artwork: null,
      sourceProvider: 'musicbrainz',
      sourceConfidence: 70,
      musicbrainzId: bestRec.id,
    };
  } catch {
    return null;
  }
}

/**
 * Multi-Source Composite Resolution Engine
 * Runs YouTube Music, Spotify, and Apple Music concurrently to construct the ultimate metadata payload:
 * - Discovery & Catalog breadth: YouTube Music + Spotify
 * - Studio Master Artwork (1400x1400): Apple Music
 * - Complete alternative artwork carousel (Apple, Spotify, YTM)
 */
export async function resolveMetadataCascading(
  title: string,
  artist?: string,
  durationSec?: number
): Promise<ResolvedMetadata & { candidates?: ResolvedMetadata[] }> {
  // Fire queries in parallel across YouTube Music, Spotify, and Apple Music
  const [ytmCandidatesResult, spotifyResult, itunesResult] = await Promise.allSettled([
    queryYouTubeMusicCandidates(title, artist, durationSec, 8),
    querySpotifyPublic(title, artist),
    queryItunesPublic(title, artist, durationSec),
  ]);

  const ytmCandidates =
    ytmCandidatesResult.status === 'fulfilled' && Array.isArray(ytmCandidatesResult.value)
      ? ytmCandidatesResult.value
      : [];
  const ytm = ytmCandidates[0] || null;
  const spotify = spotifyResult.status === 'fulfilled' ? spotifyResult.value : null;
  const itunes = itunesResult.status === 'fulfilled' ? itunesResult.value : null;

  // Build aggregated candidate list prioritizing YouTube media
  const discoveredCandidates: ResolvedMetadata[] = [];
  const seenKeys = new Set<string>();

  const addCandidate = (cand: ResolvedMetadata | null | undefined) => {
    if (!cand) return;
    const key = `${cand.title.trim().toLowerCase()}:::${cand.artist.trim().toLowerCase()}:::${cand.ytmVideoId || cand.spotifyId || ''}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      discoveredCandidates.push(cand);
    }
  };

  // 1. YouTube Music candidates (highest catalog coverage and playable streams)
  ytmCandidates.forEach(addCandidate);
  // 2. High-res studio master from iTunes/Apple Music
  if (itunes) addCandidate(itunes);
  // 3. Spotify match
  if (spotify) addCandidate(spotify);

  // Compile all discovered artworks into an interactive carousel
  const allArtworks: SmartArtwork[] = [];
  const seenUrls = new Set<string>();

  const addArt = (art: SmartArtwork | null | undefined) => {
    if (art && art.url && !seenUrls.has(art.url)) {
      seenUrls.add(art.url);
      allArtworks.push(art);
    }
  };

  // 1. Apple Music 1400x1400 Studio Master is prioritized as highest visual fidelity
  if (itunes?.artwork) addArt(itunes.artwork);
  if (spotify?.artwork) addArt(spotify.artwork);
  ytmCandidates.forEach((c) => {
    if (c.artwork) addArt(c.artwork);
  });

  // Add lower-res variants
  (itunes?.alternativeArtworks || []).forEach(addArt);
  (spotify?.alternativeArtworks || []).forEach(addArt);
  if (ytm?.alternativeArtworks) ytm.alternativeArtworks.forEach(addArt);

  const primaryArtwork = allArtworks.length > 0 ? allArtworks[0] : null;

  let baseResult: ResolvedMetadata;

  // Select canonical metadata based on highest confidence and cleanest formatting
  if (spotify && spotify.sourceConfidence >= 75) {
    baseResult = {
      ...spotify,
      artwork: primaryArtwork || spotify.artwork,
      alternativeArtworks: allArtworks,
      genre: spotify.genre || itunes?.genre,
      year: spotify.year || itunes?.year,
      ytmVideoId: ytm?.ytmVideoId,
      itunesId: itunes?.itunesId,
      sourceConfidence: Math.max(spotify.sourceConfidence, itunes?.sourceConfidence || 0),
    };
  } else if (ytm && ytm.sourceConfidence >= 65) {
    baseResult = {
      ...ytm,
      album: ytm.album || itunes?.album || spotify?.album || title,
      genre: itunes?.genre || spotify?.genre,
      year: itunes?.year || spotify?.year,
      artwork: primaryArtwork || ytm.artwork,
      alternativeArtworks: allArtworks,
      spotifyId: spotify?.spotifyId,
      itunesId: itunes?.itunesId,
      isrc: spotify?.isrc,
      sourceConfidence: Math.max(ytm.sourceConfidence, itunes?.sourceConfidence || 0),
    };
  } else if (itunes && itunes.sourceConfidence >= 60) {
    baseResult = {
      ...itunes,
      artwork: primaryArtwork || itunes.artwork,
      alternativeArtworks: allArtworks,
      ytmVideoId: ytm?.ytmVideoId,
      spotifyId: spotify?.spotifyId,
    };
  } else {
    // Fallback to secondary MusicBrainz if everything else failed
    const mb = await queryMusicBrainz(title, artist);
    if (mb) {
      baseResult = {
        ...mb,
        artwork: primaryArtwork,
        alternativeArtworks: allArtworks,
      };
    } else {
      // Return base info if offline
      baseResult = {
        title: title || 'Unknown Title',
        artist: artist || 'Unknown Artist',
        album: title || 'Unknown Album',
        artists: [artist || 'Unknown Artist'],
        artwork: primaryArtwork,
        alternativeArtworks: allArtworks,
        sourceProvider: 'ytm',
        sourceConfidence: 45,
      };
    }
  }

  return {
    ...baseResult,
    candidates: discoveredCandidates,
  };
}

// ============================================================================
// STAGE 3: AUDIO SOURCE MATCHING & DURATION VERIFICATION (YouTube Music)
// ============================================================================

/**
 * Stage 3: Match Metadata to Official Audio Stream Candidate with Duration Tolerance
 * Eliminates broken Invidious/Piped public relays and queries official YouTube Music directly.
 */
export async function matchAudioSourceStage3(
  canonicalTitle: string,
  canonicalArtist: string,
  metadataDurationSec?: number
): Promise<MatchedAudioSource | null> {
  if (!canonicalTitle) return null;

  try {
    // 1. Direct YouTube Music official search
    const ytmMatch = await queryYouTubeMusic(canonicalTitle, canonicalArtist, metadataDurationSec);

    if (ytmMatch && ytmMatch.ytmVideoId) {
      const matchDur = ytmMatch.duration || 0;
      const diff = metadataDurationSec && matchDur > 0 ? Math.abs(matchDur - metadataDurationSec) : 0;
      const isExact = diff <= 2.5;

      return {
        videoId: ytmMatch.ytmVideoId,
        title: ytmMatch.title,
        channelTitle: ytmMatch.artist,
        durationSec: matchDur,
        durationDiffSec: Math.round(diff * 10) / 10,
        isExactDurationMatch: isExact,
        titleSimilarity: 0.95,
        isTopicChannel: true,
        confidenceScore: isExact ? 98 : diff <= 6.0 ? 88 : 75,
        streamUrl: `/api/youtube/stream?v=${ytmMatch.ytmVideoId}`,
        sourceEndpoint: 'ytm',
        thumbnailUrl: ytmMatch.artwork?.url || `https://i.ytimg.com/vi/${ytmMatch.ytmVideoId}/hqdefault.jpg`,
      };
    }

    // 2. Fallback to client-side lyric/audio search task
    const lyricSearchRes = await runLyricsVideoSearchTask(
      `${canonicalArtist} ${canonicalTitle}`,
      metadataDurationSec,
      canonicalTitle
    );

    if (lyricSearchRes.success && lyricSearchRes.data?.youtubeVideoId) {
      const vidId = lyricSearchRes.data.youtubeVideoId;
      const dur = lyricSearchRes.data.durationSec || metadataDurationSec || 200;
      const diff = metadataDurationSec ? Math.abs(dur - metadataDurationSec) : 0;

      return {
        videoId: vidId,
        title: lyricSearchRes.data.youtubeTitle || canonicalTitle,
        channelTitle: lyricSearchRes.data.artist || canonicalArtist,
        durationSec: dur,
        durationDiffSec: Math.round(diff * 10) / 10,
        isExactDurationMatch: diff <= 3.0,
        titleSimilarity: 0.85,
        isTopicChannel: false,
        confidenceScore: 80,
        streamUrl: `/api/youtube/stream?v=${vidId}`,
        sourceEndpoint: 'youtube',
        thumbnailUrl: lyricSearchRes.data.coverArtUrl || `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
      };
    }
  } catch (err) {
    console.warn('Audio source matching error:', err);
  }

  return null;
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
          'User-Agent': 'BajaateRahoSmartIdentifier/3.0 (https://github.com/bajaate-raho)',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.syncedLyrics) {
          const parsed = parseLrcLyrics(data.syncedLyrics);
          return {
            syncedLyrics: data.syncedLyrics,
            plainLyrics: data.plainLyrics,
            parsedLines: parsed.map((p) => ({ timeMs: p.timeMs, text: p.text })),
            sourceProvider: 'lrclib',
            isSynced: true,
            isEstimatedSync: false,
            lrclibId: data.id,
          };
        } else if (data.plainLyrics) {
          const algo = computeAlgorithmicLrcTimestamps(data.plainLyrics, durationSec || 210);
          const parsed = parseLrcLyrics(algo.lrcLyrics);
          return {
            plainLyrics: data.plainLyrics,
            syncedLyrics: algo.lrcLyrics,
            parsedLines: parsed.map((p) => ({ timeMs: p.timeMs, text: p.text })),
            sourceProvider: 'algorithmic_sync',
            isSynced: true,
            isEstimatedSync: true,
            lrclibId: data.id,
          };
        }
      }
    } catch {
      // Continue to search endpoint
    }
  }

  // 2. Search fallback via https://lrclib.net/api/search
  try {
    const q = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
    const res = await fetch(`https://lrclib.net/api/search?q=${safeEncodeURIComponent(q)}`, {
      headers: {
        'User-Agent': 'BajaateRahoSmartIdentifier/3.0 (https://github.com/bajaate-raho)',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length > 0) {
        const synced = list.find((item: any) => item.syncedLyrics);
        const match = synced || list[0];

        if (match.syncedLyrics) {
          const parsed = parseLrcLyrics(match.syncedLyrics);
          return {
            syncedLyrics: match.syncedLyrics,
            plainLyrics: match.plainLyrics,
            parsedLines: parsed.map((p) => ({ timeMs: p.timeMs, text: p.text })),
            sourceProvider: 'lrclib',
            isSynced: true,
            isEstimatedSync: false,
            lrclibId: match.id,
          };
        } else if (match.plainLyrics) {
          const algo = computeAlgorithmicLrcTimestamps(match.plainLyrics, durationSec || 210);
          const parsed = parseLrcLyrics(algo.lrcLyrics);
          return {
            plainLyrics: match.plainLyrics,
            syncedLyrics: algo.lrcLyrics,
            parsedLines: parsed.map((p) => ({ timeMs: p.timeMs, text: p.text })),
            sourceProvider: 'algorithmic_sync',
            isSynced: true,
            isEstimatedSync: true,
            lrclibId: match.id,
          };
        }
      }
    }
  } catch {
    // Both failed
  }

  return null;
}
