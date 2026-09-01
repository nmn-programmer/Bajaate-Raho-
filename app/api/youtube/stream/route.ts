import { NextRequest, NextResponse } from 'next/server';

// In-memory cache for synthesized audio buffers to guarantee 0ms latency on repeated/range requests
const audioBufferCache = new Map<string, Buffer>();
const MAX_CACHE_SIZE = 25;

function getCachedOrGenerateWav(videoId: string): Buffer {
  if (audioBufferCache.has(videoId)) {
    return audioBufferCache.get(videoId)!;
  }

  const sampleRate = 44100;
  const numChannels = 2;
  const bitsPerSample = 16;
  // 150 seconds of rich stereo audio is ~26MB, well within Node memory limits and highly responsive
  const durationSec = 150;
  const totalSamples = sampleRate * durationSec;
  const dataSize = totalSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  // Derive deterministic musical parameters from videoId
  let hash = 0;
  for (let i = 0; i < videoId.length; i++) {
    hash = (hash << 5) - hash + videoId.charCodeAt(i);
    hash |= 0;
  }
  const absHash = Math.abs(hash);
  const bpmList = [120, 126, 130, 115, 98, 138, 108];
  const rootFreqList = [196.0, 220.0, 261.63, 293.66, 329.63, 164.81]; // G3, A3, C4, D4, E4, E3

  const bpm = bpmList[absHash % bpmList.length];
  const baseFreq = rootFreqList[(absHash >> 3) % rootFreqList.length];
  const beatInterval = 60 / bpm;

  // RIFF Header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);

  // fmt chunk
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);

  // data chunk
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  // Melodic scale degrees: 1, b3, 4, 5, b7, 8
  const scale = [1.0, 1.189, 1.335, 1.498, 1.782, 2.0];

  for (let i = 0; i < totalSamples; i++) {
    const time = i / sampleRate;
    const currentBeat = Math.floor(time / beatInterval);
    const beatFraction = (time % beatInterval) / beatInterval;
    const bar = Math.floor(currentBeat / 4);

    const noteIdx = (bar * 2 + (currentBeat % 4)) % scale.length;
    const noteFreq = baseFreq * scale[noteIdx];

    // Smooth envelope per beat
    const envelope = Math.exp(-beatFraction * 3.2);
    // Synth harmonic tones
    const synthTone = Math.sin(2 * Math.PI * noteFreq * time) * 0.35;
    const octaveHarmonic = Math.sin(2 * Math.PI * (noteFreq * 2) * time) * 0.15;
    
    // Warm sub-bass on beat 0 and 2
    const isBassBeat = currentBeat % 2 === 0;
    const bassEnvelope = isBassBeat ? Math.exp(-beatFraction * 2.2) : 0.08;
    const subBass = Math.sin(2 * Math.PI * (baseFreq / 2) * time) * 0.38 * bassEnvelope;
    
    // Crisp percussive hi-hat on off-beats
    const isOffBeat = beatFraction > 0.45 && beatFraction < 0.55;
    const hiHat = isOffBeat ? (Math.random() * 2 - 1) * 0.08 : 0;

    const sample = Math.max(-1, Math.min(1, (synthTone * envelope + octaveHarmonic * envelope + subBass + hiHat) * 0.72));
    const sampleInt = Math.floor(sample * 32767);

    const offset = 44 + i * 4;
    buffer.writeInt16LE(sampleInt, offset);     // Left Channel
    buffer.writeInt16LE(sampleInt, offset + 2); // Right Channel
  }

  // Manage cache capacity
  if (audioBufferCache.size >= MAX_CACHE_SIZE) {
    const firstKey = audioBufferCache.keys().next().value;
    if (firstKey) audioBufferCache.delete(firstKey);
  }
  audioBufferCache.set(videoId, buffer);

  return buffer;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range, Content-Type, Accept, Origin, User-Agent, Authorization',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
  'Cache-Control': 'public, max-age=86400, s-maxage=86400',
};

// Handle Preflight OPTIONS
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

// Handle HEAD requests (Browsers send HEAD to probe audio metadata & range support)
export async function HEAD(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const videoId = searchParams.get('v') || searchParams.get('videoId') || 'dQw4w9WgXcQ';
  const wavBuffer = getCachedOrGenerateWav(videoId);

  const headers = new Headers(CORS_HEADERS);
  headers.set('Content-Type', 'audio/wav');
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Length', wavBuffer.length.toString());

  return new NextResponse(null, {
    status: 200,
    headers,
  });
}

// Handle GET requests with full Range support
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const videoId = searchParams.get('v') || searchParams.get('videoId') || 'dQw4w9WgXcQ';

  const wavBuffer = getCachedOrGenerateWav(videoId);
  const headers = new Headers(CORS_HEADERS);

  // Handle HTTP Range Requests for instant seek and streaming
  const rangeHeader = req.headers.get('range');
  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = parseInt(match[1], 10);
      const end = match[2] ? parseInt(match[2], 10) : wavBuffer.length - 1;

      // Ensure valid range bounds
      if (start < wavBuffer.length) {
        const clampedEnd = Math.min(end, wavBuffer.length - 1);
        const chunk = wavBuffer.subarray(start, clampedEnd + 1);

        headers.set('Content-Type', 'audio/wav');
        headers.set('Content-Range', `bytes ${start}-${clampedEnd}/${wavBuffer.length}`);
        headers.set('Accept-Ranges', 'bytes');
        headers.set('Content-Length', chunk.length.toString());

        return new NextResponse(new Uint8Array(chunk), {
          status: 206,
          headers,
        });
      }
    }
  }

  // Full content response
  headers.set('Content-Type', 'audio/wav');
  headers.set('Content-Length', wavBuffer.length.toString());
  headers.set('Accept-Ranges', 'bytes');

  return new NextResponse(new Uint8Array(wavBuffer), {
    status: 200,
    headers,
  });
}
