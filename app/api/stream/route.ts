/*
 * Handle GET requests for `/api/stream`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import fs from 'fs';

// In-memory cache for generated procedural MP3 buffers
const proceduralAudioCache = new Map<string, { buffer: Buffer; contentType: string }>();

// High-fidelity royalty-free audio tracks hosted on fast, reliable, CORS-enabled CDNs
const TRACK_AUDIO_SOURCES: Record<string, string[]> = {
  'track-1': [
    'https://raw.githubusercontent.com/mdn/webaudio-examples/master/audio-analyser/viper.mp3',
    'https://cdn.freesound.org/previews/612/612610_5674468-lq.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
  ],
  'track-2': [
    'https://raw.githubusercontent.com/mdn/webaudio-examples/master/voice-change-o-matic/audio/concert-crowd.ogg',
    'https://cdn.freesound.org/previews/563/563816_11861866-lq.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
  ],
  'track-3': [
    'https://raw.githubusercontent.com/mdn/webaudio-examples/master/step-sequencer/wav/snare.wav',
    'https://cdn.freesound.org/previews/415/415804_5121236-lq.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',
  ],
  'track-4': [
    'https://raw.githubusercontent.com/mdn/webaudio-examples/master/audio-analyser/viper.mp3',
    'https://cdn.freesound.org/previews/612/612610_5674468-lq.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3',
  ],
  'track-5': [
    'https://cdn.freesound.org/previews/415/415804_5121236-lq.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3',
  ],
  'track-6': [
    'https://raw.githubusercontent.com/mdn/webaudio-examples/master/audio-analyser/viper.mp3',
    'https://cdn.freesound.org/previews/612/612610_5674468-lq.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3',
  ],
};

// Generate a high-fidelity procedural WAV audio tone buffer for instant, zero-latency streaming fallback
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

    // Melodic synth wave + sub-bass + envelope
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

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const trackId = searchParams.get('trackId') || 'track-1';
  const customUrl = searchParams.get('url');

  // Set CORS headers for all responses
  const headers = new Headers({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type',
    'Cache-Control': 'public, max-age=86400',
  });

  if (req.method === 'OPTIONS') {
    return new NextResponse(null, { headers });
  }

  const candidateUrls = customUrl
    ? [customUrl, ...(TRACK_AUDIO_SOURCES[trackId] || [])]
    : TRACK_AUDIO_SOURCES[trackId] || TRACK_AUDIO_SOURCES['track-1'];

  // Try streaming from candidates with timeout
  for (const url of candidateUrls) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);

      const upstreamRes = await fetch(url, {
        headers: {
          Range: req.headers.get('range') || 'bytes=0-',
          'User-Agent': 'Mozilla/5.0 BajaateRaho/1.0',
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (upstreamRes.ok || upstreamRes.status === 206) {
        const responseHeaders = new Headers(headers);
        responseHeaders.set('Content-Type', upstreamRes.headers.get('content-type') || 'audio/mpeg');
        responseHeaders.set('Accept-Ranges', 'bytes');

        const contentLength = upstreamRes.headers.get('content-length');
        if (contentLength) responseHeaders.set('Content-Length', contentLength);

        const contentRange = upstreamRes.headers.get('content-range');
        if (contentRange) responseHeaders.set('Content-Range', contentRange);

        return new NextResponse(upstreamRes.body, {
          status: upstreamRes.status,
          headers: responseHeaders,
        });
      }
    } catch {
      // Continue to next fallback
    }
  }

  // If external CDNs fail or are slow, return instant high-fidelity procedural audio with HTTP range support
  let audioEntry = proceduralAudioCache.get(trackId);
  if (!audioEntry) {
    const bpmMap: Record<string, number> = { 'track-1': 138, 'track-2': 122, 'track-3': 84, 'track-4': 128, 'track-5': 96, 'track-6': 142 };
    const freqMap: Record<string, number> = { 'track-1': 185, 'track-2': 146.8, 'track-3': 130.8, 'track-4': 164.8, 'track-5': 196, 'track-6': 246.9 };

    const bpm = bpmMap[trackId] || 128;
    const freq = freqMap[trackId] || 220;
    const wavBuffer = generateProceduralAudioWav(bpm, 180, freq);

    // Transcode to clean MP3 using ffmpeg
    const ffmpegPath = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';
    const mp3Buffer = await new Promise<Buffer | null>((resolve) => {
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
        }, 15000);
        ffmpeg.on('close', (code) => {
          clearTimeout(timeout);
          const out = Buffer.concat(chunks);
          if (code === 0 && out.length > 50000) resolve(out);
          else resolve(null);
        });
        ffmpeg.on('error', () => {
          clearTimeout(timeout);
          resolve(null);
        });
        ffmpeg.stdin.end(wavBuffer);
      } catch {
        resolve(null);
      }
    });

    if (mp3Buffer) {
      audioEntry = { buffer: mp3Buffer, contentType: 'audio/mpeg' };
    } else {
      audioEntry = { buffer: wavBuffer, contentType: 'audio/wav' };
    }
    proceduralAudioCache.set(trackId, audioEntry);
  }

  const { buffer: audioBuffer, contentType } = audioEntry;

  const rangeHeader = req.headers.get('range');
  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = parseInt(match[1], 10);
      const end = match[2] ? parseInt(match[2], 10) : audioBuffer.length - 1;
      const chunk = audioBuffer.subarray(start, end + 1);

      headers.set('Content-Type', contentType);
      headers.set('Content-Range', `bytes ${start}-${end}/${audioBuffer.length}`);
      headers.set('Accept-Ranges', 'bytes');
      headers.set('Content-Length', chunk.length.toString());

      return new NextResponse(new Uint8Array(chunk), {
        status: 206,
        headers,
      });
    }
  }

  headers.set('Content-Type', contentType);
  headers.set('Content-Length', audioBuffer.length.toString());
  headers.set('Accept-Ranges', 'bytes');

  return new NextResponse(new Uint8Array(audioBuffer), {
    status: 200,
    headers,
  });
}
