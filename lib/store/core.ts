/*
 * Define shared application state and its defaults.
 * Provide update, subscription, and common helper functions for store actions.
 * Feature slices import this module; the UI reads state through `lib/store/playerStore.ts`.
 */

import {
  Track,
  Playlist,
  AudioEngineSettings,
  CustomizationSettings,
  AiModelConfig,
} from '@/types/audio';
import {
  INITIAL_TRACKS,
  INITIAL_REMOTE_DRIVES,
  INITIAL_API_KEY_CONFIG,
  INITIAL_PLAYLISTS,
} from '@/lib/data/initialCatalog';
import { audioStorage } from '@/lib/storage/indexedDb';
import { audioEngine } from '@/lib/audio/audioEngine';
import { mediaSessionManager } from '@/lib/audio/mediaSession';
import { notify } from '@/lib/toast';
import { getSavedThemeColors } from '@/lib/audio/themeStorage';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { initMediaTrace, attachAudioElementTracer } from '@/lib/debug/mediaTrace';
import { PlayerState } from './types';
import type { LibrarySortField, PlaylistSortField, SortDirection } from '@/lib/library/trackSort';

const LIBRARY_SORT_STORAGE_KEY = 'bajaate_library_sort_v1';
const PLAYLIST_SORTS_STORAGE_KEY = 'bajaate_playlist_view_sorts_v1';

function loadSavedLibrarySort(): { sortBy: LibrarySortField; sortDirection: SortDirection } {
  if (typeof window === 'undefined') {
    return { sortBy: 'default', sortDirection: 'asc' };
  }
  try {
    const raw = localStorage.getItem(LIBRARY_SORT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.sortBy === 'string') {
        const dir: SortDirection = parsed.sortDirection === 'desc' ? 'desc' : 'asc';
        return { sortBy: parsed.sortBy as LibrarySortField, sortDirection: dir };
      }
    }
  } catch {}
  return { sortBy: 'default', sortDirection: 'asc' };
}

function loadSavedPlaylistSorts(): Record<string, { sortBy: PlaylistSortField; sortDirection: SortDirection }> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PLAYLIST_SORTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    }
  } catch {}
  return {};
}

export let sleepTimerTimeoutId: ReturnType<typeof setTimeout> | null = null;
export function setSleepTimerTimeoutId(id: ReturnType<typeof setTimeout> | null) {
  sleepTimerTimeoutId = id;
}

export let autoSkipTimeoutId: ReturnType<typeof setTimeout> | null = null;
export function setAutoSkipTimeoutId(id: ReturnType<typeof setTimeout> | null) {
  autoSkipTimeoutId = id;
}

export let autoSkipEpoch = 0;
export function cancelAutoSkip(): void {
  autoSkipEpoch++;
  if (autoSkipTimeoutId) {
    clearTimeout(autoSkipTimeoutId);
    autoSkipTimeoutId = null;
  }
}

export let consecutiveErrorCount = 0;
export function setConsecutiveErrorCount(count: number) {
  consecutiveErrorCount = count;
}
export function incrementConsecutiveErrorCount(): number {
  consecutiveErrorCount++;
  return consecutiveErrorCount;
}

export const attemptedRepairsMap = new Map<string, number>();
const REPAIR_TTL_MS = 10 * 60 * 1000; // 10 minutes TTL

export function isRepairAttempted(trackId: string): boolean {
  const timestamp = attemptedRepairsMap.get(trackId);
  if (!timestamp) return false;
  if (Date.now() - timestamp > REPAIR_TTL_MS) {
    attemptedRepairsMap.delete(trackId);
    return false;
  }
  return true;
}

export function recordRepairAttempt(trackId: string): void {
  attemptedRepairsMap.set(trackId, Date.now());
}

