// Client & Server capable audio tag parser, extractor and ID3v2 tag writer
import { Track, TrackMetadata, SyncedLyricLine } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { notify } from '@/lib/toast';

export function parseLrcLyrics(lrcText: string): SyncedLyricLine[] {
  if (!lrcText) return [];
  const lines = lrcText.split('\n');
  const result: SyncedLyricLine[] = [];

  // Match [mm:ss.xx] or [mm:ss:xx] or [mm:ss.xxx]
  const timeRegex = /\[(\d{2}):(\d{2})(?:[.:](\d{2,3}))?\]/g;

  for (const line of lines) {
    const text = line.replace(timeRegex, '').trim();
    if (!text && !line.includes('[')) continue;

    let match: RegExpExecArray | null;
    const matches: number[] = [];
    timeRegex.lastIndex = 0;

    while ((match = timeRegex.exec(line)) !== null) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const ms = match[3] ? parseInt(match[3].padEnd(3, '0').slice(0, 3), 10) : 0;
      const totalMs = (min * 60 + sec) * 1000 + ms;
      matches.push(totalMs);
    }

    for (const timeMs of matches) {
      result.push({ timeMs, text });
    }
  }

  return result.sort((a, b) => a.timeMs - b.timeMs);
}

/**
 * Extract basic ID3v1 / ID3v2 header metadata from an ArrayBuffer
 */
export function extractId3Metadata(buffer: ArrayBuffer): Partial<Track> & { coverArt?: string } {
  const bytes = new Uint8Array(buffer);
  const metadata: Partial<Track> & { coverArt?: string } = {};

  try {
    // Check ID3v2 tag: starts with "ID3"
    if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
      const version = bytes[3];
      let offset = 10;
      const tagSize = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);

      const maxOffset = Math.min(bytes.length, 10 + tagSize);

      while (offset < maxOffset - 10) {
        let frameId = '';
        if (version === 3 || version === 4) {
          frameId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
        }

        if (!frameId || frameId.charCodeAt(0) === 0) break;

        const frameSize = (bytes[offset + 4] << 24) | (bytes[offset + 5] << 16) | (bytes[offset + 6] << 8) | bytes[offset + 7];
        const frameHeaderSize = 10;
        const frameDataOffset = offset + frameHeaderSize;

        if (frameSize <= 0 || frameDataOffset + frameSize > bytes.length) break;

        const frameData = bytes.subarray(frameDataOffset, frameDataOffset + frameSize);

        // Decode Text Frames
        if (frameId.startsWith('T') && frameId !== 'TCON' && frameSize > 1) {
          const text = decodeId3Text(frameData);
          if (frameId === 'TIT2') metadata.title = text;
          else if (frameId === 'TPE1') metadata.artist = text;
          else if (frameId === 'TALB') metadata.album = text;
          else if (frameId === 'TYER' || frameId === 'TDRC') metadata.year = parseInt(text.slice(0, 4), 10) || undefined;
          else if (frameId === 'TBPM') metadata.bpm = parseInt(text, 10) || undefined;
        } else if (frameId === 'TCON') {
          metadata.genre = decodeId3Text(frameData);
        } else if (frameId === 'USLT') {
          try {
            const lrc = extractUsltLyrics(frameData);
            if (lrc) {
              metadata.lrcLyrics = lrc;
              metadata.parsedLyrics = parseLrcLyrics(lrc);
            }
          } catch {
            // Ignore USLT decode error
          }
        } else if (frameId === 'APIC') {
          // Attached Picture
          try {
            const pic = extractApicPicture(frameData);
            if (pic) metadata.coverArt = pic;
          } catch {
            // Ignore APIC decode error
          }
        }

        offset += frameHeaderSize + frameSize;
      }
    }
  } catch (err) {
    console.warn('Could not parse ID3 tags:', err);
  }

  return metadata;
}

