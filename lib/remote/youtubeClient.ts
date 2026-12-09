'use client';

/*
 * Provide youtube client logic for remote.
 * Keep this remote behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/native/desktopBridge.ts`.
 */

import { Track } from '@/types/audio';
import { isTauri } from '@/lib/native/desktopBridge';
import { safeEncodeURIComponent } from '@/lib/utils/safeUri';

interface TauriHttpResponse {
  status: number;
  ok: boolean;
  body: string;
  bodyBase64?: string;
  headers: Record<string, string>;
}

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

export async function tauriHttpRequest(payload: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  responseType?: 'text' | 'base64';
  maxResponseBytes?: number;
}): Promise<TauriHttpResponse> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<TauriHttpResponse>('tauri_http_request', { payload });
}

/** Fetches bounded binary response bodies through native HTTP in static Tauri builds. */
export async function fetchBinaryThroughTauri(
  url: string,
  options: { headers?: Record<string, string>; timeoutMs?: number; maxResponseBytes?: number } = {}
): Promise<Blob | null> {
  if (!isTauri()) return null;
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('The audio provider did not return a direct HTTP audio link. Refresh the track and retry.');
  }

  const response = await tauriHttpRequest({
    url,
    headers: options.headers,
    timeoutMs: options.timeoutMs ?? 30_000,
    responseType: 'base64',
    maxResponseBytes: options.maxResponseBytes ?? 128 * 1024 * 1024,
  });
  if (!response.ok) {
    const status = response.status;
    if (status === 401 || status === 403 || status === 410) {
      throw new Error(`The audio host rejected this stream link (HTTP ${status}). It may have expired or the track may be restricted; refresh the stream and retry.`);
    }
    if (status === 404) throw new Error('The audio host no longer has this track (HTTP 404). Refresh the song details and retry.');
    if (status === 429) throw new Error('The audio host is rate-limiting downloads (HTTP 429). Wait a few minutes, then retry.');
    throw new Error(`The audio host returned HTTP ${status}. Check your connection and retry later.`);
  }
  if (!response.bodyBase64) {
    throw new Error('The audio host returned an empty response. The track may be unavailable; refresh it and retry.');
  }

  const contentType = response.headers['content-type']?.toLowerCase() || '';
  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    throw new Error(`The audio host returned ${contentType} instead of audio. The stream may be expired or restricted; refresh it and retry.`);
  }

  let decoded: string;
  try {
    decoded = atob(response.bodyBase64);
  } catch {
    throw new Error('The audio host returned data that could not be decoded. Refresh the stream and retry.');
  }
  const buffer = new ArrayBuffer(decoded.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  return new Blob([buffer], { type: contentType || 'application/octet-stream' });
}

/**
 * Fetches an external http(s) image as a `data:` URL using Tauri native HTTP
 * when running inside desktop builds (replacing `/api/remote/image-proxy`).
 */
export async function fetchImageAsDataUrlClient(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<string>('tauri_fetch_image_data_url', { url });
    } catch {
      return null;
    }
  }
  try {
    const res = await fetch(`/api/remote/image-proxy?url=${safeEncodeURIComponent(url)}`);
    if (!res.ok) return null;
    const blob = await res.blob();
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
    }
    return `data:${blob.type || 'image/jpeg'};base64,${btoa(binary)}`;
  } catch {
    return null;
  }
}

export interface YtmSearchItem {
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  durationSec: number;
  durationFormatted: string;
  thumbnailUrl: string;
}

