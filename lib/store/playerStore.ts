'use client';

import { useState, useEffect } from 'react';
import {
  Track,
  Playlist,
  RemoteDriveConfig,
  ApiKeyConfig,
  AudioEngineSettings,
  CustomizationSettings,
  KeyFailoverLog,
  TrackMetadata,
} from '@/types/audio';
import {
  INITIAL_TRACKS,
  INITIAL_REMOTE_DRIVES,
  INITIAL_API_KEY_CONFIG,
  INITIAL_PLAYLISTS,
} from '@/lib/data/initialCatalog';
import { audioStorage } from '@/lib/storage/indexedDb';
import { audioEngine, DEFAULT_EQ_PRESETS } from '@/lib/audio/audioEngine';
import { generateSyntheticAudioWavUrl } from '@/lib/audio/syntheticAudio';

let sleepTimerTimeoutId: ReturnType<typeof setTimeout> | null = null;
import { extractId3Metadata, parseLrcLyrics, writeId3v2TagsToAudio, generateProceduralCoverArt } from '@/lib/audio/tagParser';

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
  activeTab: 'library' | 'drives' | 'ai_magic' | 'tagging' | 'equalizer' | 'keys' | 'offline' | 'playlists' | 'settings';
  isFullPlayerOpen: boolean;
  isLyricsOpen: boolean;
  isEqualizerModalOpen: boolean;
  activeLyricIndex: number;
  dynamicColors: { primary: string; secondary: string; glow: string; bgGradient: string };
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
  isOnline: boolean;
}

const DEFAULT_CUSTOMIZATION: CustomizationSettings = {
  theme: 'orange_flame',
  compactDensity: false,
  hapticFeedback: true,
  keepScreenAwake: false,
  autoFetchLyrics: true,
  crossfadeDuration: 1.5,
  visualizerBars: 64,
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
  activeTab: 'library',
  isFullPlayerOpen: false,
  isLyricsOpen: false,
  isEqualizerModalOpen: false,
  activeLyricIndex: 0,
  dynamicColors: {
    primary: '#f97316',
    secondary: '#e11d48',
    glow: 'rgba(249, 115, 22, 0.4)',
    bgGradient: 'radial-gradient(circle at 50% 20%, rgba(249, 115, 22, 0.25) 0%, rgba(15, 23, 42, 0.95) 75%)',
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
  isOnline: true,
};

const listeners = new Set<(state: PlayerState) => void>();

function emitChange() {
  for (const listener of listeners) {
    listener(globalState);
  }
}

function updateState(updater: Partial<PlayerState> | ((prev: PlayerState) => Partial<PlayerState>)) {
  const next = typeof updater === 'function' ? updater(globalState) : updater;
  globalState = { ...globalState, ...next };
  emitChange();
}

// Global HTML5 Audio Element reference
let globalAudioElement: HTMLAudioElement | null = null;

export function getGlobalAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!globalAudioElement) {
    globalAudioElement = new Audio();
    globalAudioElement.preload = 'auto';
    globalAudioElement.crossOrigin = 'anonymous';

    globalAudioElement.addEventListener('timeupdate', () => {
      if (!globalAudioElement) return;
      const curTime = globalAudioElement.currentTime;
      const dur = globalAudioElement.duration || globalState.duration || 1;

      // Update active lyrics index
      let lyricIdx = 0;
      if (globalState.currentTrack?.parsedLyrics && globalState.currentTrack.parsedLyrics.length > 0) {
        const curMs = curTime * 1000;
        const lyrics = globalState.currentTrack.parsedLyrics;
        for (let i = 0; i < lyrics.length; i++) {
          if (lyrics[i].timeMs <= curMs) {
            lyricIdx = i;
          } else {
            break;
          }
        }
      }

      updateState({
        currentTime: curTime,
        duration: isNaN(dur) ? globalState.duration : dur,
        activeLyricIndex: lyricIdx,
      });
    });

    globalAudioElement.addEventListener('play', () => {
      updateState({ isPlaying: true, isBuffering: false });
    });

    globalAudioElement.addEventListener('pause', () => {
      updateState({ isPlaying: false });
    });

    globalAudioElement.addEventListener('waiting', () => {
      updateState({ isBuffering: true });
    });

    globalAudioElement.addEventListener('playing', () => {
      updateState({ isBuffering: false });
    });

    globalAudioElement.addEventListener('ended', () => {
      playerStoreActions.nextTrack(true);
    });

    globalAudioElement.addEventListener('error', (e) => {
      console.warn('Audio element error, attempting synthetic audio fallback:', e);
      if (globalState.currentTrack && globalAudioElement) {
        const synthUrl = generateSyntheticAudioWavUrl(
          globalState.currentTrack.title,
          globalState.currentTrack.duration || 180,
          globalState.currentTrack.bpm || 120
        );
        if (synthUrl && globalAudioElement.src !== synthUrl) {
          globalAudioElement.src = synthUrl;
          globalAudioElement.play().catch(console.warn);
          updateState({ isPlaying: true, isBuffering: false });
        } else {
          updateState({ isBuffering: false, isPlaying: false });
        }
      } else {
        updateState({ isBuffering: false, isPlaying: false });
      }
    });
  }
  return globalAudioElement;
}

