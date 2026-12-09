// Client & Server capable audio tag parser, extractor and ID3v2 tag writer
import { Track, TrackMetadata, SyncedLyricLine } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { notify } from '@/lib/toast';
import { safeEncodeURIComponent } from '@/lib/utils/safeUri';
import { assertMp3Audio } from '@/lib/audio/browserFileSafety';
import { fetchBinaryThroughTauri, fetchImageAsDataUrlClient, getResolvedYouTubeAudioMimeType, invalidateResolvedYouTubeAudioStream, resolveYouTubeAudioStreamUrl } from '@/lib/remote/youtubeClient';
import { isTauri, resolveImageBytes } from '@/lib/native/desktopBridge';

export function parseLrcLyrics(lrcText: string): SyncedLyricLine[] {
  if (!lrcText) return [];
  const normalized = lrcText.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const result: SyncedLyricLine[] = [];

  // Match [m:ss], [mm:ss.xx], [mmm:ss.xxx], with optional inline enhanced LRC <mm:ss.xx> tags
  const timeRegex = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  const inlineWordTagRegex = /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g;
  const offsetRegex = /^\[\s*offset\s*:\s*([+-]?\d+)\s*\]$/i;
  let offsetMs = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = offsetRegex.exec(trimmed);
    if (offsetMatch) {
      const parsedOffset = parseInt(offsetMatch[1], 10);
      if (Number.isFinite(parsedOffset)) {
        offsetMs = parsedOffset;
      }
      continue;
    }

    let match: RegExpExecArray | null;
    const matches: number[] = [];
    timeRegex.lastIndex = 0;

    while ((match = timeRegex.exec(rawLine)) !== null) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const ms = match[3] ? parseInt(match[3].padEnd(3, '0').slice(0, 3), 10) : 0;
      const totalMs = Math.max(0, (min * 60 + sec) * 1000 + ms + offsetMs);
      matches.push(totalMs);
    }

    if (matches.length === 0) continue;

    const text = rawLine
      .replace(timeRegex, '')
      .replace(inlineWordTagRegex, '')
      .trim();

    if (!text) continue;

    for (const timeMs of matches) {
      result.push({ timeMs, text });
    }
  }

  return result.sort((a, b) => a.timeMs - b.timeMs);
}

/**
 * Helper to convert Uint8Array image data into a persistent Base64 Data URL.
 * Unlike temporary blob: URLs which expire upon tab reload, Data URLs stored in
 * IndexedDB remain 100% accessible across sessions and offline.
 */
export function uint8ArrayToDataUrl(bytes: Uint8Array, mimeType: string = 'image/jpeg'): string {
  try {
    let binary = '';
    const len = bytes.byteLength;
    const CHUNK_SIZE = 0x8000;
    for (let i = 0; i < len; i += CHUNK_SIZE) {
      const chunk = bytes.subarray(i, Math.min(i + CHUNK_SIZE, len));
      binary += String.fromCharCode.apply(null, Array.from(chunk));
    }
    return `data:${mimeType};base64,${btoa(binary)}`;
  } catch (e) {
    console.warn('Failed to convert image bytes to Data URL:', e);
    return '';
  }
}

/**
 * Universal Multi-Format Audio Tag and Metadata Extractor.
 * Supports:
 * - MP3: ID3v2.2, ID3v2.3, ID3v2.4 (TIT2, TPE1, TALB, TLEN duration, USLT lyrics, APIC cover) + ID3v1 fallback
 * - M4A / AAC / MP4 / ALAC: moov.mvhd duration, ilst tags (\xa9nam, \xa9ART, \xa9alb, \xa9day, \xa9gen, \xa9lyr, covr image)
 * - FLAC: STREAMINFO exact duration, VORBIS_COMMENT tags, PICTURE block cover art
 * - OGG / Opus: Vorbis comments & picture metadata
 * - WAV: RIFF fmt/data exact duration, INFO chunk tags, embedded id3 chunk
 */
export function extractAudioMetadata(buffer: ArrayBuffer, totalFileSize?: number): Partial<Track> & { coverArt?: string; duration?: number } {
  const bytes = new Uint8Array(buffer);
  const metadata: Partial<Track> & { coverArt?: string; duration?: number } = {};

  if (!bytes || bytes.length < 16) return metadata;

  try {
    // 1. Check FLAC Header ('fLaC')
    if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
      parseFlacMetadata(bytes, metadata);
      return metadata;
    }

    // 2. Check WAV / RIFF Header ('RIFF....WAVE')
    if (
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45
    ) {
      parseWavMetadata(bytes, metadata);
      return metadata;
    }

    // 3. Check MP4 / M4A / AAC (atoms starting with ftyp, moov, etc.)
    if (isMp4Audio(bytes)) {
      parseMp4Metadata(bytes, metadata);
      if (metadata.title || metadata.artist || metadata.duration) {
        return metadata;
      }
    }

    // 4. Check Ogg Container ('OggS')
    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
      parseOggMetadata(bytes, metadata);
      return metadata;
    }

    // 5. Check ID3v2 (MP3, AIFF, or prepended ID3)
    let id3Offset = -1;
    let id3TagSize = 0;
    if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
      id3Offset = 0;
    } else {
      // Scan first 1024 bytes for ID3 marker in case of leading stream garbage
      const scanLimit = Math.min(bytes.length - 10, 1024);
      for (let i = 0; i < scanLimit; i++) {
        if (bytes[i] === 0x49 && bytes[i + 1] === 0x44 && bytes[i + 2] === 0x33) {
          id3Offset = i;
          break;
        }
      }
    }

    if (id3Offset >= 0) {
      id3TagSize = parseId3v2(bytes, id3Offset, metadata);
    }

    // Header-accurate MP3 Duration parsing (Xing/VBRI VBR or MPEG sync frame CBR)
    if (!metadata.duration) {
      const audioDataOffset = id3Offset >= 0 ? id3Offset + 10 + id3TagSize : 0;
      const parsedDur = parseMp3AudioDuration(bytes, audioDataOffset, totalFileSize);
      if (parsedDur && parsedDur > 0) {
        metadata.duration = parsedDur;
      }
    }

    // 6. Check ID3v1 at the end of the file if title or artist is still missing
    if (!metadata.title || !metadata.artist) {
      parseId3v1(bytes, metadata);
    }
  } catch (err) {
    console.warn('Audio metadata extraction error:', err);
  }

  return metadata;
}

// Backwards-compatible alias for existing callers
export const extractId3Metadata = extractAudioMetadata;

/**
 * ID3v2.2, ID3v2.3, and ID3v2.4 Parser
 */