function decodeId3Text(bytes: Uint8Array): string {
  const encoding = bytes[0];
  const data = bytes.subarray(1);
  if (encoding === 0) {
    // ISO-8859-1
    return new TextDecoder('latin1').decode(data).replace(/\0+$/, '');
  } else if (encoding === 1 || encoding === 2) {
    // UTF-16
    return new TextDecoder('utf-16').decode(data).replace(/\0+$/, '');
  } else {
    // UTF-8
    return new TextDecoder('utf-8').decode(data).replace(/\0+$/, '');
  }
}

function extractUsltLyrics(bytes: Uint8Array): string | null {
  if (bytes.length < 5) return null;
  const encoding = bytes[0];
  let offset = 4; // skip encoding (1) + lang (3)
  if (encoding === 1 || encoding === 2) {
    while (offset < bytes.length - 1 && !(bytes[offset] === 0 && bytes[offset + 1] === 0)) {
      offset += 2;
    }
    offset += 2;
  } else {
    while (offset < bytes.length && bytes[offset] !== 0) {
      offset++;
    }
    offset++;
  }
  if (offset >= bytes.length) return null;
  const lyricBytes = bytes.subarray(offset);
  if (encoding === 0) {
    return new TextDecoder('latin1').decode(lyricBytes).replace(/\0+$/, '');
  } else if (encoding === 1 || encoding === 2) {
    return new TextDecoder('utf-16').decode(lyricBytes).replace(/\0+$/, '');
  } else {
    return new TextDecoder('utf-8').decode(lyricBytes).replace(/\0+$/, '');
  }
}

/**
 * LRU Object URL Cache for APIC / Cover Art Blobs
 * Converts raw ArrayBuffer/Uint8Array image data to lightweight object URLs (blob:...),
 * eliminating multi-megabyte Base64 heap duplication and GC thrashing.
 * Caps retained memory URLs at 200 entries and revokes oldest URLs via URL.revokeObjectURL().
 */
class CoverArtBlobManager {
  private static instance: CoverArtBlobManager;
  private urlMap: Map<string, string> = new Map();
  private readonly maxEntries = 200;

  static getInstance(): CoverArtBlobManager {
    if (!CoverArtBlobManager.instance) {
      CoverArtBlobManager.instance = new CoverArtBlobManager();
    }
    return CoverArtBlobManager.instance;
  }

  createUrl(imageData: Uint8Array, mime: string): string {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || typeof Blob === 'undefined') {
      // Fallback in headless / non-DOM environments
      let binary = '';
      const CHUNK_SIZE = 0x8000;
      for (let i = 0; i < imageData.length; i += CHUNK_SIZE) {
        const chunk = imageData.subarray(i, i + CHUNK_SIZE);
        binary += String.fromCharCode.apply(null, Array.from(chunk));
      }
      return `data:${mime};base64,${btoa(binary)}`;
    }

    try {
      // Use slice() or cast to BlobPart / ArrayBuffer to satisfy TS DOM Blob constructor definitions
      const blob = new Blob([imageData.buffer as ArrayBuffer], { type: mime });
      const url = URL.createObjectURL(blob);

      // LRU Eviction: Revoke and discard oldest URL if capacity reached
      if (this.urlMap.size >= this.maxEntries) {
        const oldestKey = this.urlMap.keys().next().value;
        if (oldestKey) {
          const oldUrl = this.urlMap.get(oldestKey);
          if (oldUrl && oldUrl.startsWith('blob:')) {
            try {
              URL.revokeObjectURL(oldUrl);
            } catch {
              // Ignore revocation errors
            }
          }
          this.urlMap.delete(oldestKey);
        }
      }

      this.urlMap.set(url, url);
      return url;
    } catch {
      return '';
    }
  }

  revoke(url: string) {
    if (url && url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
      this.urlMap.delete(url);
    }
  }

  clear() {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const url of this.urlMap.values()) {
        if (url.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // Ignore
          }
        }
      }
    }
    this.urlMap.clear();
  }
}

export const coverArtManager = CoverArtBlobManager.getInstance();

