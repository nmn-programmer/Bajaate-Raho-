import { audioStorage, CoverStoreEntry } from '@/lib/storage/indexedDb';
import { Track } from '@/types/audio';
import { useState, useEffect } from 'react';

export type CoverSize = 'sm' | 'lg';

// ============================================================================
// 1. Stable Key Generation (T14a.2)
// ============================================================================

/**
 * Normalizes a string for deterministic deduplication: lowercase, trimmed,
 * NFKD unicode normalized, with extraneous whitespace collapsed.
 */
function normalizeString(str?: string): string {
  if (!str) return '';
  return str
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 53-bit cyrb53 fast string hash for fallback environments without Web Crypto
 */
function cyrb53(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(12, '0');
}

/**
 * Generates a stable SHA-1 or cyrb53 hash key for a track's cover art.
 * If the track has an album, all tracks on that album share one single coverKey,
 * eliminating duplicate image storage in IndexedDB.
 */
export async function coverKeyFor(
  track: Partial<Track> | { album?: string; albumArtist?: string; artist?: string; title?: string },
  source?: Uint8Array | Blob | string
): Promise<string> {
  const normAlbum = normalizeString(track.album);
  const normArtist = normalizeString(track.albumArtist || track.artist);

  let keyInput = '';
  if (normAlbum && normAlbum !== 'unknown album' && normAlbum !== 'local imports') {
    keyInput = `album:${normAlbum}|${normArtist}`;
  } else if (source) {
    if (typeof source === 'string') {
      // Data URL or remote URL string
      keyInput = `src:${source.slice(0, 2048)}|${source.length}`;
    } else if (source instanceof Blob) {
      keyInput = `blob:${source.size}|${source.type}`;
    } else if (source instanceof Uint8Array) {
      const sample = source.subarray(0, Math.min(source.length, 512));
      let sampleSum = 0;
      for (let i = 0; i < sample.length; i++) sampleSum = (sampleSum + sample[i]) | 0;
      keyInput = `bytes:${source.length}|${sampleSum}`;
    }
  } else {
    keyInput = `track:${normalizeString(track.title)}|${normArtist}`;
  }

  // Attempt Web Crypto SubtleCrypto SHA-1
  if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
    try {
      const msgUint8 = new TextEncoder().encode(keyInput);
      const hashBuffer = await crypto.subtle.digest('SHA-1', msgUint8);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fall through to cyrb53
    }
  }

  return `cov_${cyrb53(keyInput)}`;
}

// ============================================================================
// 2. Thumbnail & High-Res WebP Generation Pipeline (T14a.2)
// ============================================================================

/** Single sequential queue so image encoding never starves the main UI thread */
class CoverWorkQueue {
  private queue: Array<() => Promise<void>> = [];
  private isProcessing = false;

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.queue.push(async () => {
        try {
          const result = await task();
          resolve(result);
        } catch (err) {
          reject(err);
        }
      });
      this.processNext();
    });
  }

  private async processNext() {
    if (this.isProcessing || this.queue.length === 0) return;
    this.isProcessing = true;
    const nextTask = this.queue.shift();
    if (nextTask) {
      try {
        await nextTask();
      } catch (err) {
        console.warn('[CoverWorkQueue] Task error:', err);
      } finally {
        // Yield to browser execution cycle
        await new Promise((r) => setTimeout(r, 0));
        this.isProcessing = false;
        this.processNext();
      }
    } else {
      this.isProcessing = false;
    }
  }
}

const coverQueue = new CoverWorkQueue();

/**
 * Loads an image source into an ImageBitmap or HTMLImageElement
 */