// Dynamic Album Art Color Extractor
function computeDynamicColors(coverArtUrl: string) {
  // Generate harmonious palette for the track
  let primary = '#f97316';
  let secondary = '#ec4899';

  if (coverArtUrl.includes('514525253161')) {
    primary = '#f59e0b';
    secondary = '#ef4444';
  } else if (coverArtUrl.includes('518709268805')) {
    primary = '#06b6d4';
    secondary = '#8b5cf6';
  } else if (coverArtUrl.includes('501386761578')) {
    primary = '#10b981';
    secondary = '#f59e0b';
  } else if (coverArtUrl.includes('470225620780')) {
    primary = '#3b82f6';
    secondary = '#6366f1';
  } else if (coverArtUrl.includes('511671782779')) {
    primary = '#eab308';
    secondary = '#d97706';
  } else if (coverArtUrl.includes('516450360452')) {
    primary = '#ec4899';
    secondary = '#8b5cf6';
  }

  const glow = `${primary}66`;
  const bgGradient = `radial-gradient(circle at 50% 25%, ${primary}33 0%, #090d16 85%)`;

  return { primary, secondary, glow, bgGradient };
}

export const playerStoreActions = {
  async initFromStorage() {
    if (typeof window === 'undefined') return;

    try {
      // Connect online/offline listeners
      updateState({ isOnline: navigator.onLine });
      window.addEventListener('online', () => updateState({ isOnline: true }));
      window.addEventListener('offline', () => updateState({ isOnline: false }));

      // Load API keys
      const savedKeys = await audioStorage.getApiKeyConfig();
      if (savedKeys) updateState({ apiKeyConfig: savedKeys });

      // Load Remote Drives
      const savedDrives = await audioStorage.getAllRemoteDrives();
      if (savedDrives && savedDrives.length > 0) {
        updateState({ remoteDrives: savedDrives });
      } else {
        await audioStorage.saveRemoteDrives(INITIAL_REMOTE_DRIVES);
      }

      // Load Playlists
      const savedPlaylists = await audioStorage.getAllPlaylists();
      if (savedPlaylists && savedPlaylists.length > 0) {
        updateState({ playlists: savedPlaylists });
      } else {
        await audioStorage.savePlaylists(INITIAL_PLAYLISTS);
      }

      // Load Tracks
      const savedTracks = await audioStorage.getAllTracks();
      if (savedTracks && savedTracks.length > 0) {
        updateState({ tracks: savedTracks, queue: savedTracks });
      } else {
        await audioStorage.saveTracks(INITIAL_TRACKS);
      }

      // Load Cached Offline Track IDs
      const cachedIds = await audioStorage.getCachedTrackIds();
      updateState({ cachedOfflineTrackIds: cachedIds });

      // Load Audio Settings & Customization
      const savedAudioSettings = await audioStorage.getAudioSettings();
      if (savedAudioSettings) {
        updateState({ audioSettings: { ...DEFAULT_AUDIO_SETTINGS, ...savedAudioSettings } });
      }

      const savedCustomization = await audioStorage.getCustomizationSettings();
      if (savedCustomization) {
        updateState({ customization: { ...DEFAULT_CUSTOMIZATION, ...savedCustomization } });
      }

      // Load Failover Logs
      const logs = await audioStorage.getFailoverLogs();
      if (logs) updateState({ failoverLogs: logs.slice(0, 50) });

      // Init Audio Engine
      const audioEl = getGlobalAudioElement();
      if (audioEl) {
        audioEngine.init(audioEl);
        audioEngine.setEqGains(globalState.audioSettings.equalizerGains);
        audioEngine.setEqEnabled(globalState.audioSettings.equalizerEnabled);
        audioEngine.setVolumeNormalization(globalState.audioSettings.volumeNormalization, globalState.audioSettings.targetLUFS);
      }
    } catch (err) {
      console.warn('Could not initialize from IndexedDB:', err);
    }
  },

  setActiveTab(tab: PlayerState['activeTab']) {
    updateState({ activeTab: tab });
  },

  setSearchQuery(q: string) {
    updateState({ searchQuery: q });
  },

  toggleFullPlayer(open?: boolean) {
    updateState((prev) => ({ isFullPlayerOpen: open !== undefined ? open : !prev.isFullPlayerOpen }));
  },

  toggleLyrics(open?: boolean) {
    updateState((prev) => ({ isLyricsOpen: open !== undefined ? open : !prev.isLyricsOpen }));
  },

  toggleEqualizerModal(open?: boolean) {
    updateState((prev) => ({ isEqualizerModalOpen: open !== undefined ? open : !prev.isEqualizerModalOpen }));
  },

  async playTrack(track: Track, newQueue?: Track[]) {
    const audioEl = getGlobalAudioElement();
    if (!audioEl) return;

    audioEngine.resume();

    // Check if offline cached version exists
    let playUrl = track.url;
    if (globalState.cachedOfflineTrackIds.includes(track.id)) {
      const cachedBlob = await audioStorage.getCachedTrackAudio(track.id);
      if (cachedBlob) {
        playUrl = URL.createObjectURL(cachedBlob);
      }
    }

    const dynColors = computeDynamicColors(track.coverArt || '');

    updateState((prev) => ({
      currentTrack: track,
      queue: newQueue || prev.queue,
      isPlaying: true,
      currentTime: 0,
      duration: track.duration || 180,
      dynamicColors: dynColors,
      activeLyricIndex: 0,
    }));

    audioEl.src = playUrl;
    audioEl.volume = globalState.isMuted ? 0 : globalState.volume;
    audioEl.playbackRate = globalState.audioSettings.playbackSpeed || 1.0;
    try {
      await audioEl.play();
    } catch (err) {
      console.warn('Playback autoplay policy or network wait:', err);
    }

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
    const audioEl = getGlobalAudioElement();
    if (!audioEl) return;

    audioEngine.resume();

    if (globalState.isPlaying) {
      audioEl.pause();
      updateState({ isPlaying: false });
    } else {
      if (!globalState.currentTrack && globalState.tracks.length > 0) {
        playerStoreActions.playTrack(globalState.tracks[0]);
      } else {
        audioEl.play().catch(console.warn);
        updateState({ isPlaying: true });
      }
    }
  },

  seekTo(timeInSec: number) {
    const audioEl = getGlobalAudioElement();
    if (!audioEl) return;
    audioEngine.resume();
    const targetTime = Math.max(0, Math.min(globalState.duration || 0, timeInSec));
    try {
      if (isFinite(targetTime)) {
        audioEl.currentTime = targetTime;
        updateState({ currentTime: targetTime });
        if (globalState.isPlaying && audioEl.paused) {
          audioEl.play().catch(console.warn);
        }
      }
    } catch (err) {
      console.warn('Seek error:', err);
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
      audioEl?.play().catch(console.warn);
      return;
    }

    const currentIndex = queue.findIndex((t) => t.id === currentTrack.id);
    let nextIndex = currentIndex + 1;

    if (shuffle) {
      nextIndex = Math.floor(Math.random() * queue.length);
    } else if (nextIndex >= queue.length) {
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
    audioEngine.setMasterVolume(clamped);
    updateState({ volume: clamped, isMuted: clamped === 0 });
  },

  toggleMute() {
    const audioEl = getGlobalAudioElement();
    const nextMuted = !globalState.isMuted;
    if (audioEl) {
      audioEl.volume = nextMuted ? 0 : globalState.volume;
    }
    audioEngine.setMasterVolume(nextMuted ? 0 : globalState.volume);
    updateState({ isMuted: nextMuted });
  },

  toggleShuffle() {
    updateState((prev) => ({ shuffle: !prev.shuffle }));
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
    audioStorage.saveAudioSettings(nextSettings).catch(console.warn);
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
    audioStorage.saveAudioSettings(nextSettings).catch(console.warn);
  },

  toggleEqualizer(enabled: boolean) {
    audioEngine.setEqEnabled(enabled);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      equalizerEnabled: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(console.warn);
  },

  toggleVolumeNormalization(enabled: boolean) {
    audioEngine.setVolumeNormalization(enabled, globalState.audioSettings.targetLUFS);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      volumeNormalization: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(console.warn);
  },

  toggleKaraoke(enabled: boolean) {
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      karaokeVocalSuppressor: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(console.warn);
  },

  setVisualizerMode(mode: 'bars' | 'wave' | 'circle') {
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      visualizerMode: mode,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(console.warn);
  },

  setPlaybackSpeed(speed: number) {
    const audioEl = getGlobalAudioElement();
    if (audioEl) {
      audioEl.playbackRate = speed;
    }
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      playbackSpeed: speed,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(console.warn);
  },

  setCustomization(partial: Partial<CustomizationSettings>) {
    const nextCustomization: CustomizationSettings = {
      ...globalState.customization,
      ...partial,
    };
    updateState({ customization: nextCustomization });
    audioStorage.saveCustomizationSettings(nextCustomization).catch(console.warn);
  },

  // --- Queue Management ---
  removeFromQueue(trackId: string) {
    updateState((prev) => ({
      queue: prev.queue.filter((t) => t.id !== trackId),
    }));
  },

  reorderQueue(newQueue: Track[]) {
    updateState({ queue: newQueue });
  },

  clearQueue() {
    updateState({ queue: globalState.currentTrack ? [globalState.currentTrack] : [] });
  },

  addToQueue(track: Track) {
    updateState((prev) => ({
      queue: prev.queue.some((t) => t.id === track.id) ? prev.queue : [...prev.queue, track],
    }));
  },

  // --- Track & Drive Deletion ---
  async deleteTrack(trackId: string) {
    const nextTracks = globalState.tracks.filter((t) => t.id !== trackId);
    const nextQueue = globalState.queue.filter((t) => t.id !== trackId);
    const nextHistory = globalState.history.filter((t) => t.id !== trackId);
    const nextCached = globalState.cachedOfflineTrackIds.filter((id) => id !== trackId);
    updateState({
      tracks: nextTracks,
      queue: nextQueue,
      history: nextHistory,
      cachedOfflineTrackIds: nextCached,
    });
    await audioStorage.deleteTrack(trackId);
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

  // --- Key Failover Management ---
  async setApiKeyConfig(config: ApiKeyConfig) {
    await audioStorage.saveApiKeyConfig(config);
    updateState({ apiKeyConfig: config });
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
      const res = await fetch('/api/ai/test-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: keyStr }),
      });
      const data = await res.json();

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

  // --- Offline Caching & PWA ---
  async cacheTrackOffline(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    try {
      updateState({ isAiProcessing: true, aiStatusMessage: `Downloading ${track.title} to offline vault...` });
      const res = await fetch(track.url);
      const blob = await res.blob();
      await audioStorage.cacheTrackAudio(trackId, blob);

      const updatedTrack = { ...track, isOfflineCached: true };
      await audioStorage.updateTrack(updatedTrack);

      const cachedIds = await audioStorage.getCachedTrackIds();
      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
        cachedOfflineTrackIds: cachedIds,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
    } catch (err: any) {
      console.error('Offline caching failed:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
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

  // --- AI Operations ---
  async identifyTrackWithAI(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Listening & fingerprinting "${track.title}" with Gemini AI...` });

    try {
      // Extract 8s audio snippet
      let base64Snippet = '';
      try {
        const snippetRes = await audioEngine.extractAudioSnippet(track.url, 8);
        base64Snippet = snippetRes.base64Audio;
      } catch (e) {
        console.warn('Snippet extraction failed:', e);
      }

      const res = await fetch('/api/ai/identify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioSnippetBase64: base64Snippet,
          fileName: track.remotePath || track.title,
          rawTitle: track.title,
          rawArtist: track.artist,
          duration: track.duration,
          keyConfig: globalState.apiKeyConfig,
        }),
      });

      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Identification failed');

      const data = json.data;
      const updatedTrack: Track = {
        ...track,
        title: data.title || track.title,
        artist: data.artist || track.artist,
        album: data.album || track.album,
        year: data.year || track.year,
        genre: data.genre || track.genre,
        bpm: data.bpm || track.bpm,
        energy: data.energy || track.energy,
        mood: data.mood || track.mood,
        musicalKey: data.musicalKey || track.musicalKey,
        lrcLyrics: data.lrcLyrics || track.lrcLyrics,
        parsedLyrics: data.lrcLyrics ? parseLrcLyrics(data.lrcLyrics) : track.parsedLyrics,
        aiConfidence: data.confidence,
        aiIdentified: true,
        tagsDirty: true,
      };

      await audioStorage.updateTrack(updatedTrack);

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

      return updatedTrack;
    } catch (err: any) {
      console.error('AI identify failed:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  async enrichBatchTracksWithAI(trackIds: string[]) {
    const tracksToEnrich = globalState.tracks.filter((t) => trackIds.includes(t.id));
    if (tracksToEnrich.length === 0) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Enriching ${tracksToEnrich.length} tracks with AI metadata...` });

    try {
      const res = await fetch('/api/ai/enrich', {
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

      const json = await res.json();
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

    updateState({ isAiProcessing: true, aiStatusMessage: `Syncing LRC lyrics for "${track.title}"...` });

    try {
      const res = await fetch('/api/ai/lyrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: track.title,
          artist: track.artist,
          album: track.album,
          duration: track.duration,
          keyConfig: globalState.apiKeyConfig,
        }),
      });

      const json = await res.json();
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

  async writeBackTagsToRemote(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    const drive = globalState.remoteDrives.find((d) => d.id === track.sourceDriveId);

    updateState({ isAiProcessing: true, aiStatusMessage: `Writing updated ID3 tags back to ${drive ? drive.name : 'storage'}...` });

    try {
      const res = await fetch('/api/remote/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'write_back_tags',
          driveConfig: drive || globalState.remoteDrives[0],
          trackId: track.id,
          metadata: {
            title: track.title,
            artist: track.artist,
            album: track.album,
            year: track.year,
            genre: track.genre,
            bpm: track.bpm,
          },
        }),
      });

      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Write-back failed');

      const cleanTrack = { ...track, tagsDirty: false };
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
            }

            const fileExt = (file.name.split('.').pop()?.toLowerCase() || 'mp3') as any;

            // Extract relative directory path if available (webkitRelativePath)
            const relPath = (file as any).webkitRelativePath || file.name;
            const pathParts = relPath.split('/');
            const folderAlbum = pathParts.length > 1 ? pathParts[pathParts.length - 2] : 'Local Imports';

            const trackTitle = extractedMeta.title || file.name.replace(/\.[^/.]+$/, '');
            const trackArtist = extractedMeta.artist || 'Unknown Artist';

            const track: Track = {
              id: `local-file-${Date.now()}-${globalIdx}-${Math.random().toString(36).slice(2, 6)}`,
              title: trackTitle,
              artist: trackArtist,
              album: extractedMeta.album || folderAlbum,
              year: extractedMeta.year || new Date().getFullYear(),
              genre: extractedMeta.genre || 'Local Audio',
              bpm: extractedMeta.bpm,
              duration: trackDuration,
              coverArt: extractedMeta.coverArt || generateProceduralCoverArt(trackTitle, trackArtist),
              url: objectUrl,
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

  toggleFavorite(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const updated = { ...track, isFavorite: !track.isFavorite };
    audioStorage.updateTrack(updated);
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
    }));
  },

  updateTrackMetadataLocally(trackId: string, metadata: Partial<TrackMetadata>) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const updated: Track = {
      ...track,
      ...metadata,
      tagsDirty: true,
    };
    audioStorage.updateTrack(updated);
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
    }));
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

  // Playlist management
  async createPlaylist(name: string, description?: string, trackIds: string[] = []) {
    const newPl: Playlist = {
      id: `pl-${Date.now()}`,
      name: name.trim() || 'New Playlist',
      description: description || 'Custom AI Playlist',
      coverArt: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=80',
      trackIds,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const next = [newPl, ...globalState.playlists];
    await audioStorage.savePlaylists(next);
    updateState({ playlists: next });
    return newPl;
  },

  async deletePlaylist(id: string) {
    await audioStorage.deletePlaylist(id);
    updateState((prev) => ({
      playlists: prev.playlists.filter((p) => p.id !== id),
    }));
  },

  async addTrackToPlaylist(playlistId: string, trackId: string) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl || pl.trackIds.includes(trackId)) return;
    const updated: Playlist = {
      ...pl,
      trackIds: [...pl.trackIds, trackId],
      updatedAt: new Date().toISOString(),
    };
    const next = globalState.playlists.map((p) => (p.id === playlistId ? updated : p));
    await audioStorage.savePlaylists(next);
    updateState({ playlists: next });
  },

  async updatePlaylistTracks(playlistId: string, trackIds: string[]) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const updated: Playlist = {
      ...pl,
      trackIds,
      updatedAt: new Date().toISOString(),
    };
    const next = globalState.playlists.map((p) => (p.id === playlistId ? updated : p));
    await audioStorage.savePlaylists(next);
    updateState({ playlists: next });
  },

  async removeTrackFromPlaylist(playlistId: string, trackId: string) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const updated: Playlist = {
      ...pl,
      trackIds: pl.trackIds.filter((id) => id !== trackId),
      updatedAt: new Date().toISOString(),
    };
    const next = globalState.playlists.map((p) => (p.id === playlistId ? updated : p));
    await audioStorage.savePlaylists(next);
    updateState({ playlists: next });
  },
};

// React hook to access state
export function usePlayerStore(): [PlayerState, typeof playerStoreActions] {
  const [state, setState] = useState<PlayerState>(globalState);

  useEffect(() => {
    listeners.add(setState);
    return () => {
      listeners.delete(setState);
    };
  }, []);

  return [state, playerStoreActions];
}