function extractApicPicture(bytes: Uint8Array): string | null {
  try {
    const encoding = bytes[0];
    let offset = 1;
    let mime = '';

    // ID3v2.2 format might use 3-letter image format like "JPG" or "PNG"
    while (offset < bytes.length && bytes[offset] !== 0) {
      mime += String.fromCharCode(bytes[offset]);
      offset++;
    }
    offset++; // skip mime/format null byte

    if (!mime || mime.length > 30) {
      mime = 'image/jpeg';
    } else if (mime.toLowerCase() === 'jpg') {
      mime = 'image/jpeg';
    } else if (mime.toLowerCase() === 'png') {
      mime = 'image/png';
    } else if (!mime.includes('/')) {
      mime = `image/${mime.toLowerCase()}`;
    }

    offset++; // skip picture type byte (e.g. 0x03 for front cover)

    // Skip description null-terminated string
    if (encoding === 0 || encoding === 3) {
      // ISO-8859-1 or UTF-8 (single byte null terminator)
      while (offset < bytes.length && bytes[offset] !== 0) {
        offset++;
      }
      offset++; // skip null
    } else if (encoding === 1 || encoding === 2) {
      // UTF-16 (double byte null terminator)
      while (offset < bytes.length - 1 && !(bytes[offset] === 0 && bytes[offset + 1] === 0)) {
        offset += 2;
      }
      offset += 2; // skip double null
    }

    if (offset >= bytes.length) return null;

    const imageData = bytes.subarray(offset);
    if (imageData.length < 32) return null;

    // Convert raw image data to Blob and Object URL with LRU revocation
    return coverArtManager.createUrl(imageData, mime);
  } catch (err) {
    console.warn('APIC image extraction error:', err);
    return null;
  }
}

const proceduralArtCache = new Map<string, string>();
const MAX_PROCEDURAL_CACHE = 300;

/**
 * Generate a procedural colorful gradient cover art SVG for tracks without artwork (memoized)
 */