function parseYtmSongResults(data: any, maxResults: number = 12): YtmSearchItem[] {
  const results: YtmSearchItem[] = [];
  try {
    const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs;
    if (!Array.isArray(tabs) || tabs.length === 0) return results;

    const sections = tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
    for (const section of sections) {
      const musicShelf = section?.musicShelfRenderer;
      if (!musicShelf || !Array.isArray(musicShelf.contents)) continue;

      for (const item of musicShelf.contents) {
        const renderer = item?.musicResponsiveListItemRenderer;
        if (!renderer) continue;

        const videoId =
          renderer.playlistItemData?.videoId ||
          renderer.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
            ?.playNavigationEndpoint?.watchEndpoint?.videoId;
        if (!videoId) continue;

        const flex0Runs =
          renderer.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs;
        const title = flex0Runs?.[0]?.text?.trim() || 'Unknown Title';

        const flex1Runs =
          renderer.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs;
        let artist = '';
        let album: string | undefined;
        let durationFormatted = '';
        let durationSec = 0;

        if (Array.isArray(flex1Runs)) {
          const runTexts = flex1Runs
            .map((r: any) => r?.text?.trim())
            .filter((t: string) => t && t !== '•' && t !== '·');

          if (runTexts.length >= 1) artist = runTexts[0];
          if (runTexts.length >= 2) {
            const lastItem = runTexts[runTexts.length - 1];
            if (lastItem.includes(':')) {
              durationFormatted = lastItem;
              if (runTexts.length >= 3) album = runTexts[1];
            } else {
              album = runTexts[1];
            }
          }
          if (durationFormatted) {
            const parts = durationFormatted.split(':').map((p) => parseInt(p, 10));
            if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
              durationSec = parts[0] * 60 + parts[1];
            } else if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
              durationSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
            }
          }
        }

        const thumbnails = renderer.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
        let rawThumbnail = thumbnails[thumbnails.length - 1]?.url || '';
        if (rawThumbnail) {
          rawThumbnail = rawThumbnail.replace(/=w\d+-h\d+/, '=w1080-h1080').replace(/=s\d+/, '=s1080');
        } else {
          rawThumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        }

        results.push({
          videoId,
          title,
          artist: artist || 'Unknown Artist',
          album: album || title,
          durationSec,
          durationFormatted,
          thumbnailUrl: rawThumbnail,
        });

        if (results.length >= maxResults) break;
      }
    }
  } catch {}
  return results;
}

/**
 * YouTube Music Innertube search (standalone in Tauri via `tauri_http_request`, `/api/remote/ytm-search` on web).
 */
export async function searchYouTubeMusicClient(
  query: string,
  limit: number = 12
): Promise<YtmSearchItem[]> {
  if (!query.trim()) return [];
  if (!isTauri()) {
    const res = await fetch('/api/remote/ytm-search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: query.trim(), limit }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.results) ? json.results : [];
  }

  try {
    const resp = await tauriHttpRequest({
      url: 'https://music.youtube.com/youtubei/v1/search',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': CHROME_UA,
        'X-YouTube-Client-Name': '67',
        'X-YouTube-Client-Version': '1.20240401.01.00',
        Origin: 'https://music.youtube.com',
        Referer: 'https://music.youtube.com/',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB_REMIX',
            clientVersion: '1.20240401.01.00',
            hl: 'en',
            gl: 'US',
          },
        },
        query: query.trim(),
        params: 'Eg-KAQwIABAAGAAgACgAMABqChAEEAMQCRAFEAo%3D',
      }),
      timeoutMs: 7000,
    });
    if (!resp.ok) return [];
    const data = JSON.parse(resp.body);
    return parseYtmSongResults(data, limit);
  } catch {
    return [];
  }
}