function parseId3v2(bytes: Uint8Array, id3Offset: number, metadata: Partial<Track> & { coverArt?: string; duration?: number }): number {
  const version = bytes[id3Offset + 3]; // 2, 3, or 4
  const tagSize =
    ((bytes[id3Offset + 6] & 0x7f) << 21) |
    ((bytes[id3Offset + 7] & 0x7f) << 14) |
    ((bytes[id3Offset + 8] & 0x7f) << 7) |
    (bytes[id3Offset + 9] & 0x7f);

  const headerSize = 10;
  let offset = id3Offset + headerSize;
  const maxOffset = Math.min(bytes.length, offset + tagSize);

  if (version === 2) {
    // ID3v2.2 (3-byte frame identifiers and 3-byte frame sizes)
    while (offset < maxOffset - 6) {
      const frameId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2]);
      if (!frameId || frameId.charCodeAt(0) === 0) break;
      const frameSize = (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5];
      const frameDataOffset = offset + 6;
      if (frameSize <= 0 || frameDataOffset + frameSize > bytes.length) break;

      const frameData = bytes.subarray(frameDataOffset, frameDataOffset + frameSize);
      if (frameId === 'TT2') metadata.title = decodeId3Text(frameData);
      else if (frameId === 'TP1') metadata.artist = decodeId3Text(frameData);
      else if (frameId === 'TAL') metadata.album = decodeId3Text(frameData);
      else if (frameId === 'TYE') metadata.year = parseInt(decodeId3Text(frameData).slice(0, 4), 10) || undefined;
      else if (frameId === 'TCO') metadata.genre = decodeId3Text(frameData);
      else if (frameId === 'TLE') {
        const durMs = parseInt(decodeId3Text(frameData), 10);
        if (durMs > 1000) metadata.duration = Math.round(durMs / 1000);
      } else if (frameId === 'ULT') {
        const lrc = extractUsltLyrics(frameData);
        if (lrc) {
          metadata.lrcLyrics = lrc;
          metadata.parsedLyrics = parseLrcLyrics(lrc);
        }
      } else if (frameId === 'PIC') {
        const pic = extractApicPicture(frameData);
        if (pic) metadata.coverArt = pic;
      }
      offset += 6 + frameSize;
    }
  } else {
    // ID3v2.3 & ID3v2.4 (4-byte frame IDs and 4-byte frame sizes)
    while (offset < maxOffset - 10) {
      const frameId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
      if (!frameId || frameId.charCodeAt(0) === 0) break;

      let frameSize = 0;
      if (version === 4) {
        // v2.4 syncsafe integer
        frameSize =
          ((bytes[offset + 4] & 0x7f) << 21) |
          ((bytes[offset + 5] & 0x7f) << 14) |
          ((bytes[offset + 6] & 0x7f) << 7) |
          (bytes[offset + 7] & 0x7f);
      } else {
        // v2.3 standard 32-bit integer
        frameSize = (bytes[offset + 4] << 24) | (bytes[offset + 5] << 16) | (bytes[offset + 6] << 8) | bytes[offset + 7];
      }

      const frameHeaderSize = 10;
      const frameDataOffset = offset + frameHeaderSize;
      if (frameSize <= 0 || frameDataOffset + frameSize > bytes.length) break;

      const frameData = bytes.subarray(frameDataOffset, frameDataOffset + frameSize);

      if (frameId === 'TIT2') metadata.title = decodeId3Text(frameData);
      else if (frameId === 'TPE1' || frameId === 'TPE2') metadata.artist = metadata.artist || decodeId3Text(frameData);
      else if (frameId === 'TALB') metadata.album = decodeId3Text(frameData);
      else if (frameId === 'TYER' || frameId === 'TDRC') metadata.year = parseInt(decodeId3Text(frameData).slice(0, 4), 10) || undefined;
      else if (frameId === 'TBPM') metadata.bpm = parseInt(decodeId3Text(frameData), 10) || undefined;
      else if (frameId === 'TCON') metadata.genre = decodeId3Text(frameData);
      else if (frameId === 'TRCK') {
        const rawTrack = decodeId3Text(frameData);
        const parsedNum = parseInt(rawTrack.split('/')[0], 10);
        if (!isNaN(parsedNum) && parsedNum > 0) metadata.trackNumber = parsedNum;
      }
      else if (frameId === 'TLEN') {
        const durMs = parseInt(decodeId3Text(frameData), 10);
        if (durMs > 1000) metadata.duration = Math.round(durMs / 1000);
      } else if (frameId === 'USLT') {
        try {
          const lrc = extractUsltLyrics(frameData);
          if (lrc) {
            metadata.lrcLyrics = lrc;
            metadata.parsedLyrics = parseLrcLyrics(lrc);
          }
        } catch {}
      } else if (frameId === 'APIC') {
        try {
          const pic = extractApicPicture(frameData);
          if (pic) metadata.coverArt = pic;
        } catch {}
      }

      offset += frameHeaderSize + frameSize;
    }
  }

  return tagSize;
}

/**
 * Header-accurate MP3 duration parser:
 * Checks for Xing / Info / VBRI VBR headers or calculates CBR duration from the first valid MPEG sync frame bitrate.
 */