async function loadSourceImage(source: Uint8Array | Blob | string): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => void;
  cleanup?: () => void;
}> {
  let blob: Blob;
  if (source instanceof Blob) {
    blob = source;
  } else if (source instanceof Uint8Array) {
    blob = new Blob([source.buffer as ArrayBuffer], { type: 'image/jpeg' });
  } else if (typeof source === 'string') {
    if (source.startsWith('data:')) {
      const match = source.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        const bin = atob(match[2]);
        const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        blob = new Blob([u8.buffer as ArrayBuffer], { type: match[1] || 'image/jpeg' });
      } else {
        const res = await fetch(source);
        blob = await res.blob();
      }
    } else {
      const res = await fetch(source);
      blob = await res.blob();
    }
  } else {
    throw new Error('Unsupported image source type');
  }

  // 1. Try createImageBitmap (hardware accelerated, background thread)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, sx, sy, sw, sh, dx, dy, dw, dh) => {
          ctx.drawImage(bitmap, sx, sy, sw, sh, dx, dy, dw, dh);
        },
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement
    }
  }

  // 2. Fallback to HTMLImageElement
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      return reject(new Error('Window unavailable for image element fallback'));
    }
    const img = new Image();
    const objUrl = URL.createObjectURL(blob);
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, sx, sy, sw, sh, dx, dy, dw, dh) => {
          ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
        },
        cleanup: () => {
          URL.revokeObjectURL(objUrl);
        },
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('Failed to load image element'));
    };
    img.src = objUrl;
  });
}

/**
 * Encodes canvas to WebP blob with graceful JPEG fallback
 */
async function canvasToBlob(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): Promise<{ blob: Blob; mime: string }> {
  if ('convertToBlob' in canvas && typeof (canvas as any).convertToBlob === 'function') {
    try {
      const blob = await (canvas as any).convertToBlob({ type: mimeType, quality });
      if (blob && blob.size > 0) return { blob, mime: mimeType };
    } catch {
      // Try fallback to JPEG
      if (mimeType !== 'image/jpeg') {
        const jpegBlob = await (canvas as any).convertToBlob({ type: 'image/jpeg', quality });
        if (jpegBlob && jpegBlob.size > 0) return { blob: jpegBlob, mime: 'image/jpeg' };
      }
    }
  }

  if ('toBlob' in canvas && typeof (canvas as any).toBlob === 'function') {
    return new Promise((resolve, reject) => {
      (canvas as HTMLCanvasElement).toBlob(
        (b) => {
          if (b && b.size > 0) {
            resolve({ blob: b, mime: mimeType });
          } else if (mimeType !== 'image/jpeg') {
            (canvas as HTMLCanvasElement).toBlob(
              (jb) => {
                if (jb && jb.size > 0) resolve({ blob: jb, mime: 'image/jpeg' });
                else reject(new Error('Canvas toBlob failed'));
              },
              'image/jpeg',
              quality
            );
          } else {
            reject(new Error('Canvas toBlob failed'));
          }
        },
        mimeType,
        quality
      );
    });
  }

  throw new Error('No canvas blob conversion method supported');
}

/**
 * Ensures that both 320x320 ('sm') and 1024x1024-max ('lg') WebP/JPEG thumbnails
 * are generated and stored in IndexedDB under `${coverKey}:sm` and `${coverKey}:lg`.
 */
