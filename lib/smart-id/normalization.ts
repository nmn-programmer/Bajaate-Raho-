/**
 * Normalization & String Matching Utilities for Smart Identification Engine
 * Handles ID3 extraction, filename regex cleanup, Unicode-to-ASCII normalization,
 * Levenshtein distance, Jaro-Winkler similarity, and deterministic MD5 hashing.
 */

import { NormalizedMetadata } from './types';
import { extractId3Metadata } from '@/lib/audio/tagParser';

/**
 * Common junk noise regex patterns found in filenames, YouTube titles, and legacy rips
 */
import { safeEncodeURIComponent } from '@/lib/utils/safeUri';

export const NOISE_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  { regex: /\[(?:official\s*)?(?:music\s*)?video\]/gi, label: '[Official Video]' },
  { regex: /\((?:official\s*)?(?:music\s*)?video\)/gi, label: '(Official Video)' },
  { regex: /\[(?:official\s*)?audio\]/gi, label: '[Official Audio]' },
  { regex: /\((?:official\s*)?audio\)/gi, label: '(Official Audio)' },
  { regex: /\[(?:official\s*)?lyric(?:s)?\s*(?:video)?\]/gi, label: '[Lyric Video]' },
  { regex: /\((?:official\s*)?lyric(?:s)?\s*(?:video)?\)/gi, label: '(Lyric Video)' },
  { regex: /\blyrics?\b/gi, label: 'Lyrics' },
  { regex: /\b(?:4k|hd|hq|1080p|720p|uhd|high\s*definition)\b/gi, label: 'Resolution Tag (4K/HD)' },
  { regex: /\[remaster(?:ed)?(?:\s*\d{4})?\]/gi, label: '[Remastered]' },
  { regex: /\(remaster(?:ed)?(?:\s*\d{4})?\)/gi, label: '(Remastered)' },
  { regex: /\bremaster(?:ed)?(?:\s*\d{4})?\b/gi, label: 'Remastered' },
  { regex: /\bprod\.?\s*by\s*[^,)\-\]]+/gi, label: 'prod. by...' },
  { regex: /\b(?:feat\.?|ft\.?|featuring)\s+[^,)\-\]]+/gi, label: 'ft. / featuring' },
  { regex: /\[(?:visualizer|visualiser|stream|audio\s*only)\]/gi, label: '[Visualizer]' },
  { regex: /\((?:visualizer|visualiser|stream|audio\s*only)\)/gi, label: '(Visualizer)' },
  { regex: /\[mv\]/gi, label: '[MV]' },
  { regex: /\(mv\)/gi, label: '(MV)' },
  { regex: /\b(?:official\s*visualizer|official\s*stream)\b/gi, label: 'Official Visualizer' },
  { regex: /\[(?:live|live\s*at\s*[^\]]+)\]/gi, label: '[Live]' },
  { regex: /\((?:live|live\s*at\s*[^)]+)\)/gi, label: '(Live)' },
  { regex: /\s*\|\s*.*$/gi, label: 'Trailing Channel/Brand delimiter' },
];

export const AUDIO_EXTENSION_REGEX = /\.(mp3|flac|m4a|wav|ogg|aac|webm|opus|wma|aiff|alac)$/i;

/**
 * Normalize Unicode characters: convert accented characters to standard ASCII
 * e.g., "Beyoncé" -> "Beyonce", "Mötley Crüe" -> "Motley Crue", "Björk" -> "Bjork"
 */
export function normalizeUnicodeToAscii(str: string): string {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove diacritics
    .replace(/[\u2018\u2019\u201B]/g, "'") // curly single quotes
    .replace(/[\u201C\u201D\u201F]/g, '"') // curly double quotes
    .replace(/[\u2013\u2014]/g, '-') // en-dash, em-dash
    .replace(/[\u00A0]/g, ' ') // non-breaking space
    .replace(/[\u00E6]/gi, 'ae') // æ
    .replace(/[\u00F8]/gi, 'o') // ø
    .replace(/[\u00DF]/gi, 'ss'); // ß
}