export function parseMp3AudioDuration(
  bytes: Uint8Array,
  id3TagEndOffset: number = 0,
  totalFileSize?: number
): number | undefined {
  if (!bytes || bytes.length < id3TagEndOffset + 4) return undefined;

  let syncOffset = id3TagEndOffset;
  const searchLimit = Math.min(bytes.length - 4, id3TagEndOffset + 65536);

  while (syncOffset < searchLimit) {
    if (bytes[syncOffset] === 0xff && (bytes[syncOffset + 1] & 0xe0) === 0xe0) {
      const b1 = bytes[syncOffset + 1];
      const b2 = bytes[syncOffset + 2];
      const b3 = bytes[syncOffset + 3];

      const versionBits = (b1 >> 3) & 0x03; // 00=2.5, 01=reserved, 10=2, 11=1
      const layerBits = (b1 >> 1) & 0x03;   // 01=Layer III, 10=Layer II, 11=Layer I
      const bitrateIdx = (b2 >> 4) & 0x0f;
      const sampleRateIdx = (b2 >> 2) & 0x03;
      const channelMode = (b3 >> 6) & 0x03; // 11 = Single channel (mono)

      // Skip invalid header values
      if (versionBits !== 1 && layerBits !== 0 && bitrateIdx !== 0 && bitrateIdx !== 15 && sampleRateIdx !== 3) {
        const isMpeg1 = versionBits === 3;
        const isMpeg2 = versionBits === 2;
        const isMpeg25 = versionBits === 0;

        let sampleRate = 44100;
        if (isMpeg1) {
          const rates = [44100, 48000, 32000];
          sampleRate = rates[sampleRateIdx] || 44100;
        } else if (isMpeg2) {
          const rates = [22050, 24000, 16000];
          sampleRate = rates[sampleRateIdx] || 22050;
        } else if (isMpeg25) {
          const rates = [11025, 12000, 8000];
          sampleRate = rates[sampleRateIdx] || 11025;
        }

        // Bitrates table for Layer III
        let bitrateKbps = 128;
        if (layerBits === 1) { // Layer III
          if (isMpeg1) {
            const mpeg1L3Bitrates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
            bitrateKbps = mpeg1L3Bitrates[bitrateIdx] || 128;
          } else {
            const mpeg2L3Bitrates = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
            bitrateKbps = mpeg2L3Bitrates[bitrateIdx] || 64;
          }
        }

        // Check for Xing / Info header
        const isMono = channelMode === 3;
        const sideInfoLen = isMpeg1 ? (isMono ? 17 : 32) : (isMono ? 9 : 17);
        const xingOffset = syncOffset + 4 + sideInfoLen;

        if (xingOffset + 12 <= bytes.length) {
          const xingTag = String.fromCharCode(
            bytes[xingOffset],
            bytes[xingOffset + 1],
            bytes[xingOffset + 2],
            bytes[xingOffset + 3]
          );

          if (xingTag === 'Xing' || xingTag === 'Info') {
            const flags =
              (bytes[xingOffset + 4] << 24) |
              (bytes[xingOffset + 5] << 16) |
              (bytes[xingOffset + 6] << 8) |
              bytes[xingOffset + 7];

            const hasFrames = (flags & 0x0001) !== 0;
            if (hasFrames && xingOffset + 12 <= bytes.length) {
              const framesCount =
                (bytes[xingOffset + 8] << 24) |
                (bytes[xingOffset + 9] << 16) |
                (bytes[xingOffset + 10] << 8) |
                bytes[xingOffset + 11];

              const samplesPerFrame = isMpeg1 ? (layerBits === 1 ? 1152 : 1152) : (layerBits === 1 ? 576 : 1152);
              if (framesCount > 0 && sampleRate > 0) {
                return Math.round((framesCount * samplesPerFrame) / sampleRate);
              }
            }
          }
        }

        // Check for Fraunhofer VBRI header (always at syncOffset + 4 + 32)
        const vbriOffset = syncOffset + 4 + 32;
        if (vbriOffset + 18 <= bytes.length) {
          const vbriTag = String.fromCharCode(
            bytes[vbriOffset],
            bytes[vbriOffset + 1],
            bytes[vbriOffset + 2],
            bytes[vbriOffset + 3]
          );

          if (vbriTag === 'VBRI') {
            const framesCount =
              (bytes[vbriOffset + 14] << 24) |
              (bytes[vbriOffset + 15] << 16) |
              (bytes[vbriOffset + 16] << 8) |
              bytes[vbriOffset + 17];

            if (framesCount > 0 && sampleRate > 0) {
              return Math.round((framesCount * 1152) / sampleRate);
            }
          }
        }

        // CBR fallback from frame bitrate
        const effectiveFileSize = totalFileSize || bytes.length;
        const audioDataSize = Math.max(0, effectiveFileSize - id3TagEndOffset);
        if (bitrateKbps > 0 && audioDataSize > 0) {
          return Math.round((audioDataSize * 8) / (bitrateKbps * 1000));
        }

        break;
      }
    }
    syncOffset++;
  }

  return undefined;
}

/**
 * ID3v1 Parser (128 bytes at end of audio file)
 */
function parseId3v1(bytes: Uint8Array, metadata: Partial<Track>) {
  if (bytes.length < 128) return;
  const offset = bytes.length - 128;
  if (bytes[offset] === 0x54 && bytes[offset + 1] === 0x41 && bytes[offset + 2] === 0x47) {
    // 'TAG' marker
    const latin1Decoder = new TextDecoder('latin1');
    const cleanStr = (sub: Uint8Array) => latin1Decoder.decode(sub).replace(/\0+$/, '').trim();

    if (!metadata.title) {
      const t = cleanStr(bytes.subarray(offset + 3, offset + 33));
      if (t) metadata.title = t;
    }
    if (!metadata.artist) {
      const a = cleanStr(bytes.subarray(offset + 33, offset + 63));
      if (a) metadata.artist = a;
    }
    if (!metadata.album) {
      const al = cleanStr(bytes.subarray(offset + 63, offset + 93));
      if (al) metadata.album = al;
    }
    if (!metadata.year) {
      const y = parseInt(cleanStr(bytes.subarray(offset + 93, offset + 97)), 10);
      if (y > 1900 && y < 2100) metadata.year = y;
    }
  }
}

/**
 * FLAC Metadata Block Parser (STREAMINFO, VORBIS_COMMENT, PICTURE)
 */
