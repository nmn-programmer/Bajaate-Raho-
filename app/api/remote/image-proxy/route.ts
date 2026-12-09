/*
 * Handle GET requests for `/api/remote/image-proxy`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  assertSafeRemoteUrl,
  rateLimit,
  getClientIp,
  getSecureCorsHeaders,
} from '@/lib/server/security';

const ALLOWED_IMAGE_HOST_PATTERNS: RegExp[] = [
  /^picsum\.photos$/,
  /^images\.unsplash\.com$/,
  /^([a-zA-Z0-9-]+\.)*ytimg\.com$/,
  /^([a-zA-Z0-9-]+\.)*scdn\.co$/,
  /^([a-zA-Z0-9-]+\.)*dzcdn\.net$/,
  /^([a-zA-Z0-9-]+\.)*mzstatic\.com$/,
  /^lastfm\.freetls\.fastly\.net$/,
  /^images\.genius\.com$/,
  /^coverartarchive\.org$/,
  /^([a-zA-Z0-9-]+\.)*archive\.org$/,
  /^upload\.wikimedia\.org$/,
  /^([a-zA-Z0-9-]+\.)*sndcdn\.com$/,
];

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB limit

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  if (!rateLimit(`image-proxy:${ip}`, 60, 60_000)) {
    return new NextResponse('Rate limit exceeded', {
      status: 429,
      headers: getSecureCorsHeaders(req),
    });
  }

  const { searchParams } = new URL(req.url);
  const imageUrl = searchParams.get('url');

  if (!imageUrl) {
    return new NextResponse('Missing "url" parameter', {
      status: 400,
      headers: getSecureCorsHeaders(req),
    });
  }

  try {
    let currentUrl = (
      await assertSafeRemoteUrl(imageUrl, {
        allowHttp: false,
        allowHosts: ALLOWED_IMAGE_HOST_PATTERNS,
      })
    ).href;

    let redirectCount = 0;
    let response: Response | null = null;

    while (redirectCount <= 3) {
      response = await fetch(currentUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept':
            'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        },
        redirect: 'manual',
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        redirectCount++;
        if (redirectCount > 3) {
          return new NextResponse('Too many redirects', {
            status: 400,
            headers: getSecureCorsHeaders(req),
          });
        }
        const location = response.headers.get('location');
        if (!location) {
          return new NextResponse('Missing redirect location header', {
            status: 400,
            headers: getSecureCorsHeaders(req),
          });
        }
        const resolvedUrl = new URL(location, currentUrl).href;
        const validatedRedirect = await assertSafeRemoteUrl(resolvedUrl, {
          allowHttp: false,
          allowHosts: ALLOWED_IMAGE_HOST_PATTERNS,
        });
        currentUrl = validatedRedirect.href;
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      const status = response ? response.status : 502;
      return new NextResponse(`Failed to fetch remote image (${status})`, {
        status,
        headers: getSecureCorsHeaders(req),
      });
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.toLowerCase().startsWith('image/')) {
      return new NextResponse('Requested URL does not point to a valid image', {
        status: 415,
        headers: getSecureCorsHeaders(req),
      });
    }

    const reader = response.body?.getReader();
    if (!reader) {
      return new NextResponse('Empty response body received from upstream', {
        status: 502,
        headers: getSecureCorsHeaders(req),
      });
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.length;
        if (totalBytes > MAX_IMAGE_BYTES) {
          await reader.cancel();
          return new NextResponse('Image size exceeds 8 MB limit', {
            status: 413,
            headers: getSecureCorsHeaders(req),
          });
        }
        chunks.push(value);
      }
    }

    const totalBuffer = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      totalBuffer.set(chunk, offset);
      offset += chunk.length;
    }

    const headers = new Headers(getSecureCorsHeaders(req));
    headers.set('Content-Type', contentType);
    headers.set('Content-Length', totalBytes.toString());
    headers.set('Cache-Control', 'public, max-age=86400, s-maxage=86400, immutable');

    return new NextResponse(totalBuffer, {
      status: 200,
      headers,
    });
  } catch (error: any) {
    const isSecurityError =
      error.message &&
      (error.message.includes('forbidden') ||
        error.message.includes('Forbidden') ||
        error.message.includes('not in the allowed host list') ||
        error.message.includes('Invalid URL'));

    return new NextResponse(error.message || 'Error processing remote image', {
      status: isSecurityError ? 403 : 500,
      headers: getSecureCorsHeaders(req),
    });
  }
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: getSecureCorsHeaders(req),
  });
}