/**
 * Standardize matching string: lowercase, ascii normalized, trimmed, collapse spaces
 */
export function sanitizeForMatching(str: string): string {
  if (!str) return '';
  return normalizeUnicodeToAscii(str)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse and clean a raw filename or title query using regex cleanup
 */
export function cleanRawTitleAndArtist(rawInput: string): {
  title: string;
  artist: string;
  noiseRemoved: string[];
  detectedDelimiters: string[];
} {
  const noiseRemoved: string[] = [];
  const detectedDelimiters: string[] = [];

  if (!rawInput || rawInput.trim().length === 0) {
    return { title: 'Unknown Title', artist: 'Unknown Artist', noiseRemoved, detectedDelimiters };
  }

  // 1. Strip file extension
  let working = rawInput.replace(AUDIO_EXTENSION_REGEX, '').trim();

  // Strip leading track numbers like "01 - ", "01. ", "1. ", "01_"
  const trackNumMatch = working.match(/^(\d{1,3})[\s._-]+/);
  if (trackNumMatch) {
    working = working.slice(trackNumMatch[0].length).trim();
  }

  // 2. Remove noise patterns
  for (const item of NOISE_PATTERNS) {
    if (item.regex.test(working)) {
      noiseRemoved.push(item.label);
      working = working.replace(item.regex, ' ');
    }
  }

  // Collapse consecutive whitespace
  working = working.replace(/\s+/g, ' ').trim();

  let artist = '';
  let title = working;

  // 3. Separate artist and title using common delimiters
  // Delimiters to check in order of specificity: " - ", " — ", " | ", " : ", " // ", "_"
  const delimiterSpecs: Array<{ delimiter: string; regex: RegExp }> = [
    { delimiter: ' — ', regex: /\s+—\s+/ },
    { delimiter: ' - ', regex: /\s+-\s+/ },
    { delimiter: ' | ', regex: /\s+\|\s+/ },
    { delimiter: ' : ', regex: /\s+:\s+/ },
    { delimiter: ' // ', regex: /\s+\/\/\s+/ },
    { delimiter: '_', regex: /_/ },
  ];

  for (const spec of delimiterSpecs) {
    if (spec.regex.test(working)) {
      const parts = working.split(spec.regex).map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        detectedDelimiters.push(spec.delimiter);
        artist = parts[0];
        title = parts.slice(1).join(' - ');
        break;
      }
    }
  }

  // Remove surrounding quotes and brackets from both
  const unquote = (s: string) => s.replace(/^["'“”(\[]+|["'“”\)\]]+$/g, '').trim();
  title = unquote(title) || 'Unknown Title';
  artist = unquote(artist) || 'Unknown Artist';

  return {
    title,
    artist,
    noiseRemoved,
    detectedDelimiters,
  };
}

/**
 * Stage 1: Full Tag Extraction & String Normalization
 */
export function extractAndNormalizeStage1(params: {
  filename?: string;
  rawQuery?: string;
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  arrayBuffer?: ArrayBuffer;
}): NormalizedMetadata {
  let hasId3Tags = false;
  let id3Title = '';
  let id3Artist = '';
  let id3Album = '';
  let id3Year: number | undefined;
  let id3Genre: string | undefined;

  // 1. If buffer provided, attempt raw ID3v1/ID3v2 extraction
  if (params.arrayBuffer && params.arrayBuffer.byteLength > 128) {
    try {
      const extracted = extractId3Metadata(params.arrayBuffer);
      if (extracted.title && extracted.title.trim().length > 0) {
        id3Title = extracted.title.trim();
        hasId3Tags = true;
      }
      if (extracted.artist && extracted.artist.trim().length > 0) {
        id3Artist = extracted.artist.trim();
        hasId3Tags = true;
      }
      if (extracted.album) id3Album = extracted.album.trim();
      if (extracted.year) id3Year = extracted.year;
      if (extracted.genre) id3Genre = extracted.genre.trim();
    } catch (e) {
      console.warn('ID3 tag extraction error in Stage 1:', e);
    }
  }

  // Determine candidate raw strings
  const fallbackRaw = params.filename || params.rawQuery || `${params.artist || ''} - ${params.title || ''}`;
  const rawClean = cleanRawTitleAndArtist(fallbackRaw);

  const finalTitle = id3Title || (params.title && params.title.trim()) || rawClean.title;
  const finalArtist = id3Artist || (params.artist && params.artist.trim()) || rawClean.artist;
  const finalAlbum = id3Album || (params.album && params.album.trim()) || undefined;

  return {
    rawInput: fallbackRaw,
    cleanedTitle: finalTitle,
    cleanedArtist: finalArtist,
    cleanedAlbum: finalAlbum,
    extractedDuration: params.duration,
    extractedYear: id3Year,
    extractedGenre: id3Genre,
    hasId3Tags,
    detectedDelimiters: rawClean.detectedDelimiters,
    noiseRemoved: rawClean.noiseRemoved,
  };
}

/**
 * Levenshtein Distance & Similarity Calculation
 */
export function levenshteinDistance(s1: string, s2: string): number {
  const a = s1 || '';
  const b = s2 || '';
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

export function levenshteinSimilarity(s1: string, s2: string): number {
  const norm1 = sanitizeForMatching(s1);
  const norm2 = sanitizeForMatching(s2);
  if (norm1 === norm2) return 1.0;
  const maxLen = Math.max(norm1.length, norm2.length);
  if (maxLen === 0) return 1.0;
  const dist = levenshteinDistance(norm1, norm2);
  return Math.max(0, 1.0 - dist / maxLen);
}

/**
 * Jaro-Winkler Similarity Calculation
 * High accuracy for music track titles and artist prefixes.
 */
export function jaroWinklerSimilarity(s1: string, s2: string): number {
  const a = sanitizeForMatching(s1);
  const b = sanitizeForMatching(s2);

  if (a === b) return 1.0;
  if (a.length === 0 || b.length === 0) return 0.0;

  const matchDistance = Math.floor(Math.max(a.length, b.length) / 2) - 1;
  const aMatches = new Array(a.length).fill(false);
  const bMatches = new Array(b.length).fill(false);

  let matches = 0;
  let transpositions = 0;

  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, b.length);

    for (let j = start; j < end; j++) {
      if (bMatches[j]) continue;
      if (a[i] !== b[j]) continue;
      aMatches[i] = true;
      bMatches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0.0;

  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatches[i]) continue;
    while (!bMatches[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }

  const jaro =
    (matches / a.length +
      matches / b.length +
      (matches - transpositions / 2) / matches) /
    3;

  // Prefix scale (up to 4 chars)
  let prefix = 0;
  for (let i = 0; i < Math.min(4, Math.min(a.length, b.length)); i++) {
    if (a[i] === b[i]) prefix++;
    else break;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}

/**
 * Duration Tolerance Verification (Standardized Spotube ±5.0s tolerance window)
 */
export function isDurationWithinTolerance(
  candidateSec: number,
  targetSec?: number,
  toleranceSec: number = 5.0
): { isWithin: boolean; diffSec: number } {
  if (!targetSec || targetSec <= 0 || !candidateSec || candidateSec <= 0) {
    return { isWithin: true, diffSec: 0 };
  }
  const diffSec = Math.abs(candidateSec - targetSec);
  return {
    isWithin: diffSec <= toleranceSec,
    diffSec: Math.round(diffSec * 10) / 10,
  };
}

/**
 * Pure JavaScript MD5 Implementation
 * Eliminates external crypto dependencies and runs deterministically everywhere.
 */
export function md5(str: string): string {
  function safeAdd(x: number, y: number): number {
    const lsw = (x & 0xffff) + (y & 0xffff);
    const msw = (x >> 16) + (y >> 16) + (lsw >> 16);
    return (msw << 16) | (lsw & 0xffff);
  }

  function bitRotateLeft(num: number, cnt: number): number {
    return (num << cnt) | (num >>> (32 - cnt));
  }

  function md5cmn(q: number, a: number, b: number, x: number, s: number, t: number): number {
    return safeAdd(bitRotateLeft(safeAdd(safeAdd(a, q), safeAdd(x, t)), s), b);
  }

  function md5ff(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
    return md5cmn((b & c) | (~b & d), a, b, x, s, t);
  }

  function md5gg(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
    return md5cmn((b & d) | (c & ~d), a, b, x, s, t);
  }

  function md5hh(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
    return md5cmn(b ^ c ^ d, a, b, x, s, t);
  }

  function md5ii(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
    return md5cmn(c ^ (b | ~d), a, b, x, s, t);
  }

  function binlMD5(x: number[], len: number): number[] {
    x[len >> 5] |= 0x80 << len % 32;
    x[(((len + 64) >>> 9) << 4) + 14] = len;

    let a = 1732584193;
    let b = -271733879;
    let c = -1732584194;
    let d = 271733878;

    for (let i = 0; i < x.length; i += 16) {
      const olda = a;
      const oldb = b;
      const oldc = c;
      const oldd = d;

      a = md5ff(a, b, c, d, x[i], 7, -680876936);
      d = md5ff(d, a, b, c, x[i + 1], 12, -389564586);
      c = md5ff(c, d, a, b, x[i + 2], 17, 606105819);
      b = md5ff(b, c, d, a, x[i + 3], 22, -1044525330);
      a = md5ff(a, b, c, d, x[i + 4], 7, -176418897);
      d = md5ff(d, a, b, c, x[i + 5], 12, 1200080426);
      c = md5ff(c, d, a, b, x[i + 6], 17, -1473231341);
      b = md5ff(b, c, d, a, x[i + 7], 22, -45705983);
      a = md5ff(a, b, c, d, x[i + 8], 7, 1770035416);
      d = md5ff(d, a, b, c, x[i + 9], 12, -1958414417);
      c = md5ff(c, d, a, b, x[i + 10], 17, -42063);
      b = md5ff(b, c, d, a, x[i + 11], 22, -1990404162);
      a = md5ff(a, b, c, d, x[i + 12], 7, 1804603682);
      d = md5ff(d, a, b, c, x[i + 13], 12, -40341101);
      c = md5ff(c, d, a, b, x[i + 14], 17, -1502002290);
      b = md5ff(b, c, d, a, x[i + 15], 22, 1236535329);

      a = md5gg(a, b, c, d, x[i + 1], 5, -165796510);
      d = md5gg(d, a, b, c, x[i + 6], 9, -1069501632);
      c = md5gg(c, d, a, b, x[i + 11], 14, 643717713);
      b = md5gg(b, c, d, a, x[i], 20, -373897302);
      a = md5gg(a, b, c, d, x[i + 5], 5, -701558691);
      d = md5gg(d, a, b, c, x[i + 10], 9, 38016083);
      c = md5gg(c, d, a, b, x[i + 15], 14, -660478335);
      b = md5gg(b, c, d, a, x[i + 4], 20, -405537848);
      a = md5gg(a, b, c, d, x[i + 9], 5, 568446438);
      d = md5gg(d, a, b, c, x[i + 14], 9, -1019803690);
      c = md5gg(c, d, a, b, x[i + 3], 14, -187363961);
      b = md5gg(b, c, d, a, x[i + 8], 20, 1163531501);
      a = md5gg(a, b, c, d, x[i + 13], 5, -1444681467);
      d = md5gg(d, a, b, c, x[i + 2], 9, -51403784);
      c = md5gg(c, d, a, b, x[i + 7], 14, 1735328473);
      b = md5gg(b, c, d, a, x[i + 12], 20, -1926607734);

      a = md5hh(a, b, c, d, x[i + 5], 4, -378558);
      d = md5hh(d, a, b, c, x[i + 8], 11, -2022574463);
      c = md5hh(c, d, a, b, x[i + 11], 16, 1839030562);
      b = md5hh(b, c, d, a, x[i + 14], 23, -35309556);
      a = md5hh(a, b, c, d, x[i + 1], 4, -1530992060);
      d = md5hh(d, a, b, c, x[i + 4], 11, 1272893353);
      c = md5hh(c, d, a, b, x[i + 7], 16, -155497632);
      b = md5hh(b, c, d, a, x[i + 10], 23, -1094730640);
      a = md5hh(a, b, c, d, x[i + 13], 4, 681279174);
      d = md5hh(d, a, b, c, x[i], 11, -358537222);
      c = md5hh(c, d, a, b, x[i + 3], 16, -722521979);
      b = md5hh(b, c, d, a, x[i + 6], 23, 76029189);
      a = md5hh(a, b, c, d, x[i + 9], 4, -640364487);
      d = md5hh(d, a, b, c, x[i + 12], 11, -421815835);
      c = md5hh(c, d, a, b, x[i + 15], 16, 530742520);
      b = md5hh(b, c, d, a, x[i + 2], 23, -995338651);

      a = md5ii(a, b, c, d, x[i], 6, -198630844);
      d = md5ii(d, a, b, c, x[i + 7], 10, 1126891415);
      c = md5ii(c, d, a, b, x[i + 14], 15, -1416354905);
      b = md5ii(b, c, d, a, x[i + 5], 21, -57434055);
      a = md5ii(a, b, c, d, x[i + 12], 6, 1700485571);
      d = md5ii(d, a, b, c, x[i + 3], 10, -1894986606);
      c = md5ii(c, d, a, b, x[i + 10], 15, -1051523);
      b = md5ii(b, c, d, a, x[i + 1], 21, -2054922799);
      a = md5ii(a, b, c, d, x[i + 8], 6, 1873313359);
      d = md5ii(d, a, b, c, x[i + 15], 10, -30611744);
      c = md5ii(c, d, a, b, x[i + 6], 15, -1560198380);
      b = md5ii(b, c, d, a, x[i + 13], 21, 1309151649);
      a = md5ii(a, b, c, d, x[i + 4], 6, -145523070);
      d = md5ii(d, a, b, c, x[i + 11], 10, -1120210379);
      c = md5ii(c, d, a, b, x[i + 2], 15, 718787259);
      b = md5ii(b, c, d, a, x[i + 9], 21, -343485551);

      a = safeAdd(a, olda);
      b = safeAdd(b, oldb);
      c = safeAdd(c, oldc);
      d = safeAdd(d, oldd);
    }
    return [a, b, c, d];
  }

  function rstr2binl(input: string): number[] {
    const output: number[] = [];
    for (let i = 0; i < input.length * 8; i += 8) {
      output[i >> 5] |= (input.charCodeAt(i / 8) & 0xff) << i % 32;
    }
    return output;
  }

  function binl2hex(binarray: number[]): string {
    const hexTab = '0123456789abcdef';
    let output = '';
    for (let i = 0; i < binarray.length * 4; i++) {
      output +=
        hexTab.charAt((binarray[i >> 2] >> ((i % 4) * 8 + 4)) & 0x0f) +
        hexTab.charAt((binarray[i >> 2] >> ((i % 4) * 8)) & 0x0f);
    }
    return output;
  }

  // Convert to utf-8 bytes
  let utf8Str = '';
  try {
    utf8Str = unescape(safeEncodeURIComponent(str));
  } catch {
    utf8Str = String(str || '');
  }
  return binl2hex(binlMD5(rstr2binl(utf8Str), utf8Str.length * 8));
}

/**
 * Stage 5 Cache Key Generator: MD5(Artist + Title + Duration)
 */
export function generateSmartIdCacheKey(artist: string, title: string, durationSec?: number): string {
  const normArtist = sanitizeForMatching(artist);
  const normTitle = sanitizeForMatching(title);
  const durBucket = durationSec && durationSec > 0 ? Math.round(durationSec / 2) * 2 : 0;
  const inputStr = `${normArtist}::${normTitle}::${durBucket}`;
  return md5(inputStr);
}