function parseFlacMetadata(bytes: Uint8Array, metadata: Partial<Track> & { coverArt?: string; duration?: number }) {
  let offset = 4; // Skip 'fLaC' marker

  while (offset < bytes.length - 4) {
    const isLast = (bytes[offset] & 0x80) !== 0;
    const blockType = bytes[offset] & 0x7f;
    const blockSize = (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
    const dataOffset = offset + 4;

    if (dataOffset + blockSize > bytes.length) break;

    // Block 0: STREAMINFO (contains exact sample rate & total samples count)
    if (blockType === 0 && blockSize >= 34) {
      const sampleRate = (bytes[dataOffset + 10] << 12) | (bytes[dataOffset + 11] << 4) | (bytes[dataOffset + 12] >> 4);
      const totalSamples =
        ((bytes[dataOffset + 13] & 0x0f) * 0x100000000) +
        (bytes[dataOffset + 14] << 24) +
        (bytes[dataOffset + 15] << 16) +
        (bytes[dataOffset + 16] << 8) +
        bytes[dataOffset + 17];

      if (sampleRate > 0 && totalSamples > 0) {
        metadata.duration = Math.round(totalSamples / sampleRate);
      }
    }

    // Block 4: VORBIS_COMMENT (Title, Artist, Album, Year, Genre, Lyrics)
    if (blockType === 4 && blockSize > 8) {
      parseVorbisComments(bytes.subarray(dataOffset, dataOffset + blockSize), metadata);
    }

    // Block 6: PICTURE (Cover Art)
    if (blockType === 6 && blockSize > 32) {
      parseFlacPictureBlock(bytes.subarray(dataOffset, dataOffset + blockSize), metadata);
    }

    offset = dataOffset + blockSize;
    if (isLast) break;
  }
}

/**
 * Parses Vorbis Comment block
 */
function parseVorbisComments(commentBytes: Uint8Array, metadata: Partial<Track> & { duration?: number }) {
  try {
    const view = new DataView(commentBytes.buffer, commentBytes.byteOffset, commentBytes.byteLength);
    const vendorLength = view.getUint32(0, true); // Little endian
    let pos = 4 + vendorLength;
    if (pos + 4 > commentBytes.length) return;

    const userCommentListLength = view.getUint32(pos, true);
    pos += 4;

    const utf8Decoder = new TextDecoder('utf-8');

    for (let i = 0; i < userCommentListLength && pos + 4 <= commentBytes.length; i++) {
      const length = view.getUint32(pos, true);
      pos += 4;
      if (pos + length > commentBytes.length) break;

      const commentStr = utf8Decoder.decode(commentBytes.subarray(pos, pos + length));
      pos += length;

      const eqIdx = commentStr.indexOf('=');
      if (eqIdx > 0) {
        const key = commentStr.slice(0, eqIdx).toUpperCase();
        const value = commentStr.slice(eqIdx + 1).trim();

        if (key === 'TITLE' && !metadata.title) metadata.title = value;
        else if (key === 'ARTIST' && !metadata.artist) metadata.artist = value;
        else if (key === 'ALBUM' && !metadata.album) metadata.album = value;
        else if (key === 'GENRE' && !metadata.genre) metadata.genre = value;
        else if ((key === 'DATE' || key === 'YEAR') && !metadata.year) {
          const y = parseInt(value.slice(0, 4), 10);
          if (y > 1900) metadata.year = y;
        } else if (key === 'BPM' && !metadata.bpm) metadata.bpm = parseInt(value, 10) || undefined;
        else if ((key === 'LYRICS' || key === 'UNSYNCEDLYRICS') && !metadata.lrcLyrics) {
          metadata.lrcLyrics = value;
          metadata.parsedLyrics = parseLrcLyrics(value);
        }
      }
    }
  } catch (err) {
    console.warn('Vorbis comment decode error:', err);
  }
}

/**
 * Parses FLAC PICTURE metadata block
 */
function parseFlacPictureBlock(picBytes: Uint8Array, metadata: Partial<Track> & { coverArt?: string }) {
  try {
    const view = new DataView(picBytes.buffer, picBytes.byteOffset, picBytes.byteLength);
    let pos = 4; // skip picture type (32-bit int)
    const mimeLength = view.getUint32(pos, false); // Big endian
    pos += 4;
    if (pos + mimeLength > picBytes.length) return;

    const mime = new TextDecoder('ascii').decode(picBytes.subarray(pos, pos + mimeLength)) || 'image/jpeg';
    pos += mimeLength;

    const descLength = view.getUint32(pos, false);
    pos += 4 + descLength; // skip description
    pos += 16; // skip width (4), height (4), color depth (4), colors indexed (4)

    if (pos + 4 > picBytes.length) return;
    const dataLength = view.getUint32(pos, false);
    pos += 4;

    if (pos + dataLength <= picBytes.length && dataLength > 100) {
      const imageData = picBytes.subarray(pos, pos + dataLength);
      // Generate persistent Data URL so thumbnails never expire
      metadata.coverArt = uint8ArrayToDataUrl(imageData, mime);
    }
  } catch (err) {
    console.warn('FLAC picture block error:', err);
  }
}

/**
 * WAV RIFF parser (fmt, data, and LIST INFO)
 */
function parseWavMetadata(bytes: Uint8Array, metadata: Partial<Track> & { duration?: number }) {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let pos = 12; // Skip 'RIFF' + 4-byte size + 'WAVE'
    let sampleRate = 44100;
    let byteRate = 176400;
    let dataSize = 0;

    const asciiDecoder = new TextDecoder('ascii');

    while (pos < bytes.length - 8) {
      const chunkId = asciiDecoder.decode(bytes.subarray(pos, pos + 4));
      const chunkSize = view.getUint32(pos + 4, true); // Little endian
      const chunkDataOffset = pos + 8;

      if (chunkId === 'fmt ' && chunkSize >= 16) {
        sampleRate = view.getUint32(chunkDataOffset + 4, true);
        byteRate = view.getUint32(chunkDataOffset + 8, true);
      } else if (chunkId === 'data') {
        dataSize = chunkSize;
      } else if (chunkId === 'LIST' && chunkSize > 4) {
        const listType = asciiDecoder.decode(bytes.subarray(chunkDataOffset, chunkDataOffset + 4));
        if (listType === 'INFO') {
          let infoPos = chunkDataOffset + 4;
          const infoEnd = chunkDataOffset + chunkSize;
          while (infoPos < infoEnd - 8) {
            const subId = asciiDecoder.decode(bytes.subarray(infoPos, infoPos + 4));
            const subSize = view.getUint32(infoPos + 4, true);
            const strVal = new TextDecoder('utf-8')
              .decode(bytes.subarray(infoPos + 8, infoPos + 8 + subSize))
              .replace(/\0+$/, '')
              .trim();

            if (subId === 'INAM' && !metadata.title) metadata.title = strVal;
            else if (subId === 'IART' && !metadata.artist) metadata.artist = strVal;
            else if (subId === 'IPRD' && !metadata.album) metadata.album = strVal;
            else if (subId === 'IGNR' && !metadata.genre) metadata.genre = strVal;
            else if (subId === 'ICRD' && !metadata.year) {
              const y = parseInt(strVal.slice(0, 4), 10);
              if (y > 1900) metadata.year = y;
            }

            infoPos += 8 + subSize + (subSize % 2); // Word aligned
          }
        }
      } else if (chunkId === 'id3 ') {
        parseId3v2(bytes, chunkDataOffset, metadata);
      }

      pos += 8 + chunkSize + (chunkSize % 2);
    }

    if (byteRate > 0 && dataSize > 0) {
      metadata.duration = Math.round(dataSize / byteRate);
    }
  } catch (err) {
    console.warn('WAV parser error:', err);
  }
}

/**
 * Checks if byte stream is an MP4 / M4A / AAC container
 */
function isMp4Audio(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const ftyp = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
  if (ftyp === 'ftyp') return true;
  const moov = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
  return moov === 'moov';
}

/**
 * MP4 / M4A / AAC Box Parser (mvhd duration, ilst metadata tags, covr artwork)
 */
