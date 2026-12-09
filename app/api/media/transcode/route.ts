/*
 * Handle POST and GET requests for `/api/media/transcode`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import fs from 'fs';
import {
  assertSafeRemoteUrl,
  rateLimit,
  getClientIp,
  getSecureCorsHeaders,
} from '@/lib/server/security';

export const dynamic = 'force-dynamic';

const MAX_AUDIO_BYTES = 200 * 1024 * 1024; // 200 MB max

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: getSecureCorsHeaders(req) });
}

/**
 * Transcode any audio buffer using server-side ffmpeg into standard 320kbps MP3 or PCM WAV.
 */
function transcodeBufferWithFfmpeg(
  inputBuffer: Buffer,
  targetFormat: 'mp3' | 'wav' = 'mp3'
): Promise<{ buffer: Buffer; contentType: string }> {
  const ffmpegPath = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';

  return new Promise((resolve, reject) => {
    const isWav = targetFormat === 'wav';
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      'pipe:0',
      '-vn',
      '-acodec',
      isWav ? 'pcm_s16le' : 'libmp3lame',
      ...(isWav ? [] : ['-b:a', '320k']),
      '-ar',
      '44100',
      '-ac',
      '2',
      '-f',
      isWav ? 'wav' : 'mp3',
      'pipe:1',
    ];

    const ffmpeg = spawn(ffmpegPath, args);
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    ffmpeg.stdout.on('data', (chunk) => stdoutChunks.push(chunk));
    ffmpeg.stderr.on('data', (chunk) => stderrChunks.push(chunk));

    ffmpeg.on('close', (code) => {
      if (code === 0 && stdoutChunks.length > 0) {
        const resultBuffer = Buffer.concat(stdoutChunks);
        resolve({
          buffer: resultBuffer,
          contentType: isWav ? 'audio/wav' : 'audio/mpeg',
        });
      } else {
        const errorMsg = Buffer.concat(stderrChunks).toString('utf8');
        reject(new Error(`FFmpeg exited with code ${code}: ${errorMsg || 'Unknown transcode failure'}`));
      }
    });

    ffmpeg.on('error', (err) => {
      reject(err);
    });

    // Write input buffer to ffmpeg stdin
    try {
      ffmpeg.stdin.write(inputBuffer);
      ffmpeg.stdin.end();
    } catch (writeErr) {
      reject(writeErr);
    }
  });
}

/**
 * POST /api/media/transcode
 * Accepts raw audio binary (e.g. from ALAC, CAF, WMA, AIFF, or corrupt MP3 files)
 * and returns guaranteed universal 320kbps MP3 or 16-bit WAV.
 */