// Keep backward compatibility for any external consumers
export const attemptedRepairsSet = {
  has(id: string): boolean {
    return isRepairAttempted(id);
  },
  add(id: string): void {
    recordRepairAttempt(id);
  },
  delete(id: string): boolean {
    return attemptedRepairsMap.delete(id);
  },
  clear(): void {
    attemptedRepairsMap.clear();
  },
};

export function handlePlaybackCircuitBreaker(failedTrack?: Track | null, _reason?: string) {
  consecutiveErrorCount++;
  const epoch = autoSkipEpoch;
  const failedTrackId = failedTrack?.id;

  // 1. Log to Playback Diagnostics with full browser demuxer error code
  if (globalAudioElement) {
    import('@/lib/audio/playbackDiagnostics').then(({ playbackDiagnostics }) => {
      playbackDiagnostics.logAudioElementError(globalAudioElement!, failedTrack, _reason);
    }).catch(() => {});
  }

  // Helper to trip breaker
  const tripBreaker = (msg?: string) => {
    consecutiveErrorCount = 0;
    if (autoSkipTimeoutId) {
      clearTimeout(autoSkipTimeoutId);
      autoSkipTimeoutId = null;
    }
    updateState({
      isPlaying: false,
      isBuffering: false,
      playbackError: {
        trackId: failedTrack?.id || '',
        trackTitle: failedTrack?.title || '',
        message: msg || 'Playback failed: View Settings -> Playback Logs & Diagnostics for demuxer details and 1-click repair.',
      },
    });

    if (globalAudioElement) {
      try {
        globalAudioElement.pause();
      } catch {}
    }

    notify.error(
      'Playback Error',
      'Check Settings -> Playback Logs & Diagnostics to inspect what caused this stream failure.'
    );
  };

  // 2. Attempt real automatic media transcode repair on the failing track
  if (failedTrack) {
    if (autoSkipTimeoutId) {
      clearTimeout(autoSkipTimeoutId);
      autoSkipTimeoutId = null;
    }

    if (isRepairAttempted(failedTrack.id)) {
      // Already tried once within TTL! Do not infinite loop. Skip to next track if still on failed track.
      notify.error(`Skipping "${failedTrack.title}"`, 'Playback failed after repair attempt.');
      if (consecutiveErrorCount < 3) {
        if (autoSkipTimeoutId) clearTimeout(autoSkipTimeoutId);
        autoSkipTimeoutId = setTimeout(() => {
          if (epoch === autoSkipEpoch && globalState.currentTrack?.id === failedTrackId) {
            playerStoreActions.nextTrack?.(true);
          }
        }, 1200);
      } else {
        tripBreaker('Repaired stream remains unplayable.');
      }
      return;
    }

    recordRepairAttempt(failedTrack.id);

    // Native local inspection refreshes metadata; it does not repair or transcode
    // audio. Do not repeatedly retry a file under the guise of an automatic fix.
    if (failedTrack.filePath && typeof window !== 'undefined' && (window as any).__TAURI_INTERNALS__) {
      tripBreaker(`Could not play "${failedTrack.title}". Check the file path and available audio codecs in Settings → Playback Logs & Diagnostics.`);
      return;
    }

    import('@/lib/audio/mediaInspector').then(async ({ autoFixTrackAudio }) => {
      // If user intervened or changed tracks before transcode starts, discard
      if (epoch !== autoSkipEpoch || globalState.currentTrack?.id !== failedTrackId) {
        return;
      }

      notify.info('Auto-Repairing Stream', `Checking whether the audio for "${failedTrack.title}" can be recovered…`);
      const fixResult = await autoFixTrackAudio(failedTrack);

      // If user intervened or picked another track during the async transcode, DISCARD result
      if (epoch !== autoSkipEpoch || globalState.currentTrack?.id !== failedTrackId) {
        return;
      }

      if (fixResult.success && fixResult.repairedTrack) {
        notify.success('Auto-Repaired Track', fixResult.message);
        consecutiveErrorCount = 0;
        playerStoreActions.playTrack?.(fixResult.repairedTrack);
      } else {
        if (consecutiveErrorCount < 3) {
          notify.error(`Skipped "${failedTrack.title}"`, fixResult.message || 'Media stream error');
          if (autoSkipTimeoutId) clearTimeout(autoSkipTimeoutId);
          autoSkipTimeoutId = setTimeout(() => {
            if (epoch === autoSkipEpoch && globalState.currentTrack?.id === failedTrackId) {
              playerStoreActions.nextTrack?.(true);
            }
          }, 1200);
        } else {
          tripBreaker(fixResult.message);
        }
      }
    }).catch(() => {
      if (epoch === autoSkipEpoch && globalState.currentTrack?.id === failedTrackId) {
        if (consecutiveErrorCount >= 3) {
          tripBreaker();
        }
      }
    });
    return;
  }

  if (consecutiveErrorCount >= 3) {
    tripBreaker();
  } else {
    if (autoSkipTimeoutId) clearTimeout(autoSkipTimeoutId);
    autoSkipTimeoutId = setTimeout(() => {
      if (epoch === autoSkipEpoch && globalState.currentTrack?.id === failedTrackId) {
        playerStoreActions.nextTrack?.(true);
      }
    }, 1200);
  }
}