export function generateProceduralCoverArt(title: string, artist: string): string {
  const cacheKey = `${title}-${artist}`;
  const cached = proceduralArtCache.get(cacheKey);
  if (cached) return cached;

  let hash = 0;
  const str = cacheKey;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }

  const hue1 = Math.abs(hash % 360);
  const hue2 = (hue1 + 120 + Math.abs((hash >> 3) % 90)) % 360;
  const hue3 = (hue1 + 240) % 360;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" width="100%" height="100%">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="hsl(${hue1}, 85%, 55%)"/>
        <stop offset="50%" stop-color="hsl(${hue2}, 80%, 45%)"/>
        <stop offset="100%" stop-color="hsl(${hue3}, 90%, 35%)"/>
      </linearGradient>
      <filter id="b" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="30"/>
      </filter>
    </defs>
    <rect width="500" height="500" fill="url(#g)"/>
    <circle cx="150" cy="150" r="140" fill="hsl(${hue2}, 90%, 65%)" opacity="0.4" filter="url(#b)"/>
    <circle cx="350" cy="350" r="160" fill="hsl(${hue3}, 90%, 60%)" opacity="0.3" filter="url(#b)"/>
    <rect x="40" y="40" width="420" height="420" rx="30" fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
    <circle cx="250" cy="250" r="80" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="3"/>
    <circle cx="250" cy="250" r="25" fill="rgba(255,255,255,0.85)"/>
  </svg>`;

  const result = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

  if (proceduralArtCache.size >= MAX_PROCEDURAL_CACHE) {
    const oldest = proceduralArtCache.keys().next().value;
    if (oldest) proceduralArtCache.delete(oldest);
  }
  proceduralArtCache.set(cacheKey, result);

  return result;
}

function createApicFrame(imageBytes: Uint8Array, mimeType = 'image/jpeg'): Uint8Array {
  const mimeBytes = new TextEncoder().encode(mimeType);
  // structure: encoding (1 byte = 0), mime (null terminated), picType (1 byte = 3 for Cover Front), description (null terminated: 1 byte 0), image data
  const frameDataSize = 1 + mimeBytes.length + 1 + 1 + 1 + imageBytes.length;
  const frameData = new Uint8Array(frameDataSize);
  frameData[0] = 0; // ISO-8859-1
  frameData.set(mimeBytes, 1);
  let offset = 1 + mimeBytes.length;
  frameData[offset] = 0; // null terminator for mime
  offset++;
  frameData[offset] = 3; // 0x03 = Cover (front)
  offset++;
  frameData[offset] = 0; // empty description null terminator
  offset++;
  frameData.set(imageBytes, offset);

  const frameHeader = new Uint8Array(10);
  const frameId = 'APIC';
  for (let i = 0; i < 4; i++) frameHeader[i] = frameId.charCodeAt(i);
  frameHeader[4] = (frameData.length >> 24) & 0xff;
  frameHeader[5] = (frameData.length >> 16) & 0xff;
  frameHeader[6] = (frameData.length >> 8) & 0xff;
  frameHeader[7] = frameData.length & 0xff;

  const frame = new Uint8Array(10 + frameData.length);
  frame.set(frameHeader, 0);
  frame.set(frameData, 10);
  return frame;
}

/**
 * Creates an updated ID3v2 tag buffer and prepends it to original audio
 * for Remote Storage Write-Back and direct high-quality exports
 */
export function writeId3v2TagsToAudio(
  originalBuffer: ArrayBuffer,
  metadata: TrackMetadata,
  coverArtImageBytes?: Uint8Array,
  coverArtMimeType?: string
): ArrayBuffer {
  try {
    const frames: Uint8Array[] = [];

    const createTextFrame = (id: string, text: string) => {
      if (!text) return;
      const isAscii = /^[\x00-\x7F]*$/.test(text);
      let frameData: Uint8Array;

      if (isAscii) {
        const textBytes = new TextEncoder().encode(text);
        frameData = new Uint8Array(1 + textBytes.length);
        frameData[0] = 0; // ISO-8859-1 for ID3v2.3
        frameData.set(textBytes, 1);
      } else {
        // UTF-16 with Little-Endian BOM (0xFF 0xFE) for ID3v2.3 non-ASCII text
        const utf16LE = new Uint8Array((text.length + 1) * 2);
        utf16LE[0] = 0xff; // BOM LE
        utf16LE[1] = 0xfe;
        for (let i = 0; i < text.length; i++) {
          const code = text.charCodeAt(i);
          utf16LE[2 + i * 2] = code & 0xff;
          utf16LE[2 + i * 2 + 1] = (code >> 8) & 0xff;
        }
        frameData = new Uint8Array(1 + utf16LE.length);
        frameData[0] = 1; // UTF-16 with BOM
        frameData.set(utf16LE, 1);
      }

      const frameHeader = new Uint8Array(10);
      for (let i = 0; i < 4; i++) frameHeader[i] = id.charCodeAt(i);
      frameHeader[4] = (frameData.length >> 24) & 0xff;
      frameHeader[5] = (frameData.length >> 16) & 0xff;
      frameHeader[6] = (frameData.length >> 8) & 0xff;
      frameHeader[7] = frameData.length & 0xff;

      const frame = new Uint8Array(10 + frameData.length);
      frame.set(frameHeader, 0);
      frame.set(frameData, 10);
      frames.push(frame);
    };

    const createCommentFrame = (text: string) => {
      if (!text) return;
      const textBytes = new TextEncoder().encode(text);
      const frameDataSize = 1 + 3 + 1 + textBytes.length;
      const frameData = new Uint8Array(frameDataSize);
      frameData[0] = 0; // ISO-8859-1
      frameData[1] = 0x65; // 'e'
      frameData[2] = 0x6e; // 'n'
      frameData[3] = 0x67; // 'g'
      frameData[4] = 0; // null terminator
      frameData.set(textBytes, 5);

      const frameHeader = new Uint8Array(10);
      frameHeader[0] = 0x43; // C
      frameHeader[1] = 0x4f; // O
      frameHeader[2] = 0x4d; // M
      frameHeader[3] = 0x4d; // M
      frameHeader[4] = (frameData.length >> 24) & 0xff;
      frameHeader[5] = (frameData.length >> 16) & 0xff;
      frameHeader[6] = (frameData.length >> 8) & 0xff;
      frameHeader[7] = frameData.length & 0xff;

      const frame = new Uint8Array(10 + frameData.length);
      frame.set(frameHeader, 0);
      frame.set(frameData, 10);
      frames.push(frame);
    };

    const createUsltFrame = (lyrics: string) => {
      if (!lyrics) return;
      const textBytes = new TextEncoder().encode(lyrics);
      const frameDataSize = 1 + 3 + 1 + textBytes.length;
      const frameData = new Uint8Array(frameDataSize);
      frameData[0] = 3; // UTF-8
      frameData[1] = 0x65; // 'e'
      frameData[2] = 0x6e; // 'n'
      frameData[3] = 0x67; // 'g'
      frameData[4] = 0; // null terminator for descriptor
      frameData.set(textBytes, 5);

      const frameHeader = new Uint8Array(10);
      frameHeader[0] = 0x55; // U
      frameHeader[1] = 0x53; // S
      frameHeader[2] = 0x4c; // L
      frameHeader[3] = 0x54; // T
      frameHeader[4] = (frameData.length >> 24) & 0xff;
      frameHeader[5] = (frameData.length >> 16) & 0xff;
      frameHeader[6] = (frameData.length >> 8) & 0xff;
      frameHeader[7] = frameData.length & 0xff;

      const frame = new Uint8Array(10 + frameData.length);
      frame.set(frameHeader, 0);
      frame.set(frameData, 10);
      frames.push(frame);
    };

    if (metadata.title) createTextFrame('TIT2', metadata.title);
    if (metadata.artist) createTextFrame('TPE1', metadata.artist);
    if (metadata.album) createTextFrame('TALB', metadata.album);
    if (metadata.year) createTextFrame('TYER', metadata.year.toString());
    if (metadata.genre) createTextFrame('TCON', metadata.genre);
    if (metadata.bpm) createTextFrame('TBPM', metadata.bpm.toString());
    if (metadata.musicalKey) createTextFrame('TKEY', metadata.musicalKey);
    if (metadata.comment) createCommentFrame(metadata.comment);
    if (metadata.lrcLyrics) createUsltFrame(metadata.lrcLyrics);

    // Attached Picture (APIC) - strictly validate that image is authentic JPEG or PNG
    if (coverArtImageBytes && coverArtImageBytes.length > 500) {
      const isJpeg = coverArtImageBytes[0] === 0xff && coverArtImageBytes[1] === 0xd8;
      const isPng = coverArtImageBytes[0] === 0x89 && coverArtImageBytes[1] === 0x50 && coverArtImageBytes[2] === 0x4e && coverArtImageBytes[3] === 0x47;
      if (isJpeg || isPng) {
        try {
          const apicFrame = createApicFrame(coverArtImageBytes, isJpeg ? 'image/jpeg' : (coverArtMimeType || 'image/png'));
          frames.push(apicFrame);
        } catch (e) {
          console.warn('Could not attach APIC cover frame:', e);
        }
      }
    }

    let totalFramesSize = 0;
    frames.forEach((f) => (totalFramesSize += f.length));

    // Build ID3v2 10-byte header (ID3v2.3 specification)
    const id3Header = new Uint8Array(10);
    id3Header[0] = 0x49; // 'I'
    id3Header[1] = 0x44; // 'D'
    id3Header[2] = 0x33; // '3'
    id3Header[3] = 3; // v2.3
    id3Header[4] = 0; // revision
    id3Header[5] = 0; // flags

    // Syncsafe size for 28 bits
    id3Header[6] = (totalFramesSize >> 21) & 0x7f;
    id3Header[7] = (totalFramesSize >> 14) & 0x7f;
    id3Header[8] = (totalFramesSize >> 7) & 0x7f;
    id3Header[9] = totalFramesSize & 0x7f;

    // Combine into single Uint8Array
    const combinedTag = new Uint8Array(10 + totalFramesSize);
    combinedTag.set(id3Header, 0);
    let curOffset = 10;
    for (const frame of frames) {
      combinedTag.set(frame, curOffset);
      curOffset += frame.length;
    }

    // Prepend to original audio stream (strip existing ID3v2 header if present)
    const originalBytes = new Uint8Array(originalBuffer);
    let audioStartOffset = 0;
    if (originalBytes[0] === 0x49 && originalBytes[1] === 0x44 && originalBytes[2] === 0x33) {
      const existingSize =
        ((originalBytes[6] & 0x7f) << 21) |
        ((originalBytes[7] & 0x7f) << 14) |
        ((originalBytes[8] & 0x7f) << 7) |
        (originalBytes[9] & 0x7f);
      audioStartOffset = 10 + existingSize;
      // If footer present (bit 4 in flag byte 5)
      if ((originalBytes[5] & 0x10) !== 0) {
        audioStartOffset += 10;
      }
    }

    // Align to first valid MPEG audio sync word (0xFF followed by 0xEx or 0xFx) to guarantee clean frames
    let syncOffset = audioStartOffset;
    const maxSearch = Math.min(originalBytes.length - 1, audioStartOffset + 8192);
    for (let i = audioStartOffset; i < maxSearch; i++) {
      if (originalBytes[i] === 0xff && (originalBytes[i + 1] & 0xe0) === 0xe0) {
        syncOffset = i;
        break;
      }
    }

    const cleanAudio = originalBytes.subarray(syncOffset);
    const result = new Uint8Array(combinedTag.length + cleanAudio.length);
    result.set(combinedTag, 0);
    result.set(cleanAudio, combinedTag.length);

    return result.buffer;
  } catch (err) {
    console.error('Failed to write ID3 tags, returning raw buffer:', err);
    return originalBuffer;
  }
}

/**
 * Downloads a track ensuring ID3 metadata and embedded cover art image are baked into the audio file
 */
export async function downloadTrackWithCoverArt(track: Track): Promise<void> {
  notify.info('Preparing Download', `Packaging "${track.title}" with ID3 metadata & cover art...`);

  let audioArrayBuffer: ArrayBuffer | null = null;

  // Ensure stream URL is constructed for YouTube tracks
  const ytVideoId = track.youtubeId || (track.id.startsWith('yt_') ? track.id.replace('yt_', '') : '');
  const isYoutube = track.source === 'youtube' || track.youtubeId || ytVideoId;
  const streamUrl = isYoutube && (!track.url || track.url.length < 5 || !track.url.startsWith('blob:'))
    ? `/api/youtube/stream?v=${ytVideoId}`
    : track.url;

  // 1. First check if track is cached in local IndexedDB vault.
  // Only trust the cache when it's marked `verified` — entries written before
  // provenance tracking existed (or, previously, by a fallback chain that could
  // substitute an unrelated track's audio) must not be served as if correct.
  // Falling through to the real stream fetch below is what re-validates them.
  try {
    const cachedEntry = await audioStorage.getCachedTrackAudioEntry(track.id);
    if (cachedEntry && cachedEntry.verified && cachedEntry.blob.size > 50000 && !cachedEntry.blob.type.startsWith('text/')) {
      audioArrayBuffer = await cachedEntry.blob.arrayBuffer();
    }
  } catch {
    // IndexedDB cache unavailable, proceed to stream fetch
  }

  // 2. Otherwise fetch audio stream buffer
  if (!audioArrayBuffer) {
    try {
      const res = await fetch(streamUrl);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 50000) {
          audioArrayBuffer = buf;
        }
      }
    } catch {
      // Direct stream unavailable
    }
  }

  // Validate audio buffer before proceeding - NEVER download corrupted error blobs
  if (!audioArrayBuffer || audioArrayBuffer.byteLength < 50000) {
    notify.error('Download Failed', 'Could not retrieve full audio stream. Please verify your connection and try again.');
    return;
  }

  // 3. Fetch cover art picture bytes
  let imageBytes: Uint8Array | undefined = undefined;
  let imageMime = 'image/jpeg';
  const coverArtUrl = track.coverArt || (track.youtubeId ? `https://i.ytimg.com/vi/${track.youtubeId}/hqdefault.jpg` : '');

  if (coverArtUrl) {
    try {
      if (coverArtUrl.startsWith('data:image/svg+xml')) {
        // Convert SVG data URL to PNG bitmap via HTML5 Canvas
        if (typeof document !== 'undefined') {
          const img = new Image();
          img.src = coverArtUrl;
          await new Promise<void>((res) => {
            img.onload = () => res();
            img.onerror = () => res();
            setTimeout(res, 800);
          });
          const canvas = document.createElement('canvas');
          canvas.width = 500;
          canvas.height = 500;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, 500, 500);
            const pngBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
            if (pngBlob) {
              imageMime = 'image/png';
              imageBytes = new Uint8Array(await pngBlob.arrayBuffer());
            }
          }
        }
      } else if (coverArtUrl.startsWith('data:')) {
        const parts = coverArtUrl.split(',');
        const mimeMatch = parts[0].match(/:(.*?);/);
        if (mimeMatch) imageMime = mimeMatch[1];
        const binaryStr = atob(parts[1]);
        imageBytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          imageBytes[i] = binaryStr.charCodeAt(i);
        }
      } else {
        // Fetch via server image proxy to bypass CORS
        try {
          const proxyRes = await fetch(`/api/remote/image-proxy?url=${encodeURIComponent(coverArtUrl)}`);
          if (proxyRes.ok) {
            const imgBlob = await proxyRes.blob();
            imageMime = imgBlob.type || 'image/jpeg';
            const buf = await imgBlob.arrayBuffer();
            imageBytes = new Uint8Array(buf);
          } else {
            throw new Error('Proxy status ' + proxyRes.status);
          }
        } catch {
          // Fallback to direct fetch
          const imgRes = await fetch(coverArtUrl);
          if (imgRes.ok) {
            const imgBlob = await imgRes.blob();
            imageMime = imgBlob.type || 'image/jpeg';
            const buf = await imgBlob.arrayBuffer();
            imageBytes = new Uint8Array(buf);
          }
        }
      }
    } catch {
      // Cover art image could not be embedded, proceed without custom art
    }
  }

  const metadata: TrackMetadata = {
    title: track.title,
    artist: track.artist,
    album: track.album || track.title,
    year: track.year || 2025,
    genre: track.genre || 'Music',
    bpm: track.bpm,
    musicalKey: track.musicalKey,
    comment: `Downloaded via Bajaate Raho! (${(track.source || 'youtube').toUpperCase()})`,
    lrcLyrics: track.lrcLyrics,
  };

  const checkU8 = new Uint8Array(audioArrayBuffer.slice(0, 12));
  const isWav = checkU8[0] === 0x52 && checkU8[1] === 0x49 && checkU8[2] === 0x46 && checkU8[3] === 0x46 && // 'RIFF'
                checkU8[8] === 0x57 && checkU8[9] === 0x41 && checkU8[10] === 0x56 && checkU8[11] === 0x45;   // 'WAVE'

  const safeFilename = `${track.artist} - ${track.title}`.replace(/[\\/:*?"<>|]/g, '_');
  let finalBlob: Blob;
  let downloadFilename: string;

  if (isWav) {
    finalBlob = new Blob([audioArrayBuffer], { type: 'audio/wav' });
    downloadFilename = `${safeFilename}.wav`;
  } else {
    const taggedBuffer = writeId3v2TagsToAudio(audioArrayBuffer, metadata, imageBytes, imageMime);
    finalBlob = new Blob([taggedBuffer], { type: 'audio/mpeg' });
    downloadFilename = `${safeFilename}.mp3`;
  }

  const blobUrl = window.URL.createObjectURL(finalBlob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = downloadFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => window.URL.revokeObjectURL(blobUrl), 15000);

  notify.success('Download Complete', `"${track.title}" downloaded successfully.`);
}
