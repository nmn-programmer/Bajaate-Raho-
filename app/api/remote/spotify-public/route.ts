import { NextRequest, NextResponse } from 'next/server';

/**
 * Spotify Public Web Guest Token & Search Proxy
 * Zero-cost, unauthenticated proxy utilizing Spotify Web Player's public guest token endpoint.
 * Requires no developer API keys or billing.
 */
export async function GET(req: NextRequest) {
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
        return NextResponse.json({ error: 'Failed to fetch guest token from Spotify' }, { status: 502 });
      }

      const data = await response.json();
      return NextResponse.json({
        accessToken: data.accessToken,
        expiresAt: data.accessTokenExpirationTimestampMs || Date.now() + 3600000,
      });
    } catch (err: any) {
      return NextResponse.json({ error: err?.message || 'Guest token fetch failed' }, { status: 500 });
    }
  }

  return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