function parseMp4Metadata(bytes: Uint8Array, metadata: Partial<Track> & { coverArt?: string; duration?: number }) {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Recursive box scanner
    const scanBoxes = (start: number, end: number) => {
      let offset = start;
      while (offset < end - 8) {
        let boxSize = view.getUint32(offset, false);
        const boxType = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);

        if (boxSize === 1 && offset + 16 <= end) {
          // 64-bit large box
          boxSize = Number(view.getBigUint64(offset + 8, false));
        } else if (boxSize === 0) {
          boxSize = end - offset;
        }

        if (boxSize < 8 || offset + boxSize > end) break;

        const contentStart = offset + 8;
        const contentEnd = offset + boxSize;

        // Container boxes to recurse into
        if (boxType === 'moov' || boxType === 'udta' || boxType === 'trak' || boxType === 'mdia') {
          scanBoxes(contentStart, contentEnd);
        } else if (boxType === 'meta') {
          // meta box has 4 bytes of flags before sub-boxes
          scanBoxes(contentStart + 4, contentEnd);
        } else if (boxType === 'ilst') {
          parseMp4Ilst(bytes, contentStart, contentEnd, metadata);
        } else if (boxType === 'mvhd') {
          // Movie Header: duration & timescale
          const version = bytes[contentStart];
          if (version === 0 && contentStart + 20 <= contentEnd) {
            const timescale = view.getUint32(contentStart + 12, false);
            const duration = view.getUint32(contentStart + 16, false);
            if (timescale > 0 && duration > 0) {
              metadata.duration = Math.round(duration / timescale);
            }
          } else if (version === 1 && contentStart + 32 <= contentEnd) {
            const timescale = view.getUint32(contentStart + 20, false);
            const duration = Number(view.getBigUint64(contentStart + 24, false));
            if (timescale > 0 && duration > 0) {
              metadata.duration = Math.round(duration / timescale);
            }
          }
        }

        offset += boxSize;
      }
    };

    scanBoxes(0, Math.min(bytes.length, 5 * 1024 * 1024)); // scan first 5MB
  } catch (err) {
    console.warn('MP4 metadata parser error:', err);
  }
}

/**
 * Parses MP4/M4A 'ilst' metadata atoms
 */
function parseMp4Ilst(
  bytes: Uint8Array,
  start: number,
  end: number,
  metadata: Partial<Track> & { coverArt?: string }
) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = start;

  while (offset < end - 8) {
    const atomSize = view.getUint32(offset, false);
    const atomType = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);

    if (atomSize < 8 || offset + atomSize > end) break;

    // Inside each metadata atom is a 'data' box (size 4, 'data' 4, type 4, locale 4, actual content)
    let dataOffset = offset + 8;
    while (dataOffset < offset + atomSize - 8) {
      const subSize = view.getUint32(dataOffset, false);
      const subType = String.fromCharCode(bytes[dataOffset + 4], bytes[dataOffset + 5], bytes[dataOffset + 6], bytes[dataOffset + 7]);
      if (subType === 'data' && subSize >= 16) {
        const flags = view.getUint32(dataOffset + 8, false) & 0xff; // 1 = UTF-8, 13 = JPEG, 14 = PNG
        const valueBytes = bytes.subarray(dataOffset + 16, dataOffset + subSize);

        if (atomType === '©nam' && !metadata.title) {
          metadata.title = new TextDecoder('utf-8').decode(valueBytes).trim();
        } else if ((atomType === '©ART' || atomType === 'aART') && !metadata.artist) {
          metadata.artist = new TextDecoder('utf-8').decode(valueBytes).trim();
        } else if (atomType === '©alb' && !metadata.album) {
          metadata.album = new TextDecoder('utf-8').decode(valueBytes).trim();
        } else if (atomType === '©day' && !metadata.year) {
          const y = parseInt(new TextDecoder('utf-8').decode(valueBytes).slice(0, 4), 10);
          if (y > 1900) metadata.year = y;
        } else if ((atomType === '©gen' || atomType === 'gnre') && !metadata.genre) {
          metadata.genre = new TextDecoder('utf-8').decode(valueBytes).trim();
        } else if (atomType === '©lyr' && !metadata.lrcLyrics) {
          const lrc = new TextDecoder('utf-8').decode(valueBytes).trim();
          metadata.lrcLyrics = lrc;
          metadata.parsedLyrics = parseLrcLyrics(lrc);
        } else if (atomType === 'covr' && !metadata.coverArt && valueBytes.length > 100) {
          const mime = flags === 14 ? 'image/png' : 'image/jpeg';
          metadata.coverArt = uint8ArrayToDataUrl(valueBytes, mime);
        }
        break;
      }
      dataOffset += subSize > 0 ? subSize : 8;
    }

    offset += atomSize;
  }
}

/**
 * Basic OGG Container metadata parser
 */
function parseOggMetadata(bytes: Uint8Array, metadata: Partial<Track> & { duration?: number }) {
  try {
    // Scan pages for 'vorbis' or 'OpusTags' comment block
    const limit = Math.min(bytes.length - 16, 65536);
    const latin1 = new TextDecoder('latin1');
    for (let i = 0; i < limit; i++) {
      if (bytes[i] === 0x03 && latin1.decode(bytes.subarray(i + 1, i + 7)) === 'vorbis') {
        parseVorbisComments(bytes.subarray(i + 7), metadata);
        break;
      } else if (latin1.decode(bytes.subarray(i, i + 8)) === 'OpusTags') {
        parseVorbisComments(bytes.subarray(i + 8), metadata);
        break;
      }
    }
  } catch (err) {
    console.warn('Ogg parser error:', err);
  }
}

function decodeId3Text(bytes: Uint8Array): string {
  if (!bytes || bytes.length === 0) return '';
  const encoding = bytes[0];
  const data = bytes.subarray(1);
  try {
    if (encoding === 0) {
      return new TextDecoder('latin1').decode(data).replace(/\0+$/, '').trim();
    } else if (encoding === 1) {
      return new TextDecoder('utf-16').decode(data).replace(/\0+$/, '').trim();
    } else if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(data).replace(/\0+$/, '').trim();
    } else {
      return new TextDecoder('utf-8').decode(data).replace(/\0+$/, '').trim();
    }
  } catch {
    return new TextDecoder('utf-8').decode(data).replace(/\0+$/, '').trim();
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
    return new TextDecoder('latin1').decode(lyricBytes).replace(/\0+$/, '').trim();
  } else if (encoding === 1 || encoding === 2) {
    return new TextDecoder('utf-16').decode(lyricBytes).replace(/\0+$/, '').trim();
  } else {
    return new TextDecoder('utf-8').decode(lyricBytes).replace(/\0+$/, '').trim();
  }
}

