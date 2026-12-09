/*
 * Provide cover identity logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `types/audio.ts`.
 */

import type { Track } from '@/types/audio';

/** Versioned, content-based identity. Album labels alone cannot identify art:
 * compilations, distinct editions, and missing tags can share the same label.
 * Existing stored keys remain readable; new imports use this stronger key.
 */
export async function coverKeyFor(
  track: Partial<Track>, source?: Uint8Array | Blob | string
): Promise<string> {
  const normalize = (value?: string) => (value || '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
  let bytes: Uint8Array;
  if (source instanceof Blob) bytes = new Uint8Array(await source.arrayBuffer());
  else if (source instanceof Uint8Array) bytes = new Uint8Array(source);
  else bytes = new TextEncoder().encode(source
    ? `source:${source}`
    : JSON.stringify([normalize(track.album), normalize(track.albumArtist || track.artist), normalize(track.title)]));
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
    return `cov2_${Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  }
  // Insecure browser contexts lack SubtleCrypto. Hash every byte rather than
  // using blob length or a prefix sum (which collides for many JPEG headers).
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (const byte of bytes) {
    h1 = Math.imul(h1 ^ byte, 2654435761);
    h2 = Math.imul(h2 ^ byte, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `cov2_fallback_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}
