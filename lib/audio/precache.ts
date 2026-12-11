/**
 * Smart Audio Precache Engine (P14c / PF-03)
 * 
 * Intelligent, resource-conscious audio precaching for upcoming queue items.
 * Enforces strict network (Save-Data, cellular/metered), battery (<30% unplugged),
 * size limit (<=40MB via HEAD), and platform constraints to prevent unnecessary
 * disk, radio, and memory wake-ups.
 */

import { Track } from '@/types/audio';
import { getGlobalState, updateState } from '@/lib/store/core';
import { audioStorage } from '@/lib/storage/indexedDb';
import { isTauri } from '@/lib/native/desktopBridge';

const MAX_PRECACHE_BYTES = 40 * 1024 * 1024; // 40 MB hard ceiling
const MIN_AUDIO_BYTES = 50 * 1024; // 50 KB minimum for valid audio chunk

// In-memory cache for HEAD request metadata (Content-Length, Content-Type)
const headMetadataCache = new Map<string, { size: number; contentType: string; timestamp: number }>();
const HEAD_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

let activeAbortController: AbortController | null = null;
let isPrecacheInProgress = false;

/**
 * Cancels any active in-flight precache network requests.
 * Called immediately on track skip, seek, pause, or queue change.
 */
export function cancelPrecache(): void {
  if (activeAbortController) {
    try {
      activeAbortController.abort();
    } catch {}
    activeAbortController = null;
  }
  isPrecacheInProgress = false;
}

/**
 * Probes the target URL using a lightweight HEAD request to verify file size and audio MIME.
 */
async function probeRemoteAudioHeaders(
  url: string,
  signal?: AbortSignal
): Promise<{ size: number; contentType: string } | null> {
  const cached = headMetadataCache.get(url);
  if (cached && Date.now() - cached.timestamp < HEAD_CACHE_TTL_MS) {
    return cached;
  }

  try {
    const res = await fetch(url, {
      method: 'HEAD',
      signal,
    });

    if (!res.ok) return null;

    const contentLengthHeader = res.headers.get('content-length');
    const contentTypeHeader = (res.headers.get('content-type') || '').toLowerCase();

    if (!contentLengthHeader) return null;

    const size = parseInt(contentLengthHeader, 10);
    if (isNaN(size) || size <= 0) return null;

    const info = {
      size,
      contentType: contentTypeHeader,
      timestamp: Date.now(),
    };

    headMetadataCache.set(url, info);
    return info;
  } catch {
    return null;
  }
}

/**
 * Determines whether a track is eligible for smart precaching based on hardware,
 * network conditions, user policy, battery level, and audio metadata.
 */
export async function shouldPrecache(track: Track, signal?: AbortSignal): Promise<boolean> {
  if (typeof window === 'undefined' || !track) return false;

  const state = getGlobalState();
  const customization = state.customization || {};

  // 1. User Policy setting: 'off' | 'wifi_only' | 'always'
  const policy = customization.smartPrecachePolicy ?? 'wifi_only';
  if (policy === 'off') return false;

  // 2. Power Saver / Background mode check
  const isPowerSaver = Boolean(
    customization.powerSaverMode ||
    customization.batterySaverPreset ||
    customization.lowPowerMode ||
    customization.backgroundSyncEnabled === false ||
    state.isBackgroundMode
  );
  if (isPowerSaver) return false;

  // 3. Document visibility check
  if (typeof document !== 'undefined' && document.hidden) {
    return false;
  }

  // 4. Already cached in Offline Vault
  if (state.cachedOfflineTrackIds.includes(track.id) || track.isOfflineCached) {
    return false;
  }

  // 5. Local files and virtual/blob schemes are already on device and never need network pre-caching
  if (
    track.filePath ||
    track.source === 'local_dir' ||
    !track.url ||
    track.url.startsWith('blob:') ||
    track.url.startsWith('data:') ||
    track.url.startsWith('local://') ||
    track.url.startsWith('device://') ||
    track.url.startsWith('asset://') ||
    track.url.startsWith('file://')
  ) {
    return false;
  }

  // 6. YouTube source on Desktop Tauri (no local Next.js /api proxy running)
  const isYoutube = Boolean(track.source === 'youtube' || track.source?.includes('youtube') || track.youtubeId);
  if (isTauri() && isYoutube) {
    return false;
  }
  // Relative Next routes are unavailable in the static desktop export. Let
  // playback resolve supported remote streams directly instead of probing a
  // nonexistent local API route.
  if (isTauri() && track.url.startsWith('/')) return false;

  // 7. Network Conditions Guard (Save-Data, 2G/3G, Cellular/Metered)
  const nav = navigator as any;
  const connection = nav.connection || nav.mozConnection || nav.webkitConnection;

  if (connection) {
    // Save-Data mode enabled in browser
    if (connection.saveData === true) {
      return false;
    }

    // Cellular / slow effective types
    const effectiveType = connection.effectiveType;
    if (effectiveType === 'slow-2g' || effectiveType === '2g' || effectiveType === '3g') {
      return false;
    }

    // Policy 'wifi_only': verify connection is not cellular/metered
    if (policy === 'wifi_only') {
      if (connection.type) {
        const meteredTypes = ['cellular', 'wimax', 'bluetooth', 'none', 'unknown'];
        if (meteredTypes.includes(connection.type)) {
          return false;
        }
      } else {
        // When connection.type is unavailable, strictly require 4G effective type
        if (effectiveType && effectiveType !== '4g') {
          return false;
        }
      }
    }
  }

  // 8. Battery API Guard (< 30% and unplugged)
  if (typeof nav.getBattery === 'function') {
    try {
      const battery = await nav.getBattery();
      if (battery && !battery.charging && typeof battery.level === 'number' && battery.level < 0.30) {
        return false;
      }
    } catch {
      // Battery API optional failure
    }
  }

  // 9. Stream URL resolution for remote check
  const streamUrl = isYoutube && !track.url.startsWith('blob:')
    ? `/api/youtube/stream?v=${track.youtubeId || track.id.replace('yt_', '')}`
    : track.url;

  if (!streamUrl) return false;

  // 10. HEAD request size & Content-Type validation
  const headInfo = await probeRemoteAudioHeaders(streamUrl, signal);
  if (!headInfo) {
    // If HEAD request fails or length is unknown, do not blindly download
    return false;
  }

  if (headInfo.size > MAX_PRECACHE_BYTES || headInfo.size < MIN_AUDIO_BYTES) {
    return false;
  }

  // Ensure content type is audio/* or octet-stream (not html/json error pages)
  const isAudioType = headInfo.contentType.startsWith('audio/') || headInfo.contentType === 'application/octet-stream';
  if (!isAudioType || headInfo.contentType.includes('text/html') || headInfo.contentType.includes('application/json')) {
    return false;
  }

  return true;
}

