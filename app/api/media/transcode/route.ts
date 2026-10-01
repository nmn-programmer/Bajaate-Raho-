import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import fs from 'fs';

export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Range, Authorization',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * Transcode any audio buffer using server-side ffmpeg into standard 320kbps MP3 or PCM WAV.
 */
function transcodeBufferWithFfmpeg(inputBuffer: Buffer, targetFormat: 'mp3' | 'wav' = 'mp3'): Promise<{ buffer: Buffer; contentType: string }> {
  const ffmpegPath = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';

  return new Promise((resolve, reject) => {
    const isWav = targetFormat === 'wav';
    const args = [
      '-hide_banner',
      '-loglevel', 'error',
      '-i', 'pipe:0',
      '-vn',
      '-acodec', isWav ? 'pcm_s16le' : 'libmp3lame',
      ...(isWav ? [] : ['-b:a', '320k']),
      '-ar', '44100',
      '-ac', '2',
      '-f', isWav ? 'wav' : 'mp3',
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
  try {
    const { searchParams } = new URL(req.url);
    const targetFormat = (searchParams.get('format') === 'wav' ? 'wav' : 'mp3') as 'mp3' | 'wav';

    let inputBuffer: Buffer;

    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json({ error: 'No file uploaded in form data' }, { status: 400, headers: CORS_HEADERS });
      }
      const arrayBuffer = await file.arrayBuffer();
      inputBuffer = Buffer.from(arrayBuffer);
    } else {
      const arrayBuffer = await req.arrayBuffer();
      inputBuffer = Buffer.from(arrayBuffer);
    }

    if (!inputBuffer || inputBuffer.length < 64) {
      return NextResponse.json({ error: 'Input audio payload too small or empty' }, { status: 400, headers: CORS_HEADERS });
    }

    const { buffer: outputBuffer, contentType: outputContentType } = await transcodeBufferWithFfmpeg(inputBuffer, targetFormat);

    const headers = new Headers(CORS_HEADERS);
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
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

/**
 * GET /api/media/transcode?url=<remote_url>&format=mp3
 * Fetches a remote audio stream that may be in an unsupported codec (ALAC, WMA, etc.)
 * or lacking CORS, transcodes it, and streams it back.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const sourceUrl = searchParams.get('url');
    const targetFormat = (searchParams.get('format') === 'wav' ? 'wav' : 'mp3') as 'mp3' | 'wav';

    if (!sourceUrl) {
      return NextResponse.json({ error: 'Missing "url" parameter' }, { status: 400, headers: CORS_HEADERS });
    }

    const upstreamRes = await fetch(sourceUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 BajaateRaho/1.0 AudioTranscoder',
      },
    });

    if (!upstreamRes.ok) {
      return NextResponse.json(
        { error: `Upstream audio fetch failed with status ${upstreamRes.status}` },
        { status: 502, headers: CORS_HEADERS }
      );
    }

    const upstreamBuffer = Buffer.from(await upstreamRes.arrayBuffer());
    const { buffer: outputBuffer, contentType: outputContentType } = await transcodeBufferWithFfmpeg(upstreamBuffer, targetFormat);

    const headers = new Headers(CORS_HEADERS);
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
    return NextResponse.json(
      { error: err?.message || 'Failed to transcode remote audio stream' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
