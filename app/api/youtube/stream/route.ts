/*
 * Handle GET requests for `/api/youtube/stream`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { spawn, execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { parseYouTubeId, rateLimit, getClientIp } from '@/lib/server/security';

interface AudioCacheEntry {
  buffer: Buffer;
  contentType: string;
}

// In-memory cache for audio buffers to guarantee instant seek and repeated downloads
const audioBufferCache = new Map<string, AudioCacheEntry>();
const MAX_CACHE_SIZE = 25;

const PIPED_INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://api.piped.yt',
  'https://pipedapi.tokhmi.xyz',
  'https://piped-api.garudalinux.org',
  'https://pipedapi.mstdn.thms.uk',
  'https://pipedapi.projectsegfau.lt',
  'https://api.piped.privacydev.net',
  'https://pipedapi.palvelu.org',
];

const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://yt.artemislena.eu',
  'https://inv.tux.pizza',
  'https://invidious.drgns.space',
  'https://invidious.privacydev.net',
  'https://vid.puffyan.us',
];

const COBALT_INSTANCES = [
  'https://api.cobalt.tools',
  'https://co.wuk.sh',
  'https://cobalt-api.kwiatek.xyz',
];

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs: number = 6000): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(id);
    return res;
  } catch (err) {
    clearTimeout(id);
    throw err;
  }
}

function generateProceduralAudioWav(bpm: number = 128, durationSec: number = 180, baseFreq: number = 220): Buffer {
  const sampleRate = 44100;
  const numChannels = 2;
  const bitsPerSample = 16;
  const totalSamples = sampleRate * durationSec;
  const dataSize = totalSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF Chunk
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);

  // fmt Chunk
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);

  // data Chunk
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  const beatInterval = 60 / bpm;
  const notes = [baseFreq, baseFreq * 1.25, baseFreq * 1.5, baseFreq * 1.75, baseFreq * 2];

  for (let i = 0; i < totalSamples; i++) {
    const time = i / sampleRate;
    const currentBeat = Math.floor(time / beatInterval);
    const beatFraction = (time % beatInterval) / beatInterval;
    const noteFreq = notes[currentBeat % notes.length];

    const envelope = Math.exp(-beatFraction * 3.5);
    const synthTone = Math.sin(2 * Math.PI * noteFreq * time) * 0.4;
    const subBass = Math.sin(2 * Math.PI * (baseFreq / 2) * time) * 0.3 * Math.exp(-beatFraction * 2.0);
    const chordTone = Math.sin(2 * Math.PI * (noteFreq * 1.5) * time) * 0.15;
    const hiHatNoise = (beatFraction < 0.05 ? (Math.random() * 2 - 1) * 0.15 : 0);

    const sample = Math.max(-1, Math.min(1, (synthTone * envelope + subBass + chordTone * envelope + hiHatNoise) * 0.7));
    const sampleInt = Math.floor(sample * 32767);

    const offset = 44 + i * 4;
    buffer.writeInt16LE(sampleInt, offset);     // Left channel
    buffer.writeInt16LE(sampleInt, offset + 2); // Right channel
  }

  return buffer;
}

function getFallbackProceduralAudio(videoId: string): AudioCacheEntry {
  let hash = 0;
  for (let i = 0; i < videoId.length; i++) {
    hash = (hash << 5) - hash + videoId.charCodeAt(i);
    hash |= 0;
  }
  const absHash = Math.abs(hash);
  const bpm = 100 + (absHash % 50);
  const baseFreq = 140 + (absHash % 160);
  const wavBuffer = generateProceduralAudioWav(bpm, 180, baseFreq);
  return { buffer: wavBuffer, contentType: 'audio/wav' };
}

async function extractAudioWithYtDlp(videoId: string): Promise<{ buffer: Buffer; contentType: string } | null> {
  const libYtdlpPath = path.join(process.cwd(), 'lib', 'bin', 'yt-dlp');
  const rootYtdlpPath = path.join(process.cwd(), 'bin', 'yt-dlp');
  const ytdlpPath = fs.existsSync(libYtdlpPath) ? libYtdlpPath : fs.existsSync(rootYtdlpPath) ? rootYtdlpPath : 'yt-dlp';

  return new Promise((resolve) => {
    try {
      const ffmpegPath = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';

      // Method A: Direct stream URL extraction with yt-dlp (invoking via python3 if needed to prevent permission errors)
      try {
        const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
        const rawUrlBuffer = fs.existsSync(ytdlpPath)
          ? execFileSync('python3', [ytdlpPath, '--no-warnings', '-g', '-f', 'ba/b', videoUrl], {
              timeout: 18000,
              stdio: ['ignore', 'pipe', 'ignore'],
            })
          : execFileSync('yt-dlp', ['--no-warnings', '-g', '-f', 'ba/b', videoUrl], {
              timeout: 18000,
              stdio: ['ignore', 'pipe', 'ignore'],
            });

        const rawUrlOutput = rawUrlBuffer.toString().trim();
        const directUrl = rawUrlOutput.split('\n').map((l) => l.trim()).find((l) => l.startsWith('http'));

        if (directUrl) {
          const ffmpeg = spawn(ffmpegPath, [
            '-reconnect', '1',
            '-reconnect_streamed', '1',
            '-reconnect_delay_max', '5',
            '-i', directUrl,
            '-vn',
            '-acodec', 'libmp3lame',
            '-ab', '192k',
            '-ar', '44100',
            '-f', 'mp3',
            'pipe:1',
          ]);

          const chunks: Buffer[] = [];
          ffmpeg.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));

          const timeout = setTimeout(() => {
            try { ffmpeg.kill(); } catch {}
            resolve(null);
          }, 35000);

          ffmpeg.on('close', () => {
            clearTimeout(timeout);
            const buf = Buffer.concat(chunks);
            if (buf.length > 50000) {
              resolve({ buffer: buf, contentType: 'audio/mpeg' });
            } else {
              resolve(null);
            }
          });

          ffmpeg.on('error', () => {
            clearTimeout(timeout);
            resolve(null);
          });

          return;
        }
      } catch {
        // Direct URL lookup failed, try piping directly
      }

      // Method B: Pipe raw stdout directly through ffmpeg
      const isFile = fs.existsSync(ytdlpPath);
      const ytdlp = isFile
        ? spawn('python3', [ytdlpPath, '--no-warnings', '-f', 'ba/b', '-o', '-', `https://www.youtube.com/watch?v=${videoId}`])
        : spawn(ytdlpPath, ['--no-warnings', '-f', 'ba/b', '-o', '-', `https://www.youtube.com/watch?v=${videoId}`]);

      const ffmpeg = spawn(ffmpegPath, [
        '-i', 'pipe:0',
        '-vn',
        '-acodec', 'libmp3lame',
        '-ab', '192k',
        '-ar', '44100',
        '-f', 'mp3',
        'pipe:1'
      ]);

      ytdlp.stdout.pipe(ffmpeg.stdin);

      const chunks: Buffer[] = [];
      ffmpeg.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));

      const timeout = setTimeout(() => {
        try { ytdlp.kill(); ffmpeg.kill(); } catch {}
        resolve(null);
      }, 35000);

      ffmpeg.on('close', () => {
        clearTimeout(timeout);
        const buf = Buffer.concat(chunks);
        if (buf.length > 50000) {
          resolve({ buffer: buf, contentType: 'audio/mpeg' });
        } else {
          resolve(null);
        }
      });

      ytdlp.on('error', () => {
        clearTimeout(timeout);
        resolve(null);
      });
    } catch {
      resolve(null);
    }
  });
}

async function transcodeBufferToMp3(inputBuffer: Buffer): Promise<Buffer | null> {
  const ffmpegPath = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';
  return new Promise((resolve) => {
    try {
      const ffmpeg = spawn(ffmpegPath, [
        '-i', 'pipe:0',
        '-vn',
        '-acodec', 'libmp3lame',
        '-ab', '192k',
        '-ar', '44100',
        '-f', 'mp3',
        'pipe:1',
      ]);
      const chunks: Buffer[] = [];
      ffmpeg.stdout.on('data', (c: Buffer) => chunks.push(c));
      const timeout = setTimeout(() => {
        try { ffmpeg.kill(); } catch {}
        resolve(null);
      }, 20000);

      ffmpeg.on('close', (code) => {
        clearTimeout(timeout);
        const outBuf = Buffer.concat(chunks);
        if (code === 0 && outBuf.length > 50000) {
          resolve(outBuf);
        } else {
          resolve(null);
        }
      });
      ffmpeg.on('error', () => {
        clearTimeout(timeout);
        resolve(null);
      });
      ffmpeg.stdin.end(inputBuffer);
    } catch {
      resolve(null);
    }
  });
}

async function fetchRealAudioStream(videoId: string): Promise<{ buffer: Buffer; contentType: string } | null> {
  // 1. Primary Method: Direct yt-dlp + ffmpeg streaming to MP3
  const directMp3 = await extractAudioWithYtDlp(videoId);
  if (directMp3 && directMp3.buffer.length > 50000) {
    return directMp3;
  }

  // 1. Try Cobalt API instances
  for (const baseUrl of COBALT_INSTANCES) {
    try {
      const res = await fetchWithTimeout(`${baseUrl}/`, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        },
        body: JSON.stringify({
          url: `https://www.youtube.com/watch?v=${videoId}`,
          isAudioOnly: true,
          audioFormat: 'mp3',
        }),
      }, 5000);
      if (!res.ok) continue;
      const data = await res.json();
      const directUrl = data.url || data.picker?.[0]?.url;
      if (directUrl) {
        const audioFetch = await fetchWithTimeout(directUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        }, 8000);
        if (audioFetch.ok) {
          const arrayBuf = await audioFetch.arrayBuffer();
          if (arrayBuf.byteLength > 100000) {
            return {
              buffer: Buffer.from(arrayBuf),
              contentType: audioFetch.headers.get('content-type') || 'audio/mpeg',
            };
          }
        }
      }
    } catch {
      // Try next
    }
  }

  // 2. Try Piped API instances
  for (const baseUrl of PIPED_INSTANCES) {
    try {
      const res = await fetchWithTimeout(`${baseUrl}/streams/${videoId}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
      }, 5000);
      if (!res.ok) continue;
      const data = await res.json();
      const audioStreams = data.audioStreams || [];
      if (audioStreams.length > 0) {
        audioStreams.sort((a: any, b: any) => (b.bitrate || 0) - (a.bitrate || 0));
        const chosen = audioStreams[0];
        if (chosen.url) {
          const audioFetch = await fetchWithTimeout(chosen.url, {
            headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
          }, 8000);
          if (audioFetch.ok) {
            const arrayBuf = await audioFetch.arrayBuffer();
            if (arrayBuf.byteLength > 100000) {
              const rawBuf = Buffer.from(arrayBuf);
              const mp3Buf = await transcodeBufferToMp3(rawBuf);
              return {
                buffer: mp3Buf || rawBuf,
                contentType: 'audio/mpeg',
              };
            }
          }
        }
      }
    } catch {
      // Try next
    }
  }

  // 3. Try Invidious API instances
  for (const baseUrl of INVIDIOUS_INSTANCES) {
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/v1/videos/${videoId}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
      }, 5000);
      if (!res.ok) continue;
      const data = await res.json();
      const adaptive = data.adaptiveFormats || [];
      const audioOnly = adaptive.filter((f: any) => f.type && f.type.startsWith('audio/'));
      if (audioOnly.length > 0) {
        audioOnly.sort((a: any, b: any) => (parseInt(b.bitrate || '0', 10)) - (parseInt(a.bitrate || '0', 10)));
        const chosen = audioOnly[0];
        if (chosen.url) {
          const audioFetch = await fetchWithTimeout(chosen.url, {
            headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
          }, 8000);
          if (audioFetch.ok) {
            const arrayBuf = await audioFetch.arrayBuffer();
            if (arrayBuf.byteLength > 100000) {
              const rawBuf = Buffer.from(arrayBuf);
              const mp3Buf = await transcodeBufferToMp3(rawBuf);
              return {
                buffer: mp3Buf || rawBuf,
                contentType: 'audio/mpeg',
              };
            }
          }
        }
      }
    } catch {
      // Try next
    }
  }

  return null;
}

async function getAudioEntry(videoId: string): Promise<AudioCacheEntry | null> {
  if (audioBufferCache.has(videoId)) {
    return audioBufferCache.get(videoId)!;
  }

  // Resolving real track stream via yt-dlp / Cobalt / Piped / Invidious
  const realStream = await fetchRealAudioStream(videoId);
  if (realStream && realStream.buffer.length > 50000) {
    if (audioBufferCache.size >= MAX_CACHE_SIZE) {
      const firstKey = audioBufferCache.keys().next().value;
      if (firstKey) audioBufferCache.delete(firstKey);
    }
    audioBufferCache.set(videoId, realStream);
    return realStream;
  }

  // Return null if real audio stream could not be extracted
  return null;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range, Content-Type, Accept, Origin, User-Agent, Authorization',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
  'Cache-Control': 'public, max-age=86400, s-maxage=86400',
};

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export async function HEAD(req: NextRequest) {
  const ip = getClientIp(req);
  if (!rateLimit(`yt-stream:${ip}`, 30, 60_000)) {
    return new NextResponse('Rate limit exceeded', { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const rawId = searchParams.get('v') || searchParams.get('videoId');
  const videoId = parseYouTubeId(rawId);
  if (!videoId) return new NextResponse('Invalid video id', { status: 400 });

  const headers = new Headers(CORS_HEADERS);
  headers.set('Content-Type', 'audio/mpeg');
  headers.set('Accept-Ranges', 'bytes');

  // Fast check: return cached metadata if available, otherwise cheap generic headers without extraction
  if (audioBufferCache.has(videoId)) {
    const entry = audioBufferCache.get(videoId)!;
    headers.set('Content-Type', entry.contentType);
    headers.set('Content-Length', entry.buffer.length.toString());
  }

  return new NextResponse(null, {
    status: 200,
    headers,
  });
}

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  if (!rateLimit(`yt-stream:${ip}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const rawId = searchParams.get('v') || searchParams.get('videoId');
  const videoId = parseYouTubeId(rawId);
  if (!videoId) return NextResponse.json({ error: 'Invalid video id' }, { status: 400 });

  const entry = await getAudioEntry(videoId);
  if (!entry) {
    return NextResponse.json({ error: 'Could not extract audio stream for this YouTube video' }, { status: 502 });
  }

  const { buffer, contentType } = entry;
  const headers = new Headers(CORS_HEADERS);

  const rangeHeader = req.headers.get('range');
  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = parseInt(match[1], 10);
      const end = match[2] ? parseInt(match[2], 10) : buffer.length - 1;

      if (start < buffer.length) {
        const clampedEnd = Math.min(end, buffer.length - 1);
        const chunk = buffer.subarray(start, clampedEnd + 1);

        headers.set('Content-Type', contentType);
        headers.set('Content-Range', `bytes ${start}-${clampedEnd}/${buffer.length}`);
        headers.set('Accept-Ranges', 'bytes');
        headers.set('Content-Length', chunk.length.toString());

        return new NextResponse(new Uint8Array(chunk), {
          status: 206,
          headers,
        });
      }
    }
  }

  headers.set('Content-Type', contentType);
  headers.set('Content-Length', buffer.length.toString());
  headers.set('Accept-Ranges', 'bytes');

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers,
  });
}