export async function safeFetchJson<T = any>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  const text = await res.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    const strippedText = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!res.ok) {
      throw new Error(`Server returned error (${res.status} ${res.statusText}): ${strippedText.slice(0, 160) || 'Internal Server Error'}`);
    }
    throw new Error(`Invalid response received from server: ${strippedText.slice(0, 160)}`);
  }

  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }

  return data as T;
}

export const silentCatch = () => {};

// Global tracker for active ObjectURL to prevent memory leaks and dead blob references
export let activeBlobUrlRef: string | null = null;
export function setActiveBlobUrlRef(url: string | null) {
  if (activeBlobUrlRef && activeBlobUrlRef !== url && activeBlobUrlRef.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(activeBlobUrlRef);
    } catch {}
  }
  activeBlobUrlRef = url;
}

export const SYSTEM_FAVORITES_PLAYLIST_ID = 'pl-favorites';

export function ensureSystemFavoritesPlaylist(playlists: Playlist[], tracks: Track[]): Playlist[] {
  const favTrackIds = tracks.filter((t) => t.isFavorite).map((t) => t.id);
  let favPl = playlists.find((p) => p.id === SYSTEM_FAVORITES_PLAYLIST_ID || p.isFavorites || p.isSystem);

  if (!favPl) {
    favPl = {
      id: SYSTEM_FAVORITES_PLAYLIST_ID,
      name: 'Favorites',
      description: 'Your collection of liked songs',
      coverArt: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=80',
      trackIds: favTrackIds,
      isSystem: true,
      isFavorites: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } else {
    const combinedIds = Array.from(new Set([...favPl.trackIds, ...favTrackIds])).filter((id) => {
      const tr = tracks.find((t) => t.id === id);
      return tr ? tr.isFavorite !== false : true;
    });

    favPl = {
      ...favPl,
      id: SYSTEM_FAVORITES_PLAYLIST_ID,
      name: 'Favorites',
      trackIds: combinedIds,
      isSystem: true,
      isFavorites: true,
    };
  }

  const customPlaylists = playlists.filter((p) => p.id !== SYSTEM_FAVORITES_PLAYLIST_ID && !p.isFavorites && !p.isSystem);
  return [favPl, ...customPlaylists];
}

let playAttemptSeq = 0;

/**
 * Invalidate any in-flight `safePlayAudio` call awaiting `canplay` so a quick
 * user pause or track switch cannot be resumed asynchronously once ready.
 */
export function cancelPendingPlayAttempts(): void {
  playAttemptSeq += 1;
}

export async function safePlayAudio(audioEl: HTMLAudioElement): Promise<boolean> {
  const attemptId = ++playAttemptSeq;
  try {
    audioEngine.resume();
    if (audioEl.readyState < 2 && audioEl.src && audioEl.src !== '' && audioEl.src !== 'about:blank') {
      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (!done) {
            done = true;
            audioEl.removeEventListener('canplay', finish);
            audioEl.removeEventListener('canplaythrough', finish);
            audioEl.removeEventListener('error', finish);
            resolve();
          }
        };
        audioEl.addEventListener('canplay', finish, { once: true });
        audioEl.addEventListener('canplaythrough', finish, { once: true });
        audioEl.addEventListener('error', finish, { once: true });
        setTimeout(finish, 1200);
      });
    }

    if (attemptId !== playAttemptSeq) {
      return false;
    }

    await audioEl.play();
    if (attemptId !== playAttemptSeq) {
      audioEl.pause();
      return false;
    }
    updateState({ isPlaying: true, isBuffering: false, playbackError: null });
    return true;
  } catch (err: any) {
    if (err?.name !== 'NotAllowedError' && err?.name !== 'AbortError') {
      console.warn('Playback play() caught gracefully:', err?.name || err);
    }
    updateState({ isPlaying: false, isBuffering: false });
    if (err?.name === 'NotAllowedError') {
      notify.info('Autoplay Paused', 'Click play to start audio playback');
    }
    return false;
  }
}

