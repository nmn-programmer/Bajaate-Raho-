/*
 * Handle POST and GET requests for `/api/remote/ytm-search`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';

/**
 * YouTube Music Innertube API Proxy (WEB_REMIX Client)
 * Zero-cost, unauthenticated search endpoint querying YouTube Music's official song catalog.
 * No Google Cloud API keys, quotas, or OAuth required.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { query, limit = 12 } = body;

    if (!query || typeof query !== 'string') {
      return NextResponse.json({ error: 'Query parameter is required' }, { status: 400 });
    }

    const cleanQuery = query.trim();

    // YouTube Music Innertube Search Request
    // params: "Eg-KAQwIABAAGAAgACgAMABqChAEEAMQCRAFEAo%3D" filters strictly for official "Songs"
    const response = await fetch('https://music.youtube.com/youtubei/v1/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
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
        query: cleanQuery,
        params: 'Eg-KAQwIABAAGAAgACgAMABqChAEEAMQCRAFEAo%3D',
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `YouTube Music Innertube returned HTTP ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    const parsedResults = parseYtmSongResults(data, limit);

    return NextResponse.json({
      query: cleanQuery,
      results: parsedResults,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to search YouTube Music' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q');
  if (!q) {
    return NextResponse.json({ error: 'Query parameter "q" is required' }, { status: 400 });
  }

  // Delegate GET to POST parser
  const dummyReq = new NextRequest(req.url, {
    method: 'POST',
    body: JSON.stringify({ query: q }),
  });
  return POST(dummyReq);
}

/**
 * Parser for YouTube Music Innertube search JSON payload
 */
function parseYtmSongResults(data: any, maxResults: number = 12): Array<{
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  durationSec: number;
  durationFormatted: string;
  thumbnailUrl: string;
  isExplicit?: boolean;
}> {
  const results: any[] = [];
  try {
    const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs;
    if (!Array.isArray(tabs) || tabs.length === 0) return results;

    const sections =
      tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];

    for (const section of sections) {
      const musicShelf = section?.musicShelfRenderer;
      if (!musicShelf || !Array.isArray(musicShelf.contents)) continue;

      for (const item of musicShelf.contents) {
        const renderer = item?.musicResponsiveListItemRenderer;
        if (!renderer) continue;

        const videoId =
          renderer.playlistItemData?.videoId ||
          renderer.overlay?.musicItemThumbnailOverlayRenderer?.content
            ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint
            ?.videoId;

        if (!videoId) continue;

        // Flex column 0: Track Title
        const flex0Runs =
          renderer.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs;
        const title = flex0Runs?.[0]?.text?.trim() || 'Unknown Title';

        // Flex column 1: Artist, Album, Duration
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
              if (runTexts.length >= 3) {
                album = runTexts[1];
              }
            } else {
              album = runTexts[1];
            }
          }

          // Parse duration (e.g. "3:45" or "1:02:15")
          if (durationFormatted) {
            const parts = durationFormatted.split(':').map((p) => parseInt(p, 10));
            if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
              durationSec = parts[0] * 60 + parts[1];
            } else if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
              durationSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
            }
          }
        }

        // Thumbnails
        const thumbnails =
          renderer.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
        let rawThumbnail = thumbnails[thumbnails.length - 1]?.url || '';
        if (rawThumbnail) {
          // Upgrade to high-resolution square cover
          rawThumbnail = rawThumbnail
            .replace(/=w\d+-h\d+/, '=w1080-h1080')
            .replace(/=s\d+/, '=s1080');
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
  } catch (err) {
    console.warn('YTM parse error:', err);
  }
  return results;
}