export async function ensureCover(
  source: Uint8Array | Blob | string,
  coverKey: string
): Promise<{ smBlob: Blob; lgBlob: Blob; coverKey: string }> {
  if (!coverKey) throw new Error('coverKey is required');

  // Check if both already exist in IndexedDB
  const hasSm = await audioStorage.hasCover(coverKey, 'sm');
  const hasLg = await audioStorage.hasCover(coverKey, 'lg');
  if (hasSm && hasLg) {
    const smBlob = await audioStorage.getCoverBlob(coverKey, 'sm');
    const lgBlob = await audioStorage.getCoverBlob(coverKey, 'lg');
    if (smBlob && lgBlob) {
      return { smBlob, lgBlob, coverKey };
    }
  }

  return coverQueue.enqueue(async () => {
    const loaded = await loadSourceImage(source);

    try {
      const srcW = loaded.width;
      const srcH = loaded.height;

      // 1. Generate 'sm' 320x320 center square crop
      const smDim = 320;
      const minSrcDim = Math.min(srcW, srcH);
      const cropX = Math.round((srcW - minSrcDim) / 2);
      const cropY = Math.round((srcH - minSrcDim) / 2);

      let smCanvas: HTMLCanvasElement | OffscreenCanvas;
      if (typeof OffscreenCanvas !== 'undefined') {
        smCanvas = new OffscreenCanvas(smDim, smDim);
      } else {
        smCanvas = document.createElement('canvas');
        smCanvas.width = smDim;
        smCanvas.height = smDim;
      }
      const smCtx = smCanvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
      if (smCtx) {
        smCtx.imageSmoothingEnabled = true;
        smCtx.imageSmoothingQuality = 'high';
        loaded.draw(smCtx, cropX, cropY, minSrcDim, minSrcDim, 0, 0, smDim, smDim);
      }
      const smResult = await canvasToBlob(smCanvas, 'image/webp', 0.82);

      // 2. Generate 'lg' 1024x1024-max preserving aspect ratio
      const maxLgDim = 1024;
      let lgW = srcW;
      let lgH = srcH;
      if (srcW > maxLgDim || srcH > maxLgDim) {
        if (srcW >= srcH) {
          lgW = maxLgDim;
          lgH = Math.round((srcH / srcW) * maxLgDim);
        } else {
          lgH = maxLgDim;
          lgW = Math.round((srcW / srcH) * maxLgDim);
        }
      }

      let lgCanvas: HTMLCanvasElement | OffscreenCanvas;
      if (typeof OffscreenCanvas !== 'undefined') {
        lgCanvas = new OffscreenCanvas(lgW, lgH);
      } else {
        lgCanvas = document.createElement('canvas');
        lgCanvas.width = lgW;
        lgCanvas.height = lgH;
      }
      const lgCtx = lgCanvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
      if (lgCtx) {
        lgCtx.imageSmoothingEnabled = true;
        lgCtx.imageSmoothingQuality = 'high';
        loaded.draw(lgCtx, 0, 0, srcW, srcH, 0, 0, lgW, lgH);
      }
      const lgResult = await canvasToBlob(lgCanvas, 'image/webp', 0.88);

      const now = Date.now();
      const smEntry: CoverStoreEntry = {
        key: `${coverKey}:sm`,
        coverKey,
        size: 'sm',
        blob: smResult.blob,
        mime: smResult.mime,
        w: smDim,
        h: smDim,
        createdAt: now,
      };

      const lgEntry: CoverStoreEntry = {
        key: `${coverKey}:lg`,
        coverKey,
        size: 'lg',
        blob: lgResult.blob,
        mime: lgResult.mime,
        w: lgW,
        h: lgH,
        createdAt: now,
      };

      await audioStorage.saveCoverEntries([smEntry, lgEntry]);

      return {
        smBlob: smResult.blob,
        lgBlob: lgResult.blob,
        coverKey,
      };
    } finally {
      loaded.cleanup?.();
    }
  });
}

// ============================================================================
// 3. LRU Object URL Manager with Track Pinning (T14a.2)
// ============================================================================

interface LruEntry {
  key: string; // `${coverKey}:${size}`
  url: string;
  coverKey: string;
  size: CoverSize;
  lastUsed: number;
  pinned: boolean;
}

class CoverUrlLruManager {
  private static instance: CoverUrlLruManager;
  private entries = new Map<string, LruEntry>();
  private readonly maxEntries = 200;
  private pinnedKeys = new Set<string>();

  static getInstance(): CoverUrlLruManager {
    if (!CoverUrlLruManager.instance) {
      CoverUrlLruManager.instance = new CoverUrlLruManager();
    }
    return CoverUrlLruManager.instance;
  }

  /**
   * Pins cover keys for the current and upcoming queued tracks so their object URLs
   * are never revoked during playback.
   */
  pinTracks(pinnedCoverKeys: string[]) {
    this.pinnedKeys = new Set(pinnedCoverKeys.filter(Boolean));
    for (const [k, entry] of this.entries.entries()) {
      entry.pinned = this.pinnedKeys.has(entry.coverKey);
    }
  }