let userGestureListenersAttached = false;
if (typeof window !== 'undefined' && !userGestureListenersAttached) {
  userGestureListenersAttached = true;
  const resumeAudioContextOnUserGesture = () => {
    if (globalState.activePlaybackEngine !== 'native-rust') {
      audioEngine.resume();
    }
    window.removeEventListener('click', resumeAudioContextOnUserGesture);
    window.removeEventListener('keydown', resumeAudioContextOnUserGesture);
    window.removeEventListener('touchstart', resumeAudioContextOnUserGesture);
    window.removeEventListener('pointerdown', resumeAudioContextOnUserGesture);
    userGestureListenersAttached = false;
  };
  window.addEventListener('click', resumeAudioContextOnUserGesture, { passive: true });
  window.addEventListener('keydown', resumeAudioContextOnUserGesture, { passive: true });
  window.addEventListener('touchstart', resumeAudioContextOnUserGesture, { passive: true });
  window.addEventListener('pointerdown', resumeAudioContextOnUserGesture, { passive: true });
}

export const DEFAULT_CUSTOMIZATION: CustomizationSettings = {
  theme: 'orange_flame',
  colorMode: 'dark',
  compactDensity: false,
  hapticFeedback: true,
  keepScreenAwake: false,
  autoFetchLyrics: true,
  crossfadeDuration: 1.0,
  visualizerBars: 64,
  visualizerFps: 30,
  reduceMotion: false,
  lowPowerMode: false,
  memorySaverMode: true,
  powerSaverMode: false,
  disableBlur: false,
  disableAmbientGlow: false,
  disableParallax: false,
  batterySaverPreset: false,
  waylandHighRefreshMode: false,
  scrubberStyle: 'waveform',
  // Physics & Motion Engine Defaults (Standardized macOS Fluid: mass 1.0, stiffness 260, damping 20)
  motionPreset: 'macos_fluid',
  animationSpeed: 1.0,
  artworkMotionMode: 'vinyl_spin',
  enableSpringPhysics: true,
  enableKineticLists: true,
  enableTabSlidingIndicator: true,
  enableVinylInertia: true,
  // Page Switching, Boot & Refresh Physics
  pageTransitionArchetype: 'signature',
  pageTransitionDirection: 'horizontal',
  pageTransitionOvershoot: 1.0,
  enableBootAnimation: true,
  bootAnimationArchetype: 'vinyl_needle_drop',
  enablePullToRefresh: true,
  restoreTabScroll: true,
  ambientTransitionSpeed: 'gentle',
};

