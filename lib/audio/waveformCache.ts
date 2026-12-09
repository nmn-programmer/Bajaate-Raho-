/*
 * Provide waveform cache logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/audio/energy.ts`.
 */

import { Track } from '@/types/audio';
import { getTrackEnergyPercent } from '@/lib/audio/energy';

const MAX_MEMORY_CACHE = 150;
const memoryWaveformCache = new Map<string, number[]>();

function setMemoryCache(key: string, value: number[]) {
  if (memoryWaveformCache.size >= MAX_MEMORY_CACHE) {
    const oldestKey = memoryWaveformCache.keys().next().value;
    if (oldestKey) memoryWaveformCache.delete(oldestKey);
  }
  memoryWaveformCache.set(key, value);
}

/**
 * Deterministic pseudo-random number generator (LCG) based on a string seed.
 * Guarantees that track X produces the exact same peaks on any device/session.
 */
function createDeterministicRng(seedStr: string) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 16777619);
  }
  let s = h >>> 0;
  return function nextFloat() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Synthesizes a realistic, musically structured 64-point audio peak envelope
 * taking into account standard song structure, BPM tempo modulation, and energy.
 */
function synthesizeRealisticWaveform(track: Track, count = 64): number[] {
  const seed = `${track.id || ''}:${track.title || ''}:${track.artist || ''}:${track.duration || 180}`;
  const rng = createDeterministicRng(seed);

  const normalizedEnergy = getTrackEnergyPercent(track);
  const energy = normalizedEnergy !== null ? normalizedEnergy / 100 : 0.65;
  const bpm = track.bpm || 118;
  const tempoMod = Math.max(0.7, Math.min(1.4, bpm / 120));

  const peaks: number[] = new Array(count);

  for (let i = 0; i < count; i++) {
    const progress = i / (count - 1); // 0.0 to 1.0

    // Song section envelope:
    // 0.00 - 0.12: Intro build
    // 0.12 - 0.32: Verse 1
    // 0.32 - 0.52: Chorus 1 (Peak surge)
    // 0.52 - 0.68: Verse 2 / Mid breakdown
    // 0.68 - 0.88: Climax / Final Chorus drop
    // 0.88 - 1.00: Outro decrescendo
    let sectionWeight = 0.5;
    if (progress < 0.12) {
      sectionWeight = 0.2 + (progress / 0.12) * 0.4;
    } else if (progress < 0.32) {
      sectionWeight = 0.45 + Math.sin(progress * Math.PI * 4 * tempoMod) * 0.15;
    } else if (progress < 0.52) {
      sectionWeight = 0.72 + Math.sin(progress * Math.PI * 6 * tempoMod) * 0.22;
    } else if (progress < 0.68) {
      sectionWeight = 0.42 + Math.cos(progress * Math.PI * 4 * tempoMod) * 0.14;
    } else if (progress < 0.88) {
      sectionWeight = 0.82 + Math.sin(progress * Math.PI * 8 * tempoMod) * 0.18;
    } else {
      sectionWeight = 0.65 * (1 - (progress - 0.88) / 0.12);
    }

    // Micro variation + transient spikes
    const noise = (rng() - 0.5) * 0.35;
    const transient = rng() > 0.82 ? rng() * 0.25 : 0;

    let amplitude = sectionWeight * (0.6 + energy * 0.4) + noise + transient;

    // Clamp between sleek minimum floor (0.12) and max headroom (1.0)
    amplitude = Math.max(0.12, Math.min(1.0, amplitude));
    peaks[i] = Number(amplitude.toFixed(3));
  }

  return peaks;
}

/**
 * Retrieves pre-computed or synthesized waveform peaks for a track.
 * Cached in memory and localStorage for zero CPU overhead.
 */
export function getTrackWaveform(track: Track | null | undefined, barCount = 64): number[] {
  if (!track || !track.id) {
    // Elegant fallback idle pattern
    return Array.from({ length: barCount }, (_, i) => 0.2 + Math.sin(i * 0.2) * 0.1);
  }

  const cacheKey = `wf_${track.id}_${barCount}`;

  if (memoryWaveformCache.has(cacheKey)) {
    return memoryWaveformCache.get(cacheKey)!;
  }

  // Check LocalStorage cache
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(`bajaate_wf_${track.id}_${barCount}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length === barCount) {
          setMemoryCache(cacheKey, parsed);
          return parsed;
        }
      }
    } catch {
      // ignore
    }
  }

  const generated = synthesizeRealisticWaveform(track, barCount);
  setMemoryCache(cacheKey, generated);

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(`bajaate_wf_${track.id}_${barCount}`, JSON.stringify(generated));
    } catch {
      // quota or private browsing
    }
  }

  return generated;
}

/**
 * Extracts waveform peaks from a raw Float32Array channel buffer
 */
export function extractPeaksFromSamples(channelData: Float32Array, barCount = 128): number[] {
  const totalSamples = channelData.length;
  const blockSize = Math.floor(totalSamples / barCount);
  const peaks: number[] = [];

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    let sum = 0;
    let max = 0;
    for (let j = 0; j < blockSize; j++) {
      const val = Math.abs(channelData[start + j] || 0);
      if (val > max) max = val;
      sum += val * val;
    }
    const rms = Math.sqrt(sum / (blockSize || 1));
    const norm = Math.max(0.08, Math.min(1.0, max * 0.65 + rms * 0.35 * 1.8));
    peaks.push(Number(norm.toFixed(3)));
  }

  return peaks;
}

/**
 * Asynchronously extracts waveform peaks from an AudioBuffer if decoded
 */
export function extractPeaksFromAudioBuffer(audioBuffer: AudioBuffer, barCount = 128): number[] {
  return extractPeaksFromSamples(audioBuffer.getChannelData(0), barCount);
}

export const waveformCache = {
  getTrackWaveform,
  extractPeaksFromAudioBuffer,
  extractPeaksFromSamples,
};

export default waveformCache;
