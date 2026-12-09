/*
 * Provide security logic for server.
 * Keep this server behavior reusable across the app.
 * Used by `app/api/media/transcode/route.ts`, `app/api/remote/image-proxy/route.ts`.
 */

import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { NextRequest } from 'next/server';

export const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function parseYouTubeId(raw: string | null): string | null {
  if (!raw) return null;
  const v = raw.trim();
  return YT_ID_RE.test(v) ? v : null;
}

/**
 * Checks whether an IP address (IPv4 or IPv6) belongs to a private, loopback,
 * link-local, carrier-grade NAT, or otherwise reserved/internal subnet.
 */
export function isPrivateIp(ip: string): boolean {
  if (!ip) return true;
  const cleanIp = ip.trim();

  // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:192.168.1.1)
  if (cleanIp.startsWith('::ffff:')) {
    const mappedV4 = cleanIp.slice(7);
    if (net.isIPv4(mappedV4)) {
      return isPrivateIp(mappedV4);
    }
  }

  // IPv6 checks
  if (net.isIPv6(cleanIp)) {
    const lower = cleanIp.toLowerCase();
    // Loopback ::1 or unspecified ::
    if (lower === '::1' || lower === '::') return true;
    // Unique local address fc00::/7 (fc00:: - fdff:...)
    if (/^f[cd][0-9a-f]{2}:/i.test(lower)) return true;
    // Link-local address fe80::/10 (fe80:: - febf:...)
    if (/^fe[89ab][0-9a-f]:/i.test(lower)) return true;
    return false;
  }

  // IPv4 checks
  if (net.isIPv4(cleanIp)) {
    const parts = cleanIp.split('.').map((p) => parseInt(p, 10));
    if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255)) {
      return true; // invalid -> consider unsafe
    }

    const [b0, b1] = parts;

    // 0.0.0.0/8 (Current network)
    if (b0 === 0) return true;
    // 10.0.0.0/8 (Private-Use)
    if (b0 === 10) return true;
    // 100.64.0.0/10 (Shared Address Space / CGNAT)
    if (b0 === 100 && b1 >= 64 && b1 <= 127) return true;
    // 127.0.0.0/8 (Loopback)
    if (b0 === 127) return true;
    // 169.254.0.0/16 (Link Local / Cloud Metadata)
    if (b0 === 169 && b1 === 254) return true;
    // 172.16.0.0/12 (Private-Use)
    if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;
    // 192.0.0.0/24 (IETF Protocol Assignments)
    if (b0 === 192 && b1 === 0 && parts[2] === 0) return true;
    // 192.168.0.0/16 (Private-Use)
    if (b0 === 192 && b1 === 168) return true;
    // 198.18.0.0/15 (Benchmarking)
    if (b0 === 198 && (b1 === 18 || b1 === 19)) return true;
    // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved)
    if (b0 >= 224) return true;

    return false;
  }

  // If not recognized as valid IPv4 or IPv6, treat as unsafe
  return true;
}

export interface SafeRemoteUrlOptions {
  allowHttp?: boolean;
  allowHosts?: RegExp[];
  allowedPorts?: number[];
  allowPrivateLan?: boolean;
}

/**
 * Asserts that a remote URL is structurally safe, uses authorized protocols/ports,
 * contains no embedded user credentials, and resolves to public (non-SSRF) IP addresses.
 */
export async function assertSafeRemoteUrl(
  raw: string,
  opts: SafeRemoteUrlOptions = {}
): Promise<URL> {
  if (!raw || typeof raw !== 'string') {
    throw new Error('Invalid URL: empty or non-string input');
  }

  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error('Invalid URL format');
  }

  // 1. Protocol check
  const isHttps = parsed.protocol === 'https:';
  const isHttp = parsed.protocol === 'http:';
  if (!isHttps && (!opts.allowHttp || !isHttp)) {
    throw new Error(`Forbidden protocol: ${parsed.protocol}. Only HTTPS is permitted.`);
  }

  // 2. Reject credentials in URL
  if (parsed.username || parsed.password) {
    throw new Error('Embedded user credentials in URL are prohibited');
  }

  // 3. Port check
  const allowedPorts = opts.allowedPorts || (opts.allowHttp ? [80, 443] : [443]);
  const explicitPort = parsed.port ? parseInt(parsed.port, 10) : (isHttps ? 443 : 80);
  if (!allowedPorts.includes(explicitPort)) {
    throw new Error(`Port ${explicitPort} is not permitted.`);
  }

  // 4. Host pattern check if specified
  const hostname = parsed.hostname.toLowerCase();
  if (opts.allowHosts && opts.allowHosts.length > 0) {
    const matched = opts.allowHosts.some((re) => re.test(hostname));
    if (!matched) {
      throw new Error(`Hostname "${hostname}" is not in the allowed host list.`);
    }
  }

  // 5. DNS / IP Resolution check to prevent SSRF
  if (net.isIP(hostname)) {
    // Directly specified IP
    if (isPrivateIp(hostname) && !opts.allowPrivateLan) {
      throw new Error(`Access to private/local IP address (${hostname}) is forbidden.`);
    }
  } else {
    try {
      const records = await lookup(hostname, { all: true });
      if (!records || records.length === 0) {
        throw new Error(`Could not resolve hostname "${hostname}".`);
      }
      for (const rec of records) {
        if (isPrivateIp(rec.address) && !opts.allowPrivateLan) {
          throw new Error(
            `Hostname "${hostname}" resolves to private IP address (${rec.address}), which is forbidden.`
          );
        }
      }
    } catch (err: any) {
      if (err.message && err.message.includes('forbidden')) {
        throw err;
      }
      throw new Error(`DNS resolution failed for "${hostname}": ${err.message || 'unknown error'}`);
    }
  }

  return parsed;
}

// In-memory rate limiting structure: Map<key, { count: number, resetAt: number }>
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

// Periodic cleanup every 60 seconds to prevent unbounded memory growth
if (typeof setInterval !== 'undefined') {
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, val] of rateLimitMap.entries()) {
      if (now > val.resetAt) {
        rateLimitMap.delete(key);
      }
    }
  }, 60_000);
  if (cleanupTimer.unref) cleanupTimer.unref();
}

/**
 * In-memory sliding-window-style rate limiter.
 * Returns true if request is permitted, false if rate limit is exceeded.
 */
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (entry.count >= max) {
    return false;
  }

  entry.count += 1;
  return true;
}

/**
 * Extracts client IP safely from request headers with fallback to 'unknown'.
 */
export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip');
  if (realIp && realIp.trim()) {
    return realIp.trim();
  }
  return 'unknown';
}

/**
 * Standardized CORS header helper for API responses.
 * Instead of wildcard '*', mirrors the requesting origin only if safe / same-origin.
 */
export function getSecureCorsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get('origin');
  const requestUrl = new URL(req.url);
  const selfOrigin = requestUrl.origin;

  const allowedOrigins = [
    selfOrigin,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'tauri://localhost',
    'https://tauri.localhost',
  ];

  let allowedOriginHeader = selfOrigin;
  if (origin) {
    if (
      allowedOrigins.includes(origin) ||
      origin.endsWith('.run.app') ||
      origin === selfOrigin
    ) {
      allowedOriginHeader = origin;
    }
  }

  return {
    'Access-Control-Allow-Origin': allowedOriginHeader,
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type, Accept, Origin, Authorization',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
    'Vary': 'Origin',
  };
}
