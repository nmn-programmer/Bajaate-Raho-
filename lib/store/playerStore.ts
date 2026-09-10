'use client';

import { useState, useEffect, useSyncExternalStore, useRef, useCallback } from 'react';
import {
  Track,
  Playlist,
  RemoteDriveConfig,
  ApiKeyConfig,
  AudioEngineSettings,
  CustomizationSettings,
  KeyFailoverLog,
  TrackMetadata,
  AiTaskInfo,
} from '@/types/audio';
import {
  INITIAL_TRACKS,
  INITIAL_REMOTE_DRIVES,
  INITIAL_API_KEY_CONFIG,
  INITIAL_PLAYLISTS,
} from '@/lib/data/initialCatalog';
import { audioStorage } from '@/lib/storage/indexedDb';
import { audioEngine, DEFAULT_EQ_PRESETS } from '@/lib/audio/audioEngine';
import { youtubePlayer } from '@/lib/audio/youtubePlayer';
import { extractArtworkColors, applyThemeVariablesToDocument, DynamicThemeColors } from '@/lib/audio/colorExtractor';
import { mediaSessionManager } from '@/lib/audio/mediaSession';

let sleepTimerTimeoutId: ReturnType<typeof setTimeout> | null = null;
let autoSkipTimeoutId: ReturnType<typeof setTimeout> | null = null;
let consecutiveErrorCount = 0;
import { extractId3Metadata, parseLrcLyrics, writeId3v2TagsToAudio, generateProceduralCoverArt } from '@/lib/audio/tagParser';
import { notify } from '@/lib/toast';
import { generateSyntheticAudioWavBlob } from '@/lib/audio/syntheticAudio';