/**
 * LRU Object URL Cache for APIC / Cover Art Blobs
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
    // Generate permanent Data URL for thumbnails to guarantee they never break across sessions
    return uint8ArrayToDataUrl(imageData, mime);
  }

  revoke(_url: string) {}
  clear() {
    this.urlMap.clear();
  }
}

export const coverArtManager = CoverArtBlobManager.getInstance();

function extractApicPicture(bytes: Uint8Array): string | null {
  try {
    const encoding = bytes[0];
    let offset = 1;
    let mime = '';

    while (offset < bytes.length && bytes[offset] !== 0) {
      mime += String.fromCharCode(bytes[offset]);
      offset++;
    }
    offset++; // skip mime null byte

    if (!mime || mime.length > 30) {
      mime = 'image/jpeg';
    } else if (mime.toLowerCase() === 'jpg') {
      mime = 'image/jpeg';
    } else if (mime.toLowerCase() === 'png') {
      mime = 'image/png';
    } else if (!mime.includes('/')) {
      mime = `image/${mime.toLowerCase()}`;
    }

    offset++; // skip picture type byte

    // Skip description null terminator
    if (encoding === 0 || encoding === 3) {
      while (offset < bytes.length && bytes[offset] !== 0) {
        offset++;
      }
      offset++;
    } else if (encoding === 1 || encoding === 2) {
      while (offset < bytes.length - 1 && !(bytes[offset] === 0 && bytes[offset + 1] === 0)) {
        offset += 2;
      }
      offset += 2;
    }

    if (offset >= bytes.length) return null;

    const imageData = bytes.subarray(offset);
    if (imageData.length < 32) return null;

    return uint8ArrayToDataUrl(imageData, mime);
  } catch (err) {
    console.warn('APIC image extraction error:', err);
    return null;
  }
}

const proceduralArtCache = new Map<string, string>();
const MAX_PROCEDURAL_CACHE = 300;

/**
 * Generate a procedural soft pastel cover art SVG with minimalist music note icon for tracks without artwork (memoized)
 */