export async function fetchSpotifyGuestTokenClient(): Promise<{
  accessToken: string;
  expiresAt: number;
} | null> {
  if (!isTauri()) {
    const res = await fetch('/api/remote/spotify-public?action=token', {
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.accessToken
      ? { accessToken: data.accessToken, expiresAt: data.expiresAt || Date.now() + 3600000 }
      : null;
  }

  try {
    const resp = await tauriHttpRequest({
      url: 'https://open.spotify.com/get_access_token?reason=transport&productType=web_player',
      method: 'GET',
      headers: { 'User-Agent': CHROME_UA },
      timeoutMs: 6000,
    });
    if (!resp.ok) return null;
    const data = JSON.parse(resp.body);
    return data?.accessToken
      ? {
          accessToken: data.accessToken,
          expiresAt: data.accessTokenExpirationTimestampMs || Date.now() + 3600000,
        }
      : null;
  } catch {
    return null;
  }
}

export async function searchSpotifyPublicClient(query: string, token?: string): Promise<any[]> {
  if (!query.trim()) return [];
  if (!isTauri()) {
    const res = await fetch(
      `/api/remote/spotify-public?action=search&q=${safeEncodeURIComponent(query)}`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return data?.tracks?.items || [];
  }

  try {
    let activeToken = token;
    if (!activeToken) {
      const tok = await fetchSpotifyGuestTokenClient();
      activeToken = tok?.accessToken;
    }
    if (!activeToken) return [];
    const resp = await tauriHttpRequest({
      url: `https://api.spotify.com/v1/search?type=track&limit=5&q=${safeEncodeURIComponent(query)}`,
      method: 'GET',
      headers: { Authorization: `Bearer ${activeToken}` },
      timeoutMs: 6000,
    });
    if (!resp.ok) return [];
    const data = JSON.parse(resp.body);
    return data?.tracks?.items || [];
  } catch {
    return [];
  }
}

function extractYouTubeVideoId(urlOrId: string): string | null {
  if (!urlOrId || typeof urlOrId !== 'string') return null;
  const trimmed = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const regex =
    /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/|music\.youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/;
  const match = trimmed.match(regex);
  return match ? match[1] : null;
}

function cleanYouTubeTitleAndArtist(
  rawTitle: string,
  channelName: string
): { title: string; artist: string } {
  let cleaned = rawTitle
    .replace(
      /[\(\[\{]?(?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|hd|4k|mv|visualizer|stream)|music\s*video|audio|lyrics?|remaster(?:ed)?|4k|hd|hq|live\s*(?:at\s*[^)\]]+)?|video\s*clip)[\)\]\}]?/gi,
      ''
    )
    .replace(/\s*\|\s*.*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  let artist =
    channelName
      .replace(/ - Topic$/i, '')
      .replace(/VEVO$/i, '')
      .replace(/Official Channel$/i, '')
      .replace(/Records$/i, '')
      .trim() || 'YouTube Artist';

  for (const sep of [' - ', ' : ']) {
    if (cleaned.includes(sep)) {
      const parts = cleaned.split(sep);
      if (parts.length >= 2 && parts[0].trim() && parts.slice(1).join(sep).trim()) {
        artist = parts[0].trim();
        cleaned = parts.slice(1).join(sep).trim();
        break;
      }
    }
  }

  cleaned = cleaned.replace(/^["'“”]+|["'“”]+$/g, '').trim();
  return { title: cleaned || rawTitle, artist: artist || 'YouTube Artist' };
}

function parseIsoDuration(iso: string): number {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  return (
    parseInt(match[1] || '0', 10) * 3600 +
    parseInt(match[2] || '0', 10) * 60 +
    parseInt(match[3] || '0', 10)
  );
}

/**
 * YouTube URL / ID importer supporting both web (`/api/youtube/import`)
 * and standalone Tauri (`tauri_http_request`).
 */
export async function importYouTubeTrackClient(
  urlOrId: string
): Promise<{ success: boolean; track?: Track; error?: string }> {
  if (!isTauri()) {
    const res = await fetch('/api/youtube/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: urlOrId.trim() }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || 'Failed to extract video information' };
    }
    return { success: true, track: data.track };
  }

  const videoId = extractYouTubeVideoId(urlOrId);
  if (!videoId) {
    return {
      success: false,
      error:
        'Invalid YouTube link. Please paste a valid YouTube or YouTube Music video URL (e.g., https://youtu.be/... or https://youtube.com/watch?v=...)',
    };
  }

  let rawTitle = 'YouTube Audio Track';
  let authorName = 'YouTube';
  let durationSec = 210;
  let coverArt = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  try {
    const oembedResp = await tauriHttpRequest({
      url: `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
      headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
      timeoutMs: 6000,
    });
    if (oembedResp.ok) {
      const data = JSON.parse(oembedResp.body);
      if (data.title) rawTitle = data.title;
      if (data.author_name) authorName = data.author_name;
      if (data.thumbnail_url) coverArt = data.thumbnail_url;
    }
  } catch {}

  try {
    const pageResp = await tauriHttpRequest({
      url: `https://www.youtube.com/watch?v=${videoId}`,
      headers: { 'User-Agent': CHROME_UA, 'Accept-Language': 'en-US,en;q=0.9' },
      timeoutMs: 8000,
    });
    if (pageResp.ok) {
      const html = pageResp.body;
      const isoMatch = html.match(/itemprop="duration"\s+content="([^"]+)"/i);
      if (isoMatch?.[1]) {
        const parsed = parseIsoDuration(isoMatch[1]);
        if (parsed > 0) durationSec = parsed;
      }
      if (durationSec === 210) {
        const msMatch = html.match(/"approxDurationMs"\s*:\s*"(\d+)"/);
        if (msMatch?.[1]) {
          const parsed = Math.round(parseInt(msMatch[1], 10) / 1000);
          if (parsed > 0) durationSec = parsed;
        }
      }
      if (durationSec === 210) {
        const lenMatch = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
        if (lenMatch?.[1]) {
          const parsed = parseInt(lenMatch[1], 10);
          if (parsed > 0) durationSec = parsed;
        }
      }
    }
  } catch {}

  try {
    const maxRes = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
    const head = await tauriHttpRequest({ url: maxRes, method: 'HEAD', timeoutMs: 4000 });
    if (head.ok && head.status === 200) {
      coverArt = maxRes;
    }
  } catch {}

  const { title, artist } = cleanYouTubeTitleAndArtist(rawTitle, authorName);
  const track: Track = {
    id: `yt_${videoId}`,
    youtubeId: videoId,
    sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
    youtubeChannel: authorName,
    title,
    artist,
    album: authorName || 'Various Artists',
    duration: durationSec,
    coverArt,
    url: `/api/youtube/stream?v=${videoId}`,
    format: 'mp3',
    source: 'youtube',
    year: new Date().getFullYear(),
    genre: 'Pop / Melodic',
    bpm: 120,
    energy: 0.8,
    mood: ['Melodic', 'Vibrant'],
    addedAt: new Date().toISOString(),
    isFavorite: false,
    lrcLyrics: `[00:00.00] ${title} - ${artist}\n[00:06.00] ${title}\n[00:15.00] Enjoying seamless audio playback!`,
  };

  return { success: true, track };
}

const resolvedStreamUrlCache = new Map<string, { url: string; mimeType?: string; expiresAt: number }>();

/** Drop a cached signed stream URL after an audio host reports that it expired. */
export function invalidateResolvedYouTubeAudioStream(videoId: string) {
  resolvedStreamUrlCache.delete(videoId);
}

/** Return the codec container reported while resolving the URL, for correctly named desktop exports. */
export function getResolvedYouTubeAudioMimeType(videoId: string): string | undefined {
  const cached = resolvedStreamUrlCache.get(videoId);
  return cached && cached.expiresAt > Date.now() ? cached.mimeType : undefined;
}

const PIPED_INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://api.piped.yt',
  'https://pipedapi.tokhmi.xyz',
  'https://api.piped.privacydev.net',
];

const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://yt.artemislena.eu',
  'https://invidious.privacydev.net',
];