/**
 * Triggers smart precaching for the immediate NEXT (1) track in queue.
 * Initiated at the 60% playback threshold of the currently playing track.
 */
export async function precacheUpcomingTrack(currentTrack: Track | null, queue: Track[]): Promise<void> {
  if (typeof window === 'undefined' || !currentTrack || !queue || queue.length <= 1) return;
  if (isPrecacheInProgress) return;

  const currIdx = queue.findIndex((t) => t.id === currentTrack.id);
  if (currIdx === -1) return;

  const nextIdx = currIdx + 1 < queue.length ? currIdx + 1 : 0;
  const nextTrack = queue[nextIdx];
  if (!nextTrack || nextTrack.id === currentTrack.id) return;
  if (nextTrack.filePath || nextTrack.source === 'local_dir') return;

  // Cancel any prior in-flight request
  cancelPrecache();

  const controller = new AbortController();
  activeAbortController = controller;
  isPrecacheInProgress = true;

  try {
    const isEligible = await shouldPrecache(nextTrack, controller.signal);
    if (!isEligible || controller.signal.aborted) {
      isPrecacheInProgress = false;
      return;
    }

    const streamUrl = (nextTrack.source === 'youtube' || nextTrack.youtubeId) && (!nextTrack.url || !nextTrack.url.startsWith('blob:'))
      ? `/api/youtube/stream?v=${nextTrack.youtubeId || nextTrack.id.replace('yt_', '')}`
      : nextTrack.url;

    if (!streamUrl || controller.signal.aborted) {
      isPrecacheInProgress = false;
      return;
    }

    const res = await fetch(streamUrl, {
      signal: controller.signal,
    });

    if (!res.ok || controller.signal.aborted) {
      isPrecacheInProgress = false;
      return;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      isPrecacheInProgress = false;
      return;
    }

    const blob = await res.blob();
    if (controller.signal.aborted) {
      isPrecacheInProgress = false;
      return;
    }

    if (blob.size < MIN_AUDIO_BYTES || blob.size > MAX_PRECACHE_BYTES) {
      isPrecacheInProgress = false;
      return;
    }

    // Ensure strictly audio response
    if (!blob.type.startsWith('audio/') && blob.type !== '' && blob.type !== 'application/octet-stream') {
      isPrecacheInProgress = false;
      return;
    }

    await audioStorage.cacheTrackAudio(nextTrack.id, blob);

    const updatedTrack: Track = { ...nextTrack, isOfflineCached: true };
    await audioStorage.updateTrack(updatedTrack);
    const cachedIds = await audioStorage.getCachedTrackIds();

    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === nextTrack.id ? updatedTrack : t)),
      queue: prev.queue.map((t) => (t.id === nextTrack.id ? updatedTrack : t)),
      cachedOfflineTrackIds: cachedIds,
    }));
  } catch (err: any) {
    if (err?.name !== 'AbortError') {
      // Non-fatal background precache failure
    }
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
    isPrecacheInProgress = false;
  }
}

// Backwards-compatible legacy signature alias
export function preCacheUpcomingTracks(currentTrack: Track, queue: Track[]): void {
  precacheUpcomingTrack(currentTrack, queue).catch(() => {});
}
