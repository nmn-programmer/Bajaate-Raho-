// Pre-computed Waveform Vector Cache
// Stores lightweight numerical peak arrays (64-100 float values normalized 0..1)
// to eliminate real-time audio file decoding simply for displaying waveforms or scrubbers.

class WaveformCache {
  private memoryCache: Map<string, number[]> = new Map();
  private readonly maxEntries: number = 250;

  /**
   * Get cached peaks if available in memory with LRU touch
   */
  public get(trackId: string): number[] | null {
    const data = this.memoryCache.get(trackId);
    if (!data) return null;
    // LRU refresh: re-insert key to mark as most recently accessed
    this.memoryCache.delete(trackId);
    this.memoryCache.set(trackId, data);
    return data;
  }

  /**
   * Store peaks in cache with LRU eviction limit
   */
  public set(trackId: string, peaks: number[]): void {
    if (!trackId || !peaks || peaks.length === 0) return;

    if (this.memoryCache.has(trackId)) {
      this.memoryCache.delete(trackId);
    } else if (this.memoryCache.size >= this.maxEntries) {
      // Evict oldest entry
      const oldestKey = this.memoryCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.memoryCache.delete(oldestKey);
      }
    }

    this.memoryCache.set(trackId, peaks);
  }

  /**
   * Generate lightweight peak vector (default 64 bins) from channel samples
   */
  public extractPeaksFromSamples(samples: Float32Array, bins: number = 64): number[] {
    if (!samples || samples.length === 0) {
      return Array(bins).fill(0.1);
    }

    const blockSize = Math.floor(samples.length / bins);
    const peaks: number[] = new Array(bins);

    for (let i = 0; i < bins; i++) {
      const start = i * blockSize;
      const end = Math.min(start + blockSize, samples.length);
      let maxVal = 0;

      // Sample stride to keep peak extraction sub-millisecond
      const stride = Math.max(1, Math.floor((end - start) / 50));
      for (let j = start; j < end; j += stride) {
        const abs = Math.abs(samples[j]);
        if (abs > maxVal) maxVal = abs;
      }
      peaks[i] = Math.min(1, Math.round(maxVal * 1000) / 1000);
    }

    // Normalize peaks if maximum is low
    let max = 0;
    for (let i = 0; i < bins; i++) {
      if (peaks[i] > max) max = peaks[i];
    }

    if (max > 0.05) {
      for (let i = 0; i < bins; i++) {
        peaks[i] = Math.min(1, Math.round((peaks[i] / max) * 1000) / 1000);
      }
    }

    return peaks;
  }

  /**
   * Deterministic procedural peak fallback for streaming / remote URLs
   * when offline decoding is not immediately available
   */
  public generateProceduralPeaks(trackId: string, durationSec: number = 180, bins: number = 64): number[] {
    const cached = this.get(trackId);
    if (cached) return cached;

    // Seeded pseudo-random based on trackId hash
    let hash = 0;
    for (let i = 0; i < trackId.length; i++) {
      hash = (hash << 5) - hash + trackId.charCodeAt(i);
      hash |= 0;
    }

    const peaks: number[] = new Array(bins);
    for (let i = 0; i < bins; i++) {
      const t = i / bins;
      // Energy curve: quiet intro, energetic chorus middle, tapering outro
      const envelope = Math.sin(Math.PI * t);
      const pseudoNoise = (Math.abs(Math.sin((hash + i * 37) * 0.13)) * 0.5) + 0.3;
      peaks[i] = Math.min(1, Math.max(0.12, Math.round((envelope * 0.65 + pseudoNoise * 0.35) * 100) / 100));
    }

    this.set(trackId, peaks);
    return peaks;
  }

  /**
   * Clear in-memory cache
   */
  public clear(): void {
    this.memoryCache.clear();
  }
}

export const waveformCache = new WaveformCache();
