import { NextRequest, NextResponse } from 'next/server';
import { spawn, execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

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

async function extractAudioWithYtDlp(videoId: string): Promise<{ buffer: Buffer; contentType: string } | null> {
  return new Promise((resolve) => {
    try {
      const ytdlpPath = path.join(process.cwd(), 'bin', 'yt-dlp');
      const binDir = path.dirname(ytdlpPath);

      if (!fs.existsSync(ytdlpPath)) {
        console.log('[YouTube Stream] Downloading yt-dlp binary...');
        fs.mkdirSync(binDir, { recursive: true });
        execSync(`curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o "${ytdlpPath}" && chmod +x "${ytdlpPath}"`);
      }

      const ffmpegPath = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';

      // Method A: Quick direct URL lookup via yt-dlp -g
      try {
        console.log(`[YouTube Stream] Fetching direct stream URL for videoId: ${videoId}`);
        const rawUrlOutput = execSync(`"${ytdlpPath}" --no-warnings -g -f ba/b "https://www.youtube.com/watch?v=${videoId}"`, {
          timeout: 15000,
          stdio: ['ignore', 'pipe', 'ignore'],
        }).toString().trim();
        const directUrl = rawUrlOutput.split('\n').map((l) => l.trim()).find((l) => l.startsWith('http'));

        if (directUrl) {
          console.log(`[YouTube Stream] Direct stream URL obtained, transcoding via ffmpeg...`);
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
            console.warn(`[YouTube Stream] Direct URL ffmpeg transcoding timed out for ${videoId}`);
          }, 30000);

          ffmpeg.on('close', (code) => {
            clearTimeout(timeout);
            const buf = Buffer.concat(chunks);
            if (buf.length > 50000) {
              console.log(`[YouTube Stream] Successfully transcoded ${buf.length} bytes for ${videoId}`);
              resolve({ buffer: buf, contentType: 'audio/mpeg' });
            } else {
              console.warn(`[YouTube Stream] ffmpeg returned small buffer (${buf.length} bytes) for ${videoId}`);
              resolve(null);
            }
          });

          ffmpeg.on('error', (err) => {
            clearTimeout(timeout);
            console.warn(`[YouTube Stream] ffmpeg process error:`, err);
            resolve(null);
          });

          return;
        }
      } catch (e) {
        console.warn(`[YouTube Stream] Direct URL lookup failed, falling back to stdout piping:`, e);
      }

      // Method B: Fallback stdout piping from yt-dlp to ffmpeg
      console.log(`[YouTube Stream] Piping audio for videoId: ${videoId}`);
      const ytdlp = spawn(ytdlpPath, [
        '--no-warnings',
        '-f', 'ba/b',
        '-o', '-',
        `https://www.youtube.com/watch?v=${videoId}`
      ]);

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
      let errorData = '';

      ffmpeg.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
      ffmpeg.stderr.on('data', (data: Buffer) => { errorData += data.toString(); });

      const timeout = setTimeout(() => {
        try { ytdlp.kill(); ffmpeg.kill(); } catch {}
        console.warn(`[YouTube Stream] Extraction timed out for ${videoId}`);
        resolve(null);
      }, 35000);

      ffmpeg.on('close', (code) => {
        clearTimeout(timeout);
        const buf = Buffer.concat(chunks);
        if (buf.length > 50000) {
          console.log(`[YouTube Stream] Successfully extracted ${buf.length} bytes for ${videoId}`);
          resolve({ buffer: buf, contentType: 'audio/mpeg' });
        } else {
          console.warn(`[YouTube Stream] Pipe returned small buffer (${buf.length} bytes) for ${videoId}: ${errorData}`);
          resolve(null);
        }
      });

      ytdlp.on('error', (err) => {
        clearTimeout(timeout);
        console.warn(`[YouTube Stream] yt-dlp process error:`, err);
        resolve(null);
      });
    } catch (err) {
      console.error('[YouTube Stream] Extraction exception:', err);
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

  // 2. Secondary Fallbacks
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000); // 12s timeout for reliable response

  // 1. Try Cobalt API instances
  for (const baseUrl of COBALT_INSTANCES) {
    try {
      const res = await fetch(`${baseUrl}/`, {
        method: 'POST',
        signal: controller.signal,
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
      });
      if (!res.ok) continue;
      const data = await res.json();
      const directUrl = data.url || data.picker?.[0]?.url;
      if (directUrl) {
        const audioFetch = await fetch(directUrl, {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        });
        if (audioFetch.ok) {
          clearTimeout(timeout);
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
      const res = await fetch(`${baseUrl}/streams/${videoId}`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
      });
      if (!res.ok) continue;
      const data = await res.json();
      const audioStreams = data.audioStreams || [];
      if (audioStreams.length > 0) {
        // Sort by highest quality/bitrate
        audioStreams.sort((a: any, b: any) => (b.bitrate || 0) - (a.bitrate || 0));
        const chosen = audioStreams[0];
        if (chosen.url) {
          const audioFetch = await fetch(chosen.url, {
            signal: controller.signal,
            headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
          });
          if (audioFetch.ok) {
            clearTimeout(timeout);
            const arrayBuf = await audioFetch.arrayBuffer();
            if (arrayBuf.byteLength > 100000) {
              const rawBuf = Buffer.from(arrayBuf);
              // Transcode webm/opus/ogg/m4a to standard MP3 for universal compatibility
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
      const res = await fetch(`${baseUrl}/api/v1/videos/${videoId}`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
      });
      if (!res.ok) continue;
      const data = await res.json();
      const adaptive = data.adaptiveFormats || [];
      const audioOnly = adaptive.filter((f: any) => f.type && f.type.startsWith('audio/'));
      if (audioOnly.length > 0) {
        audioOnly.sort((a: any, b: any) => (parseInt(b.bitrate || '0', 10)) - (parseInt(a.bitrate || '0', 10)));
        const chosen = audioOnly[0];
        if (chosen.url) {
          const audioFetch = await fetch(chosen.url, {
            signal: controller.signal,
            headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
          });
          if (audioFetch.ok) {
            clearTimeout(timeout);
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

  clearTimeout(timeout);
  return null;
}

async function getAudioEntry(videoId: string): Promise<AudioCacheEntry | null> {
  if (audioBufferCache.has(videoId)) {
    return audioBufferCache.get(videoId)!;
  }

  // Resolving real track stream
  const realStream = await fetchRealAudioStream(videoId);
  if (realStream && realStream.buffer.length > 50000) {
    if (audioBufferCache.size >= MAX_CACHE_SIZE) {
      const firstKey = audioBufferCache.keys().next().value;
      if (firstKey) audioBufferCache.delete(firstKey);
    }
    audioBufferCache.set(videoId, realStream);
    return realStream;
  }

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
  const { searchParams } = new URL(req.url);
  const videoId = searchParams.get('v') || searchParams.get('videoId') || '';
  if (!videoId) return new NextResponse('Missing video ID', { status: 400 });

  const entry = await getAudioEntry(videoId);
  if (!entry) return new NextResponse('Audio stream unavailable', { status: 502 });

  const headers = new Headers(CORS_HEADERS);
  headers.set('Content-Type', entry.contentType);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Length', entry.buffer.length.toString());

  return new NextResponse(null, {
    status: 200,
    headers,
  });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const videoId = searchParams.get('v') || searchParams.get('videoId') || '';
  if (!videoId) return NextResponse.json({ error: 'Missing video ID' }, { status: 400 });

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