  async getUrl(coverKey: string, size: CoverSize = 'sm'): Promise<string | null> {
    if (!coverKey || typeof window === 'undefined') return null;
    const cacheKey = `${coverKey}:${size}`;

    const existing = this.entries.get(cacheKey);
    if (existing) {
      existing.lastUsed = Date.now();
      return existing.url;
    }

    // Retrieve blob from IndexedDB
    const blob = await audioStorage.getCoverBlob(coverKey, size);
    if (!blob) return null;

    // Evict if cache exceeds maxEntries
    this.evictIfNeeded();

    const objUrl = URL.createObjectURL(blob);
    const isPinned = this.pinnedKeys.has(coverKey);

    this.entries.set(cacheKey, {
      key: cacheKey,
      url: objUrl,
      coverKey,
      size,
      lastUsed: Date.now(),
      pinned: isPinned,
    });

    return objUrl;
  }

  private evictIfNeeded() {
    if (this.entries.size < this.maxEntries) return;

    // Find oldest unpinned entry
    let oldestKey: string | null = null;
    let oldestTime = Infinity;

    for (const [k, entry] of this.entries.entries()) {
      if (!entry.pinned && entry.lastUsed < oldestTime) {
        oldestTime = entry.lastUsed;
        oldestKey = k;
      }
    }

    if (oldestKey) {
      const evicted = this.entries.get(oldestKey);
      if (evicted) {
        try {
          URL.revokeObjectURL(evicted.url);
        } catch {}
        this.entries.delete(oldestKey);
      }
    }
  }

  revokeAll() {
    for (const entry of this.entries.values()) {
      try {
        URL.revokeObjectURL(entry.url);
      } catch {}
    }
    this.entries.clear();
  }
}

export const coverLruManager = CoverUrlLruManager.getInstance();

export async function getCoverUrl(coverKey: string, size: CoverSize = 'sm'): Promise<string | null> {
  return coverLruManager.getUrl(coverKey, size);
}

// ============================================================================
// 4. React Hook: useCoverUrl (T14a.2)
// ============================================================================