export const DEFAULT_AUDIO_SETTINGS: AudioEngineSettings = {
  volumeNormalization: false,
  targetLUFS: -14,
  gaplessPlayback: true,
  smartPreBufferEnabled: true,
  smartPreBufferSeconds: 10,
  karaokeVocalSuppressor: false,
  equalizerEnabled: false,
  equalizerPreset: 'flat',
  equalizerGains: new Array(10).fill(0),
  crossfadeDuration: 1.0,
  visualizerMode: 'bars',
  playbackSpeed: 1.0,
  sleepTimerDuration: null,
  sleepTimerEndAt: null,
  bassBoostDb: 0,
  customEqPresets: [],
  closeToTray: true,
  pauseOnOutputDisconnect: true,
  backupBeforeTagWrite: true,
};

export function triggerHaptic(durationMs = 25) {
  if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      if (globalState.customization?.hapticFeedback) {
        navigator.vibrate(durationMs);
      }
    } catch {
      // Haptics unsupported or blocked
    }
  }
}

export const DEFAULT_AI_MODEL_CONFIG: AiModelConfig = {
  version: 1,
  defaultModel: 'gemini-3.8-flash',
  featureOverrides: {},
  thinking: 'auto',
  featureThinking: {},
  recentModels: ['gemini-3.8-flash'],
  autoSuggestNewer: true,
};

// Global Store State
export let globalState: PlayerState = {
  tracks: INITIAL_TRACKS,
  currentTrack: null,
  isPlaying: false,
  isBuffering: false,
  currentTime: 0,
  duration: 0,
  volume: 1.0,
  isMuted: false,
  queue: [],
  history: [],
  playEvents: [],
  shuffle: false,
  repeatMode: 'all',
  activeTab: 'home',
  selectedArtistName: null,
  selectedPlaylistId: null,
  artistViewState: {
    viewMode: 'grid',
    sortBy: 'trackCount',
    filterGenre: 'ALL',
    searchQuery: '',
  },
  isFullPlayerOpen: false,
  isQueueDrawerOpen: false,
  isCompactMode: false,
  isBackgroundMode: false,
  isLyricsOpen: false,
  isEqualizerModalOpen: false,
  isMediaInspectorOpen: false,
  isOutputDeviceModalOpen: false,
  settingsNavigationTarget: null,
  isYouTubeImportModalOpen: false,
  isAddToPlaylistModalOpen: false,
  addToPlaylistTarget: null,
  isRemoveFromPlaylistsModalOpen: false,
  removeFromPlaylistsTarget: null,
  isSongAssistantModalOpen: false,
  songAssistantTargetTrack: null,
  isMetadataEditorModalOpen: false,
  metadataEditorTargetTrack: null,
  isLeftSidebarCollapsed: true,
  isRightPanelOpen: false,
  rightPanelTab: 'now_playing',
  activeLyricIndex: -1,
  dynamicColors: getSavedThemeColors(),
  audioSettings: DEFAULT_AUDIO_SETTINGS,
  customization: DEFAULT_CUSTOMIZATION,
  apiKeyConfig: INITIAL_API_KEY_CONFIG,
  aiModelConfig: DEFAULT_AI_MODEL_CONFIG,
  remoteDrives: INITIAL_REMOTE_DRIVES,
  localFolders: [],
  playlists: INITIAL_PLAYLISTS,
  failoverLogs: [],
  cachedOfflineTrackIds: [],
  searchQuery: '',
  selection: { scope: null, ids: [], anchorIndex: null },
  selectedTaggingTrackIds: [],
  libraryViewState: {
    viewMode: 'list',
    ...loadSavedLibrarySort(),
    activeShelf: 'all',
    scrollOffset: 0,
  },
  playlistViewSorts: loadSavedPlaylistSorts(),
  aiMagicViewState: {
    magicMode: 'sharded_playlist',
    vibeQuery: '',
    vibeResults: [],
    vibeExplanation: '',
  },
  isAiProcessing: false,
  aiStatusMessage: '',
  isAiTaskModalOpen: false,
  aiTask: null,
  aiTaskHistory: [],
  isEndlessRadioEnabled: false,
  isOnline: true,
  isStorageLoaded: false,
  activePlaybackEngine: 'html5',
  playbackError: null,
  lastLeftOffSession: null,
};