/**
 * Resolves a playable audio URL for a YouTube video ID.
 * On web, returns `/api/youtube/stream?v=<videoId>`.
 * In standalone Tauri builds (where `/api/*` is stripped), resolves a direct audio URL via
 * YouTube Innertube / Piped / Invidious through `tauri_http_request`.
 */
export async function resolveYouTubeAudioStreamUrl(
  videoId: string,
  onResolutionFailure?: (reason: string) => void
): Promise<string> {
  if (!videoId) return '';
  if (!isTauri()) {
    return `/api/youtube/stream?v=${videoId}`;
  }

  const cached = resolvedStreamUrlCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  const providerFailures: string[] = [];
  const errorSummary = (error: unknown) =>
    error instanceof Error && error.message ? error.message : 'network request failed';

  // 1. Try YouTube Innertube ANDROID client directly
  try {
    const resp = await tauriHttpRequest({
      url: 'https://www.youtube.com/youtubei/v1/player',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'com.google.android.youtube/19.29.37 (Linux; U; Android 11) gzip',
        'X-YouTube-Client-Name': '3',
        'X-YouTube-Client-Version': '19.29.37',
      },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName: 'ANDROID',
            clientVersion: '19.29.37',
            androidSdkVersion: 30,
            hl: 'en',
            gl: 'US',
          },
        },
      }),
      timeoutMs: 7000,
    });
    if (resp.ok) {
      const data = JSON.parse(resp.body);
      const formats: any[] = data?.streamingData?.adaptiveFormats || [];
      const audioFormats = formats
        .filter((f) => typeof f?.mimeType === 'string' && f.mimeType.startsWith('audio/') && f.url)
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
      const chosen =
        audioFormats.find((f) => f.mimeType.includes('audio/mp4')) || audioFormats[0];
      if (chosen?.url) {
        resolvedStreamUrlCache.set(videoId, {
          url: chosen.url,
          mimeType: chosen.mimeType,
          expiresAt: Date.now() + 2 * 60 * 60 * 1000,
        });
        return chosen.url;
      }
      providerFailures.push('YouTube returned no directly usable audio URL');
    } else {
      providerFailures.push(`YouTube returned HTTP ${resp.status}`);
    }
  } catch (error) {
    providerFailures.push(`YouTube request failed (${errorSummary(error)})`);
  }

  // 2. Fallback to Piped instances
  let pipedFailure = '';
  for (const baseUrl of PIPED_INSTANCES) {
    try {
      const resp = await tauriHttpRequest({
        url: `${baseUrl}/streams/${videoId}`,
        headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
        timeoutMs: 5000,
      });
      if (!resp.ok) {
        pipedFailure = `Piped returned HTTP ${resp.status}`;
        continue;
      }
      const data = JSON.parse(resp.body);
      const audioStreams: any[] = data?.audioStreams || [];
      if (audioStreams.length > 0) {
        audioStreams.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
        const chosen =
          audioStreams.find((s) => (s.mimeType || '').includes('mp4') && s.url) || audioStreams[0];
        if (chosen?.url) {
          resolvedStreamUrlCache.set(videoId, {
            url: chosen.url,
            mimeType: chosen.mimeType,
            expiresAt: Date.now() + 60 * 60 * 1000,
          });
          return chosen.url;
        }
      }
      pipedFailure = 'Piped returned no usable audio stream';
    } catch (error) {
      pipedFailure = `Piped endpoints were unreachable (${errorSummary(error)})`;
    }
  }
  if (pipedFailure) providerFailures.push(pipedFailure);

  // 3. Fallback to Invidious instances
  let invidiousFailure = '';
  for (const baseUrl of INVIDIOUS_INSTANCES) {
    try {
      const resp = await tauriHttpRequest({
        url: `${baseUrl}/api/v1/videos/${videoId}`,
        headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
        timeoutMs: 5000,
      });
      if (!resp.ok) {
        invidiousFailure = `Invidious returned HTTP ${resp.status}`;
        continue;
      }
      const data = JSON.parse(resp.body);
      const adaptive: any[] = data?.adaptiveFormats || [];
      const audioOnly = adaptive
        .filter((f) => typeof f?.type === 'string' && f.type.startsWith('audio/') && f.url)
        .sort((a, b) => parseInt(b.bitrate || '0', 10) - parseInt(a.bitrate || '0', 10));
      const chosen = audioOnly.find((format) => format.type.includes('audio/mp4')) || audioOnly[0];
      if (chosen?.url) {
        resolvedStreamUrlCache.set(videoId, {
          url: chosen.url,
          mimeType: chosen.type,
          expiresAt: Date.now() + 60 * 60 * 1000,
        });
        return chosen.url;
      }
      invidiousFailure = 'Invidious returned no usable audio stream';
    } catch (error) {
      invidiousFailure = `Invidious endpoints were unreachable (${errorSummary(error)})`;
    }
  }
  if (invidiousFailure) providerFailures.push(invidiousFailure);

  onResolutionFailure?.(
    `No provider returned a downloadable audio stream. ${providerFailures.join('; ')}. The track may be restricted, or these providers may be unavailable on this network. Check your connection or VPN and retry later.`
  );
  return '';
}