export function useCoverUrl(
  trackLike?: Partial<Track> | { coverKey?: string; coverArt?: string } | null,
  size: CoverSize = 'sm'
): { url: string | null; isLoading: boolean } {
  const coverKey = trackLike?.coverKey;
  const legacyArt = trackLike?.coverArt;

  const [url, setUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(coverKey));

  useEffect(() => {
    let isCancelled = false;

    if (!coverKey) {
      setUrl(legacyArt || null);
      setIsLoading(false);
      return;
    }

    setUrl(legacyArt || null);
    setIsLoading(true);
    getCoverUrl(coverKey, size)
      .then((resolvedUrl) => {
        if (!isCancelled) {
          setUrl(resolvedUrl || legacyArt || null);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setUrl(legacyArt || null);
          setIsLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [coverKey, legacyArt, size]);

  return { url, isLoading };
}

// ============================================================================
// 5. One-Time Resumable Artwork Migration (T14a.3)
// ============================================================================

export interface CoverMigrationProgress {
  current: number;
  total: number;
  isRunning: boolean;
  isDone: boolean;
  error?: string;
  convertedCount: number;
}

type MigrationListener = (p: CoverMigrationProgress) => void;
const migrationListeners = new Set<MigrationListener>();

let currentMigrationState: CoverMigrationProgress = {
  current: 0,
  total: 0,
  isRunning: false,
  isDone: false,
  convertedCount: 0,
};

function notifyMigrationProgress(state: CoverMigrationProgress) {
  currentMigrationState = state;
  migrationListeners.forEach((l) => l(state));
}

export function subscribeCoverMigration(listener: MigrationListener): () => void {
  migrationListeners.add(listener);
  listener(currentMigrationState);
  return () => migrationListeners.delete(listener);
}

export function getCoverMigrationState(): CoverMigrationProgress {
  return currentMigrationState;
}

/**
 * Migrates legacy data:image coverArt strings into the optimized covers store.
 * Verifies both thumbnails are successfully written before updating the track record.
 */
export async function migrateCovers(
  onProgress?: (progress: CoverMigrationProgress) => void
): Promise<{ migrated: number; total: number }> {
  if (currentMigrationState.isRunning) {
    return { migrated: currentMigrationState.convertedCount, total: currentMigrationState.total };
  }

  const tracks = await audioStorage.getAllTracks();
  const eligibleTracks = tracks.filter(
    (t) => t.coverArt && typeof t.coverArt === 'string' && t.coverArt.startsWith('data:image')
  );

  const total = eligibleTracks.length;
  if (total === 0) {
    await audioStorage.setAppConfig('cover_migration_v1', 'done');
    const doneState = { current: 0, total: 0, isRunning: false, isDone: true, convertedCount: 0 };
    notifyMigrationProgress(doneState);
    onProgress?.(doneState);
    return { migrated: 0, total: 0 };
  }

  await audioStorage.setAppConfig('cover_migration_v1', 'running');
  let converted = 0;
  let currentIdx = 0;

  notifyMigrationProgress({
    current: 0,
    total,
    isRunning: true,
    isDone: false,
    convertedCount: 0,
  });

  const batchSize = 20;

  for (let i = 0; i < eligibleTracks.length; i += batchSize) {
    const batch = eligibleTracks.slice(i, i + batchSize);
    const updatedBatch: Track[] = [];

    for (const track of batch) {
      currentIdx++;
      try {
        const coverKey = await coverKeyFor(track, track.coverArt);
        await ensureCover(track.coverArt, coverKey);

        // Verification step (T14a.3): Read back both blobs from IndexedDB
        const smBlob = await audioStorage.getCoverBlob(coverKey, 'sm');
        const lgBlob = await audioStorage.getCoverBlob(coverKey, 'lg');

        if (smBlob && smBlob.size > 0 && lgBlob && lgBlob.size > 0) {
          // Successfully verified in IndexedDB! Cleanly remove heavy data URL
          const updatedTrack: Track = {
            ...track,
            coverKey,
            coverArt: '', // Clear large base64 data URL
          };
          updatedBatch.push(updatedTrack);
          converted++;
        }
      } catch (trackErr) {
        console.warn(`[CoverMigration] Failed for track "${track.title}":`, trackErr);
        // Original coverArt remains untouched
      }

      const progressState: CoverMigrationProgress = {
        current: currentIdx,
        total,
        isRunning: true,
        isDone: false,
        convertedCount: converted,
      };
      notifyMigrationProgress(progressState);
      onProgress?.(progressState);
    }

    if (updatedBatch.length > 0) {
      await audioStorage.saveTracks(updatedBatch);
    }

    // Yield execution via requestIdleCallback or microtask
    await new Promise((resolve) => {
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        (window as any).requestIdleCallback(resolve, { timeout: 100 });
      } else {
        setTimeout(resolve, 20);
      }
    });
  }

  await audioStorage.setAppConfig('cover_migration_v1', 'done');
  const finalState: CoverMigrationProgress = {
    current: total,
    total,
    isRunning: false,
    isDone: true,
    convertedCount: converted,
  };
  notifyMigrationProgress(finalState);
  onProgress?.(finalState);

  return { migrated: converted, total };
}

/**
 * Hook to automatically trigger migration after first paint on app boot (T14a.3)
 */
export function useBackgroundCoverMigration() {
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    const checkAndRunMigration = async () => {
      try {
        const status = await audioStorage.getAppConfig<string>('cover_migration_v1');
        if (status !== 'done' && status !== 'running') {
          // Trigger after first paint
          timeoutId = setTimeout(() => {
            if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
              (window as any).requestIdleCallback(() => migrateCovers(), { timeout: 3000 });
            } else {
              migrateCovers();
            }
          }, 2000);
        }
      } catch {}
    };

    checkAndRunMigration();
    return () => clearTimeout(timeoutId);
  }, []);
}