export async function POST(req: NextRequest) {
  const corsHeaders = getSecureCorsHeaders(req);
  const ip = getClientIp(req);
  if (!rateLimit(`transcode-post:${ip}`, 60, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429, headers: corsHeaders });
  }

  try {
    const { searchParams } = new URL(req.url);
    const targetFormat = (searchParams.get('format') === 'wav' ? 'wav' : 'mp3') as 'mp3' | 'wav';

    let inputBuffer: Buffer;

    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json({ error: 'No file uploaded in form data' }, { status: 400, headers: corsHeaders });
      }
      if (file.size > MAX_AUDIO_BYTES) {
        return NextResponse.json({ error: 'Audio file exceeds 200 MB limit' }, { status: 413, headers: corsHeaders });
      }
      const arrayBuffer = await file.arrayBuffer();
      inputBuffer = Buffer.from(arrayBuffer);
    } else {
      const arrayBuffer = await req.arrayBuffer();
      if (arrayBuffer.byteLength > MAX_AUDIO_BYTES) {
        return NextResponse.json({ error: 'Audio payload exceeds 200 MB limit' }, { status: 413, headers: corsHeaders });
      }
      inputBuffer = Buffer.from(arrayBuffer);
    }

    if (!inputBuffer || inputBuffer.length < 64) {
      return NextResponse.json({ error: 'Input audio payload too small or empty' }, { status: 400, headers: corsHeaders });
    }

    const { buffer: outputBuffer, contentType: outputContentType } = await transcodeBufferWithFfmpeg(inputBuffer, targetFormat);

    const headers = new Headers(corsHeaders);
    headers.set('Content-Type', outputContentType);
    headers.set('Content-Length', outputBuffer.length.toString());
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');

    return new NextResponse(new Uint8Array(outputBuffer), {
      status: 200,
      headers,
    });
  } catch (err: any) {
    console.error('Audio transcode error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to transcode audio stream' },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * GET /api/media/transcode?url=<remote_url>&format=mp3
 * Fetches a remote audio stream that may be in an unsupported codec (ALAC, WMA, etc.)
 * or lacking CORS, transcodes it, and streams it back.
 */
export async function GET(req: NextRequest) {
  const corsHeaders = getSecureCorsHeaders(req);
  const ip = getClientIp(req);
  if (!rateLimit(`transcode-get:${ip}`, 60, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429, headers: corsHeaders });
  }

  try {
    const { searchParams } = new URL(req.url);
    const sourceUrl = searchParams.get('url');
    const targetFormat = (searchParams.get('format') === 'wav' ? 'wav' : 'mp3') as 'mp3' | 'wav';

    if (!sourceUrl) {
      return NextResponse.json({ error: 'Missing "url" parameter' }, { status: 400, headers: corsHeaders });
    }

    // SSRF & Private IP prevention check
    const safeUrl = await assertSafeRemoteUrl(sourceUrl, { allowHttp: false });

    // 120s timeout controller
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), 120_000);

    let upstreamRes: Response;
    try {
      upstreamRes = await fetch(safeUrl.href, {
        headers: {
          'User-Agent': 'Mozilla/5.0 BajaateRaho/1.0 AudioTranscoder',
        },
        signal: abortController.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (!upstreamRes.ok) {
      return NextResponse.json(
        { error: `Upstream audio fetch failed with status ${upstreamRes.status}` },
        { status: 502, headers: corsHeaders }
      );
    }

    const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
    if (
      !contentType.startsWith('audio/') &&
      !contentType.startsWith('application/octet-stream') &&
      !contentType.startsWith('video/mp4') && // some m4a/aac streams are served with video/mp4
      !contentType.startsWith('application/ogg')
    ) {
      return NextResponse.json(
        { error: 'Upstream response content-type is not a supported audio stream' },
        { status: 415, headers: corsHeaders }
      );
    }

    // Enforce max 200 MB limit during streaming
    const reader = upstreamRes.body?.getReader();
    if (!reader) {
      return NextResponse.json({ error: 'Empty upstream audio stream' }, { status: 502, headers: corsHeaders });
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.length;
        if (totalBytes > MAX_AUDIO_BYTES) {
          await reader.cancel();
          return NextResponse.json({ error: 'Audio file exceeds 200 MB limit' }, { status: 413, headers: corsHeaders });
        }
        chunks.push(value);
      }
    }

    const upstreamBuffer = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    const { buffer: outputBuffer, contentType: outputContentType } = await transcodeBufferWithFfmpeg(
      upstreamBuffer,
      targetFormat
    );

    const headers = new Headers(corsHeaders);
    headers.set('Content-Type', outputContentType);
    headers.set('Content-Length', outputBuffer.length.toString());
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cache-Control', 'public, max-age=86400');

    return new NextResponse(new Uint8Array(outputBuffer), {
      status: 200,
      headers,
    });
  } catch (err: any) {
    console.error('Audio transcode GET error:', err);
    const isSecurityErr =
      err.message &&
      (err.message.includes('forbidden') ||
        err.message.includes('Forbidden') ||
        err.message.includes('Invalid URL'));

    return NextResponse.json(
      { error: err?.message || 'Failed to transcode remote audio stream' },
      { status: isSecurityErr ? 403 : 500, headers: corsHeaders }
    );
  }
}
