// Client & Server capable audio tag parser, extractor and ID3v2 tag writer
import { Track, TrackMetadata, SyncedLyricLine } from '@/types/audio';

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
export function extractId3Metadata(buffer: ArrayBuffer): Partial<TrackMetadata> & { coverArt?: string } {
  const bytes = new Uint8Array(buffer);
  const metadata: Partial<TrackMetadata> & { coverArt?: string } = {};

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

    // Chunked Base64 encoding to prevent "Maximum call stack size exceeded" errors
    let binary = '';
    const CHUNK_SIZE = 0x8000; // 32KB
    for (let i = 0; i < imageData.length; i += CHUNK_SIZE) {
      const chunk = imageData.subarray(i, i + CHUNK_SIZE);
      binary += String.fromCharCode.apply(null, Array.from(chunk));
    }

    return `data:${mime};base64,${btoa(binary)}`;
  } catch (err) {
    console.warn('APIC image extraction error:', err);
    return null;
  }
}

/**
 * Generate a procedural colorful gradient cover art SVG for tracks without artwork
 */
export function generateProceduralCoverArt(title: string, artist: string): string {
  let hash = 0;
  const str = `${title}-${artist}`;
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

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Creates an updated ID3v2 tag buffer and prepends it to original audio
 * for Remote Storage Write-Back
 */
export function writeId3v2TagsToAudio(originalBuffer: ArrayBuffer, metadata: TrackMetadata): ArrayBuffer {
  const frames: Uint8Array[] = [];

  const createTextFrame = (id: string, text: string) => {
    if (!text) return;
    const textBytes = new TextEncoder().encode(text);
    const frameData = new Uint8Array(1 + textBytes.length);
    frameData[0] = 3; // UTF-8 encoding flag
    frameData.set(textBytes, 1);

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

  if (metadata.title) createTextFrame('TIT2', metadata.title);
  if (metadata.artist) createTextFrame('TPE1', metadata.artist);
  if (metadata.album) createTextFrame('TALB', metadata.album);
  if (metadata.year) createTextFrame('TYER', metadata.year.toString());
  if (metadata.genre) createTextFrame('TCON', metadata.genre);
  if (metadata.bpm) createTextFrame('TBPM', metadata.bpm.toString());
  if (metadata.comment) createTextFrame('COMM', metadata.comment);

  let totalFramesSize = 0;
  frames.forEach((f) => (totalFramesSize += f.length));

  // Build ID3v2 10-byte header
  const id3Header = new Uint8Array(10);
  id3Header[0] = 0x49; // 'I'
  id3Header[1] = 0x44; // 'D'
  id3Header[2] = 0x33; // '3'
  id3Header[3] = 4; // v2.4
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
    const existingSize = ((originalBytes[6] & 0x7f) << 21) | ((originalBytes[7] & 0x7f) << 14) | ((originalBytes[8] & 0x7f) << 7) | (originalBytes[9] & 0x7f);
    audioStartOffset = 10 + existingSize;
  }

  const cleanAudio = originalBytes.subarray(audioStartOffset);
  const result = new Uint8Array(combinedTag.length + cleanAudio.length);
  result.set(combinedTag, 0);
  result.set(cleanAudio, combinedTag.length);

  return result.buffer;
}