async function safeFetchJson<T = any>(url: string, options?: RequestInit): Promise<T> {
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

const silentCatch = () => {};

// Global tracker for active ObjectURL to prevent memory leaks and dead blob references
let activeBlobUrlRef: string | null = null;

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

async function safePlayAudio(audioEl: HTMLAudioElement): Promise<boolean> {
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

    await audioEl.play();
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

if (typeof window !== 'undefined') {
  const resumeAudioContextOnUserGesture = () => {
    audioEngine.resume();
    window.removeEventListener('click', resumeAudioContextOnUserGesture);
    window.removeEventListener('keydown', resumeAudioContextOnUserGesture);
    window.removeEventListener('touchstart', resumeAudioContextOnUserGesture);
    window.removeEventListener('pointerdown', resumeAudioContextOnUserGesture);
  };
  window.addEventListener('click', resumeAudioContextOnUserGesture, { passive: true });
  window.addEventListener('keydown', resumeAudioContextOnUserGesture, { passive: true });
  window.addEventListener('touchstart', resumeAudioContextOnUserGesture, { passive: true });
  window.addEventListener('pointerdown', resumeAudioContextOnUserGesture, { passive: true });
}

export interface PlayerState {
  tracks: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  queue: Track[];
  history: Track[];
  shuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  activeTab: 'home' | 'library' | 'drives' | 'ai_magic' | 'tagging' | 'equalizer' | 'keys' | 'offline' | 'playlists' | 'settings';
  isFullPlayerOpen: boolean;
  isLyricsOpen: boolean;
  isEqualizerModalOpen: boolean;
  isYouTubeImportModalOpen: boolean;
  isAddToPlaylistModalOpen: boolean;
  addToPlaylistTarget: { track?: Track | null; trackIds: string[] } | null;
  isSongAssistantModalOpen: boolean;
  songAssistantTargetTrack: Track | null;
  isLeftSidebarCollapsed: boolean;
  isRightPanelOpen: boolean;
  rightPanelTab: 'now_playing' | 'queue' | 'lyrics';
  activeLyricIndex: number;
  dynamicColors: DynamicThemeColors;
  audioSettings: AudioEngineSettings;
  customization: CustomizationSettings;
  apiKeyConfig: ApiKeyConfig;
  remoteDrives: RemoteDriveConfig[];
  playlists: Playlist[];
  failoverLogs: KeyFailoverLog[];
  cachedOfflineTrackIds: string[];
  searchQuery: string;
  selectedTaggingTrackIds: string[];
  isAiProcessing: boolean;
  aiStatusMessage: string;
  isAiTaskModalOpen: boolean;
  aiTask: AiTaskInfo | null;
  aiTaskHistory: AiTaskInfo[];
  isEndlessRadioEnabled: boolean;
  isOnline: boolean;
  isStorageLoaded: boolean;
  playbackError: { trackId: string; trackTitle: string; message: string } | null;
  // Which engine is actually driving playback for `currentTrack` right now.
  // Set exactly once, by playTrack(), at the moment it decides how to play a track.
  // togglePlayPause()/seekTo() must read this instead of re-deriving "is this a
  // YouTube track" from track metadata, because a YouTube track that's offline-cached
  // is played through the html5 <audio> element, not the YouTube iframe — re-deriving
  // from metadata alone gets that case wrong and sends controls to the wrong engine.
  activePlaybackEngine: 'html5' | 'youtube-iframe';
  lastLeftOffSession: {
    track: Track;
    currentTime: number;
    activeTab: 'home' | 'library' | 'drives' | 'ai_magic' | 'tagging' | 'equalizer' | 'keys' | 'offline' | 'playlists' | 'settings';
    savedAt: string;
    dismissed?: boolean;
  } | null;
}

const DEFAULT_CUSTOMIZATION: CustomizationSettings = {
  theme: 'orange_flame',
  colorMode: 'dark',
  compactDensity: false,
  hapticFeedback: true,
  keepScreenAwake: false,
  autoFetchLyrics: true,
  crossfadeDuration: 1.5,
  visualizerBars: 64,
  reduceMotion: false,
};

const DEFAULT_AUDIO_SETTINGS: AudioEngineSettings = {
  volumeNormalization: true,
  targetLUFS: -14,
  gaplessPlayback: true,
  preBufferSeconds: 5,
  karaokeVocalSuppressor: false,
  equalizerEnabled: true,
  equalizerPreset: 'electronic',
  equalizerGains: [5, 4, 2, 0, -1, 2, 3, 4, 5, 4],
  crossfadeDuration: 1.5,
  visualizerMode: 'bars',
  playbackSpeed: 1.0,
  sleepTimerDuration: null,
  sleepTimerEndAt: null,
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

// Global Store State
let globalState: PlayerState = {
  tracks: INITIAL_TRACKS,
  currentTrack: INITIAL_TRACKS[0],
  isPlaying: false,
  isBuffering: false,
  currentTime: 0,
  duration: INITIAL_TRACKS[0].duration || 185,
  volume: 0.85,
  isMuted: false,
  queue: INITIAL_TRACKS,
  history: [],
  shuffle: false,
  repeatMode: 'all',
  activeTab: 'home',
  isFullPlayerOpen: false,
  isLyricsOpen: false,
  isEqualizerModalOpen: false,
  isYouTubeImportModalOpen: false,
  isAddToPlaylistModalOpen: false,
  addToPlaylistTarget: null,
  isSongAssistantModalOpen: false,
  songAssistantTargetTrack: null,
  isLeftSidebarCollapsed: false,
  isRightPanelOpen: true,
  rightPanelTab: 'now_playing',
  activeLyricIndex: 0,
  dynamicColors: {
    primary: '#f97316',
    secondary: '#f43f5e',
    glow: 'rgba(249, 115, 22, 0.45)',
    glowIntense: 'rgba(249, 115, 22, 0.85)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(249, 115, 22, 0.36) 0%, rgba(244, 63, 94, 0.18) 45%, rgba(6, 9, 17, 0.96) 88%)',
    rgb: '249, 115, 22',
    secondaryRgb: '244, 63, 94',
    surface: 'rgba(249, 115, 22, 0.14)',
    surfaceActive: 'rgba(249, 115, 22, 0.28)',
    border: 'rgba(249, 115, 22, 0.32)',
    borderActive: 'rgba(249, 115, 22, 0.70)',
    scrollbarThumb: 'rgba(249, 115, 22, 0.45)',
    scrollbarThumbHover: '#f97316',
    scrollbarTrack: 'rgba(249, 115, 22, 0.05)',
    textOnAccent: '#ffffff',
  },
  audioSettings: DEFAULT_AUDIO_SETTINGS,
  customization: DEFAULT_CUSTOMIZATION,
  apiKeyConfig: INITIAL_API_KEY_CONFIG,
  remoteDrives: INITIAL_REMOTE_DRIVES,
  playlists: INITIAL_PLAYLISTS,
  failoverLogs: [],
  cachedOfflineTrackIds: [],
  searchQuery: '',
  selectedTaggingTrackIds: [],
  isAiProcessing: false,
  aiStatusMessage: '',
  isAiTaskModalOpen: false,
  aiTask: null,
  aiTaskHistory: [],
  isEndlessRadioEnabled: true,
  isOnline: true,
  isStorageLoaded: false,
  activePlaybackEngine: 'html5',
  playbackError: null,
  lastLeftOffSession: null,
};

const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function updateState(updater: Partial<PlayerState> | ((prev: PlayerState) => Partial<PlayerState>)) {
  const next = typeof updater === 'function' ? updater(globalState) : updater;
  globalState = { ...globalState, ...next };
  emitChange();
}

function preCacheUpcomingTracks(currentTrack: Track, queue: Track[]) {
  if (typeof window === 'undefined') return;
  const currIdx = queue.findIndex((t) => t.id === currentTrack.id);
  if (currIdx === -1) return;

  const upcomingTracks: Track[] = [];
  for (let offset = 1; offset <= 2; offset++) {
    const nextIdx = (currIdx + offset) % queue.length;
    const candidate = queue[nextIdx];
    if (
      candidate &&
      candidate.url &&
      !candidate.source?.includes('youtube') &&
      !candidate.youtubeId &&
      !globalState.cachedOfflineTrackIds.includes(candidate.id)
    ) {
      upcomingTracks.push(candidate);
    }
  }

  if (upcomingTracks.length === 0) return;

  const runCaching = () => {
    upcomingTracks.forEach(async (t) => {
      try {
        const streamUrl = (t.source === 'youtube' || t.youtubeId) && (!t.url || !t.url.startsWith('blob:'))
          ? `/api/youtube/stream?v=${t.youtubeId || t.id.replace('yt_', '')}`
          : t.url;
        if (!streamUrl) return;
        const res = await fetch(streamUrl);
        if (!res.ok) return;
        const blob = await res.blob();
        if (blob.size < 50000 || blob.type.startsWith('text/') || blob.type.includes('html') || blob.type.includes('json')) return;
        await audioStorage.cacheTrackAudio(t.id, blob);
        const updatedTrack = { ...t, isOfflineCached: true };
        await audioStorage.updateTrack(updatedTrack);
        const cachedIds = await audioStorage.getCachedTrackIds();
        updateState((prev) => ({
          tracks: prev.tracks.map((tr) => (tr.id === t.id ? updatedTrack : tr)),
          cachedOfflineTrackIds: cachedIds,
        }));
      } catch {
        // Silent background fallback
      }
    });
  };

  if ('requestIdleCallback' in window) {
    (window as any).requestIdleCallback(runCaching, { timeout: 4000 });
  } else {
    setTimeout(runCaching, 2000);
  }
}

// Global HTML5 Audio Element reference
let globalAudioElement: HTMLAudioElement | null = null;
let lastSessionSavedTime = 0;
let isRehydratingStorage = false;

export function getGlobalAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!globalAudioElement) {
    globalAudioElement = new Audio();
    globalAudioElement.preload = 'metadata';
    globalAudioElement.crossOrigin = 'anonymous';

    globalAudioElement.addEventListener('timeupdate', () => {
      if (!globalAudioElement || isRehydratingStorage) return;
      const curTime = globalAudioElement.currentTime;
      // Don't let a short/wrong audio element duration silently overwrite a longer,
      // already-known-correct duration (e.g. YouTube's real runtime, scraped at import
      // time). Only trust the element's duration once it's a sane, finite number AND
      // it isn't drastically shorter than what we already know — a real transcode can
      // legitimately differ by a second or two, but a multi-minute track truncated to
      // a few seconds is the fallback-audio-substitution bug, not a real duration.
      const knownDuration = globalState.currentTrack?.duration || globalState.duration;
      const elDuration = globalAudioElement.duration;
      const elDurationIsSane =
        elDuration && isFinite(elDuration) && elDuration > 1 &&
        (!knownDuration || elDuration >= knownDuration * 0.5);
      const dur = elDurationIsSane ? elDuration : (knownDuration || 1);

      // Update active lyrics index
      let lyricIdx = 0;
      if (globalState.currentTrack?.parsedLyrics && globalState.currentTrack.parsedLyrics.length > 0) {
        const offset = globalState.currentTrack.lyricsSyncOffsetMs || 0;
        const curMs = (curTime * 1000) + offset;
        const lyrics = globalState.currentTrack.parsedLyrics;
        for (let i = 0; i < lyrics.length; i++) {
          if (lyrics[i].timeMs <= curMs) {
            lyricIdx = i;
          } else {
            break;
          }
        }
      }

      mediaSessionManager.updatePosition(curTime, dur, globalAudioElement.playbackRate || 1.0);

      updateState({
        currentTime: curTime,
        duration: isNaN(dur) ? globalState.duration : dur,
        activeLyricIndex: lyricIdx,
      });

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
      mediaSessionManager.updateMetadata(globalState.currentTrack, true);
      updateState({ isPlaying: true, isBuffering: false, playbackError: null });
    });

    globalAudioElement.addEventListener('pause', () => {
      mediaSessionManager.updateMetadata(globalState.currentTrack, false);
      updateState({ isPlaying: false });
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
      if (globalState.isPlaying) {
        updateState({ isBuffering: true });
      }
    });

    globalAudioElement.addEventListener('playing', () => {
      consecutiveErrorCount = 0;
      updateState({ isBuffering: false, playbackError: null });
    });

    globalAudioElement.addEventListener('ended', () => {
      playerStoreActions.nextTrack(true);
    });

    globalAudioElement.addEventListener('error', (e) => {
      console.warn('Audio element error encountered:', e);
      const track = globalState.currentTrack;

      // CRITICAL: If the player is NOT actively playing (e.g. paused, initial page load, or restoring session),
      // do NOT increment error counts or auto-skip tracks!
      if (!globalState.isPlaying) {
        updateState({
          isBuffering: false,
          playbackError: null,
        });
        return;
      }

      consecutiveErrorCount++;

      updateState({
        isPlaying: false,
        isBuffering: false,
        playbackError: track
          ? {
              trackId: track.id,
              trackTitle: track.title,
              message: `Audio playback failed for "${track.title}". Auto-skipping...`,
            }
          : null,
      });

      const maxErrors = Math.max(1, globalState.queue.length || globalState.tracks.length || 1);
      if (consecutiveErrorCount <= maxErrors) {
        if (track) {
          notify.error(`Skipped "${track.title}"`, 'Audio stream unavailable — skipping to next song');
        }
        if (autoSkipTimeoutId) clearTimeout(autoSkipTimeoutId);
        autoSkipTimeoutId = setTimeout(() => {
          playerStoreActions.nextTrack(true);
        }, 700);
      } else {
        consecutiveErrorCount = 0;
        notify.error('Playback Halted', 'Multiple audio streams failed to load.');
      }
    });
  }
  return globalAudioElement;
}

export const playerStoreActions = {
  async initFromStorage() {
    if (typeof window === 'undefined') return;

    // Failsafe watchdog timer: guarantees isStorageLoaded becomes true within 2.5 seconds max
    const watchdogTimer = setTimeout(() => {
      if (!globalState.isStorageLoaded) {
        console.warn('Storage load watchdog triggered: forcing isStorageLoaded = true');
        updateState({
          isStorageLoaded: true,
          tracks: globalState.tracks.length > 0 ? globalState.tracks : INITIAL_TRACKS,
          queue: globalState.queue.length > 0 ? globalState.queue : INITIAL_TRACKS,
        });
      }
    }, 2500);

    try {
      // Connect online/offline listeners
      updateState({ isOnline: navigator.onLine });
      window.addEventListener('online', () => updateState({ isOnline: true }));
      window.addEventListener('offline', () => updateState({ isOnline: false }));

      // Single batched IndexedDB read transaction with 2s timeout
      const initialData = await Promise.race([
        audioStorage.getInitialAppState(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('IndexedDB init timeout')), 2000)),
      ]).catch((err) => {
        console.warn('IndexedDB initial app state load fallback:', err);
        return {
          isInitialized: false,
          apiKeyConfig: null,
          remoteDrives: INITIAL_REMOTE_DRIVES,
          tracks: INITIAL_TRACKS,
          playlists: INITIAL_PLAYLISTS,
          cachedTrackIds: [],
          audioSettings: null,
          customizationSettings: null,
          queueState: null,
        };
      });

      const {
        isInitialized,
        apiKeyConfig: savedKeys,
        remoteDrives: savedDrives,
        tracks: initialSavedTracks,
        playlists: savedPlaylists,
        cachedTrackIds: cachedIds,
        audioSettings: savedAudioSettings,
        customizationSettings: savedCustomization,
        queueState: savedQueueState,
      } = initialData as any;

      // Load API keys
      if (savedKeys) updateState({ apiKeyConfig: savedKeys });

      // Load Remote Drives
      if (savedDrives && savedDrives.length > 0) {
        updateState({ remoteDrives: savedDrives });
      } else if (!isInitialized) {
        await audioStorage.saveRemoteDrives(INITIAL_REMOTE_DRIVES);
        updateState({ remoteDrives: INITIAL_REMOTE_DRIVES });
      } else {
        updateState({ remoteDrives: [] });
      }

      // Load Tracks
      let savedTracks = initialSavedTracks;
      
      // Auto-migrate old Pixabay or SoundHelix URLs to stable /api/stream endpoints
      let migrationPerformed = false;
      if (savedTracks && savedTracks.length > 0) {
        savedTracks = savedTracks.map((track: Track) => {
          if (track.source === 'youtube' || track.youtubeId) {
            const yId = track.youtubeId || (track.id.startsWith('yt_') ? track.id.replace('yt_', '') : '');
            if (yId && (!track.url || !track.url.startsWith('/api/youtube/stream'))) {
              migrationPerformed = true;
              return { ...track, url: `/api/youtube/stream?v=${yId}`, format: 'wav' };
            }
          }
          if (track.url && (track.url.includes('pixabay.com') || track.url.includes('pixabay.co') || track.url.includes('soundhelix.com'))) {
            const correspondingInitial = INITIAL_TRACKS.find((init) => init.id === track.id);
            if (correspondingInitial) {
              migrationPerformed = true;
              return { ...track, url: correspondingInitial.url };
            }
          }
          return track;
        });
        if (migrationPerformed) {
          await audioStorage.saveTracks(savedTracks);
        }
      }

      let rawTracks = (savedTracks && savedTracks.length > 0) ? savedTracks : (!isInitialized ? INITIAL_TRACKS : []);
      if (!savedTracks || savedTracks.length === 0) {
        if (!isInitialized) await audioStorage.saveTracks(INITIAL_TRACKS);
      }

      // One-time cleanup: earlier versions could cache the wrong audio for a YouTube
      // track (falling through to an unrelated demo track's stream, or a procedurally
      // generated tone, when real extraction failed) and mark it isOfflineCached as if
      // it had succeeded. Those entries predate provenance tracking, so they read as
      // `verified: false/undefined`. Clear them so affected tracks re-fetch the real
      // audio on next play/download instead of staying silently wrong forever.
      let effectiveCachedIds: string[] = cachedIds || [];
      try {
        const unverifiedIds = await audioStorage.getUnverifiedCachedTrackIds();
        if (unverifiedIds.length > 0) {
          await Promise.all(unverifiedIds.map((id) => audioStorage.removeCachedTrackAudio(id)));
          const unverifiedSet = new Set(unverifiedIds);
          rawTracks = rawTracks.map((t: Track) =>
            unverifiedSet.has(t.id) ? { ...t, isOfflineCached: false } : t
          );
          await audioStorage.saveTracks(rawTracks);
          // Drop the ids we just removed so state doesn't still list them as cached.
          effectiveCachedIds = effectiveCachedIds.filter((id) => !unverifiedSet.has(id));
        }
      } catch (e) {
        console.warn('Unverified offline-cache cleanup skipped:', e);
      }

      // Load Playlists
      const rawPlaylists = (savedPlaylists && savedPlaylists.length > 0) ? savedPlaylists : (!isInitialized ? INITIAL_PLAYLISTS : []);
      const syncedPlaylists = ensureSystemFavoritesPlaylist(rawPlaylists, rawTracks);
      await audioStorage.savePlaylists(syncedPlaylists).catch(silentCatch);

      updateState({
        tracks: rawTracks,
        queue: rawTracks,
        playlists: syncedPlaylists,
        isPlaying: false,
        cachedOfflineTrackIds: effectiveCachedIds,
      });

      if (!isInitialized) {
        await audioStorage.setStorageInitialized();
      }

      // Load Audio Settings & Customization
      if (savedAudioSettings) {
        updateState({ audioSettings: { ...DEFAULT_AUDIO_SETTINGS, ...savedAudioSettings } });
      }

      if (savedCustomization) {
        updateState({
          customization: {
            ...DEFAULT_CUSTOMIZATION,
            ...savedCustomization,
            reduceMotion: Boolean(savedCustomization.reduceMotion ?? false),
          },
        });
      }

      // Apply saved theme and color mode to documentElement
      if (typeof document !== 'undefined') {
        const theme = savedCustomization?.theme || DEFAULT_CUSTOMIZATION.theme;
        const colorMode = savedCustomization?.colorMode || DEFAULT_CUSTOMIZATION.colorMode;
        document.documentElement.setAttribute('data-theme', theme);
        document.documentElement.setAttribute('data-color-mode', colorMode);
        if (colorMode === 'light') {
          document.documentElement.classList.remove('dark');
          document.documentElement.classList.add('light');
        } else {
          document.documentElement.classList.remove('light');
          document.documentElement.classList.add('dark');
        }
        applyThemeVariablesToDocument(globalState.dynamicColors);
      }

      // Restore Persisted Queue & Last Left Off State from IndexedDB
      isRehydratingStorage = true;
      if (savedQueueState) {
        const restoredTab = (savedQueueState.activeTab as any) || globalState.activeTab || 'home';
        const restoredQueue = (savedQueueState.queue && savedQueueState.queue.length > 0) ? savedQueueState.queue : rawTracks;
        const activeTrack = savedQueueState.currentTrackId
          ? restoredQueue.find((t: Track) => t.id === savedQueueState.currentTrackId) || restoredQueue[0]
          : restoredQueue[0];

        const restoredTime = savedQueueState.currentTime || 0;

        updateState({
          activeTab: restoredTab,
          queue: restoredQueue,
          currentTrack: activeTrack,
          currentTime: restoredTime,
          duration: activeTrack?.duration || globalState.duration || 180,
          isPlaying: false,
          lastLeftOffSession: activeTrack && restoredTime > 2 ? {
            track: activeTrack,
            currentTime: restoredTime,
            activeTab: restoredTab,
            savedAt: savedQueueState.savedAt || new Date().toISOString(),
            dismissed: false,
          } : null,
        });

        if (activeTrack?.coverArt) {
          extractArtworkColors(activeTrack.coverArt).then((dynColors) => {
            updateState({ dynamicColors: dynColors });
            applyThemeVariablesToDocument(dynColors);
          }).catch(silentCatch);
        }

        const audioEl = getGlobalAudioElement();
        if (audioEl) {
          audioEl.pause();
          if (activeTrack && activeTrack.url) {
            const isLocalBlob =
              activeTrack.url.startsWith('blob:') ||
              activeTrack.url.startsWith('local://') ||
              activeTrack.isOfflineCached ||
              activeTrack.source === 'local_dir';

            if (isLocalBlob) {
              // Safely resolve fresh Blob URL from IndexedDB instead of assigning dead ephemeral URL.
              // Only trust a `verified` entry — an unverified/legacy one could be the
              // wrong track's audio (see cacheTrackOffline()). Falling through to the
              // real track.url below re-fetches correctly instead of silently resuming
              // playback on bad cached audio.
              audioStorage.getCachedTrackAudioEntry(activeTrack.id).then((cachedEntry) => {
                if (cachedEntry && cachedEntry.verified && cachedEntry.blob.size > 1000 && !cachedEntry.blob.type.startsWith('text/')) {
                  if (activeBlobUrlRef) {
                    try { URL.revokeObjectURL(activeBlobUrlRef); } catch {}
                  }
                  activeBlobUrlRef = URL.createObjectURL(cachedEntry.blob);
                  audioEl.src = activeBlobUrlRef;
                  if (restoredTime > 0) {
                    audioEl.currentTime = restoredTime;
                  }
                } else if (activeTrack.url && activeTrack.url.startsWith('http')) {
                  // Cache entry missing or unverified — fall back to the real stream URL
                  // (e.g. /api/youtube/stream?v=... for a YouTube track) instead of
                  // leaving the element pointed at nothing or at untrusted cached audio.
                  audioEl.src = activeTrack.url;
                  if (restoredTime > 0) {
                    const applyRestoredSeek = () => {
                      try {
                        audioEl.currentTime = restoredTime;
                      } catch {}
                    };
                    if (audioEl.readyState >= 1) {
                      applyRestoredSeek();
                    } else {
                      audioEl.addEventListener('loadedmetadata', applyRestoredSeek, { once: true });
                      audioEl.addEventListener('canplay', applyRestoredSeek, { once: true });
                    }
                  }
                }
              }).catch(silentCatch);
            } else if (activeTrack.url.startsWith('http')) {
              audioEl.src = activeTrack.url;
              const applyInitialSeek = () => {
                try {
                  if (restoredTime > 0 && Math.abs(audioEl.currentTime - restoredTime) > 0.5) {
                    audioEl.currentTime = restoredTime;
                  }
                } catch (e) {
                  // Browser might reject seek until loaded
                }
              };

              if (audioEl.readyState >= 1) {
                applyInitialSeek();
              } else {
                audioEl.addEventListener('loadedmetadata', applyInitialSeek, { once: true });
                audioEl.addEventListener('canplay', applyInitialSeek, { once: true });
              }
            }
          }
        }
      } else {
        updateState({ isPlaying: false });
        const audioEl = getGlobalAudioElement();
        if (audioEl) {
          audioEl.pause();
        }
      }
      setTimeout(() => {
        isRehydratingStorage = false;
      }, 500);

      // Load Failover Logs
      const logs = await audioStorage.getFailoverLogs();
      if (logs) updateState({ failoverLogs: logs.slice(0, 50) });

      // Init Audio Engine
      const audioEl = getGlobalAudioElement();
      if (audioEl) {
        audioEngine.init(audioEl);
        audioEngine.setMasterVolume(globalState.volume);
        audioEngine.setEqGains(globalState.audioSettings.equalizerGains);
        audioEngine.setEqEnabled(globalState.audioSettings.equalizerEnabled);
        audioEngine.setVolumeNormalization(globalState.audioSettings.volumeNormalization, globalState.audioSettings.targetLUFS);
      }

      // Set up Media Session API Handlers (Issue 6)
      mediaSessionManager.setupHandlers({
        onPlay: () => playerStoreActions.togglePlayPause(),
        onPause: () => playerStoreActions.togglePlayPause(),
        onPrev: () => playerStoreActions.prevTrack(),
        onNext: () => playerStoreActions.nextTrack(),
        onSeekTo: (time) => playerStoreActions.seekTo(time),
        onSeekBackward: (offset) => playerStoreActions.seekTo(Math.max(0, globalState.currentTime - (offset || 10))),
        onSeekForward: (offset) => playerStoreActions.seekTo(Math.min(globalState.duration, globalState.currentTime + (offset || 10))),
      });

      if (globalState.currentTrack) {
        mediaSessionManager.updateMetadata(globalState.currentTrack, false);
      }
      clearTimeout(watchdogTimer);
      updateState({ isStorageLoaded: true });
    } catch (err) {
      console.warn('Could not initialize from IndexedDB:', err);
      clearTimeout(watchdogTimer);
      updateState({ isStorageLoaded: true });
    }
  },

  setActiveTab(tab: PlayerState['activeTab']) {
    updateState({ activeTab: tab });
    audioStorage.saveQueueState({
      queue: globalState.queue,
      currentTrackId: globalState.currentTrack?.id || null,
      currentTime: globalState.currentTime,
      activeTab: tab,
      savedAt: new Date().toISOString(),
    }).catch(silentCatch);
  },

  setSearchQuery(q: string) {
    updateState({ searchQuery: q });
  },

  toggleFullPlayer(open?: boolean) {
    updateState((prev) => ({ isFullPlayerOpen: open !== undefined ? open : !prev.isFullPlayerOpen }));
  },

  toggleLyrics(open?: boolean) {
    updateState((prev) => {
      const nextOpen = open !== undefined ? open : !prev.isLyricsOpen;
      // If opening lyrics, ensure right panel is open and on lyrics tab
      if (nextOpen) {
        return { isLyricsOpen: true, isRightPanelOpen: true, rightPanelTab: 'lyrics' };
      }
      return { isLyricsOpen: false };
    });
  },

  toggleLeftSidebar(collapsed?: boolean) {
    updateState((prev) => ({
      isLeftSidebarCollapsed: collapsed !== undefined ? collapsed : !prev.isLeftSidebarCollapsed,
    }));
  },

  toggleRightPanel(open?: boolean) {
    updateState((prev) => ({
      isRightPanelOpen: open !== undefined ? open : !prev.isRightPanelOpen,
    }));
  },

  setRightPanelTab(tab: 'now_playing' | 'queue' | 'lyrics') {
    updateState({
      rightPanelTab: tab,
      isRightPanelOpen: true,
      isLyricsOpen: tab === 'lyrics',
    });
  },

  toggleEqualizerModal(open?: boolean) {
    updateState((prev) => ({ isEqualizerModalOpen: open !== undefined ? open : !prev.isEqualizerModalOpen }));
  },

  toggleYouTubeImportModal(open?: boolean) {
    updateState((prev) => ({ isYouTubeImportModalOpen: open !== undefined ? open : !prev.isYouTubeImportModalOpen }));
  },

  openYouTubeImportModal() {
    updateState({ isYouTubeImportModalOpen: true });
  },

  closeYouTubeImportModal() {
    updateState({ isYouTubeImportModalOpen: false });
  },

  async addImportedYouTubeTrack(track: Track, autoPlay: boolean = false) {
    // Check if track already exists in library
    const existing = globalState.tracks.find((t) => t.id === track.id || (t.youtubeId && t.youtubeId === track.youtubeId));
    let nextTracks: Track[];
    let targetTrack = track;

    if (existing) {
      targetTrack = { ...existing, ...track };
      nextTracks = globalState.tracks.map((t) => (t.id === existing.id ? targetTrack : t));
      await audioStorage.updateTrack(targetTrack);
      notify.info('Track Updated', `"${targetTrack.title}" refreshed in your library`);
    } else {
      nextTracks = [targetTrack, ...globalState.tracks];
      await audioStorage.updateTrack(targetTrack);
      notify.success('Track Imported', `"${targetTrack.title}" added to your library from YouTube`);
    }

    const nextQueue = globalState.queue.some((t) => t.id === targetTrack.id)
      ? globalState.queue
      : [...globalState.queue, targetTrack];

    updateState({
      tracks: nextTracks,
      queue: nextQueue,
      isYouTubeImportModalOpen: false,
    });

    if (autoPlay) {
      await playerStoreActions.playTrack(targetTrack, nextQueue);
    }

    // Automatically extract audio in background & save to IndexedDB local offline vault
    playerStoreActions.cacheTrackOffline(targetTrack.id).catch(silentCatch);
  },

  async playTrack(track: Track, newQueue?: Track[], startTime?: number) {
    const audioEl = getGlobalAudioElement();
    if (!audioEl) return;

    audioEngine.resume();

    // Crossfade: If music currently playing and crossfade > 0, smoothly fade out
    const crossfadeSec = globalState.audioSettings.crossfadeDuration || 0;
    if (crossfadeSec > 0 && globalState.isPlaying) {
      try {
        await audioEngine.fadeOut(Math.min(1.2, crossfadeSec));
      } catch (e) {
        // Continue if interrupted
      }
    }

    // Revoke previous active blob URL to prevent heap bloat
    if (activeBlobUrlRef) {
      try {
        URL.revokeObjectURL(activeBlobUrlRef);
      } catch {}
      activeBlobUrlRef = null;
    }

    // Check if offline cached version exists or track is a local file
    let playUrl = track.url;
    let isOfflineCached = false;

    const isLocalOrCached =
      globalState.cachedOfflineTrackIds.includes(track.id) ||
      track.source === 'local_dir' ||
      track.isOfflineCached ||
      track.url?.startsWith('blob:') ||
      track.url?.startsWith('local://');

    if (isLocalOrCached) {
      // Only trust a `verified` cache entry. An unverified/legacy one could be the
      // wrong track's audio (see cacheTrackOffline()) — falling through to `playUrl =
      // track.url` (already set above) instead means an offline-cached-but-unverified
      // YouTube track correctly falls back to real extraction via the iframe engine
      // rather than playing poisoned cached bytes through the <audio> element.
      const cachedEntry = await audioStorage.getCachedTrackAudioEntry(track.id);
      if (cachedEntry && cachedEntry.verified && cachedEntry.blob.size > 1000 && !cachedEntry.blob.type.startsWith('text/')) {
        playUrl = URL.createObjectURL(cachedEntry.blob);
        activeBlobUrlRef = playUrl;
        isOfflineCached = true;
      } else if (cachedEntry && !cachedEntry.verified) {
        // Don't use it, and don't treat this as "cached" going forward until it's
        // re-extracted and re-verified.
        console.warn(`[Player] Ignoring unverified cached audio for "${track.title}"; will re-fetch from source.`);
      } else if (cachedEntry && cachedEntry.blob.size <= 1000) {
        // Evict empty or corrupted blob
        console.warn(`[Player] Evicting corrupted cached audio (${cachedEntry.blob.size} bytes) for ${track.title}`);
        await audioStorage.removeCachedTrackAudio(track.id);
        const nextCachedIds = globalState.cachedOfflineTrackIds.filter((id) => id !== track.id);
        updateState({ cachedOfflineTrackIds: nextCachedIds });
      }
    }

    // Safety guard against expired ephemeral blob URLs
    if (playUrl?.startsWith('blob:') && !isOfflineCached) {
      console.warn(`[Player] Stale ephemeral blob URL encountered without cached audio for "${track.title}".`);
      notify.error('Audio Unavailable', `The audio file for "${track.title}" is not available in browser memory. Please re-import this track.`);
      updateState({
        isPlaying: false,
        playbackError: {
          trackId: track.id,
          trackTitle: track.title,
          message: `Audio file unavailable for "${track.title}". Please re-import this track.`,
        },
      });
      return;
    }

    const targetQueue = newQueue || globalState.queue;
    const initialSeekTime = typeof startTime === 'number' && startTime >= 0 ? startTime : 0;

    // Real client-side canvas pixel sampling color extractor (Issue 9 / Issue 17)
    extractArtworkColors(track.coverArt || '').then((dynColors) => {
      updateState({ dynamicColors: dynColors });
      applyThemeVariablesToDocument(dynColors);
    }).catch(silentCatch);

    updateState({
      currentTrack: track,
      queue: targetQueue,
      isPlaying: true,
      currentTime: initialSeekTime,
      duration: track.duration || 180,
      activeLyricIndex: 0,
      playbackError: null,
    });

    // Persist queue to IndexedDB (Issue 5)
    audioStorage.saveQueueState({
      queue: targetQueue,
      currentTrackId: track.id,
      currentTime: initialSeekTime,
    }).catch(silentCatch);

    // Real LUFS volume normalization (Issue 12)
    if (globalState.audioSettings.volumeNormalization) {
      if (track.replayGainLUFS !== undefined) {
        audioEngine.setTrackMeasuredLUFS(track.replayGainLUFS);
      } else if (track.source === 'youtube' || track.youtubeId) {
        track.replayGainLUFS = -14;
        audioEngine.setTrackMeasuredLUFS(-14);
      } else {
        audioEngine.analyzeLUFS(playUrl).then(async (lufs) => {
          track.replayGainLUFS = lufs;
          audioEngine.setTrackMeasuredLUFS(lufs);
          await audioStorage.updateTrack(track);
        }).catch(silentCatch);
      }
    }

    // Gapless pre-buffering for the upcoming track in queue (Issue 11)
    if (globalState.audioSettings.gaplessPlayback) {
      const currIdx = targetQueue.findIndex((t) => t.id === track.id);
      const nextIdx = currIdx + 1 < targetQueue.length ? currIdx + 1 : 0;
      const nextTrack = targetQueue[nextIdx];
      if (nextTrack && nextTrack.url && nextTrack.source !== 'youtube' && !nextTrack.youtubeId) {
        audioEngine.preBufferTrack(nextTrack.url);
      }
    }

    // Background pre-caching for next 2 tracks into IndexedDB during idle time
    preCacheUpcomingTracks(track, targetQueue);

    const isYouTubeTrack = Boolean(
      !isOfflineCached && (track.source === 'youtube' || track.youtubeId || track.format === 'youtube' || track.id?.startsWith('yt_'))
    );

    // Single source of truth for "which engine is actually playing this track" —
    // togglePlayPause() and seekTo() read this instead of re-deriving it themselves.
    updateState({ activePlaybackEngine: isYouTubeTrack ? 'youtube-iframe' : 'html5' });

    if (isYouTubeTrack) {
      const ytId = track.youtubeId || (track.id.startsWith('yt_') ? track.id.replace('yt_', '') : '');
      if (audioEl) {
        audioEl.pause();
      }

      youtubePlayer.setCallbacks({
        onTimeUpdate: (curTime, dur) => {
          const durationSec = dur || track.duration || 180;
          updateState({
            currentTime: curTime,
            duration: isNaN(durationSec) ? globalState.duration : durationSec,
          });
          mediaSessionManager.updatePosition(curTime, durationSec, globalState.audioSettings.playbackSpeed || 1.0);
        },
        onPlay: () => {
          consecutiveErrorCount = 0;
          mediaSessionManager.updateMetadata(track, true);
          updateState({ isPlaying: true, isBuffering: false, playbackError: null });
        },
        onPause: () => {
          mediaSessionManager.updateMetadata(track, false);
          updateState({ isPlaying: false });
        },
        onEnded: () => {
          playerStoreActions.nextTrack(true);
        },
        onBuffering: (buffering) => {
          updateState({ isBuffering: buffering });
        },
        onError: (err) => {
          console.warn('YouTube playback error:', err);
          notify.error('YouTube Playback Notice', `Skipping "${track.title}" due to playback limits`);
          playerStoreActions.nextTrack(true);
        },
      });

      youtubePlayer.loadAndPlayVideo(ytId, initialSeekTime, true);
      youtubePlayer.setVolume(globalState.isMuted ? 0 : globalState.volume);
      youtubePlayer.setPlaybackRate(globalState.audioSettings.playbackSpeed || 1.0);
      if (globalState.isMuted) {
        youtubePlayer.mute();
      } else {
        youtubePlayer.unMute();
      }
    } else {
      youtubePlayer.pause();

      if (audioEl.src !== playUrl) {
        audioEl.src = playUrl;
      }
      audioEl.volume = globalState.isMuted ? 0 : globalState.volume;
      audioEl.playbackRate = globalState.audioSettings.playbackSpeed || 1.0;

      if (initialSeekTime > 0) {
        const applySeek = () => {
          try {
            audioEl.currentTime = initialSeekTime;
          } catch (e) {
            // Handled
          }
        };
        if (audioEl.readyState >= 1) {
          applySeek();
        } else {
          audioEl.addEventListener('loadedmetadata', applySeek, { once: true });
          audioEl.addEventListener('canplay', applySeek, { once: true });
        }
      }
      
      const playedSuccessfully = await safePlayAudio(audioEl);
      if (playedSuccessfully && crossfadeSec > 0) {
        audioEngine.fadeIn(Math.min(1.2, crossfadeSec));
      }
    }

    // Media Session API Update (Issue 6)
    mediaSessionManager.updateMetadata(track, true);

    // Update play count & last played
    const updatedTrack = {
      ...track,
      lastPlayedAt: Date.now(),
      playCount: (track.playCount || 0) + 1,
    };
    await audioStorage.updateTrack(updatedTrack);
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === track.id ? updatedTrack : t)),
      history: [track, ...prev.history.filter((h) => h.id !== track.id)].slice(0, 30),
    }));
  },

  togglePlayPause() {
    audioEngine.resume();
    const curTrack = globalState.currentTrack;
    // Read which engine playTrack() actually chose — do NOT re-derive from track
    // metadata here. An offline-cached YouTube track plays through the html5 <audio>
    // element, not the iframe; re-deriving from `track.id.startsWith('yt_')` alone
    // gets that case wrong and sends pause/play to a player nothing is coming from,
    // desyncing UI state from real playback (the "control lockup" bug).
    let isYouTubeTrack = Boolean(curTrack) && globalState.activePlaybackEngine === 'youtube-iframe';

    // Defensive resync: if state says the iframe engine is active but the iframe
    // player doesn't actually have this track loaded, state and reality have already
    // drifted (e.g. from a stale/legacy state, or a race during track switching).
    // Correct the record instead of issuing a command to a player nothing is
    // controlling, which is what caused controls to silently stop working before.
    if (isYouTubeTrack && curTrack) {
      const expectedYtId = curTrack.youtubeId || (curTrack.id.startsWith('yt_') ? curTrack.id.replace('yt_', '') : '');
      if (!expectedYtId || youtubePlayer.getLoadedVideoId() !== expectedYtId) {
        isYouTubeTrack = false;
        updateState({ activePlaybackEngine: 'html5' });
      }
    }

    if (isYouTubeTrack && curTrack) {
      if (globalState.isPlaying) {
        youtubePlayer.pause();
        updateState({ isPlaying: false });
      } else {
        youtubePlayer.play();
        updateState({ isPlaying: true });
      }
      return;
    }

    const audioEl = getGlobalAudioElement();
    if (!audioEl) return;
    youtubePlayer.pause();

    if (globalState.isPlaying) {
      audioEl.pause();
      updateState({ isPlaying: false });
    } else {
      if (!globalState.currentTrack && globalState.tracks.length > 0) {
        playerStoreActions.playTrack(globalState.tracks[0]);
      } else if (globalState.currentTrack) {
        const curTrack = globalState.currentTrack;
        const curTime = globalState.currentTime || 0;
        const targetSrc = curTrack.url;
        if (!audioEl.src || audioEl.src === '' || audioEl.src === 'about:blank' || (!audioEl.src.endsWith(targetSrc) && audioEl.src !== targetSrc && !audioEl.src.startsWith('blob:'))) {
          playerStoreActions.playTrack(curTrack, globalState.queue, curTime);
        } else {
          if (curTime > 0 && Math.abs(audioEl.currentTime - curTime) > 0.5) {
            try {
              audioEl.currentTime = curTime;
            } catch (e) {
              // Ignore seek error
            }
          }
          safePlayAudio(audioEl).then((success) => {
            if (!success) {
              playerStoreActions.playTrack(curTrack, globalState.queue, curTime);
            }
          });
        }
      }
    }
  },

  seekTo(timeInSec: number) {
    audioEngine.resume();
    const curTrack = globalState.currentTrack;
    // See togglePlayPause() — same reasoning: trust the engine playTrack() actually
    // selected, not a fresh re-derivation from track metadata.
    let isYouTubeTrack = Boolean(curTrack) && globalState.activePlaybackEngine === 'youtube-iframe';
    const targetTime = Math.max(0, Math.min(globalState.duration || 0, timeInSec));

    // Same defensive resync as togglePlayPause(): don't seek a player that doesn't
    // actually have this track loaded.
    if (isYouTubeTrack && curTrack) {
      const expectedYtId = curTrack.youtubeId || (curTrack.id.startsWith('yt_') ? curTrack.id.replace('yt_', '') : '');
      if (!expectedYtId || youtubePlayer.getLoadedVideoId() !== expectedYtId) {
        isYouTubeTrack = false;
        updateState({ activePlaybackEngine: 'html5' });
      }
    }

    if (isYouTubeTrack) {
      youtubePlayer.seekTo(targetTime);
      updateState({ currentTime: targetTime });
      return;
    }

    const audioEl = getGlobalAudioElement();
    if (!audioEl) return;
    try {
      if (isFinite(targetTime)) {
        audioEl.currentTime = targetTime;
        updateState({ currentTime: targetTime });
        if (globalState.isPlaying && audioEl.paused) {
          safePlayAudio(audioEl);
        }
      }
    } catch {
      // Seek boundary ignored
    }
  },

  nextTrack(autoTriggered = false) {
    const { queue, currentTrack, shuffle, repeatMode, audioSettings } = globalState;
    if (!currentTrack || queue.length === 0) return;

    if (autoTriggered && audioSettings.sleepTimerDuration === -1) {
      // End of Track sleep timer triggered!
      updateState((prev) => ({
        isPlaying: false,
        audioSettings: {
          ...prev.audioSettings,
          sleepTimerDuration: null,
          sleepTimerEndAt: null,
        },
      }));
      const audioEl = getGlobalAudioElement();
      audioEl?.pause();
      return;
    }

    if (repeatMode === 'one' && autoTriggered) {
      playerStoreActions.seekTo(0);
      const audioEl = getGlobalAudioElement();
      if (audioEl) safePlayAudio(audioEl);
      return;
    }

    triggerHaptic(20);
    const currentIndex = queue.findIndex((t) => t.id === currentTrack.id);
    let nextIndex = currentIndex + 1;

    if (nextIndex >= queue.length) {
      if (repeatMode === 'all') {
        nextIndex = 0;
      } else if (globalState.isEndlessRadioEnabled) {
        // Endless Radio: Auto-fetch acoustically similar tracks based on AI tags
        const seedTrack = currentTrack;
        const queuedIds = new Set(queue.map((t) => t.id));
        const candidateTracks = globalState.tracks.filter((t) => !queuedIds.has(t.id));

        const scored = candidateTracks.map((cand) => {
          let score = 0;
          if (seedTrack.genre && cand.genre && cand.genre.toLowerCase().includes(seedTrack.genre.toLowerCase())) {
            score += 40;
          }
          if (seedTrack.mood && cand.mood) {
            const overlap = cand.mood.filter((m) => seedTrack.mood?.includes(m)).length;
            score += overlap * 25;
          }
          if (seedTrack.energy !== undefined && cand.energy !== undefined) {
            const diff = Math.abs(seedTrack.energy - cand.energy);
            if (diff < 0.3) score += 20;
          }
          if (seedTrack.bpm && cand.bpm) {
            const bpmDiff = Math.abs(seedTrack.bpm - cand.bpm);
            if (bpmDiff < 20) score += 15;
          }
          return { track: cand, score };
        });

        scored.sort((a, b) => b.score - a.score);
        const bestMatches = scored.filter((s) => s.score > 0).slice(0, 4).map((s) => s.track);
        const fallbackMatches = bestMatches.length > 0 ? bestMatches : candidateTracks.slice(0, 3);

        if (fallbackMatches.length > 0) {
          const newQueue = [...queue, ...fallbackMatches];
          updateState({ queue: newQueue });
          audioStorage.saveQueueState({
            queue: newQueue,
            currentTrackId: fallbackMatches[0].id,
            currentTime: 0,
          }).catch(silentCatch);

          notify.info('Endless Radio Mode', `Added ${fallbackMatches.length} similar tracks based on "${seedTrack.title}"`);
          playerStoreActions.playTrack(fallbackMatches[0]);
          return;
        }
      }

      if (repeatMode === 'off' && autoTriggered) {
        updateState({ isPlaying: false });
        return;
      }
      nextIndex = 0;
    }

    const nextTrackItem = queue[nextIndex];
    if (nextTrackItem) {
      playerStoreActions.playTrack(nextTrackItem);
    }
  },

  prevTrack() {
    const { queue, currentTrack, currentTime } = globalState;
    if (!currentTrack || queue.length === 0) return;

    if (currentTime > 3) {
      playerStoreActions.seekTo(0);
      return;
    }

    const currentIndex = queue.findIndex((t) => t.id === currentTrack.id);
    const prevIndex = (currentIndex - 1 + queue.length) % queue.length;
    const prevTrackItem = queue[prevIndex];
    if (prevTrackItem) {
      playerStoreActions.playTrack(prevTrackItem);
    }
  },

  setVolume(vol: number) {
    const audioEl = getGlobalAudioElement();
    const clamped = Math.max(0, Math.min(1, vol));
    if (audioEl) {
      audioEl.volume = clamped;
    }
    youtubePlayer.setVolume(clamped);
    audioEngine.setMasterVolume(clamped);
    updateState({ volume: clamped, isMuted: clamped === 0 });
  },

  toggleMute() {
    const audioEl = getGlobalAudioElement();
    const nextMuted = !globalState.isMuted;
    if (audioEl) {
      audioEl.volume = nextMuted ? 0 : globalState.volume;
    }
    if (nextMuted) {
      youtubePlayer.mute();
    } else {
      youtubePlayer.unMute();
      youtubePlayer.setVolume(globalState.volume);
    }
    audioEngine.setMasterVolume(nextMuted ? 0 : globalState.volume);
    updateState({ isMuted: nextMuted });
  },

  toggleShuffle() {
    updateState((prev) => {
      const nextShuffle = !prev.shuffle;
      if (nextShuffle && prev.currentTrack) {
        const currentIdx = prev.queue.findIndex((t) => t.id === prev.currentTrack!.id);
        const played = prev.queue.slice(0, currentIdx >= 0 ? currentIdx + 1 : 0);
        const remaining = prev.queue.slice(currentIdx >= 0 ? currentIdx + 1 : 0);
        // Fisher-Yates shuffle on remaining queue tail
        for (let i = remaining.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
        }
        const shuffledQueue = [...played, ...remaining];
        audioStorage.saveQueueState({
          queue: shuffledQueue,
          currentTrackId: prev.currentTrack.id,
          currentTime: prev.currentTime,
        }).catch(silentCatch);
        return { shuffle: true, queue: shuffledQueue };
      }
      return { shuffle: nextShuffle };
    });
  },

  cycleRepeatMode() {
    const modes: Array<'off' | 'all' | 'one'> = ['off', 'all', 'one'];
    const curIdx = modes.indexOf(globalState.repeatMode);
    const next = modes[(curIdx + 1) % modes.length];
    updateState({ repeatMode: next });
  },

  // --- Equalizer & FX ---
  setEqualizerPreset(presetId: string) {
    const preset = DEFAULT_EQ_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    audioEngine.setEqGains(preset.gains);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      equalizerPreset: presetId,
      equalizerGains: [...preset.gains],
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  setEqualizerBandGain(bandIdx: number, gainDb: number) {
    const newGains = [...globalState.audioSettings.equalizerGains];
    newGains[bandIdx] = gainDb;
    audioEngine.setEqGains(newGains);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      equalizerPreset: 'custom',
      equalizerGains: newGains,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  toggleEqualizer(enabled: boolean) {
    audioEngine.setEqEnabled(enabled);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      equalizerEnabled: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  toggleVolumeNormalization(enabled: boolean) {
    audioEngine.setVolumeNormalization(enabled, globalState.audioSettings.targetLUFS);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      volumeNormalization: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  toggleKaraoke(enabled: boolean) {
    audioEngine.setKaraokeEnabled(enabled);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      karaokeVocalSuppressor: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  setAudioSettings(partial: Partial<AudioEngineSettings>) {
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      ...partial,
    };
    if (partial.volumeNormalization !== undefined || partial.targetLUFS !== undefined) {
      audioEngine.setVolumeNormalization(nextSettings.volumeNormalization, nextSettings.targetLUFS);
    }
    if (partial.karaokeVocalSuppressor !== undefined) {
      audioEngine.setKaraokeEnabled(nextSettings.karaokeVocalSuppressor);
    }
    if (partial.equalizerEnabled !== undefined) {
      audioEngine.setEqEnabled(nextSettings.equalizerEnabled);
    }
    if (partial.equalizerGains) {
      audioEngine.setEqGains(nextSettings.equalizerGains);
    }
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  setVisualizerMode(mode: 'bars' | 'wave' | 'circle' | 'spectrum') {
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      visualizerMode: mode,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  setPlaybackSpeed(speed: number) {
    const audioEl = getGlobalAudioElement();
    if (audioEl) {
      audioEl.playbackRate = speed;
    }
    youtubePlayer.setPlaybackRate(speed);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      playbackSpeed: speed,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  setCustomization(partial: Partial<CustomizationSettings>) {
    const nextCustomization: CustomizationSettings = {
      ...globalState.customization,
      ...partial,
    };
    updateState({ customization: nextCustomization });
    audioStorage.saveCustomizationSettings(nextCustomization).catch(silentCatch);

    // Apply data-theme and data-color-mode immediately to DOM
    if (typeof document !== 'undefined') {
      if (nextCustomization.theme) {
        document.documentElement.setAttribute('data-theme', nextCustomization.theme);
      }
      if (nextCustomization.colorMode) {
        document.documentElement.setAttribute('data-color-mode', nextCustomization.colorMode);
        if (nextCustomization.colorMode === 'light') {
          document.documentElement.classList.remove('dark');
          document.documentElement.classList.add('light');
        } else {
          document.documentElement.classList.remove('light');
          document.documentElement.classList.add('dark');
        }
      }
    }
  },

  // --- Queue Management ---
  playNext(track: Track) {
    triggerHaptic(25);
    const { queue, currentTrack } = globalState;
    // Remove if already in queue to avoid duplicates
    const filteredQueue = queue.filter((t) => t.id !== track.id);
    const currentIndex = currentTrack ? filteredQueue.findIndex((t) => t.id === currentTrack.id) : -1;
    let nextQueue: Track[];
    if (currentIndex >= 0) {
      nextQueue = [
        ...filteredQueue.slice(0, currentIndex + 1),
        track,
        ...filteredQueue.slice(currentIndex + 1),
      ];
    } else {
      nextQueue = [track, ...filteredQueue];
    }
    updateState({ queue: nextQueue });
    audioStorage.saveQueueState({
      queue: nextQueue,
      currentTrackId: globalState.currentTrack?.id || null,
      currentTime: globalState.currentTime,
    }).catch(silentCatch);
  },

  removeFromQueue(trackId: string) {
    triggerHaptic(20);
    updateState((prev) => {
      const nextQueue = prev.queue.filter((t) => t.id !== trackId);
      audioStorage.saveQueueState({
        queue: nextQueue,
        currentTrackId: prev.currentTrack?.id || null,
        currentTime: prev.currentTime,
      }).catch(silentCatch);
      return { queue: nextQueue };
    });
  },

  reorderQueue(newQueue: Track[]) {
    triggerHaptic(30);
    updateState({ queue: newQueue });
    audioStorage.saveQueueState({
      queue: newQueue,
      currentTrackId: globalState.currentTrack?.id || null,
      currentTime: globalState.currentTime,
    }).catch(silentCatch);
  },

  clearQueue() {
    triggerHaptic(35);
    const nextQueue = globalState.currentTrack ? [globalState.currentTrack] : [];
    updateState({ queue: nextQueue });
    audioStorage.saveQueueState({
      queue: nextQueue,
      currentTrackId: globalState.currentTrack?.id || null,
      currentTime: globalState.currentTime,
    }).catch(silentCatch);
  },

  addToQueue(track: Track | Track[]) {
    triggerHaptic(25);
    updateState((prev) => {
      const tracksToAdd = Array.isArray(track) ? track : [track];
      const existingIds = new Set(prev.queue.map((t) => t.id));
      const newTracks = tracksToAdd.filter((t) => !existingIds.has(t.id));
      if (newTracks.length === 0) return {};
      const nextQueue = [...prev.queue, ...newTracks];
      audioStorage.saveQueueState({
        queue: nextQueue,
        currentTrackId: prev.currentTrack?.id || null,
        currentTime: prev.currentTime,
      }).catch(silentCatch);
      return { queue: nextQueue };
    });
  },

  // --- Playback Error Recovery ---
  clearPlaybackError() {
    updateState({ playbackError: null });
  },

  retryPlayback() {
    const track = globalState.currentTrack;
    if (track) {
      updateState({ playbackError: null });
      playerStoreActions.playTrack(track);
    }
  },

  // --- Track & Drive Deletion ---
  async deleteTrack(trackId: string) {
    // 1. Filter out from tracks, queue, history, cached IDs
    const nextTracks = globalState.tracks.filter((t) => t.id !== trackId);
    const nextQueue = globalState.queue.filter((t) => t.id !== trackId);
    const nextHistory = globalState.history.filter((t) => t.id !== trackId);
    const nextCached = globalState.cachedOfflineTrackIds.filter((id) => id !== trackId);

    // 2. Cascade cleanup across ALL Playlists (custom, smart, AI-generated)
    const nextPlaylists = globalState.playlists.map((pl) => {
      const filteredTrackIds = pl.trackIds.filter((id) => id !== trackId);
      if (filteredTrackIds.length !== pl.trackIds.length) {
        return {
          ...pl,
          trackIds: filteredTrackIds,
          updatedAt: new Date().toISOString(),
        };
      }
      return pl;
    });

    await audioStorage.savePlaylists(nextPlaylists);

    // 3. Queue Cleanup & Active Playback handling
    let nextCurrentTrack = globalState.currentTrack;
    let shouldAutoPlayNext = false;

    if (globalState.currentTrack?.id === trackId) {
      const wasPlaying = globalState.isPlaying;
      if (nextQueue.length > 0) {
        nextCurrentTrack = nextQueue[0];
        shouldAutoPlayNext = wasPlaying;
      } else {
        nextCurrentTrack = null;
        if (globalAudioElement) {
          globalAudioElement.pause();
        }
        updateState({ isPlaying: false, currentTime: 0 });
      }
    }

    updateState({
      tracks: nextTracks,
      queue: nextQueue,
      history: nextHistory,
      playlists: nextPlaylists,
      currentTrack: nextCurrentTrack,
      cachedOfflineTrackIds: nextCached,
    });

    // Delete from IndexedDB storage
    await audioStorage.deleteTrack(trackId);

    // Persist active queue state
    await audioStorage.saveQueueState({
      queue: nextQueue,
      currentTrackId: nextCurrentTrack?.id || null,
      currentTime: 0,
    }).catch(silentCatch);

    // Auto-play next track if active playing track was deleted
    if (shouldAutoPlayNext && nextCurrentTrack) {
      playerStoreActions.playTrack(nextCurrentTrack);
    }
  },

  async deleteSongFromLibrary(trackId: string) {
    return playerStoreActions.deleteTrack(trackId);
  },

  async deleteBatchTracks(trackIds: string[]) {
    if (!trackIds || trackIds.length === 0) return;
    const idSet = new Set(trackIds);

    // 1. Filter out from tracks, queue, history, cached IDs, selectedTaggingTrackIds
    const nextTracks = globalState.tracks.filter((t) => !idSet.has(t.id));
    const nextQueue = globalState.queue.filter((t) => !idSet.has(t.id));
    const nextHistory = globalState.history.filter((t) => !idSet.has(t.id));
    const nextCached = globalState.cachedOfflineTrackIds.filter((id) => !idSet.has(id));
    const nextSelected = globalState.selectedTaggingTrackIds.filter((id) => !idSet.has(id));

    // 2. Cascade cleanup across ALL Playlists
    const nextPlaylists = globalState.playlists.map((pl) => {
      const filteredTrackIds = pl.trackIds.filter((id) => !idSet.has(id));
      if (filteredTrackIds.length !== pl.trackIds.length) {
        return {
          ...pl,
          trackIds: filteredTrackIds,
          updatedAt: new Date().toISOString(),
        };
      }
      return pl;
    });

    await audioStorage.savePlaylists(nextPlaylists);

    // 3. Queue Cleanup & Active Playback handling
    let nextCurrentTrack = globalState.currentTrack;
    let shouldAutoPlayNext = false;

    if (globalState.currentTrack && idSet.has(globalState.currentTrack.id)) {
      const wasPlaying = globalState.isPlaying;
      if (nextQueue.length > 0) {
        nextCurrentTrack = nextQueue[0];
        shouldAutoPlayNext = wasPlaying;
      } else {
        nextCurrentTrack = null;
        if (globalAudioElement) {
          globalAudioElement.pause();
        }
        updateState({ isPlaying: false, currentTime: 0 });
      }
    }

    updateState({
      tracks: nextTracks,
      queue: nextQueue,
      history: nextHistory,
      playlists: nextPlaylists,
      currentTrack: nextCurrentTrack,
      cachedOfflineTrackIds: nextCached,
      selectedTaggingTrackIds: nextSelected,
    });

    // Delete from IndexedDB storage
    await audioStorage.deleteBatchTracks(trackIds);

    // Persist active queue state
    await audioStorage.saveQueueState({
      queue: nextQueue,
      currentTrackId: nextCurrentTrack?.id || null,
      currentTime: 0,
      activeTab: globalState.activeTab,
      savedAt: new Date().toISOString(),
    }).catch(silentCatch);

    // Auto-play next track if active playing track was deleted
    if (shouldAutoPlayNext && nextCurrentTrack) {
      playerStoreActions.playTrack(nextCurrentTrack);
    }
  },

  async deleteRemoteDrive(driveId: string) {
    const nextDrives = globalState.remoteDrives.filter((d) => d.id !== driveId);
    updateState({ remoteDrives: nextDrives });
    await audioStorage.deleteRemoteDrive(driveId);
  },

  setSleepTimer(durationSecs: number | null) {
    if (sleepTimerTimeoutId) {
      clearTimeout(sleepTimerTimeoutId);
      sleepTimerTimeoutId = null;
    }

    if (durationSecs === null) {
      updateState((prev) => ({
        audioSettings: {
          ...prev.audioSettings,
          sleepTimerDuration: null,
          sleepTimerEndAt: null,
        },
      }));
      return;
    }

    if (durationSecs === -1) {
      // 'End of track' mode
      updateState((prev) => ({
        audioSettings: {
          ...prev.audioSettings,
          sleepTimerDuration: -1,
          sleepTimerEndAt: null,
        },
      }));
      return;
    }

    const endAt = Date.now() + durationSecs * 1000;
    updateState((prev) => ({
      audioSettings: {
        ...prev.audioSettings,
        sleepTimerDuration: durationSecs,
        sleepTimerEndAt: endAt,
      },
    }));

    sleepTimerTimeoutId = setTimeout(() => {
      const audioEl = getGlobalAudioElement();
      if (audioEl) {
        // Smooth fade out
        let currentVol = globalState.volume;
        const fadeInterval = setInterval(() => {
          currentVol = Math.max(0, currentVol - 0.1);
          audioEl.volume = currentVol;
          if (currentVol <= 0.05) {
            clearInterval(fadeInterval);
            audioEl.pause();
            audioEl.volume = globalState.volume; // Restore original volume level
            updateState((prev) => ({
              isPlaying: false,
              audioSettings: {
                ...prev.audioSettings,
                sleepTimerDuration: null,
                sleepTimerEndAt: null,
              },
            }));
          }
        }, 80);
      }
    }, durationSecs * 1000);
  },

  // --- Left Off Session Actions ---
  async resumeLastLeftOff() {
    const session = globalState.lastLeftOffSession;
    if (!session || !session.track) return;

    if (session.activeTab && session.activeTab !== globalState.activeTab) {
      playerStoreActions.setActiveTab(session.activeTab);
    }

    await playerStoreActions.playTrack(session.track, globalState.queue, session.currentTime);

    updateState((prev) => ({
      lastLeftOffSession: prev.lastLeftOffSession ? { ...prev.lastLeftOffSession, dismissed: true } : null,
    }));

    notify.success(
      'Resumed Playback',
      `Continuing "${session.track.title}" from ${Math.floor(session.currentTime / 60)}:${Math.floor(session.currentTime % 60).toString().padStart(2, '0')}`
    );
  },

  dismissLastLeftOffBanner() {
    updateState((prev) => ({
      lastLeftOffSession: prev.lastLeftOffSession ? { ...prev.lastLeftOffSession, dismissed: true } : null,
    }));
  },

  // --- Key Failover Management ---
  async setApiKeyConfig(config: ApiKeyConfig) {
    await audioStorage.saveApiKeyConfig(config);
    updateState({ apiKeyConfig: config });
  },

  async clearPrimaryKey() {
    const nextConfig: ApiKeyConfig = {
      ...globalState.apiKeyConfig,
      primaryKey: '',
      primaryKeyStatus: 'untested',
      exportedAt: new Date().toISOString(),
    };
    await playerStoreActions.setApiKeyConfig(nextConfig);
    notify.info('Primary API Key Removed', 'Reverted to internal server Gemini engine');
  },

  async setAsDefaultApiKey(keyId: string) {
    const currentConfig = globalState.apiKeyConfig;
    const targetKey = currentConfig.fallbackKeys.find((k) => k.id === keyId);
    if (!targetKey) return;

    const oldPrimary = currentConfig.primaryKey;
    const oldPrimaryStatus = currentConfig.primaryKeyStatus;

    const newPrimary = targetKey.key;
    const newPrimaryStatus = targetKey.status || 'untested';

    let newFallbackKeys = currentConfig.fallbackKeys.filter((k) => k.id !== keyId);

    if (oldPrimary && oldPrimary.trim() && oldPrimary !== newPrimary) {
      newFallbackKeys = [
        {
          id: `fb-key-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          label: 'Previous Primary Key',
          key: oldPrimary,
          status: oldPrimaryStatus || 'untested',
        },
        ...newFallbackKeys,
      ];
    }

    const nextConfig: ApiKeyConfig = {
      primaryKey: newPrimary,
      primaryKeyStatus: newPrimaryStatus as any,
      fallbackKeys: newFallbackKeys,
      exportedAt: new Date().toISOString(),
    };

    await playerStoreActions.setApiKeyConfig(nextConfig);
    notify.success('Default API Key Changed', `"${targetKey.label}" is now set as primary Gemini key`);
  },

  async clearAllApiKeys() {
    const nextConfig: ApiKeyConfig = {
      primaryKey: '',
      primaryKeyStatus: 'untested',
      fallbackKeys: [],
      exportedAt: new Date().toISOString(),
    };
    await playerStoreActions.setApiKeyConfig(nextConfig);
    notify.info('API Keys Cleared', 'All API keys removed from vault');
  },

  async addFallbackKey(label: string, key: string) {
    const newFb = {
      id: `fb-key-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label: label.trim() || 'Fallback Key',
      key: key.trim(),
      status: 'untested' as const,
    };
    const nextConfig: ApiKeyConfig = {
      ...globalState.apiKeyConfig,
      fallbackKeys: [...globalState.apiKeyConfig.fallbackKeys, newFb],
      exportedAt: new Date().toISOString(),
    };
    await playerStoreActions.setApiKeyConfig(nextConfig);
  },

  async removeFallbackKey(id: string) {
    const nextConfig: ApiKeyConfig = {
      ...globalState.apiKeyConfig,
      fallbackKeys: globalState.apiKeyConfig.fallbackKeys.filter((k) => k.id !== id),
      exportedAt: new Date().toISOString(),
    };
    await playerStoreActions.setApiKeyConfig(nextConfig);
  },

  async reorderFallbackKeys(newKeys: ApiKeyConfig['fallbackKeys']) {
    const nextConfig: ApiKeyConfig = {
      ...globalState.apiKeyConfig,
      fallbackKeys: newKeys,
      exportedAt: new Date().toISOString(),
    };
    await playerStoreActions.setApiKeyConfig(nextConfig);
  },

  async testKey(keyStr: string, keyId?: string) {
    try {
      const data = await safeFetchJson('/api/ai/test-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: keyStr }),
      });

      if (keyId) {
        const nextFallback = globalState.apiKeyConfig.fallbackKeys.map((k) =>
          k.id === keyId ? { ...k, status: (data.status || (data.success ? 'working' : 'invalid')) as any, lastTestedAt: new Date().toISOString(), errorDetails: data.error } : k
        );
        await playerStoreActions.setApiKeyConfig({ ...globalState.apiKeyConfig, fallbackKeys: nextFallback });
      }

      return data;
    } catch (err: any) {
      return { success: false, status: 'error', error: err.message };
    }
  },

  async testAllKeys() {
    const config = globalState.apiKeyConfig;
    const allKeysToTest: Array<{ id?: string; key: string; isPrimary: boolean; label: string }> = [];

    if (config.primaryKey && config.primaryKey.trim()) {
      allKeysToTest.push({
        key: config.primaryKey.trim(),
        isPrimary: true,
        label: 'Primary Key',
      });
    }

    for (const fb of config.fallbackKeys) {
      if (fb.key && fb.key.trim()) {
        allKeysToTest.push({
          id: fb.id,
          key: fb.key.trim(),
          isPrimary: false,
          label: fb.label || 'User API Key',
        });
      }
    }

    if (allKeysToTest.length === 0) {
      notify.info('No keys configured', 'Add an API key in the manager first');
      return;
    }

    notify.info('Verifying Keys', `Testing ${allKeysToTest.length} API key(s)...`);

    let primaryStatus = config.primaryKeyStatus;
    const updatedFallbacks = [...config.fallbackKeys];

    for (const item of allKeysToTest) {
      const res = await playerStoreActions.testKey(item.key, item.id);
      if (item.isPrimary) {
        primaryStatus = (res.status || (res.success ? 'working' : 'invalid')) as any;
      } else if (item.id) {
        const idx = updatedFallbacks.findIndex((k) => k.id === item.id);
        if (idx !== -1) {
          updatedFallbacks[idx] = {
            ...updatedFallbacks[idx],
            status: (res.status || (res.success ? 'working' : 'invalid')) as any,
            lastTestedAt: new Date().toISOString(),
            errorDetails: res.error,
          };
        }
      }
    }

    const nextConfig: ApiKeyConfig = {
      ...config,
      primaryKeyStatus: primaryStatus,
      fallbackKeys: updatedFallbacks,
      exportedAt: new Date().toISOString(),
    };

    await playerStoreActions.setApiKeyConfig(nextConfig);
    notify.success('Verification Complete', `All ${allKeysToTest.length} key(s) verified`);
  },

  // --- Offline Caching & PWA ---
  async cacheTrackOffline(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    try {
      updateState({ isAiProcessing: true, aiStatusMessage: `Caching "${track.title}" to offline vault...` });

      // 1. Check if already stored in IndexedDB local vault.
      // Must check `verified`, not just presence — an unverified/legacy entry could
      // be the wrong track's audio (see the candidate-fallback note below). Treating
      // it as "already cached, done" without re-validating would make this early-return
      // permanently skip re-extraction for a track that was never actually cached correctly.
      const existingEntry = await audioStorage.getCachedTrackAudioEntry(trackId);
      if (existingEntry && existingEntry.verified && existingEntry.blob.size > 500 && !existingEntry.blob.type.includes('html') && !existingEntry.blob.type.includes('json')) {
        const updatedTrack = { ...track, isOfflineCached: true };
        await audioStorage.updateTrack(updatedTrack);
        const cachedIds = await audioStorage.getCachedTrackIds();
        updateState((prev) => ({
          tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
          cachedOfflineTrackIds: cachedIds,
          isAiProcessing: false,
          aiStatusMessage: '',
        }));
        notify.success('Offline Ready', `"${track.title}" is safely stored in local vault`);
        return;
      }

      // 2. Try fetching from potential stream candidate URLs.
      // IMPORTANT: a YouTube track has exactly one legitimate audio source — its own
      // extraction endpoint. It must NEVER fall through to `/api/stream?trackId=...`,
      // which is the unrelated demo-catalog endpoint and will happily return a
      // different (or procedurally-generated) track's audio that just happens to be
      // large enough to pass the size check. That silent substitution is what corrupts
      // playback, duration, and downloads for the affected track — permanently, since
      // the wrong blob then gets cached as if it were correct.
      let blob: Blob | null = null;
      let matchedSourceUrl: string | null = null;
      const candidates: string[] = [];

      const ytId = track.youtubeId || (track.source === 'youtube' || track.id.startsWith('yt_') ? track.id.replace('yt_', '') : '');
      const isYoutubeTrack = Boolean(ytId);

      if (isYoutubeTrack) {
        candidates.push(`/api/youtube/stream?v=${ytId}`);
      } else {
        if (track.url && !track.url.startsWith('blob:')) {
          candidates.push(track.url);
        }
        candidates.push(`/api/stream?trackId=${trackId}`);
      }

      for (const candidateUrl of candidates) {
        try {
          const res = await fetch(candidateUrl, { signal: AbortSignal.timeout(30000) });
          if (res.ok) {
            const candidateBlob = await res.blob();
            if (
              candidateBlob &&
              candidateBlob.size > 20000 &&
              !candidateBlob.type.includes('html') &&
              !candidateBlob.type.includes('json')
            ) {
              blob = candidateBlob;
              matchedSourceUrl = candidateUrl;
              break;
            }
          }
        } catch {
          // try next stream candidate
        }
      }

      if (!blob || blob.size < 20000) {
        throw new Error(
          isYoutubeTrack
            ? 'Could not extract audio from YouTube for this track.'
            : 'Unable to extract full audio stream for offline caching.'
        );
      }

      await audioStorage.cacheTrackAudio(trackId, blob, matchedSourceUrl || undefined, true);

      const updatedTrack = { ...track, isOfflineCached: true };
      await audioStorage.updateTrack(updatedTrack);

      const cachedIds = await audioStorage.getCachedTrackIds();
      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
        cachedOfflineTrackIds: cachedIds,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
      notify.success('Offline Ready', `"${track.title}" stored forever on your device`);
    } catch (err: any) {
      console.error('Offline caching failed:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Offline Cache Notice', `Could not extract audio for "${track.title}"`);
    }
  },

  async removeTrackOffline(trackId: string) {
    await audioStorage.removeCachedTrackAudio(trackId);
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (track) {
      const updatedTrack = { ...track, isOfflineCached: false };
      await audioStorage.updateTrack(updatedTrack);
      const cachedIds = await audioStorage.getCachedTrackIds();
      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
        cachedOfflineTrackIds: cachedIds,
      }));
    }
  },

  async toggleTrackOffline(track: Track) {
    if (globalState.cachedOfflineTrackIds.includes(track.id)) {
      await playerStoreActions.removeTrackOffline(track.id);
    } else {
      await playerStoreActions.cacheTrackOffline(track.id);
    }
  },

  // --- AI Operations ---
  async identifyTrackWithAI(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Checking local acoustic cache & fingerprinting "${track.title}"...` });

    try {
      // 1. Pillar 5 Check: Instant IndexedDB Fingerprint Cache Lookup
      if (track.fingerprint) {
        const cached = await audioStorage.findCachedIdentification(track.fingerprint, track.duration || 180);
        if (cached) {
          notify.success('Instant Cache Hit (0ms)', `Restored canonical tags for "${cached.title}" from local vault`);
          const updatedTrack: Track = {
            ...track,
            title: cached.title || track.title,
            artist: cached.artist || track.artist,
            album: cached.album || track.album,
            year: cached.year || track.year,
            genre: cached.genre || track.genre,
            bpm: cached.bpm || track.bpm,
            energy: cached.energy || track.energy,
            musicalKey: cached.musicalKey || track.musicalKey,
            lrcLyrics: cached.lrcLyrics || track.lrcLyrics,
            parsedLyrics: cached.lrcLyrics ? parseLrcLyrics(cached.lrcLyrics) : track.parsedLyrics,
            coverArt: cached.coverArtUrl || track.coverArt,
            aiConfidence: cached.confidence || 98,
            aiIdentified: true,
            tagsDirty: true,
          };

          await audioStorage.updateTrack(updatedTrack);
          updateState((prev) => ({
            tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
            currentTrack: prev.currentTrack?.id === trackId ? updatedTrack : prev.currentTrack,
            isAiProcessing: false,
            aiStatusMessage: '',
          }));
          return updatedTrack;
        }
      }

      // 2. Pillars 1, 2, 3: Extract acoustic profile with 80Hz/10kHz DSP filters, HPSS separation, and Chromaprint
      updateState({ aiStatusMessage: `Extracting HPSS harmonic vocal stems & Chromaprint fingerprint for "${track.title}"...` });

      let acousticProfile: {
        snippets: Array<{ label: string; timestampSec: number; base64Audio: string; energyRms: number }>;
        vocalOnsetEstimateSec: number;
        detectedBpm: number;
        durationSec: number;
        fingerprint?: string;
        fingerprintHash?: string;
        acoustIdMatch?: { matched: boolean; title?: string; artist?: string; album?: string; score?: number };
        hpssMetrics?: { hprRatio: number; transientDensity: number };
      } = {
        snippets: [],
        vocalOnsetEstimateSec: 3.5,
        detectedBpm: 120,
        durationSec: track.duration || 180,
      };

      try {
        acousticProfile = await audioEngine.extractMultiPointAcousticProfile(track.url, 4);
      } catch (e) {
        console.warn('Acoustic profile extraction failed:', e);
      }

      // Re-check cache if a new fingerprint was just computed
      if (acousticProfile.fingerprint) {
        const cached = await audioStorage.findCachedIdentification(
          acousticProfile.fingerprint,
          track.duration || acousticProfile.durationSec
        );
        if (cached) {
          notify.success('Instant Fingerprint Cache Hit (0ms)', `Restored canonical tags for "${cached.title}" from local vault`);
          const updatedTrack: Track = {
            ...track,
            title: cached.title || track.title,
            artist: cached.artist || track.artist,
            album: cached.album || track.album,
            year: cached.year || track.year,
            genre: cached.genre || track.genre,
            bpm: cached.bpm || track.bpm,
            energy: cached.energy || track.energy,
            musicalKey: cached.musicalKey || track.musicalKey,
            lrcLyrics: cached.lrcLyrics || track.lrcLyrics,
            parsedLyrics: cached.lrcLyrics ? parseLrcLyrics(cached.lrcLyrics) : track.parsedLyrics,
            coverArt: cached.coverArtUrl || track.coverArt,
            aiConfidence: cached.confidence || 98,
            aiIdentified: true,
            tagsDirty: true,
            fingerprint: acousticProfile.fingerprint,
          };

          await audioStorage.updateTrack(updatedTrack);
          updateState((prev) => ({
            tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
            currentTrack: prev.currentTrack?.id === trackId ? updatedTrack : prev.currentTrack,
            isAiProcessing: false,
            aiStatusMessage: '',
          }));
          return updatedTrack;
        }
      }

      // 3. Pillar 4: Two-Step Hybrid AI Pipeline (Embedding/Gemini Extraction + MusicBrainz/Apple Verification)
      updateState({
        aiStatusMessage: acousticProfile.acoustIdMatch?.matched
          ? `AcoustID match found! Verifying canonical release details for "${acousticProfile.acoustIdMatch.title}"...`
          : `Analyzing harmonic vocals with Gemini AI & cross-referencing discography...`,
      });

      const json = await safeFetchJson('/api/ai/identify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          multiPointSnippets: acousticProfile.snippets,
          vocalOnsetSec: acousticProfile.vocalOnsetEstimateSec,
          detectedBpm: acousticProfile.detectedBpm,
          fingerprint: acousticProfile.fingerprint,
          fingerprintHash: acousticProfile.fingerprintHash,
          acoustIdMatch: acousticProfile.acoustIdMatch,
          hpssMetrics: acousticProfile.hpssMetrics,
          fileName: track.remotePath || track.title,
          rawTitle: track.title,
          rawArtist: track.artist,
          duration: track.duration || acousticProfile.durationSec,
          keyConfig: globalState.apiKeyConfig,
        }),
      });

      if (!json.success) throw new Error(json.error || 'Identification failed');

      const data = json.data;
      const pipelineMetrics = json.pipelineMetrics;

      const updatedTrack: Track = {
        ...track,
        title: data.title || track.title,
        artist: data.artist || track.artist,
        album: data.album || track.album,
        year: data.year || track.year,
        genre: data.genre || track.genre,
        bpm: data.bpm || acousticProfile.detectedBpm || track.bpm,
        energy: data.energy || track.energy,
        mood: data.mood || track.mood,
        musicalKey: data.musicalKey || track.musicalKey,
        lrcLyrics: data.lrcLyrics || track.lrcLyrics,
        parsedLyrics: data.lrcLyrics ? parseLrcLyrics(data.lrcLyrics) : track.parsedLyrics,
        coverArt: data.coverArtUrl || track.coverArt,
        fingerprint: acousticProfile.fingerprint || track.fingerprint,
        aiConfidence: data.confidence || 90,
        aiIdentified: true,
        tagsDirty: true,
      };

      await audioStorage.updateTrack(updatedTrack);

      // Save to IndexedDB cache (Pillar 5)
      if (acousticProfile.fingerprint) {
        await audioStorage.cacheSongIdentification({
          fingerprintHash: acousticProfile.fingerprintHash || acousticProfile.fingerprint.slice(0, 32),
          fingerprint: acousticProfile.fingerprint,
          durationSec: track.duration || acousticProfile.durationSec,
          title: updatedTrack.title,
          artist: updatedTrack.artist,
          album: updatedTrack.album,
          year: updatedTrack.year,
          genre: updatedTrack.genre,
          bpm: updatedTrack.bpm,
          energy: updatedTrack.energy,
          musicalKey: updatedTrack.musicalKey,
          lrcLyrics: updatedTrack.lrcLyrics,
          coverArtUrl: updatedTrack.coverArt,
          verifiedSource: pipelineMetrics?.verifiedBy || 'Two-Step Hybrid AI Pipeline',
          confidence: updatedTrack.aiConfidence || 92,
          timestamp: Date.now(),
          hpssMetrics: acousticProfile.hpssMetrics,
        });
      }

      // Record failover logs
      if (json.failoverLogs) {
        for (const log of json.failoverLogs) {
          await audioStorage.addFailoverLog(log);
        }
      }

      const newLogs = await audioStorage.getFailoverLogs();

      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? updatedTrack : prev.currentTrack,
        failoverLogs: newLogs.slice(0, 50),
        isAiProcessing: false,
        aiStatusMessage: '',
      }));

      notify.success(
        'Track Identified & Verified',
        `"${updatedTrack.title}" by ${updatedTrack.artist} (${pipelineMetrics?.verifiedBy || 'Verified'})`
      );

      return updatedTrack;
    } catch (err: any) {
      console.error('AI identify failed:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  async runAiFingerprint(track: Track) {
    return playerStoreActions.identifyTrackWithAI(track.id);
  },

  async enrichBatchTracksWithAI(trackIds: string[]) {
    const tracksToEnrich = globalState.tracks.filter((t) => trackIds.includes(t.id));
    if (tracksToEnrich.length === 0) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Enriching ${tracksToEnrich.length} tracks with Google-Grounded AI metadata...` });

    try {
      const json = await safeFetchJson('/api/ai/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tracks: tracksToEnrich.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            genre: t.genre,
          })),
          keyConfig: globalState.apiKeyConfig,
        }),
      });

      if (!json.success) throw new Error(json.error || 'Enrichment failed');

      const enrichedMap = new Map<string, any>();
      for (const item of json.enrichedTracks) {
        enrichedMap.set(item.id, item);
      }

      const nextTracks = globalState.tracks.map((t) => {
        if (enrichedMap.has(t.id)) {
          const enrich = enrichedMap.get(t.id);
          return {
            ...t,
            title: enrich.title || t.title,
            artist: enrich.artist || t.artist,
            album: enrich.album || t.album,
            year: enrich.year || t.year,
            genre: enrich.genre || t.genre,
            bpm: enrich.bpm || t.bpm,
            energy: enrich.energy || t.energy,
            mood: enrich.mood || t.mood,
            musicalKey: enrich.musicalKey || t.musicalKey,
            lrcLyrics: enrich.lrcLyrics || t.lrcLyrics,
            parsedLyrics: enrich.lrcLyrics ? parseLrcLyrics(enrich.lrcLyrics) : t.parsedLyrics,
            tagsDirty: true,
          };
        }
        return t;
      });

      await audioStorage.saveTracks(nextTracks);

      if (json.failoverLogs) {
        for (const log of json.failoverLogs) {
          await audioStorage.addFailoverLog(log);
        }
      }
      const newLogs = await audioStorage.getFailoverLogs();

      updateState((prev) => ({
        tracks: nextTracks,
        currentTrack: prev.currentTrack ? nextTracks.find((t) => t.id === prev.currentTrack!.id) || prev.currentTrack : null,
        failoverLogs: newLogs.slice(0, 50),
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
    } catch (err: any) {
      console.error('Batch enrich error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  async fetchSyncedLyricsWithAI(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Analyzing onset & searching official lyrics for "${track.title}"...` });

    try {
      // Analyze onset timing for tighter timestamp synchronicity
      let vocalOnsetSec = 3.5;
      let detectedBpm = track.bpm || 120;
      try {
        const acoustic = await audioEngine.extractMultiPointAcousticProfile(track.url, 2);
        vocalOnsetSec = acoustic.vocalOnsetEstimateSec;
        if (acoustic.detectedBpm) detectedBpm = acoustic.detectedBpm;
      } catch (e) {
        console.warn('Onset analysis for lyrics fallback:', e);
      }

      const json = await safeFetchJson('/api/ai/lyrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: track.title,
          artist: track.artist,
          album: track.album,
          duration: track.duration,
          vocalOnsetSec,
          detectedBpm,
          keyConfig: globalState.apiKeyConfig,
        }),
      });

      if (!json.success) throw new Error(json.error || 'Lyrics sync failed');

      const lrc = json.data.lrcLyrics;
      const parsed = parseLrcLyrics(lrc);

      const updatedTrack: Track = {
        ...track,
        lrcLyrics: lrc,
        parsedLyrics: parsed,
      };

      await audioStorage.updateTrack(updatedTrack);

      if (json.failoverLogs) {
        for (const log of json.failoverLogs) {
          await audioStorage.addFailoverLog(log);
        }
      }

      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? updatedTrack : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
    } catch (err: any) {
      console.error('Fetch lyrics error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  // --- Remote Storage Sync & Tag Write-Back ---
  async syncRemoteDrive(driveId: string) {
    const drive = globalState.remoteDrives.find((d) => d.id === driveId);
    if (!drive) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Scanning ${drive.name}...` });

    try {
      const res = await fetch('/api/remote/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'scan_drive',
          driveConfig: drive,
        }),
      });

      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Drive sync failed');

      const scannedTracks: Track[] = (json.tracks || []).map((t: any) => ({
        ...t,
        url: t.url || INITIAL_TRACKS[Math.floor(Math.random() * INITIAL_TRACKS.length)].url,
        parsedLyrics: parseLrcLyrics(t.lrcLyrics || ''),
      }));

      // Merge scanned tracks
      const existingIds = new Set(globalState.tracks.map((t) => t.id));
      const newTracksToAdd = scannedTracks.filter((t) => !existingIds.has(t.id));
      const combinedTracks = [...globalState.tracks, ...newTracksToAdd];

      await audioStorage.saveTracks(combinedTracks);

      const updatedDrive: RemoteDriveConfig = {
        ...drive,
        isConnected: true,
        lastSyncedAt: json.syncedAt,
        trackCount: (drive.trackCount || 0) + scannedTracks.length,
      };

      await audioStorage.saveRemoteDrives(
        globalState.remoteDrives.map((d) => (d.id === driveId ? updatedDrive : d))
      );

      updateState((prev) => ({
        tracks: combinedTracks,
        remoteDrives: prev.remoteDrives.map((d) => (d.id === driveId ? updatedDrive : d)),
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
    } catch (err: any) {
      console.error('Remote sync error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  async testDriveConnection(driveConfig: Partial<RemoteDriveConfig>) {
    try {
      const res = await fetch('/api/remote/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test_connection',
          driveConfig,
        }),
      });
      return await res.json();
    } catch (err: any) {
      return { success: false, error: err.message || 'Connection test failed' };
    }
  },

  async writeBackTagsToRemote(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    const drive = globalState.remoteDrives.find((d) => d.id === track.sourceDriveId);

    if (!drive) {
      // Local file or demo track: embed ID3v2 tags into stored audio blob & mark clean
      try {
        const cachedEntry = await audioStorage.getCachedTrackAudioEntry(trackId);
        if (cachedEntry && cachedEntry.blob.size > 1000) {
          const buf = await cachedEntry.blob.arrayBuffer();
          const taggedBuf = writeId3v2TagsToAudio(buf, {
            title: track.title,
            artist: track.artist,
            album: track.album,
            year: track.year,
            genre: track.genre,
            bpm: track.bpm,
            musicalKey: track.musicalKey,
          });
          const newBlob = new Blob([taggedBuf], { type: cachedEntry.blob.type || 'audio/mpeg' });
          // Re-tagging doesn't change whether the underlying audio was ever confirmed
          // correct — carry the existing verification status forward instead of
          // resetting it to verified-by-default, or a poisoned blob would slip past
          // the provenance check just by being re-tagged.
          await audioStorage.cacheTrackAudio(trackId, newBlob, cachedEntry.sourceUrl || undefined, cachedEntry.verified);
        }
      } catch (embErr) {
        console.warn('Local ID3 tag embedding notice:', embErr);
      }

      const cleanTrack = { ...track, tagsDirty: false };
      await audioStorage.updateTrack(cleanTrack);

      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? cleanTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? cleanTrack : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
      return;
    }

    updateState({ isAiProcessing: true, aiStatusMessage: `Writing updated ID3 tags back to ${drive ? drive.name : 'storage'}...` });

    try {
      const targetPath = track.remotePath || `${drive?.basePath || '/music'}/${track.artist} - ${track.title}.${track.format || 'mp3'}`;

      const res = await fetch('/api/remote/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'write_back_tags',
          driveConfig: drive || globalState.remoteDrives[0],
          trackId: track.id,
          remotePath: targetPath,
          metadata: {
            title: track.title,
            artist: track.artist,
            album: track.album,
            year: track.year,
            genre: track.genre,
            bpm: track.bpm,
            remotePath: targetPath,
          },
        }),
      });

      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Write-back failed');

      const cleanTrack = { ...track, remotePath: targetPath, tagsDirty: false };
      await audioStorage.updateTrack(cleanTrack);

      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? cleanTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? cleanTrack : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
    } catch (err: any) {
      console.error('Write back error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  // Local File Upload / Directory API (Supports 200+ songs batch folder import)
  async addUploadedLocalFiles(filesList: FileList | File[]) {
    const rawFiles = Array.from(filesList);
    const validFiles = rawFiles.filter(
      (f) => f.type.startsWith('audio/') || f.name.match(/\.(mp3|flac|wav|m4a|ogg|aac|wma|opus|aiff|alac)$/i)
    );

    if (validFiles.length === 0) return;

    updateState({
      isAiProcessing: true,
      aiStatusMessage: `Scanning folder... Found ${validFiles.length} audio tracks. Importing...`,
    });

    const newTracks: Track[] = [];
    let processedCount = 0;
    const batchSize = 12;

    for (let i = 0; i < validFiles.length; i += batchSize) {
      const batch = validFiles.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (file, batchIdx) => {
          const globalIdx = i + batchIdx;
          try {
            const buffer = await file.arrayBuffer();
            const extractedMeta = extractId3Metadata(buffer);
            const objectUrl = URL.createObjectURL(file);

            // Fast duration detection with 250ms max timeout
            let trackDuration = 180;
            try {
              const tempAudio = new Audio(objectUrl);
              await new Promise((r) => {
                tempAudio.onloadedmetadata = r;
                tempAudio.onerror = r;
                setTimeout(r, 250);
              });
              if (tempAudio.duration && isFinite(tempAudio.duration)) {
                trackDuration = Math.round(tempAudio.duration);
              }
            } catch {
              // fallback duration
            } finally {
              // Immediately revoke temporary objectUrl used for duration check
              try { URL.revokeObjectURL(objectUrl); } catch {}
            }

            const fileExt = (file.name.split('.').pop()?.toLowerCase() || 'mp3') as any;

            // Extract relative directory path if available (webkitRelativePath)
            const relPath = (file as any).webkitRelativePath || file.name;
            const pathParts = relPath.split('/');
            const folderAlbum = pathParts.length > 1 ? pathParts[pathParts.length - 2] : 'Local Imports';

            const trackTitle = extractedMeta.title || file.name.replace(/\.[^/.]+$/, '');
            const trackArtist = extractedMeta.artist || 'Unknown Artist';
            const trackId = `local-file-${Date.now()}-${globalIdx}-${Math.random().toString(36).slice(2, 6)}`;

            const track: Track = {
              id: trackId,
              title: trackTitle,
              artist: trackArtist,
              album: extractedMeta.album || folderAlbum,
              year: extractedMeta.year || new Date().getFullYear(),
              genre: extractedMeta.genre || 'Local Audio',
              bpm: extractedMeta.bpm,
              duration: trackDuration,
              coverArt: extractedMeta.coverArt || generateProceduralCoverArt(trackTitle, trackArtist),
              lrcLyrics: extractedMeta.lrcLyrics,
              parsedLyrics: extractedMeta.parsedLyrics,
              url: `local://${trackId}`,
              format: fileExt,
              fileSize: file.size,
              source: 'local_dir',
              remotePath: relPath,
              isOfflineCached: true,
            };

            await audioStorage.cacheTrackAudio(track.id, file);
            newTracks.push(track);
          } catch (err) {
            console.warn('Error processing file:', file.name, err);
          } finally {
            processedCount++;
            updateState({
              aiStatusMessage: `Imported ${processedCount} of ${validFiles.length} songs from folder...`,
            });
          }
        })
      );
    }

    if (newTracks.length > 0) {
      await audioStorage.saveTracks(newTracks);
      const cachedIds = await audioStorage.getCachedTrackIds();
      updateState((prev) => ({
        tracks: [...newTracks, ...prev.tracks],
        queue: [...newTracks, ...prev.queue],
        cachedOfflineTrackIds: cachedIds,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
    } else {
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
    }
  },

  async importLocalAudioFiles(files: FileList | File[]) {
    return playerStoreActions.addUploadedLocalFiles(files);
  },

  async importLocalFiles(files: FileList | File[]) {
    return playerStoreActions.addUploadedLocalFiles(files);
  },

  toggleFavorite(trackId: string) {
    triggerHaptic(25);
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const isFav = !track.isFavorite;
    const updatedTrack = { ...track, isFavorite: isFav };
    audioStorage.updateTrack(updatedTrack).catch(silentCatch);

    const nextTracks = globalState.tracks.map((t) => (t.id === trackId ? updatedTrack : t));
    const syncedPlaylists = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
    audioStorage.savePlaylists(syncedPlaylists).catch(silentCatch);

    updateState({
      tracks: nextTracks,
      currentTrack: globalState.currentTrack?.id === trackId ? updatedTrack : globalState.currentTrack,
      playlists: syncedPlaylists,
    });

    if (isFav) {
      notify.success('Added to Favorites', `"${track.title}" added to your Favorites playlist`);
    } else {
      notify.info('Removed from Favorites', `"${track.title}" removed from your Favorites playlist`);
    }
  },

  updateTrackMetadataLocally(trackId: string, metadata: Partial<TrackMetadata>, markClean: boolean = false) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const updated: Track = {
      ...track,
      ...metadata,
      tagsDirty: !markClean,
    };
    audioStorage.updateTrack(updated);
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
    }));
  },

  async saveTrackMetadataLocally(trackId: string, metadata?: Partial<TrackMetadata>) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const updated: Track = {
      ...track,
      ...(metadata || {}),
      tagsDirty: false,
    };

    // If local track, embed ID3v2 tags into stored blob
    if (track.source === 'local_dir' || track.isOfflineCached) {
      try {
        const cachedEntry = await audioStorage.getCachedTrackAudioEntry(trackId);
        if (cachedEntry && cachedEntry.blob.size > 1000) {
          const buf = await cachedEntry.blob.arrayBuffer();
          const taggedBuf = writeId3v2TagsToAudio(buf, {
            title: updated.title,
            artist: updated.artist,
            album: updated.album,
            year: updated.year,
            genre: updated.genre,
            bpm: updated.bpm,
            musicalKey: updated.musicalKey,
          });
          const newBlob = new Blob([taggedBuf], { type: cachedEntry.blob.type || 'audio/mpeg' });
          // See writeBackTagsToRemote(): carry forward the existing verification
          // status rather than resetting to verified-by-default on re-tag.
          await audioStorage.cacheTrackAudio(trackId, newBlob, cachedEntry.sourceUrl || undefined, cachedEntry.verified);
        }
      } catch (embErr) {
        console.warn('ID3 tag embedding notice:', embErr);
      }
    }

    await audioStorage.updateTrack(updated);
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
    }));
    notify.success('Tags Saved Locally', updated.title);
  },

  async saveAllDirtyTracks() {
    const dirtyTracks = globalState.tracks.filter((t) => t.tagsDirty);
    if (dirtyTracks.length === 0) {
      notify.info('Nothing to Save', 'All track tags are already up-to-date.');
      return;
    }

    updateState({ isAiProcessing: true, aiStatusMessage: `Saving ${dirtyTracks.length} tracks to storage...` });
    try {
      const updatedList: Track[] = [];
      for (const track of dirtyTracks) {
        const cleanTrack: Track = { ...track, tagsDirty: false };
        if (track.source === 'local_dir' || track.isOfflineCached) {
          try {
            const cachedEntry = await audioStorage.getCachedTrackAudioEntry(track.id);
            if (cachedEntry && cachedEntry.blob.size > 1000) {
              const buf = await cachedEntry.blob.arrayBuffer();
              const taggedBuf = writeId3v2TagsToAudio(buf, {
                title: track.title,
                artist: track.artist,
                album: track.album,
                year: track.year,
                genre: track.genre,
                bpm: track.bpm,
                musicalKey: track.musicalKey,
              });
              const newBlob = new Blob([taggedBuf], { type: cachedEntry.blob.type || 'audio/mpeg' });
              // See writeBackTagsToRemote(): carry forward the existing verification
              // status rather than resetting to verified-by-default on re-tag.
              await audioStorage.cacheTrackAudio(track.id, newBlob, cachedEntry.sourceUrl || undefined, cachedEntry.verified);
            }
          } catch (e) {}
        }
        await audioStorage.updateTrack(cleanTrack);
        updatedList.push(cleanTrack);
      }

      const updatedMap = new Map(updatedList.map((t) => [t.id, t]));
      updateState((prev) => ({
        tracks: prev.tracks.map((t) => updatedMap.get(t.id) || t),
        currentTrack: prev.currentTrack && updatedMap.has(prev.currentTrack.id) ? updatedMap.get(prev.currentTrack.id)! : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
      notify.success('All Tags Saved', `Persisted changes for ${dirtyTracks.length} tracks.`);
    } catch (err: any) {
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Save Failed', err?.message || 'Could not save all tracks');
    }
  },

  async batchUpdateTrackTags(trackIds: string[], metadata: Partial<TrackMetadata>, markClean: boolean = false) {
    if (!trackIds.length) return;
    const cleanUpdates = Object.fromEntries(
      Object.entries(metadata).filter(([_, v]) => v !== undefined && v !== '')
    );

    const updatedTracks: Track[] = [];
    for (const id of trackIds) {
      const t = globalState.tracks.find((x) => x.id === id);
      if (t) {
        const updated: Track = {
          ...t,
          ...cleanUpdates,
          tagsDirty: !markClean,
        };
        await audioStorage.updateTrack(updated);
        updatedTracks.push(updated);
      }
    }

    const updatedMap = new Map(updatedTracks.map((t) => [t.id, t]));
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => updatedMap.get(t.id) || t),
      currentTrack: prev.currentTrack && updatedMap.has(prev.currentTrack.id) ? updatedMap.get(prev.currentTrack.id)! : prev.currentTrack,
    }));
    notify.success('Batch Tags Applied', `Updated ${trackIds.length} tracks.`);
  },

  setSelectedTaggingTracks(ids: string[]) {
    updateState({ selectedTaggingTrackIds: ids });
  },

  // Remote drive management
  async addRemoteDrive(drive: RemoteDriveConfig) {
    const next = [...globalState.remoteDrives, drive];
    await audioStorage.saveRemoteDrives(next);
    updateState({ remoteDrives: next });
  },

  toggleEndlessRadio(enabled?: boolean) {
    updateState((prev) => ({
      isEndlessRadioEnabled: enabled !== undefined ? enabled : !prev.isEndlessRadioEnabled,
    }));
  },

  // Playlist management
  async createPlaylist(name: string, description?: string, trackIds: string[] = [], options?: Partial<Playlist>) {
    const newPl: Playlist = {
      id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || 'New Playlist',
      description: description || 'Custom AI Playlist',
      coverArt: options?.coverArt || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=80',
      coverArtMode: options?.coverArtMode || 'custom',
      trackIds,
      isSmart: options?.isSmart || false,
      smartPrompt: options?.smartPrompt,
      smartRules: options?.smartRules || [],
      ruleMatchMode: options?.ruleMatchMode || 'all',
      sourcePlaylistIds: options?.sourcePlaylistIds || [],
      isOfflineAvailable: options?.isOfflineAvailable || false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const synced = ensureSystemFavoritesPlaylist([newPl, ...globalState.playlists], globalState.tracks);
    await audioStorage.savePlaylists(synced);
    updateState({ playlists: synced });
    return newPl;
  },

  async updatePlaylistDetails(playlistId: string, updates: Partial<Playlist>) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const isSys = pl.isSystem || pl.isFavorites || pl.id === SYSTEM_FAVORITES_PLAYLIST_ID;
    const updated: Playlist = {
      ...pl,
      ...updates,
      ...(isSys ? { name: 'Favorites', isSystem: true, isFavorites: true } : {}),
      updatedAt: new Date().toISOString(),
    };
    const synced = ensureSystemFavoritesPlaylist(
      globalState.playlists.map((p) => (p.id === playlistId ? updated : p)),
      globalState.tracks
    );
    await audioStorage.savePlaylists(synced);
    updateState({ playlists: synced });
  },

  async duplicatePlaylist(playlistId: string) {
    const original = globalState.playlists.find((p) => p.id === playlistId);
    if (!original) return;
    const isSys = original.isSystem || original.isFavorites || original.id === SYSTEM_FAVORITES_PLAYLIST_ID;
    const copyName = isSys ? 'Favorites (Copy)' : `${original.name} (Copy)`;
    const newPl: Playlist = {
      ...original,
      id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: copyName,
      isSystem: false,
      isFavorites: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const synced = ensureSystemFavoritesPlaylist([newPl, ...globalState.playlists], globalState.tracks);
    await audioStorage.savePlaylists(synced);
    updateState({ playlists: synced });
    notify.success('Duplicated Playlist', copyName);
    return newPl;
  },

  async deletePlaylist(id: string) {
    const pl = globalState.playlists.find((p) => p.id === id);
    if (pl?.isSystem || pl?.isFavorites || id === SYSTEM_FAVORITES_PLAYLIST_ID) {
      notify.warning('Protected Playlist', 'The Favorites playlist is system-protected and cannot be deleted.');
      return;
    }
    await audioStorage.deletePlaylist(id);
    updateState((prev) => ({
      playlists: ensureSystemFavoritesPlaylist(prev.playlists.filter((p) => p.id !== id), prev.tracks),
    }));
  },

  async togglePinPlaylist(playlistId: string) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const isNowPinned = !pl.isPinned;
    const updated: Playlist = {
      ...pl,
      isPinned: isNowPinned,
      pinnedAt: isNowPinned ? Date.now() : undefined,
      updatedAt: new Date().toISOString(),
    };
    const synced = ensureSystemFavoritesPlaylist(
      globalState.playlists.map((p) => (p.id === playlistId ? updated : p)),
      globalState.tracks
    );
    await audioStorage.savePlaylists(synced);
    updateState({ playlists: synced });
    notify.success(isNowPinned ? 'Pinned to Home' : 'Unpinned from Home', pl.name);
  },

  async addTrackToPlaylist(playlistId: string, trackId: string | string[]) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const idsToAdd = Array.isArray(trackId) ? trackId : [trackId];
    const existing = new Set(pl.trackIds);
    const newTrackIds = idsToAdd.filter((id) => !existing.has(id));
    if (newTrackIds.length === 0) return;
    const isSys = pl.isSystem || pl.isFavorites || pl.id === SYSTEM_FAVORITES_PLAYLIST_ID;
    if (isSys) {
      const nextTracks = globalState.tracks.map((t) => {
        if (newTrackIds.includes(t.id)) {
          const updated = { ...t, isFavorite: true };
          audioStorage.updateTrack(updated).catch(silentCatch);
          return updated;
        }
        return t;
      });
      const synced = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
      await audioStorage.savePlaylists(synced);
      updateState({ tracks: nextTracks, playlists: synced });
      notify.success('Added to Favorites', `${newTrackIds.length} tracks added to Favorites`);
      return;
    }

    const updated: Playlist = {
      ...pl,
      trackIds: [...pl.trackIds, ...newTrackIds],
      updatedAt: new Date().toISOString(),
    };
    const next = globalState.playlists.map((p) => (p.id === playlistId ? updated : p));
    await audioStorage.savePlaylists(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('bajaate_recent_playlist', JSON.stringify({ id: playlistId, timestamp: Date.now() }));
      }
    } catch {
      // ignore
    }
    updateState({ playlists: next });
  },

  async updatePlaylistTracks(playlistId: string, trackIds: string[]) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const isSys = pl.isSystem || pl.isFavorites || pl.id === SYSTEM_FAVORITES_PLAYLIST_ID;
    if (isSys) {
      const favSet = new Set(trackIds);
      const nextTracks = globalState.tracks.map((t) => {
        const isFav = favSet.has(t.id);
        if (t.isFavorite !== isFav) {
          const updated = { ...t, isFavorite: isFav };
          audioStorage.updateTrack(updated).catch(silentCatch);
          return updated;
        }
        return t;
      });
      const synced = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
      await audioStorage.savePlaylists(synced);
      updateState({ tracks: nextTracks, playlists: synced });
      return;
    }

    const updated: Playlist = {
      ...pl,
      trackIds,
      updatedAt: new Date().toISOString(),
    };
    const next = globalState.playlists.map((p) => (p.id === playlistId ? updated : p));
    await audioStorage.savePlaylists(next);
    updateState({ playlists: next });
  },

  async reorderPlaylistTracks(playlistId: string, newTrackIds: string[]) {
    return this.updatePlaylistTracks(playlistId, newTrackIds);
  },

  async removeTrackFromPlaylist(playlistId: string, trackId: string | string[]) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const removeSet = new Set(Array.isArray(trackId) ? trackId : [trackId]);
    const isSys = pl.isSystem || pl.isFavorites || pl.id === SYSTEM_FAVORITES_PLAYLIST_ID;

    if (isSys) {
      const nextTracks = globalState.tracks.map((t) => {
        if (removeSet.has(t.id)) {
          const updated = { ...t, isFavorite: false };
          audioStorage.updateTrack(updated).catch(silentCatch);
          return updated;
        }
        return t;
      });
      const synced = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
      await audioStorage.savePlaylists(synced);
      updateState({ tracks: nextTracks, playlists: synced });
      notify.info('Removed from Favorites', 'Tracks un-favorited successfully');
      return;
    }

    const updated: Playlist = {
      ...pl,
      trackIds: pl.trackIds.filter((id) => !removeSet.has(id)),
      updatedAt: new Date().toISOString(),
    };
    const next = globalState.playlists.map((p) => (p.id === playlistId ? updated : p));
    await audioStorage.savePlaylists(next);
    updateState({ playlists: next });
  },

  // AI & Smart Playlist Generators
  async generateAiSmartPlaylist(prompt: string, sourcePlaylistIds?: string[]) {
    updateState({ isAiProcessing: true, aiStatusMessage: `Gemini AI is parsing request & curating tracks...` });
    try {
      let candidateCatalog = globalState.tracks;
      if (sourcePlaylistIds && sourcePlaylistIds.length > 0) {
        const scopedTrackIds = new Set<string>();
        for (const plId of sourcePlaylistIds) {
          const pl = globalState.playlists.find((p) => p.id === plId);
          if (pl) pl.trackIds.forEach((id) => scopedTrackIds.add(id));
        }
        candidateCatalog = globalState.tracks.filter((t) => scopedTrackIds.has(t.id));
      }

      const lightweightCatalog = candidateCatalog.map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        genre: t.genre,
        year: t.year,
        bpm: t.bpm,
        energy: t.energy,
        duration: t.duration,
        mood: t.mood,
        isFavorite: t.isFavorite,
      }));

      const json = await safeFetchJson('/api/ai/smart-playlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          catalog: lightweightCatalog,
          sourcePlaylistIds,
          keyConfig: globalState.apiKeyConfig,
        }),
      });

      if (!json.success) throw new Error(json.error || 'Failed to generate smart playlist');

      const data = json.data;
      const matchedIds = data.matchedTrackIds || [];

      const newPl = await playerStoreActions.createPlaylist(
        data.playlistTitle || 'AI Curated Playlist',
        data.description || prompt,
        matchedIds,
        {
          isSmart: true,
          smartPrompt: prompt,
          smartRules: data.smartRules || [],
          ruleMatchMode: data.ruleMatchMode || 'all',
          sourcePlaylistIds: sourcePlaylistIds || [],
        }
      );

      if (json.failoverLogs) {
        for (const log of json.failoverLogs) {
          await audioStorage.addFailoverLog(log);
        }
      }

      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.success('AI Playlist Created', `${newPl.name} (${matchedIds.length} tracks)`);
      return newPl;
    } catch (err: any) {
      console.error('Smart playlist error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('AI Generation Error', err.message || 'Could not generate playlist');
      throw err;
    }
  },

  async generateSimilarVibePlaylist(seedTrack: Track) {
    updateState({ isAiProcessing: true, aiStatusMessage: `Matching acoustic vibes with "${seedTrack.title}"...` });
    try {
      const prompt = `Create a playlist matching the vibe, tempo, and mood of seed track "${seedTrack.title}" by ${seedTrack.artist} (Genre: ${seedTrack.genre || 'Unknown'}, BPM: ${seedTrack.bpm || 'Unknown'}, Moods: ${(seedTrack.mood || []).join(', ')})`;
      const pl = await playerStoreActions.generateAiSmartPlaylist(prompt);
      return pl;
    } catch (err) {
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  // Offline Playlist Caching
  async togglePlaylistOffline(playlistId: string) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;

    const nextState = !pl.isOfflineAvailable;
    updateState({
      isAiProcessing: true,
      aiStatusMessage: nextState
        ? `Downloading ${pl.trackIds.length} tracks in "${pl.name}" for offline playback...`
        : `Updating offline state for "${pl.name}"...`,
    });

    try {
      if (nextState) {
        const plTracks = globalState.tracks.filter((t) => pl.trackIds.includes(t.id));
        for (let i = 0; i < plTracks.length; i++) {
          const tr = plTracks[i];
          updateState({
            aiStatusMessage: `Downloading offline track ${i + 1} of ${plTracks.length}: ${tr.title}...`,
          });
          if (!globalState.cachedOfflineTrackIds.includes(tr.id)) {
            await playerStoreActions.cacheTrackOffline(tr.id);
          }
        }
      }

      await playerStoreActions.updatePlaylistDetails(playlistId, { isOfflineAvailable: nextState });
      updateState({ isAiProcessing: false, aiStatusMessage: '' });

      if (nextState) {
        notify.success('Offline Vault Updated', `"${pl.name}" is now ready for offline playback`);
      } else {
        notify.info('Offline Vault Updated', `Disabled offline availability for "${pl.name}"`);
      }
    } catch (err: any) {
      console.error('Offline playlist caching error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Offline Sync Error', err.message || 'Failed to download playlist tracks');
    }
  },

  // Sync Playlist metadata to remote storage
  async syncPlaylistToRemote(playlistId: string, driveId?: string) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;

    const drive = driveId
      ? globalState.remoteDrives.find((d) => d.id === driveId)
      : globalState.remoteDrives[0];

    updateState({ isAiProcessing: true, aiStatusMessage: `Syncing playlist "${pl.name}" to remote drive...` });

    try {
      const plTracks = globalState.tracks.filter((t) => pl.trackIds.includes(t.id));
      const res = await fetch('/api/remote/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'write_back_tags',
          driveConfig: drive || globalState.remoteDrives[0],
          metadata: {
            type: 'playlist_definition',
            playlist: {
              ...pl,
              tracks: plTracks.map((t) => ({
                id: t.id,
                title: t.title,
                artist: t.artist,
                album: t.album,
                remotePath: t.remotePath,
                duration: t.duration,
              })),
            },
          },
        }),
      });

      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Remote sync failed');

      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.success('Remote Sync Complete', `Synced "${pl.name}" JSON metadata to ${drive ? drive.name : 'cloud storage'}`);
    } catch (err: any) {
      console.error('Remote playlist sync failed:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Sync Error', err.message || 'Failed to sync playlist to remote storage');
    }
  },

  // Playlist Import (.m3u, .m3u8, .pls, .json)
  async importPlaylistFromContent(fileName: string, fileContent: string) {
    const fileExt = fileName.split('.').pop()?.toLowerCase() || 'm3u';
    const plName = fileName.replace(/\.[^/.]+$/, '');
    const matchedTrackIds: string[] = [];
    const lowerFileName = fileName.toLowerCase();

    let isFavoritesImport =
      lowerFileName.includes('favorite') ||
      lowerFileName.includes('liked') ||
      plName.toLowerCase().includes('favorite') ||
      plName.toLowerCase().includes('liked');

    const existingTracksMap = new Map<string, Track>();
    globalState.tracks.forEach((t) => {
      existingTracksMap.set(t.id, t);
      existingTracksMap.set(t.title.toLowerCase().trim(), t);
      if (t.remotePath) existingTracksMap.set(t.remotePath.toLowerCase().trim(), t);
    });

    if (fileExt === 'json') {
      try {
        const parsed = JSON.parse(fileContent);
        if (parsed.isFavorites || parsed.isSystem || (parsed.name && (parsed.name.toLowerCase().includes('favorite') || parsed.name.toLowerCase().includes('liked')))) {
          isFavoritesImport = true;
        }

        if (Array.isArray(parsed.tracks)) {
          parsed.tracks.forEach((item: any) => {
            const matched =
              (item.id && existingTracksMap.get(item.id)) ||
              (item.title && existingTracksMap.get(item.title.toLowerCase().trim())) ||
              (item.url && existingTracksMap.get(item.url.toLowerCase().trim()));
            if (matched && !matchedTrackIds.includes(matched.id)) {
              matchedTrackIds.push(matched.id);
            }
          });
        } else if (Array.isArray(parsed.trackIds)) {
          parsed.trackIds.forEach((id: string) => {
            const matched = existingTracksMap.get(id);
            if (matched && !matchedTrackIds.includes(matched.id)) {
              matchedTrackIds.push(matched.id);
            }
          });
        }

        if (isFavoritesImport) {
          const nextTracks = globalState.tracks.map((t) => {
            if (matchedTrackIds.includes(t.id)) {
              const updated = { ...t, isFavorite: true };
              audioStorage.updateTrack(updated).catch(silentCatch);
              return updated;
            }
            return t;
          });
          const synced = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
          await audioStorage.savePlaylists(synced);
          updateState({ tracks: nextTracks, playlists: synced });
          notify.success('Favorites Imported', `Merged ${matchedTrackIds.length} tracks into Favorites`);
          return;
        }

        const name = parsed.name || plName;
        const desc = parsed.description || 'Imported JSON Playlist';
        const ids = matchedTrackIds.length > 0 ? matchedTrackIds : Array.isArray(parsed.trackIds) ? parsed.trackIds : [];
        await playerStoreActions.createPlaylist(name, desc, ids, {
          isSmart: parsed.isSmart,
          smartPrompt: parsed.smartPrompt,
          smartRules: parsed.smartRules,
        });
        notify.success('Imported JSON Playlist', name);
        return;
      } catch (e) {
        console.warn('JSON playlist parse failed:', e);
      }
    }

    // M3U / M3U8 / PLS line parsing
    const lines = fileContent.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      let trackRef = trimmed;
      if (trimmed.includes('File') && trimmed.includes('=')) {
        trackRef = trimmed.split('=')[1].trim();
      }

      const lowerRef = trackRef.toLowerCase();
      let matched = existingTracksMap.get(lowerRef);

      if (!matched) {
        for (const tr of globalState.tracks) {
          if (
            lowerRef.includes(tr.title.toLowerCase()) ||
            tr.title.toLowerCase().includes(lowerRef.replace(/^.*[\\/]/, '').replace(/\.[^/.]+$/, ''))
          ) {
            matched = tr;
            break;
          }
        }
      }

      if (matched && !matchedTrackIds.includes(matched.id)) {
        matchedTrackIds.push(matched.id);
      }
    }

    if (isFavoritesImport) {
      const nextTracks = globalState.tracks.map((t) => {
        if (matchedTrackIds.includes(t.id)) {
          const updated = { ...t, isFavorite: true };
          audioStorage.updateTrack(updated).catch(silentCatch);
          return updated;
        }
        return t;
      });
      const synced = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
      await audioStorage.savePlaylists(synced);
      updateState({ tracks: nextTracks, playlists: synced });
      notify.success('Favorites Imported', `Merged ${matchedTrackIds.length} tracks into Favorites`);
      return;
    }

    const fallbackIds = matchedTrackIds.length > 0 ? matchedTrackIds : globalState.tracks.slice(0, 5).map((t) => t.id);
    const newPl = await playerStoreActions.createPlaylist(
      plName,
      `Imported from ${fileName} (${matchedTrackIds.length} matched tracks)`,
      fallbackIds
    );

    notify.success('Imported Playlist', `${newPl.name} (${matchedTrackIds.length} tracks matched)`);
  },

  // Playlist Export (.m3u, .m3u8, .pls, .json)
  exportPlaylistFile(playlistId: string, format: 'm3u' | 'm3u8' | 'pls' | 'json' = 'm3u') {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;

    const trackMap = new Map(globalState.tracks.map((t) => [t.id, t]));
    const plTracks = pl.trackIds.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t));

    let content = '';
    let mimeType = 'text/plain';
    let fileExt = format;

    if (format === 'json') {
      mimeType = 'application/json';
      content = JSON.stringify(
        {
          name: pl.name,
          description: pl.description,
          isSystem: pl.isSystem,
          isFavorites: pl.isFavorites,
          isSmart: pl.isSmart,
          smartPrompt: pl.smartPrompt,
          smartRules: pl.smartRules,
          createdAt: pl.createdAt,
          tracks: plTracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            duration: t.duration,
            isFavorite: t.isFavorite,
            url: t.remotePath || t.url,
          })),
        },
        null,
        2
      );
    } else if (format === 'pls') {
      mimeType = 'audio/x-scpls';
      content = `[playlist]\nNumberOfEntries=${plTracks.length}\n\n`;
      plTracks.forEach((t, idx) => {
        const num = idx + 1;
        content += `File${num}=${t.remotePath || t.url}\nTitle${num}=${t.artist} - ${t.title}\nLength${num}=${Math.round(t.duration)}\n\n`;
      });
      content += `Version=2\n`;
    } else {
      // M3U / M3U8
      mimeType = 'audio/x-mpegurl';
      fileExt = format === 'm3u8' ? 'm3u8' : 'm3u';
      content = `#EXTM3U\n#PLAYLIST:${pl.name}\n\n`;
      plTracks.forEach((t) => {
        content += `#EXTINF:${Math.round(t.duration)},${t.artist} - ${t.title}\n`;
        content += `${t.remotePath || t.url}\n\n`;
      });
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pl.name.toLowerCase().replace(/\s+/g, '-')}.${fileExt}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify.success(`Exported ${format.toUpperCase()} file`, pl.name);
  },

  getFrequentlyAddedPlaylist(): Playlist | null {
    if (typeof window === 'undefined') return null;
    try {
      const stored = localStorage.getItem('bajaate_recent_playlist');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Date.now() - parsed.timestamp < 5 * 60 * 1000) {
          const pl = globalState.playlists.find((p) => p.id === parsed.id);
          if (pl) return pl;
        }
      }
    } catch {
      // ignore
    }
    return null;
  },

  openAiTaskModal() {
    updateState({ isAiTaskModalOpen: true });
  },

  closeAiTaskModal() {
    updateState({ isAiTaskModalOpen: false });
  },

  setAiTask(task: Partial<AiTaskInfo> | null) {
    if (!task) {
      updateState({ aiTask: null });
      return;
    }
    const current = globalState.aiTask;
    const updated: AiTaskInfo = {
      id: task.id || current?.id || `task-${Date.now()}`,
      name: task.name || current?.name || 'AI Task',
      status: task.status || current?.status || 'running',
      progress: task.progress !== undefined ? task.progress : current?.progress || 0,
      associatedTrackTitle: task.associatedTrackTitle !== undefined ? task.associatedTrackTitle : current?.associatedTrackTitle,
      confidence: task.confidence !== undefined ? task.confidence : current?.confidence,
      isKeyExhaustion: task.isKeyExhaustion !== undefined ? task.isKeyExhaustion : current?.isKeyExhaustion,
      errorMessage: task.errorMessage !== undefined ? task.errorMessage : current?.errorMessage,
      details: task.details !== undefined ? task.details : current?.details,
      startedAt: task.startedAt || current?.startedAt || Date.now(),
      completedAt: task.completedAt || (task.status === 'completed' || task.status === 'failed' ? Date.now() : current?.completedAt),
    };

    updateState((prev) => {
      let nextHistory = prev.aiTaskHistory || [];
      if (updated.status === 'completed' || updated.status === 'failed') {
        const existingIdx = nextHistory.findIndex((h) => h.id === updated.id);
        if (existingIdx >= 0) {
          nextHistory = nextHistory.map((h, i) => (i === existingIdx ? updated : h));
        } else {
          nextHistory = [updated, ...nextHistory.slice(0, 19)];
        }
      }
      return {
        aiTask: updated,
        aiTaskHistory: nextHistory,
        isAiProcessing: updated.status === 'running',
        aiStatusMessage: updated.status === 'running' ? updated.name : '',
      };
    });
  },

  updateAiProgress(progress: number, confidence?: number) {
    updateState((prev) => {
      if (!prev.aiTask) return {};
      return {
        aiTask: {
          ...prev.aiTask,
          progress: Math.min(100, Math.max(0, progress)),
          confidence: confidence !== undefined ? confidence : prev.aiTask.confidence,
        },
      };
    });
  },

  clearAiTaskHistory() {
    updateState({ aiTaskHistory: [] });
  },

  openSongAssistant(track: Track) {
    updateState({
      isSongAssistantModalOpen: true,
      songAssistantTargetTrack: track,
    });
  },

  openSmartIdentifier(track: Track) {
    this.openSongAssistant(track);
  },

  closeSongAssistant() {
    updateState({
      isSongAssistantModalOpen: false,
      songAssistantTargetTrack: null,
    });
  },

  closeSmartIdentifier() {
    this.closeSongAssistant();
  },

  openAddToPlaylistModal(target: Track | string[] | { track?: Track | null; trackIds?: string[] }) {
    if (Array.isArray(target)) {
      updateState({
        isAddToPlaylistModalOpen: true,
        addToPlaylistTarget: { track: null, trackIds: target },
      });
    } else if (target && 'title' in target) {
      const trk = target as Track;
      updateState({
        isAddToPlaylistModalOpen: true,
        addToPlaylistTarget: { track: trk, trackIds: [trk.id] },
      });
    } else if (target && typeof target === 'object') {
      const obj = target as { track?: Track | null; trackIds?: string[] };
      const ids = obj.trackIds || (obj.track ? [obj.track.id] : []);
      updateState({
        isAddToPlaylistModalOpen: true,
        addToPlaylistTarget: { track: obj.track || null, trackIds: ids },
      });
    }
  },

  closeAddToPlaylistModal() {
    updateState({
      isAddToPlaylistModalOpen: false,
      addToPlaylistTarget: null,
    });
  },

  async applySongAssistantUpdates(trackId: string, updates: Partial<Track>) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    let nextParsedLyrics = track.parsedLyrics;
    if (updates.lrcLyrics !== undefined) {
      nextParsedLyrics = parseLrcLyrics(updates.lrcLyrics);
    } else if (updates.parsedLyrics !== undefined) {
      nextParsedLyrics = updates.parsedLyrics;
    }

    const updated: Track = {
      ...track,
      ...updates,
      parsedLyrics: nextParsedLyrics,
      tagsDirty: true,
      aiIdentified: true,
      aiConfidence: updates.aiConfidence ?? track.aiConfidence ?? 96,
    };

    await audioStorage.updateTrack(updated);

    let nextColors = globalState.dynamicColors;
    if (updates.coverArt && updates.coverArt !== track.coverArt && globalState.currentTrack?.id === trackId) {
      try {
        nextColors = await extractArtworkColors(updates.coverArt);
        applyThemeVariablesToDocument(nextColors);
      } catch (e) {
        console.warn('Theme color extraction warning:', e);
      }
    }

    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      queue: prev.queue.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
      dynamicColors: nextColors,
      isSongAssistantModalOpen: false,
      songAssistantTargetTrack: null,
    }));

    notify.success('Track Enriched', 'Updated metadata and synchronized lyrics saved.');
  },

  async nudgeTrackLyricsSync(trackId: string, shiftMs: number, reset: boolean = false) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    const currentOffset = track.lyricsSyncOffsetMs || 0;
    const newOffset = reset ? shiftMs : currentOffset + shiftMs;

    const updated: Track = {
      ...track,
      lyricsSyncOffsetMs: newOffset,
    };

    await audioStorage.updateTrack(updated);

    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      queue: prev.queue.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
    }));
  },

  async alignLyricLineToPlayhead(trackId: string, lineIndex: number) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track || !track.parsedLyrics || !track.parsedLyrics[lineIndex]) return;

    const lineTimeMs = track.parsedLyrics[lineIndex].timeMs;
    const currentAudioMs = globalState.currentTime * 1000;
    const requiredOffsetMs = currentAudioMs - lineTimeMs;

    const updated: Track = {
      ...track,
      lyricsSyncOffsetMs: Math.round(requiredOffsetMs),
    };

    await audioStorage.updateTrack(updated);

    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      queue: prev.queue.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
    }));
  },
};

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

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

function defaultSelector(state: PlayerState) {
  return state;
}

// Selector-based React hook to access state slice
export function usePlayerStore<T = PlayerState>(
  selector?: (state: PlayerState) => T,
  equalityFn: (a: T, b: T) => boolean = shallowEqual
): [T, typeof playerStoreActions] {
  const sel = selector || (defaultSelector as unknown as (state: PlayerState) => T);

  const cacheRef = useRef<{
    state: PlayerState;
    slice: T;
    sel: (state: PlayerState) => T;
    eq: (a: T, b: T) => boolean;
  } | null>(null);

  const getSnapshot = useCallback(() => {
    const cached = cacheRef.current;
    if (cached && cached.state === globalState && cached.sel === sel && cached.eq === equalityFn) {
      return cached.slice;
    }
    const nextSlice = sel(globalState);
    if (cached && cached.eq(cached.slice, nextSlice)) {
      cached.state = globalState;
      cached.sel = sel;
      cached.eq = equalityFn;
      return cached.slice;
    }
    cacheRef.current = {
      state: globalState,
      slice: nextSlice,
      sel,
      eq: equalityFn,
    };
    return nextSlice;
  }, [sel, equalityFn]);

  const slice = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return [slice, playerStoreActions];
}