export function generateProceduralCoverArt(title: string, artist: string): string {
  const safeTitle = (title || 'Track').trim();
  const safeArtist = (artist || 'Artist').trim();
  const cacheKey = `${safeTitle}-${safeArtist}`;
  const cached = proceduralArtCache.get(cacheKey);
  if (cached) return cached;

  let hash = 0;
  for (let i = 0; i < cacheKey.length; i++) {
    hash = cacheKey.charCodeAt(i) + ((hash << 5) - hash);
  }

  const hue1 = Math.abs(hash % 360);
  const hue2 = (hue1 + 45) % 360;

  // Extract clean initials
  const cleanTitle = safeTitle.replace(/[^a-zA-Z0-9]/g, '');
  const cleanArtist = safeArtist.replace(/[^a-zA-Z0-9]/g, '');
  const initials = (cleanTitle.charAt(0) + cleanArtist.charAt(0)).toUpperCase() || '♪';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" width="100%" height="100%">
    <defs>
      <linearGradient id="pastelBg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="hsl(${hue1}, 58%, 74%)"/>
        <stop offset="100%" stop-color="hsl(${hue2}, 62%, 65%)"/>
      </linearGradient>
      <radialGradient id="softGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="rgba(255, 255, 255, 0.45)"/>
        <stop offset="100%" stop-color="rgba(255, 255, 255, 0)"/>
      </radialGradient>
    </defs>
    <rect width="500" height="500" fill="url(#pastelBg)"/>
    <circle cx="250" cy="220" r="140" fill="url(#softGlow)"/>
    <circle cx="250" cy="220" r="76" fill="rgba(255, 255, 255, 0.5)" stroke="rgba(255, 255, 255, 0.65)" stroke-width="4"/>
    <!-- Minimalist Music Note Icon -->
    <path d="M242 245V188C242 184 245 180 250 180L274 175C277 174 280 177 280 180V233M242 245C242 253 234 260 224 260C214 260 206 253 206 245C206 236 214 229 224 229C230 229 236 232 239 237M280 233C280 241 272 248 262 248C252 248 244 241 244 233C244 224 252 217 262 217C268 217 274 220 277 225" fill="none" stroke="hsl(${hue1}, 50%, 22%)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="250" y="380" font-family="system-ui, -apple-system, sans-serif" font-size="34" font-weight="700" fill="hsl(${hue1}, 50%, 20%)" text-anchor="middle" letter-spacing="4">${initials}</text>
  </svg>`;

  const result = `data:image/svg+xml;utf8,${safeEncodeURIComponent(svg)}`;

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
  metadata: Partial<TrackMetadata> & { duration?: number; trackNumber?: number },
  coverArtImageBytes?: Uint8Array,
  coverArtMimeType?: string
): ArrayBuffer {
  try {
    assertMp3Audio(originalBuffer, 'mp3');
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
      const isAscii = /^[\x00-\x7F]*$/.test(text);
      let frameData: Uint8Array;
      if (isAscii) {
        const textBytes = new TextEncoder().encode(text);
        frameData = new Uint8Array(1 + 3 + 1 + textBytes.length);
        frameData[0] = 0; // ISO-8859-1 for ID3v2.3
        frameData[1] = 0x65; // 'e'
        frameData[2] = 0x6e; // 'n'
        frameData[3] = 0x67; // 'g'
        frameData[4] = 0; // null terminator for descriptor
        frameData.set(textBytes, 5);
      } else {
        const utf16LE = new Uint8Array((text.length + 1) * 2);
        utf16LE[0] = 0xff; // BOM LE
        utf16LE[1] = 0xfe;
        for (let i = 0; i < text.length; i++) {
          const code = text.charCodeAt(i);
          utf16LE[2 + i * 2] = code & 0xff;
          utf16LE[2 + i * 2 + 1] = (code >> 8) & 0xff;
        }
        frameData = new Uint8Array(1 + 3 + 2 + utf16LE.length);
        frameData[0] = 1; // UTF-16 with BOM for ID3v2.3
        frameData[1] = 0x65;
        frameData[2] = 0x6e;
        frameData[3] = 0x67;
        frameData[4] = 0; // 2-byte null terminator for descriptor in UTF-16
        frameData[5] = 0;
        frameData.set(utf16LE, 6);
      }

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
      const isAscii = /^[\x00-\x7F]*$/.test(lyrics);
      let frameData: Uint8Array;
      if (isAscii) {
        const textBytes = new TextEncoder().encode(lyrics);
        frameData = new Uint8Array(1 + 3 + 1 + textBytes.length);
        frameData[0] = 0; // ISO-8859-1 for ID3v2.3
        frameData[1] = 0x65; // 'e'
        frameData[2] = 0x6e; // 'n'
        frameData[3] = 0x67; // 'g'
        frameData[4] = 0; // null terminator for descriptor
        frameData.set(textBytes, 5);
      } else {
        const utf16LE = new Uint8Array((lyrics.length + 1) * 2);
        utf16LE[0] = 0xff; // BOM LE
        utf16LE[1] = 0xfe;
        for (let i = 0; i < lyrics.length; i++) {
          const code = lyrics.charCodeAt(i);
          utf16LE[2 + i * 2] = code & 0xff;
          utf16LE[2 + i * 2 + 1] = (code >> 8) & 0xff;
        }
        frameData = new Uint8Array(1 + 3 + 2 + utf16LE.length);
        frameData[0] = 1; // UTF-16 with BOM for ID3v2.3 (NEVER 3/UTF-8)
        frameData[1] = 0x65;
        frameData[2] = 0x6e;
        frameData[3] = 0x67;
        frameData[4] = 0; // 2-byte null terminator for descriptor in UTF-16
        frameData[5] = 0;
        frameData.set(utf16LE, 6);
      }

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
    if (metadata.trackNumber && metadata.trackNumber > 0) createTextFrame('TRCK', metadata.trackNumber.toString());
    if (metadata.musicalKey) createTextFrame('TKEY', metadata.musicalKey);
    if (metadata.duration && metadata.duration > 0) createTextFrame('TLEN', Math.round(metadata.duration * 1000).toString());
    if (metadata.comment) createCommentFrame(metadata.comment);
    if (metadata.lrcLyrics) createUsltFrame(metadata.lrcLyrics);

    // Reject unsupported image data instead of reporting a successful save
    // that silently omitted the requested artwork.
    if (coverArtImageBytes) {
      const isJpeg = coverArtImageBytes.length >= 3 && coverArtImageBytes[0] === 0xff && coverArtImageBytes[1] === 0xd8 && coverArtImageBytes[2] === 0xff;
      const isPng = coverArtImageBytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, i) => coverArtImageBytes[i] === byte);
      if (!isJpeg && !isPng) throw new Error('Embedded artwork must be JPEG or PNG.');
      frames.push(createApicFrame(coverArtImageBytes, isJpeg ? 'image/jpeg' : 'image/png'));
    }

    let totalFramesSize = 0;
    frames.forEach((f) => (totalFramesSize += f.length));

    if (totalFramesSize > 0x0fffffff) throw new Error('ID3 metadata is too large.');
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
      if (originalBytes[3] === 4 && (originalBytes[5] & 0x10) !== 0) {
        audioStartOffset += 10;
      }
    }

    // Preserve every byte after the validated tag. Searching for a sync marker
    // and discarding preceding bytes can silently damage the original stream.
    const cleanAudio = originalBytes.subarray(audioStartOffset);
    const result = new Uint8Array(combinedTag.length + cleanAudio.length);
    result.set(combinedTag, 0);
    result.set(cleanAudio, combinedTag.length);

    return result.buffer;
  } catch (err) {
    throw new Error(`Failed to write MP3 tags: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Downloads a track ensuring ID3 metadata and embedded cover art image are baked into the audio file
 */
async function downloadTrackInBrowser(track: Track): Promise<void> {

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
  let streamFailure = '';
  if (!audioArrayBuffer) {
    try {
      const resolvedStreamUrl = isTauri() && isYoutube
        ? await resolveYouTubeAudioStreamUrl(ytVideoId)
        : streamUrl;
      if (isTauri()) {
        const blob = await fetchBinaryThroughTauri(resolvedStreamUrl, { timeoutMs: 60_000 });
        if (blob && blob.size > 50000) audioArrayBuffer = await blob.arrayBuffer();
      } else {
        const res = await fetch(resolvedStreamUrl);
        if (!res.ok) {
          if (res.status === 403 || res.status === 410) throw new Error('The temporary audio link expired or the provider restricted this track. Refresh the track and retry.');
          if (res.status === 404) throw new Error('The provider no longer has this audio stream. Refresh the track and retry.');
          if (res.status === 429) throw new Error('The provider is limiting requests. Wait a few minutes, then retry.');
          throw new Error(`The audio provider returned HTTP ${res.status}. Check your connection and retry.`);
        }
        const contentType = res.headers.get('content-type')?.toLowerCase() || '';
        if (contentType.includes('text/html') || contentType.includes('application/json')) {
          throw new Error('The provider returned a web page instead of audio. The stream may have expired or the track may be restricted; refresh it and retry.');
        }
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 50000) audioArrayBuffer = buf;
        else throw new Error('The provider returned an incomplete audio stream. Check your connection and retry.');
      }
    } catch (error) {
      // Keep the provider's reason so the final message can guide the user.
      streamFailure = error instanceof Error ? error.message : String(error);
    }
  }

  // Validate audio buffer before proceeding - NEVER download corrupted error blobs
  if (!audioArrayBuffer || audioArrayBuffer.byteLength < 50000) {
    throw new Error(streamFailure || 'The audio stream was empty or incomplete. Check your connection, refresh the track, and retry.');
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
        // Use the shared image client so desktop static exports use native HTTP.
        try {
          const imageDataUrl = await fetchImageAsDataUrlClient(coverArtUrl);
          if (imageDataUrl) {
            const imageRes = await fetch(imageDataUrl);
            if (!imageRes.ok) throw new Error('Image proxy returned an unreadable data URL.');
            const imgBlob = await imageRes.blob();
            imageMime = imgBlob.type || 'image/jpeg';
            const buf = await imgBlob.arrayBuffer();
            imageBytes = new Uint8Array(buf);
          } else throw new Error('Image fetch failed.');
        } catch {
          // Keep direct web fallbacks out of static Tauri builds.
          if (!isTauri()) {
            const imgRes = await fetch(coverArtUrl);
            if (imgRes.ok) {
              const imgBlob = await imgRes.blob();
              imageMime = imgBlob.type || 'image/jpeg';
              const buf = await imgBlob.arrayBuffer();
              imageBytes = new Uint8Array(buf);
            }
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

}

type NativeAudioExportResult = { outputFilePath: string; metadataEmbedded: boolean };

const EXPORTABLE_AUDIO_EXTENSIONS = new Set([
  'mp3', 'flac', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'webm', 'wma', 'aiff', 'aif', 'alac', 'caf', 'mp4', 'm4b', 'oga',
]);

/** Keep native exports in the stream's real container so the saved extension matches the audio bytes. */
function getNativeExportExtension(track: Track, sourceUrl: string, sourceMimeType?: string): string {
  if (track.filePath) {
    const pathExtension = track.filePath.split(/[?#]/, 1)[0].split(/[./\\]/).pop()?.toLowerCase() || '';
    if (EXPORTABLE_AUDIO_EXTENSIONS.has(pathExtension)) return pathExtension;
  }

  const extensionForMime = (mimeType: string): string | undefined => {
    const mime = mimeType.toLowerCase();
    if (mime.includes('audio/mp4')) return 'm4a';
    if (mime.includes('audio/webm')) return 'webm';
    if (mime.includes('audio/mpeg')) return 'mp3';
    if (mime.includes('audio/flac')) return 'flac';
    if (mime.includes('audio/ogg')) return 'ogg';
    if (mime.includes('audio/wav') || mime.includes('audio/x-wav')) return 'wav';
    return undefined;
  };
  const mimeExtension = sourceMimeType ? extensionForMime(sourceMimeType) : undefined;
  if (mimeExtension) return mimeExtension;

  try {
    const parsed = new URL(sourceUrl);
    const declaredMime = parsed.searchParams.get('mime') || parsed.searchParams.get('type') || '';
    const queryExtension = extensionForMime(declaredMime);
    if (queryExtension) return queryExtension;
    const urlExtension = parsed.pathname.split('.').pop()?.toLowerCase() || '';
    if (EXPORTABLE_AUDIO_EXTENSIONS.has(urlExtension)) return urlExtension;
  } catch {
    // Relative or malformed URLs are rejected later with a clearer source error.
  }

  return track.format === 'youtube' ? 'm4a' : track.format;
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

/** Save desktop audio directly with Rust so large files never need to pass through WebView memory. */
async function exportTrackInTauri(track: Track): Promise<NativeAudioExportResult | null> {
  const videoId = track.youtubeId || (track.id.startsWith('yt_') ? track.id.slice(3) : '');
  const isYoutube = track.source === 'youtube' || Boolean(videoId);
  let sourceFilePath = track.filePath || undefined;
  let sourceUrl: string | undefined;
  let sourceMimeType: string | undefined;
  let audioBase64: string | undefined;
  let resolutionFailure = '';

  // Use the native library path first. It avoids a needless network request for local songs.
  if (!sourceFilePath && isYoutube) {
    sourceUrl = await resolveYouTubeAudioStreamUrl(videoId, (reason) => { resolutionFailure = reason; });
    sourceMimeType = getResolvedYouTubeAudioMimeType(videoId);
    if (!sourceUrl) sourceUrl = undefined;
  } else if (!sourceFilePath) {
    const candidate = track.sourceUrl || track.url;
    if (/^https?:\/\//i.test(candidate)) sourceUrl = candidate;
  }

  // A verified offline cache is the last fallback when the track has no local file or direct URL.
  if (!sourceFilePath && !sourceUrl) {
    const cachedEntry = await audioStorage.getCachedTrackAudioEntry(track.id).catch(() => null);
    if (cachedEntry?.verified && cachedEntry.blob.size > 50_000 && !cachedEntry.blob.type.startsWith('text/')) {
      if (cachedEntry.blob.size > 64 * 1024 * 1024) {
        throw new Error('The offline copy is larger than the safe desktop transfer limit. Reconnect to the source or add the song to a local folder, then retry.');
      }
      sourceMimeType = cachedEntry.blob.type;
      audioBase64 = toBase64(await cachedEntry.blob.arrayBuffer());
    } else {
      throw new Error(resolutionFailure || 'This song has no accessible local file, direct audio link, or verified offline copy. Reconnect its source or scan the library again.');
    }
  }

  const extension = getNativeExportExtension(track, sourceUrl || '', sourceMimeType);
  const safeName = `${track.artist || 'Unknown Artist'} - ${track.title || 'Untitled'}`
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/g, '')
    .slice(0, 160) || 'Bajaate Raho audio';
  const { save } = await import('@tauri-apps/plugin-dialog');
  const outputFilePath = await save({
    title: 'Save audio file',
    defaultPath: `${safeName}.${extension}`,
    filters: [{ name: 'Audio', extensions: [extension] }],
  });
  if (!outputFilePath) return null;

  const cover = await resolveImageBytes(
    track.coverArt || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined)
  ).catch(() => null);
  const usableCover = cover && ['image/jpeg', 'image/png', 'image/webp'].includes(cover.mimeType.toLowerCase())
    && cover.dataBase64.length <= 12 * 1024 * 1024 ? cover : null;
  const metadata = {
    title: track.title,
    artist: track.artist,
    album: track.album || track.title,
    year: track.year,
    genre: track.genre,
    bpm: track.bpm,
    musicalKey: track.musicalKey,
    comment: `Downloaded via Bajaate Raho! (${(track.source || 'local').toUpperCase()})`,
    lrcLyrics: track.lrcLyrics,
    coverArtBase64: usableCover?.dataBase64,
    coverArtMime: usableCover?.mimeType,
  };

  const { invoke } = await import('@tauri-apps/api/core');
  const runExport = (currentSourceUrl?: string) => invoke<NativeAudioExportResult>('export_audio_with_tags', {
    payload: { outputFilePath, sourceFilePath, sourceUrl: currentSourceUrl, audioBase64, metadata },
  });

  try {
    return await runExport(sourceUrl);
  } catch (error) {
    // Signed YouTube links expire. Refresh once after an explicit authorization/expiry response.
    const message = error instanceof Error ? error.message : String(error);
    if (!isYoutube || !sourceUrl || !/HTTP (?:401|403|410)/i.test(message)) throw error;
    invalidateResolvedYouTubeAudioStream(videoId);
    resolutionFailure = '';
    const freshUrl = await resolveYouTubeAudioStreamUrl(videoId, (reason) => { resolutionFailure = reason; });
    if (!freshUrl) throw new Error(resolutionFailure || 'The audio link expired and a fresh stream could not be found. Retry later.');
    if (getNativeExportExtension(track, freshUrl, getResolvedYouTubeAudioMimeType(videoId)) !== extension) {
      throw new Error('The refreshed stream uses a different audio format. Retry the export so the save dialog can choose a matching filename.');
    }
    return runExport(freshUrl);
  }
}

/** Download one track and show a single truthful result for web and desktop exports. */
export async function downloadTrackWithCoverArt(track: Track): Promise<boolean> {
  notify.info('Preparing Download', `Preparing "${track.title}" for export...`);
  try {
    if (isTauri()) {
      const result = await exportTrackInTauri(track);
      if (!result) return false; // Closing the native save dialog is a normal cancel action.
      notify.success(
        'Download Complete',
        result.metadataEmbedded
          ? `"${track.title}" was saved with embedded metadata.`
          : `"${track.title}" was saved in its original format. This format does not support embedded tags in Bajaate Raho.`
      );
      return true;
    }

    await downloadTrackInBrowser(track);
    notify.success('Download Complete', `"${track.title}" downloaded successfully.`);
    return true;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    notify.error('Download Failed', reason || 'The audio could not be saved. Check the track source and try again.');
    return false;
  }
}