export const listeners = new Set<() => void>();
export const timeListeners = new Set<() => void>();
export let currentTimeVersion = 0;

export function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function emitTimeChange() {
  for (const listener of timeListeners) {
    listener();
  }
}

export function subscribeCurrentTime(onTimeChange: () => void) {
  timeListeners.add(onTimeChange);
  return () => {
    timeListeners.delete(onTimeChange);
  };
}

export function getCurrentTime(): number {
  return globalState.currentTime;
}

export function setCurrentTimeSilently(time: number): void {
  globalState.currentTime = time;
  currentTimeVersion++;
  emitTimeChange();
}

export function computeActiveLyricIndex(track: Track | null | undefined, currentTimeSec: number): number {
  if (!track) return -1;
  let lyrics = track.parsedLyrics;
  if ((!lyrics || lyrics.length === 0) && track.lrcLyrics) {
    lyrics = parseLrcLyrics(track.lrcLyrics);
    if (lyrics.length > 0) {
      track.parsedLyrics = lyrics;
    }
  }
  if (!lyrics || lyrics.length === 0) return -1;
  const offset = track.lyricsSyncOffsetMs || 0;
  const curMs = (Number.isFinite(currentTimeSec) ? currentTimeSec : 0) * 1000 + offset;
  if (curMs < lyrics[0].timeMs) return -1;
  let lo = 0;
  let hi = lyrics.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (lyrics[mid].timeMs <= curMs) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export function getGlobalState(): PlayerState {
  return globalState;
}

export function updateState(updater: Partial<PlayerState> | ((prev: PlayerState) => Partial<PlayerState>)) {
  const next = typeof updater === 'function' ? updater(globalState) : updater;
  globalState = { ...globalState, ...next };
  if ('currentTime' in next) {
    currentTimeVersion++;
    emitTimeChange();
  }
  emitChange();
}

import {
  precacheUpcomingTrack,
  cancelPrecache,
  preCacheUpcomingTracks as precacheUpcomingTracksImpl,
} from '@/lib/audio/precache';

export { precacheUpcomingTrack, cancelPrecache };
export function preCacheUpcomingTracks(currentTrack: Track, queue: Track[]) {
  precacheUpcomingTracksImpl(currentTrack, queue);
}

// Global reference for actions so slices can cross-invoke without circular dependency bottlenecks
export const playerStoreActions: any = {};
export function registerActions(actions: any) {
  Object.assign(playerStoreActions, actions);
}

// Global HTML5 Audio Element reference
export let globalAudioElement: HTMLAudioElement | null = null;
export let lastSessionSavedTime = 0;
export let isRehydratingStorage = false;
export function setIsRehydratingStorage(val: boolean) {
  isRehydratingStorage = val;
}

let lastBgTimeEmit = 0;
let hasPrecachedUpcomingTrack = false;

export function getGlobalAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!globalAudioElement) {
    initMediaTrace();
    globalAudioElement = new Audio();
    globalAudioElement.preload = 'auto';
    globalAudioElement.crossOrigin = 'anonymous';
    attachAudioElementTracer(globalAudioElement);

    const healedTrackIds = new Set<string>();

    const syncElementDuration = () => {
      if (!globalAudioElement) return;
      const elDur = globalAudioElement.duration;
      if (elDur && isFinite(elDur) && elDur > 0.5) {
        const realSec = Math.round(elDur);
        const curTrack = globalState.currentTrack;

        if (curTrack) {
          const storedDur = curTrack.duration || 0;
          const isUnknown = storedDur <= 0;
          const isSignificantlyDifferent = Math.abs(storedDur - realSec) > 2;

          if ((isUnknown || isSignificantlyDifferent) && !healedTrackIds.has(curTrack.id)) {
            healedTrackIds.add(curTrack.id);
            const updatedTrack: Track = { ...curTrack, duration: realSec };
            audioStorage.updateTrack(updatedTrack).catch(silentCatch);

            updateState((prev) => ({
              duration: realSec,
              currentTrack: updatedTrack,
              tracks: prev.tracks.map((t) => (t.id === curTrack.id ? updatedTrack : t)),
              queue: prev.queue.map((t) => (t.id === curTrack.id ? updatedTrack : t)),
            }));
            return;
          }
        }

        const curDur = globalState.duration;
        if (Math.abs(realSec - curDur) > 0.5) {
          updateState({ duration: realSec });
        }
      }
    };

    globalAudioElement.addEventListener('loadedmetadata', () => {
      syncElementDuration();
      if (globalAudioElement) {
        mediaSessionManager.updatePosition(
          globalAudioElement.currentTime,
          globalAudioElement.duration || globalState.duration,
          globalAudioElement.playbackRate || 1.0
        );
      }
    });

    globalAudioElement.addEventListener('durationchange', () => {
      syncElementDuration();
    });

    globalAudioElement.addEventListener('canplay', () => {
      consecutiveErrorCount = 0;
      syncElementDuration();
      if (globalState.isBuffering) {
        updateState({ isBuffering: false });
      }
    });

    globalAudioElement.addEventListener('seeking', () => {
      cancelPrecache();
      hasPrecachedUpcomingTrack = false;
      if (globalState.isPlaying) {
        updateState({ isBuffering: true });
      }
    });

    globalAudioElement.addEventListener('seeked', () => {
      if (!globalAudioElement) return;
      const curTime = globalAudioElement.currentTime;
      const lyricIdx = computeActiveLyricIndex(globalState.currentTrack, curTime);
      updateState({
        currentTime: curTime,
        activeLyricIndex: lyricIdx,
        isBuffering: false,
      });
      currentTimeVersion++;
      emitTimeChange();
    });

    globalAudioElement.addEventListener('timeupdate', () => {
      if (!globalAudioElement || isRehydratingStorage) return;
      const curTime = globalAudioElement.currentTime;
      const elDuration = globalAudioElement.duration;
      // Ground truth duration: Use HTML5 audio decoded duration if valid (>0.5 and finite)
      const elDurationIsValid = elDuration && isFinite(elDuration) && elDuration > 0.5;
      const dur = elDurationIsValid
        ? elDuration
        : (globalState.currentTrack?.duration || globalState.duration || 1);

      // Aggressive background throttling: skip lyrics loop and throttle store ticks to 1s
      if (globalState.isBackgroundMode) {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (now - lastBgTimeEmit < 1000 && Math.abs(curTime - dur) > 0.5) {
          return;
        }
        lastBgTimeEmit = now;
      }

      const lyricIdx = computeActiveLyricIndex(globalState.currentTrack, curTime);

      mediaSessionManager.updatePosition(curTime, dur, globalAudioElement.playbackRate || 1.0);

      // Isolate high-frequency currentTime ticks from the main store's fan-out
      globalState.currentTime = curTime;
      currentTimeVersion++;
      emitTimeChange();

      // Only emit to main store if duration or activeLyricIndex actually changed
      const durChanged = !isNaN(dur) && Math.abs(dur - globalState.duration) > 0.5;
      const lyricChanged = lyricIdx !== globalState.activeLyricIndex;
      if (durChanged || lyricChanged) {
        updateState({
          duration: isNaN(dur) ? globalState.duration : dur,
          activeLyricIndex: lyricIdx,
        });
      }

      // Automated next-track smart precaching when track reaches 60% threshold (P14c)
      if (dur > 10 && curTime / dur >= 0.60 && !hasPrecachedUpcomingTrack) {
        hasPrecachedUpcomingTrack = true;
        precacheUpcomingTrack(globalState.currentTrack, globalState.queue).catch(silentCatch);
      }

      // Throttle session save to IndexedDB every 3 seconds while playing
      if (globalState.isPlaying && Math.abs(curTime - lastSessionSavedTime) >= 3) {
        lastSessionSavedTime = curTime;
        audioStorage.saveQueueState({
          queue: globalState.queue,
          currentTrackId: globalState.currentTrack?.id || null,
          currentTime: curTime,
          activeTab: globalState.activeTab,
          savedAt: new Date().toISOString(),
        }).catch(silentCatch);
      }
    });

    globalAudioElement.addEventListener('play', () => {
      consecutiveErrorCount = 0;
      hasPrecachedUpcomingTrack = false;
      if (globalState.activePlaybackEngine !== 'native-rust') {
        audioEngine.resume();
      }
      mediaSessionManager.updateMetadata(globalState.currentTrack, true);
      updateState({ isPlaying: true, isBuffering: false, playbackError: null });
    });

    globalAudioElement.addEventListener('pause', () => {
      mediaSessionManager.updateMetadata(globalState.currentTrack, false);
      updateState({ isPlaying: false });
      audioEngine.scheduleIdleSuspend(15000);
      if (globalAudioElement && !isRehydratingStorage) {
        audioStorage.saveQueueState({
          queue: globalState.queue,
          currentTrackId: globalState.currentTrack?.id || null,
          currentTime: globalAudioElement.currentTime,
          activeTab: globalState.activeTab,
          savedAt: new Date().toISOString(),
        }).catch(silentCatch);
      }
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('bajaate-audio-device-disconnected', () => {
        if (globalState.isPlaying && globalState.audioSettings.pauseOnOutputDisconnect !== false) {
          playerStoreActions.pauseIfPlaying?.();
          notify.info('Headphones Disconnected', 'Playback paused cleanly because your audio output device disconnected.');
        }
      });

      window.addEventListener('beforeunload', () => {
        if (globalAudioElement && !isRehydratingStorage) {
          audioStorage.saveQueueState({
            queue: globalState.queue,
            currentTrackId: globalState.currentTrack?.id || null,
            currentTime: globalState.currentTime || globalAudioElement.currentTime,
            activeTab: globalState.activeTab,
            savedAt: new Date().toISOString(),
          }).catch(silentCatch);
        }
      });
    }

    globalAudioElement.addEventListener('waiting', () => {
      if (globalState.activePlaybackEngine !== 'html5') return;
      if (globalState.isPlaying) {
        updateState({ isBuffering: true });
      }
    });

    globalAudioElement.addEventListener('playing', () => {
      if (globalState.activePlaybackEngine !== 'html5') return;
      consecutiveErrorCount = 0;
      updateState({ isBuffering: false, playbackError: null });
    });

    globalAudioElement.addEventListener('ended', () => {
      if (globalState.activePlaybackEngine !== 'html5') return;
      updateState({ isPlaying: false, isBuffering: false });
      audioEngine.scheduleIdleSuspend(15000);
      playerStoreActions.nextTrack?.(true);
    });

    globalAudioElement.addEventListener('error', (e) => {
      if (globalState.activePlaybackEngine !== 'html5') return;
      console.warn('Audio element error encountered:', e);
      const track = globalState.currentTrack;

      if (!globalState.isPlaying) {
        updateState({
          isBuffering: false,
          playbackError: null,
        });
        return;
      }

      handlePlaybackCircuitBreaker(track);
    });
  }
  return globalAudioElement;
}

export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a) as (keyof T)[];
  const keysB = Object.keys(b) as (keyof T)[];
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, k) || !Object.is(a[k], b[k])) {
      return false;
    }
  }
  return true;
}

export function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}
