/*
 * Handle GET requests for `/api/remote/spotify-public`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, getClientIp, getSecureCorsHeaders } from '@/lib/server/security';
import { safeEncodeURIComponent } from '@/lib/utils/safeUri';

/**
 * Spotify Public Web Guest Token & Search Proxy
 * Zero-cost, unauthenticated proxy utilizing Spotify Web Player's public guest token endpoint.
 * Requires no developer API keys or billing.
 */
export async function GET(req: NextRequest) {
  const corsHeaders = getSecureCorsHeaders(req);
  const ip = getClientIp(req);
  if (!rateLimit(`spotify-public:${ip}`, 60, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429, headers: corsHeaders });
  }

  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action') || 'token';

  if (action === 'token') {
    try {
      const response = await fetch(
        'https://open.spotify.com/get_access_token?reason=transport&productType=web_player',
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          },
          next: { revalidate: 1800 }, // Cache token for 30 mins
        }
      );

      if (!response.ok) {
        return NextResponse.json(
          { error: 'Failed to fetch guest token from Spotify' },
          { status: 502, headers: corsHeaders }
        );
      }

      const data = await response.json();
      return NextResponse.json(
        {
          accessToken: data.accessToken,
          expiresAt: data.accessTokenExpirationTimestampMs || Date.now() + 3600000,
        },
        { headers: corsHeaders }
      );
    } catch (err: any) {
      return NextResponse.json({ error: err?.message || 'Guest token fetch failed' }, { status: 500, headers: corsHeaders });
    }
  }

  if (action === 'search') {
    const q = searchParams.get('q');
    const token = searchParams.get('token');
    if (!q) {
      return NextResponse.json({ error: 'Query parameter "q" is required' }, { status: 400, headers: corsHeaders });
    }

    try {
      let activeToken = token;
      if (!activeToken) {
        // Fetch fresh guest token
        const tokenRes = await fetch(
          'https://open.spotify.com/get_access_token?reason=transport&productType=web_player',
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            },
          }
        );
        if (tokenRes.ok) {
          const tokenData = await tokenRes.json();
          activeToken = tokenData.accessToken;
        }
      }

      if (!activeToken) {
        return NextResponse.json({ error: 'Could not obtain Spotify guest token' }, { status: 502, headers: corsHeaders });
      }

      const searchRes = await fetch(
        `https://api.spotify.com/v1/search?type=track&limit=5&q=${safeEncodeURIComponent(q)}`,
        {
          headers: {
            Authorization: `Bearer ${activeToken}`,
          },
        }
      );

      if (!searchRes.ok) {
        return NextResponse.json(
          { error: `Spotify Search API error: ${searchRes.status}` },
          { status: searchRes.status, headers: corsHeaders }
        );
      }

      const searchData = await searchRes.json();
      return NextResponse.json(searchData, { headers: corsHeaders });
    } catch (err: any) {
      return NextResponse.json({ error: err?.message || 'Spotify search proxy failed' }, { status: 500, headers: corsHeaders });
    }
  }

  return NextResponse.json({ error: 'Unsupported action' }, { status: 400, headers: corsHeaders });
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: getSecureCorsHeaders(req),
  });
}
